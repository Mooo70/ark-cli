import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CONFIG_FILE, readConfig, resolveApiKey, writeConfig } from './config.js';
import { DEFAULT_IMAGE_MODEL, DEFAULT_MODEL, IMAGE_MODELS, LLM_MODELS, MODELS, estimateCost } from './models.js';
import { normalizeImageOptions, runImageBatch, runImageCompare } from './image.js';
import { probeVideo } from './probe.js';
import { presetList } from './presets.js';
import { BASE_URL, buildContent, buildDraftContent, buildPayload, createTask, deleteTask, download, listTasks, queryTask, slugify, stamp, waitTask } from './ark.js';
import { normalizeVideoOptions } from './cli.js';
import { buildVideoContext, optimizePrompt, resolveLlmTarget } from './prompt.js';
import { BALANCE_THRESHOLD, buildAccountReport, resolveAccessKey } from './account.js';
import { DEFAULT_PROVIDER, providerList, resolveProvider } from './providers.js';
import {
  createProject,
  ensureDefaultProject,
  listAssets,
  listProjects,
  listWorkflowTemplates,
  readProject,
  readWorkflowTemplate,
  saveWorkflowTemplate,
  upsertAsset,
} from './workspace.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.join(HERE, '..', 'web');
const MIME_WEB = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

/** 内存任务表：进程内追踪；缺项时可凭 task id 从官方 GET 恢复。 */
const tasks = new Map();
const OUTPUT_DIR = path.resolve(process.env.ARK_OUTPUT_DIR || 'output');
/** 画布文档目录：一个画布一个 JSON，纯前端状态，服务端只负责存取。 */
const CANVAS_DIR = path.resolve(process.env.ARK_CANVAS_DIR || 'canvas');
const PROJECT_DIR = path.resolve(process.env.ARK_PROJECT_DIR || 'projects');
const WORKFLOW_DIR = path.resolve(process.env.ARK_WORKFLOW_DIR || 'workflows');

/** 画布名消毒：只允许中英文数字与 . _ - 空格，拒绝任何路径成分。 */
function safeCanvasName(raw) {
  const name = String(raw || '').trim();
  if (!name || name.length > 64) return null;
  if (name.includes('..') || /[/\\:*?"<>|]/.test(name)) return null;
  if (!/^[\w\u4e00-\u9fa5][\w\u4e00-\u9fa5 .-]*$/.test(name)) return null;
  return name;
}

function canvasPath(name) {
  return path.join(CANVAS_DIR, `${name}.json`);
}
/** 进程启动时刻，随 /api/state 下发，用于页面上自证「你连的是哪个实例」。 */
const STARTED_AT = new Date().toISOString();

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req, limitBytes = 70 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limitBytes) {
        reject(new Error('请求体超过 70MB，请改用 URL 引用素材'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('请求体不是合法 JSON'));
      }
    });
    req.on('error', reject);
  });
}

/** 只接受 http(s) / dataURL，其余一律拒绝（不通过 HTTP 接口暴露任意本地路径）。 */
/**
 * 画布场景：产物在页面上是 /api/file/xxx，服务端拿到的必须是本地文件或 dataURL。
 * 这里把 /api/file/ 前缀映射回 OUTPUT_DIR 下的真实路径，前端就不必为了传首帧去做 base64 转换。
 */
function localizeRef(v) {
  if (typeof v !== 'string') return v;
  const m = /^\/api\/file\/(.+)$/.exec(v.trim());
  if (!m) return v;
  const rel = decodeURIComponent(m[1]).replace(/\\/g, '/').replace(/^\/+/, '');
  const abs = path.resolve(OUTPUT_DIR, rel);
  const rootWithSep = OUTPUT_DIR.endsWith(path.sep) ? OUTPUT_DIR : OUTPUT_DIR + path.sep;
  return abs.startsWith(rootWithSep) && fs.existsSync(abs) ? abs : v;
}

function modelList() {
  return Object.entries(MODELS).map(([key, m]) => ({
    provider: DEFAULT_PROVIDER,
    key,
    label: m.label,
    id: m.id,
    resolutions: m.resolutions,
    ratios: m.ratios,
    duration: m.duration,
    audio: m.audio,
    draft: m.draft,
    pricePerSecond: m.pricePerSecond,
  }));
}

function imageModelList() {
  return Object.entries(IMAGE_MODELS).map(([key, m]) => ({
    provider: DEFAULT_PROVIDER,
    key,
    label: m.label,
    id: m.id,
    sizes: m.sizes,
    formats: m.formats,
    group: m.group,
    maxImages: m.maxImages,
    maxRefs: m.maxRefs,
    pricePerImage: m.pricePerImage,
    pricePerRef: m.pricePerRef || 0,
    priceTiers: m.priceTiers || null,
  }));
}

function llmModelList() {
  const cur = resolveLlmTarget();
  return Object.entries(LLM_MODELS).map(([key, m]) => ({
    provider: DEFAULT_PROVIDER,
    key,
    label: m.label,
    id: m.id,
    active: m.id === cur.id,
  }));
}

function keyHintOf(key) {
  if (!key) return null;
  const k = String(key);
  return k.length > 12 ? `${k.slice(0, 6)}…${k.slice(-4)}` : '已配置';
}

async function runTaskInBackground({ id, apiKey, opts, payload }) {
  const entry = tasks.get(id);
  let remoteSucceeded = false;
  try {
    const task = await waitTask({
      apiKey,
      id,
      timeoutMs: 20 * 60 * 1000,
      onTick: (t) => {
        entry.status = t.status;
        entry.updatedAt = Date.now();
      },
    });
    if (task.status !== 'succeeded') {
      entry.status = task.status;
      entry.error = task.error?.message || task.error?.code || task.status;
      entry.finishedAt = Date.now();
      return;
    }
    remoteSucceeded = true;
    const url = task.content?.video_url;
    if (!url) throw new Error('任务成功但没有 video_url');
    const filename = `${slugify(opts.prompt || 'video')}-${stamp()}.mp4`;
    const saved = await download(url, OUTPUT_DIR, filename);
    entry.status = 'succeeded';
    entry.file = filename;
    entry.path = saved;
    entry.remoteUrl = url;
    entry.resolution = task.resolution;
    entry.ratio = task.ratio;
    entry.duration = task.duration;
    entry.framespersecond = task.framespersecond;
    entry.tokens = task.usage?.completion_tokens ?? task.usage?.total_tokens ?? null;
    entry.finishedAt = Date.now();
    entry.draft = Boolean(task.draft);
    if (task.content?.last_frame_url) {
      entry.lastFrameUrl = task.content.last_frame_url;
      try {
        entry.lastFrameFile = await download(task.content.last_frame_url, OUTPUT_DIR, filename.replace(/\.mp4$/, '-lastframe.png'));
      } catch {
        // 尾帧下载失败不影响主产物
      }
    }
  } catch (err) {
    // 查询超时或临时网络错误不等于远端任务失败。清掉内存项后，
    // 下一次 GET 会凭 task id 再向官方接口续查。
    if (!remoteSucceeded) {
      tasks.delete(id);
      return;
    }
    entry.status = 'failed';
    entry.error = err.message;
    entry.finishedAt = Date.now();
  }
}

/**
 * 页面自动保存里会留下 task id。服务端若刚好重启，内存任务表已空，
 * 这里用官方 GET 恢复状态；绝不重新 POST，避免重复计费。
 */
async function recoverTaskFromRemote({ id, apiKey }) {
  const task = await queryTask({ apiKey, id });
  const entry = {
    id,
    status: task.status || 'unknown',
    createdAt: Number(task.created_at || 0) * 1000 || Date.now(),
    updatedAt: Number(task.updated_at || 0) * 1000 || Date.now(),
    model: task.model || null,
    estimate: null,
    draft: Boolean(task.draft),
    draftFrom: null,
    prompt: '',
    recovered: true,
  };
  tasks.set(id, entry);
  if (!['succeeded', 'failed', 'cancelled', 'expired'].includes(task.status)) {
    runTaskInBackground({ id, apiKey, opts: { prompt: `恢复任务-${id}` }, payload: null });
    return entry;
  }
  if (task.status !== 'succeeded') {
    entry.error = task.error?.message || task.error?.code || task.status;
    entry.finishedAt = Date.now();
    return entry;
  }
  const remoteUrl = task.content?.video_url;
  if (!remoteUrl) {
    entry.status = 'failed';
    entry.error = '任务成功但没有 video_url';
    return entry;
  }
  const ext = /\.mov(?:$|\?)/i.test(remoteUrl) ? '.mov' : '.mp4';
  const filename = `恢复任务-${id}${ext}`;
  let saved;
  try {
    saved = await download(remoteUrl, OUTPUT_DIR, filename);
  } catch (err) {
    entry.status = 'failed';
    entry.error = `任务已成功，但下载产物失败：${err.message}`;
    entry.remoteUrl = remoteUrl;
    entry.finishedAt = Date.now();
    return entry;
  }
  entry.file = filename;
  entry.path = saved;
  entry.remoteUrl = remoteUrl;
  entry.finishedAt = Date.now();
  entry.resolution = task.resolution;
  entry.ratio = task.ratio;
  entry.duration = task.duration;
  entry.framespersecond = task.framespersecond;
  if (task.content?.last_frame_url) {
    try {
      entry.lastFrameFile = await download(task.content.last_frame_url, OUTPUT_DIR, filename.replace(/\.(mp4|mov)$/i, '-lastframe.png'));
    } catch {
      /* 尾帧恢复失败不影响主产物 */
    }
  }
  return entry;
}

async function handleCreate(body) {
  let provider;
  try {
    provider = resolveProvider(body.provider, 'video');
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message, code: err.code } };
  }
  const firstFrame = localizeRef(body.firstFrame);
  const lastFrame = localizeRef(body.lastFrame);
  const refImages = (Array.isArray(body.refImages) ? body.refImages : body.refImages ? [body.refImages] : []).map(localizeRef);
  let opts;
  try {
    opts = normalizeVideoOptions({
      model: body.model || DEFAULT_MODEL,
      prompt: body.prompt || '',
      resolution: body.resolution,
      ratio: body.ratio,
      duration: body.duration,
      image: firstFrame && firstFrame.startsWith('data:') ? firstFrame : undefined,
      'last-frame': lastFrame && lastFrame.startsWith('data:') ? lastFrame : undefined,
      ref: refImages,
      video: Array.isArray(body.refVideos) ? body.refVideos : [],
      audio: Array.isArray(body.refAudios) ? body.refAudios : [],
      'task-type': body.taskType || 'auto',
      'draft-from': body.draftFrom || undefined,
      'camera-fixed': Boolean(body.cameraFixed),
      'return-last-frame': Boolean(body.returnLastFrame),
      'output-format': body.outputFormat || undefined,
      'callback-url': body.callbackUrl || undefined,
      'safety-id': body.safetyIdentifier || undefined,
      'service-tier': body.serviceTier || undefined,
      expires: body.executionExpiresAfter || undefined,
      priority: body.priority === '' || body.priority === undefined ? undefined : body.priority,
    });
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message } };
  }
  // 非 data: 的本地路径/URL 直接交给 toRef
  if (firstFrame && !String(firstFrame).startsWith('data:')) opts.firstFrame = firstFrame;
  if (lastFrame && !String(lastFrame).startsWith('data:')) opts.lastFrame = lastFrame;
  opts.generateAudio = body.generateAudio !== false;
  opts.watermark = Boolean(body.watermark);
  // 出正式片时不能同时带 draft:true，否则等于让平台「再出一个样片」
  opts.draft = Boolean(body.draft) && !opts.draftFrom;
  // 官方：draft 只出 480p。统一归一，别让请求里同时出现 1080p 误导计费判断
  if (opts.draft) opts.resolution = '480p';

  let apiKey;
  try {
    apiKey = resolveApiKey().key;
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message } };
  }

  const content = opts.draftFrom ? buildDraftContent(opts.draftFrom) : buildContent(opts);
  if (!content.length) return { code: 400, body: { ok: false, error: 'content 为空：至少要提示词或一张首帧图' } };
  const payload = buildPayload({ ...opts, content });
  const payloadSize = Buffer.byteLength(JSON.stringify(payload));
  if (payloadSize > 62 * 1024 * 1024) {
    return {
      code: 413,
      body: {
        ok: false,
        error: `请求体 ${(payloadSize / 1048576).toFixed(1)}MB，超过官方 64MB 上限。参考图/视频请改用公网 URL，不要走 base64`,
      },
    };
  }

  let created;
  try {
    created = await createTask({ apiKey, payload });
  } catch (err) {
    return { code: 502, body: { ok: false, error: err.message } };
  }
  const id = created.id;
  if (!id) return { code: 502, body: { ok: false, error: '创建任务未返回 ID：' + JSON.stringify(created) } };

  tasks.set(id, {
    id,
    provider: provider.key,
    status: 'queued',
    createdAt: Date.now(),
    model: opts.modelId,
    estimate: null,
    draft: Boolean(opts.draft),
    draftFrom: opts.draftFrom || null,
    prompt: opts.prompt || '',
  });
  const cost = opts.duration === -1 ? null : estimateCost(opts.model, opts.resolution, opts.duration);
  const estimate = cost === null ? null : `${opts.resolution} ${opts.duration}s ≈ ${cost} 元`;
  tasks.get(id).estimate = estimate;
  runTaskInBackground({ id, apiKey, opts, payload });

  return { code: 200, body: { ok: true, id, provider: provider.key, estimate } };
}

/** 生图：同步等待结果（通常 10–40s），不写任务表。 */
async function handleImage(body) {
  let provider;
  try {
    provider = resolveProvider(body.provider, 'image');
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message, code: err.code } };
  }
  let opts;
  try {
    opts = normalizeImageOptions({
      model: body.model || DEFAULT_IMAGE_MODEL,
      prompt: body.prompt || '',
      size: body.size,
      ratio: body.ratio,
      n: body.count ?? body.n ?? 1,
      ref: (Array.isArray(body.refImages) ? body.refImages : body.refImages ? [body.refImages] : []).map(localizeRef),
      watermark: body.watermark,
      format: body.format,
    });
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message } };
  }

  let apiKey;
  try {
    apiKey = resolveApiKey().key;
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message } };
  }

  try {
    const result = await runImageBatch({
      apiKey,
      opts,
      outDir: path.join(OUTPUT_DIR, 'images'),
      timeoutMs: Number(body.timeoutMs) || 180000,
    });
    return {
      code: 200,
      body: {
        ok: true,
        provider: provider.key,
        ...result,
        files: result.files.map((f) => ({
          ...f,
          localUrl: `/api/file/images/${encodeURIComponent(f.name)}`,
        })),
      },
    };
  } catch (err) {
    return { code: 502, body: { ok: false, error: err.message } };
  }
}

/** 多模型对比：{ prompt, models: ['seedream-4.0', ...], size, ratio, refImages } */
async function handleImageCompare(body) {
  let provider;
  try {
    provider = resolveProvider(body.provider, 'image');
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message, code: err.code } };
  }
  const keys = (Array.isArray(body.models) ? body.models : []).filter(Boolean).slice(0, 4);
  if (keys.length < 2) return { code: 400, body: { ok: false, error: '对比至少需要 2 个模型' } };

  let opts;
  try {
    opts = normalizeImageOptions({
      model: keys[0],
      prompt: body.prompt || '',
      size: body.size,
      ratio: body.ratio,
      n: 1,
      ref: (Array.isArray(body.refImages) ? body.refImages : body.refImages ? [body.refImages] : []).map(localizeRef),
      watermark: body.watermark,
    });
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message } };
  }

  let apiKey;
  try {
    apiKey = resolveApiKey().key;
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message } };
  }

  try {
    const result = await runImageCompare({
      apiKey,
      opts,
      modelKeys: keys,
      outDir: path.join(OUTPUT_DIR, 'images'),
      timeoutMs: Number(body.timeoutMs) || 180000,
    });
    const wrap = (f) => ({ ...f, localUrl: `/api/file/images/${encodeURIComponent(f.name)}` });
    return {
      code: 200,
      body: {
        ok: true,
        provider: provider.key,
        ...result,
        files: result.files.map(wrap),
        groups: result.groups.map((g) => ({ ...g, files: g.files.map(wrap) })),
      },
    };
  } catch (err) {
    return { code: 502, body: { ok: false, error: err.message } };
  }
}

/** 预检参考视频：调本机 ffprobe 读参数，按官方限制判断能不能提交。 */
async function handleProbe(body) {
  const src = body?.src || body?.url || body?.dataUrl;
  if (!src) return { code: 400, body: { ok: false, error: '缺少 src（http URL、asset:// 或 dataURL）' } };
  const s = String(src).trim();
  if (/^asset:\/\//i.test(s)) {
    return { code: 200, body: { ok: false, skipped: true, reason: '方舟已入库资产（asset://），无需本地 ffprobe 预检' } };
  }
  /* 只放行公网 URL 与 dataURL，不通过 HTTP 接口暴露任意本地路径 */
  if (!/^(https?:\/\/|data:)/i.test(s)) {
    return { code: 400, body: { ok: false, error: 'src 只接受 http(s) URL、asset:// 或 dataURL' } };
  }
  try {
    const r = await probeVideo(src, { taskType: body.taskType || 'auto' });
    return { code: 200, body: r };
  } catch (err) {
    return { code: 500, body: { ok: false, error: err.message } };
  }
}

const MIME_OUT = {
  '.mp4': 'video/mp4',  '.mov': 'video/quicktime',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

/** 支持子目录（图片落在 output/images/），并做目录穿越防护。 */
function serveFile(req, res, name) {
  const rel = decodeURIComponent(name).replace(/\\/g, '/').replace(/^\/+/, '');
  const file = path.resolve(OUTPUT_DIR, rel);
  const rootWithSep = OUTPUT_DIR.endsWith(path.sep) ? OUTPUT_DIR : OUTPUT_DIR + path.sep;
  if (!file.startsWith(rootWithSep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    sendJson(res, 404, { error: '文件不存在' });
    return;
  }
  const stat = fs.statSync(file);
  const type = MIME_OUT[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const range = req.headers.range;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    const start = m && m[1] ? parseInt(m[1], 10) : 0;
    const end = m && m[2] ? parseInt(m[2], 10) : stat.size - 1;
    res.writeHead(206, {
      'Content-Type': type,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(file).pipe(res);
}

/** 调系统默认浏览器打开 URL。失败不影响服务，只提示手动访问。 */
export function openBrowser(url) {
  const [cmd, args] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).unref();
  } catch {
    console.log(`  请手动在浏览器打开 ${url}`);
  }
}

export function startServer({ port = 5173, host = '127.0.0.1', open = false } = {}) {  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const p = url.pathname;

    try {
      if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
        const html = fs.readFileSync(path.join(WEB_DIR, 'index.html'));
        res.writeHead(200, { 'Content-Type': MIME_WEB['.html'], 'Cache-Control': 'no-store' });
        res.end(html);
        return;
      }

      if (req.method === 'GET' && p === '/canvas') {
        const file = path.join(WEB_DIR, 'canvas.html');
        if (!fs.existsSync(file)) return sendJson(res, 404, { error: 'canvas.html 不存在' });
        res.writeHead(200, { 'Content-Type': MIME_WEB['.html'], 'Cache-Control': 'no-store' });
        res.end(fs.readFileSync(file));
        return;
      }

      if (req.method === 'GET' && p === '/api/state') {
        const cfg = readConfig();
        const envKey = process.env.ARK_API_KEY && process.env.ARK_API_KEY.trim();
        const key = envKey || cfg.apiKey;
        sendJson(res, 200, {
          // 页面上要能看出自己连的是哪个进程，否则「端口被占自动 +1」会让人对着旧代码怀疑人生
          pid: process.pid,
          startedAt: STARTED_AT,
          hasKey: Boolean(key),
          keyHint: envKey ? '来自环境变量' : keyHintOf(cfg.apiKey),
          baseUrl: BASE_URL,
          defaultProvider: DEFAULT_PROVIDER,
          providers: providerList(),
          defaultModel: DEFAULT_MODEL,
          models: modelList(),
          defaultImageModel: DEFAULT_IMAGE_MODEL,
          imageModels: imageModelList(),
          promptModel: resolveLlmTarget().id,
          promptModelSource: resolveLlmTarget().source,
          llmModels: llmModelList(),
          configFile: CONFIG_FILE,
        });
        return;
      }

      if (req.method === 'POST' && p === '/api/config') {
        const body = await readBody(req);
        const cfg = readConfig();
        const saved = {};

        const apiKey = String(body.apiKey || '').trim();
        if (apiKey) {
          cfg.apiKey = apiKey;
          saved.apiKey = keyHintOf(apiKey);
        }

        const accessKey = String(body.accessKey || '').trim();
        const secretKey = String(body.secretKey || '').trim();
        if (accessKey) {
          cfg.accessKey = accessKey;
          saved.accessKey = keyHintOf(accessKey);
        }
        if (secretKey) {
          cfg.secretKey = secretKey;
          saved.secretKey = '已保存 ' + secretKey.length + ' 字符';
        }

        // 网页「优化提示词」旁边的模型下拉：选了就写进 config，下次打开还是它
        const promptModel = String(body.promptModel || '').trim();
        if (promptModel) {
          cfg.promptModel = promptModel;
          saved.promptModel = promptModel;
        }

        if (!Object.keys(saved).length) {
          return sendJson(res, 400, { ok: false, error: '没有可保存的配置项' });
        }
        cfg.updatedAt = new Date().toISOString();
        writeConfig(cfg);
        return sendJson(res, 200, { ok: true, ...saved });
      }

      if (req.method === 'GET' && p === '/api/account') {
        let ak, sk;
        try {
          ({ ak, sk } = resolveAccessKey());
        } catch (err) {
          return sendJson(res, 400, {
            ok: false,
            needsAk: true,
            error: err.message,
            hint: 'ark config set access-key <AK> && ark config set secret-key <SK>',
          });
        }
        try {
          const r = await buildAccountReport({ ak, sk });
          const { raw, ...balance } = r.balance || {};
          return sendJson(res, 200, {
            ok: true,
            balance: r.balance ? balance : null,
            models: r.entries,
            others: r.others,
            available: r.available,
            met: r.met,
            locked: r.locked,
            threshold: BALANCE_THRESHOLD,
            warnings: r.warnings,
            errors: r.errors,
            activationCount: r.activationCount,
          });
        } catch (err) {
          return sendJson(res, 200, { ok: false, error: err.message });
        }
      }

      if (req.method === 'POST' && p === '/api/video') {
        const body = await readBody(req);
        const out = await handleCreate(body);
        return sendJson(res, out.code, out.body);
      }

      if (req.method === 'GET' && p === '/api/presets') {
        return sendJson(res, 200, { ok: true, presets: presetList() });
      }

      if (req.method === 'GET' && p === '/api/image-models') {
        return sendJson(res, 200, { ok: true, defaultModel: DEFAULT_IMAGE_MODEL, models: imageModelList() });
      }

      if (req.method === 'POST' && p === '/api/image') {
        const body = await readBody(req);
        const out = await handleImage(body);
        return sendJson(res, out.code, out.body);
      }

      if (req.method === 'POST' && p === '/api/image-compare') {
        const body = await readBody(req);
        const out = await handleImageCompare(body);
        return sendJson(res, out.code, out.body);
      }

      if (req.method === 'POST' && p === '/api/optimize-prompt') {
        const body = await readBody(req, 1 * 1024 * 1024);
        const text = String(body.prompt || '').trim();
        if (!text) return sendJson(res, 400, { ok: false, error: '提示词为空' });
        let apiKey;
        try {
          apiKey = resolveApiKey().key;
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message });
        }
        let ctx = buildVideoContext({
          model: body.model,
          resolution: body.resolution,
          ratio: body.ratio,
          duration: body.duration,
          taskType: body.taskType,
          hasFirstFrame: Boolean(body.hasFirstFrame),
          hasLastFrame: Boolean(body.hasLastFrame),
          refImageCount: body.refImageCount,
          refVideoCount: body.refVideoCount,
          refAudioCount: body.refAudioCount,
        });
        const lockedTerms = (Array.isArray(body.lockedTerms) ? body.lockedTerms : [])
          .map((x) => String(x).trim()).filter(Boolean).slice(0, 30);
        if (lockedTerms.length) ctx += `\n必须原样保留以下内容，不得改写或删除：${lockedTerms.join('、')}`;
        try {
          const r = await optimizePrompt({ apiKey, prompt: text, context: ctx, llm: body.llm || undefined });
          return sendJson(res, 200, {
            ok: true,
            model: r.model,
            prompt: r.prompt,
            analysis: r.analysis,
            notes: r.notes,
            usage: r.usage,
            structured: r.structured,
          });
        } catch (err) {
          return sendJson(res, err.status === 404 ? 409 : 502, { ok: false, error: err.message, code: err.code || null });
        }
      }

      if (req.method === 'POST' && p === '/api/probe') {
        const body = await readBody(req);
        const out = await handleProbe(body);
        return sendJson(res, out.code, out.body);
      }

      if (req.method === 'GET' && p === '/api/tasks') {
        let apiKey;
        try {
          apiKey = resolveApiKey().key;
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message });
        }
        try {
          const data = await listTasks({
            apiKey,
            status: url.searchParams.get('status') || undefined,
            pageSize: Number(url.searchParams.get('size')) || 20,
          });
          return sendJson(res, 200, { ok: true, items: data.items || [] });
        } catch (err) {
          return sendJson(res, 502, { ok: false, error: err.message });
        }
      }

      if (req.method === 'DELETE' && p.startsWith('/api/task/')) {
        const id = decodeURIComponent(p.slice('/api/task/'.length));
        let apiKey;
        try {
          apiKey = resolveApiKey().key;
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message });
        }
        try {
          await deleteTask({ apiKey, id });
          const entry = tasks.get(id);
          if (entry && entry.status === 'queued') entry.status = 'cancelled';
          return sendJson(res, 200, { ok: true, id });
        } catch (err) {
          return sendJson(res, 502, { ok: false, error: err.message });
        }
      }

      if (req.method === 'GET' && p.startsWith('/api/task/')) {
        const id = decodeURIComponent(p.slice('/api/task/'.length));
        let entry = tasks.get(id);
        if (!entry) {
          let apiKey;
          try {
            apiKey = resolveApiKey().key;
            entry = await recoverTaskFromRemote({ id, apiKey });
          } catch (err) {
            return sendJson(res, err.status === 404 ? 404 : 502, { status: 'unknown', error: `任务续查失败：${err.message}` });
          }
        }
        return sendJson(res, 200, entry);
      }

      /* ---------- 项目、资产与工作流模板 ---------- */
      if (req.method === 'GET' && p === '/api/projects') {
        ensureDefaultProject(PROJECT_DIR);
        return sendJson(res, 200, { ok: true, items: listProjects(PROJECT_DIR) });
      }

      if (req.method === 'POST' && p === '/api/projects') {
        const body = await readBody(req, 1 * 1024 * 1024);
        const name = String(body.name || '').trim();
        if (!name) return sendJson(res, 400, { ok: false, error: '项目名称不能为空' });
        const project = createProject(PROJECT_DIR, name);
        return sendJson(res, 200, { ok: true, project });
      }

      if (req.method === 'GET' && p === '/api/project') {
        const id = url.searchParams.get('id') || 'default';
        const project = readProject(PROJECT_DIR, id) || (id === 'default' ? ensureDefaultProject(PROJECT_DIR) : null);
        if (!project) return sendJson(res, 404, { ok: false, error: '项目不存在' });
        return sendJson(res, 200, { ok: true, project });
      }

      if (req.method === 'GET' && p === '/api/assets') {
        try {
          const projectId = url.searchParams.get('projectId') || 'default';
          const items = listAssets(PROJECT_DIR, projectId, {
            q: url.searchParams.get('q') || '',
            type: url.searchParams.get('type') || 'all',
            favorite: url.searchParams.get('favorite') === '1',
          });
          return sendJson(res, 200, { ok: true, projectId, items });
        } catch (err) {
          return sendJson(res, 404, { ok: false, error: err.message });
        }
      }

      if (req.method === 'POST' && p === '/api/asset') {
        const body = await readBody(req, 2 * 1024 * 1024);
        try {
          const projectId = body.projectId || 'default';
          const asset = upsertAsset(PROJECT_DIR, projectId, body.asset || body);
          return sendJson(res, 200, { ok: true, projectId, asset });
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message });
        }
      }

      if (req.method === 'GET' && p === '/api/workflow-templates') {
        const projectId = url.searchParams.get('projectId') || '';
        return sendJson(res, 200, { ok: true, items: listWorkflowTemplates(WORKFLOW_DIR, projectId || null) });
      }

      if (req.method === 'GET' && p === '/api/workflow-template') {
        const item = readWorkflowTemplate(WORKFLOW_DIR, url.searchParams.get('id'));
        if (!item) return sendJson(res, 404, { ok: false, error: '工作流模板不存在' });
        return sendJson(res, 200, { ok: true, item });
      }

      if (req.method === 'POST' && p === '/api/workflow-template') {
        const body = await readBody(req, 8 * 1024 * 1024);
        try {
          const item = saveWorkflowTemplate(WORKFLOW_DIR, body);
          return sendJson(res, 200, { ok: true, item: { ...item, doc: undefined } });
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message });
        }
      }

      /* ---------- 画布文档：服务端只做存取，不含业务逻辑 ---------- */
      if (req.method === 'GET' && p === '/api/canvases') {
        fs.mkdirSync(CANVAS_DIR, { recursive: true });
        const items = fs
          .readdirSync(CANVAS_DIR)
          .filter((f) => f.endsWith('.json'))
          .map((f) => {
            const full = path.join(CANVAS_DIR, f);
            const st = fs.statSync(full);
            let nodeCount = null;
            try {
              const doc = JSON.parse(fs.readFileSync(full, 'utf8'));
              nodeCount = Array.isArray(doc.nodes) ? doc.nodes.length : null;
            } catch {
              /* 坏文件也列出来，让用户能看见并删除 */
            }
            return { name: f.replace(/\.json$/, ''), updatedAt: st.mtime.toISOString(), bytes: st.size, nodeCount };
          })
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        return sendJson(res, 200, { ok: true, dir: CANVAS_DIR, items });
      }

      if (req.method === 'GET' && p === '/api/canvas') {
        const name = safeCanvasName(url.searchParams.get('name'));
        if (!name) return sendJson(res, 400, { ok: false, error: '画布名不合法（不允许路径字符）' });
        const file = canvasPath(name);
        if (!fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: `没有画布「${name}」` });
        try {
          return sendJson(res, 200, { ok: true, name, doc: JSON.parse(fs.readFileSync(file, 'utf8')) });
        } catch (err) {
          return sendJson(res, 500, { ok: false, error: `画布 JSON 解析失败：${err.message}` });
        }
      }

      if (req.method === 'POST' && p === '/api/canvas') {
        const body = await readBody(req);
        const name = safeCanvasName(body.name);
        if (!name) return sendJson(res, 400, { ok: false, error: '画布名不合法（不允许路径字符）' });
        if (!body.doc || typeof body.doc !== 'object' || !Array.isArray(body.doc.nodes)) {
          return sendJson(res, 400, { ok: false, error: 'doc 必须是含 nodes 数组的对象' });
        }
        fs.mkdirSync(CANVAS_DIR, { recursive: true });
        const doc = { ...body.doc, name, savedAt: new Date().toISOString() };
        fs.writeFileSync(canvasPath(name), JSON.stringify(doc, null, 2), 'utf8');
        return sendJson(res, 200, { ok: true, name, savedAt: doc.savedAt, nodes: doc.nodes.length, edges: (doc.edges || []).length });
      }

      if (req.method === 'DELETE' && p === '/api/canvas') {
        const name = safeCanvasName(url.searchParams.get('name'));
        if (!name) return sendJson(res, 400, { ok: false, error: '画布名不合法' });
        const file = canvasPath(name);
        if (!fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: '没有这个画布' });
        fs.unlinkSync(file);
        return sendJson(res, 200, { ok: true, name });
      }

      if (req.method === 'GET' && p.startsWith('/api/file/')) {
        return serveFile(req, res, p.slice('/api/file/'.length));
      }

      if (p === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }

      sendJson(res, 404, { error: 'not found' });
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
  });

  /** 端口被占时先问一句：占用者是 ark 自己吗？是就直接复用，绝不再起第二个。 */
  const probeArk = (p) =>
    new Promise((resolve) => {
      const req = http.get({ host, port: p, path: '/api/state', timeout: 800 }, (res) => {
        let body = '';
        res.on('data', (d) => (body += d));
        res.on('end', () => {
          try {
            const j = JSON.parse(body);
            resolve(j && j.models && j.imageModels ? j : null);
          } catch {
            resolve(null);
          }
        });
      });
      req.on('error', () => resolve(null));
      req.on('timeout', () => {
        req.destroy();
        resolve(null);
      });
    });

  const listenOn = (p) =>
    new Promise((resolve, reject) => {
      const onError = (err) => {
        server.removeListener('listening', onOk);
        reject(err);
      };
      const onOk = () => {
        server.removeListener('error', onError);
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onOk);
      server.listen(p, host);
    });

  const banner = (real) => {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    const cfg = readConfig();
    const hasKey = Boolean(process.env.ARK_API_KEY || cfg.apiKey);
    console.log('');
    console.log('  ark · 本地控制台已启动');
    console.log(`  地址   http://${host}:${real}`);
    console.log(`  产物   ${OUTPUT_DIR}`);
    console.log(`  图片   ${path.join(OUTPUT_DIR, 'images')}`);
    console.log(`  Key    ${hasKey ? '已配置' : '未配置（页面左下角可直接粘贴保存）'}`);
    console.log(`  进程   pid ${process.pid}（改过 src/ 后要重启的正是它）`);
    console.log('');
    console.log('  按 Ctrl+C 停止');
    console.log('');
  };

  (async () => {
    for (let attempt = 0; attempt <= 50; attempt++) {
      const target = port + attempt;
      try {
        await listenOn(target);
        banner(target);
        if (open) openBrowser(`http://${host}:${target}/`);
        return;
      } catch (err) {
        // EACCES = 端口落在 Windows 保留区间（Hyper-V / WinNAT 动态端口排除）。
        // 这种端口 netstat 看不到占用，bind 直接被拒，必须和 EADDRINUSE 一样往后跳。
        const reserved = err.code === 'EACCES';
        if (err.code !== 'EADDRINUSE' && !reserved) {
          console.error('[ark ui] 启动失败：' + err.message);
          process.exit(1);
        }
        if (!reserved) {
          const live = await probeArk(target);
          if (live && attempt === 0) {
            // 关键：不要静默加端口。用户会以为自己还在原端口，实际连的是旧进程。
            console.log('');
            console.log(`  ${target} 端口已有一个 ark 控制台在运行（pid ${live.pid || '?'}），直接复用它`);
            console.log(`  地址   http://${host}:${target}`);
            console.log(`  模型   ${live.models.length} 个视频 / ${live.imageModels.length} 个生图`);
            console.log('');
            console.log('  注意：那个进程跑的是它启动那一刻的 src/ 代码。如果你刚改过 src/，');
            console.log('        它不会自动生效 —— 先关掉它（或结束上面那个 pid），再重新启动。');
            console.log('');
            if (open) openBrowser(`http://${host}:${target}/`);
            return;
          }
        }
        if (attempt === 50) {
          console.error(`[ark ui] ${port}~${port + 50} 都不可用，放弃启动`);
          process.exit(1);
        }
        if (reserved) {
          // 系统保留区往往是一整段，逐个打印会刷屏，只在第一跳提示一次
          if (attempt === 0) console.log(`  端口 ${target} 起被系统保留（EACCES），正在往后找可用端口…`);
        } else {
          console.log(`  端口 ${target} 被其他程序占用，改用 ${target + 1}`);
        }
      }
    }
  })();
  return server;
}

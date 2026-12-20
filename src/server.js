import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CONFIG_FILE, maskSecret, providerStatuses, readConfig, resolveApiKey, resolveProviderCredentials, writeConfig } from './config.js';
import { DEFAULT_IMAGE_MODEL, DEFAULT_MODEL, IMAGE_MODELS, LLM_MODELS, MODELS, estimateCost, resolveImageModel } from './models.js';
import { normalizeImageOptions, runImageBatch, runImageCompare } from './image.js';
import { probeVideo } from './probe.js';
import { presetList } from './presets.js';
import { BASE_URL, buildContent, buildDraftContent, buildPayload, createTask, deleteTask, download, lastFrameExtOf, listTasks, queryTask, slugify, stamp, videoExtOf, waitTask } from './ark.js';
import { createProviderVideoTask, downloadProviderVideo, listKlingTasks, runMinimaxH3ContextIr, waitProviderVideoTask } from './adapters.js';
import { normalizeVideoOptions } from './cli.js';
import { buildVideoContext, optimizePrompt, resolveLlmTarget } from './prompt.js';
import { BALANCE_THRESHOLD, buildAccountReport, resolveAccessKey } from './account.js';
import { DEFAULT_PROVIDER, PROVIDERS, providerList, resolveProvider } from './providers.js';
import {
  createProject,
  ensureDefaultProject,
  findLocalVideoByTaskId,
  inferRatioLabel,
  inferResolutionLabel,
  isCloudUrlExpired,
  listAssets,
  listProjects,
  listWorkflowTemplates,
  readProject,
  readWorkflowTemplate,
  recordLocalVideo,
  saveWorkflowTemplate,
  scanLocalVideos,
  toApiFileUrl,
  upsertAsset,
  upsertVideoAssetByTaskId,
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
/** 正在后台下载归档的云端 taskId 集合（防止重复并发下载同一条视频）。 */
const archivingTasks = new Set();
/** 正在用 ffprobe 补全分辨率/时长的本地 relPath 集合。 */
const probingFiles = new Set();
let lastCloudSyncAt = null;
let lastCloudSyncSummary = null;

/* ---------- 任务账本：跨页面刷新/进程重启保留所有厂商任务，供「最近任务」与断点续跑 ---------- */
const TASK_LEDGER_FILE = path.join(OUTPUT_DIR, '.ark-tasks.json');
const taskLedger = new Map();
let ledgerWriteTimer = null;
let ledgerRecoveryStarted = false;

function readTaskLedgerFile() {
  try {
    const raw = JSON.parse(fs.readFileSync(TASK_LEDGER_FILE, 'utf8'));
    for (const it of Array.isArray(raw?.items) ? raw.items : []) {
      if (it && it.id) taskLedger.set(String(it.id), it);
    }
  } catch {
    /* 首次运行无账本 */
  }
}

function persistTaskLedger() {
  if (ledgerWriteTimer) return;
  ledgerWriteTimer = setTimeout(() => {
    ledgerWriteTimer = null;
    try {
      const items = [...taskLedger.values()]
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .slice(0, 120);
      fs.mkdirSync(OUTPUT_DIR, { recursive: true });
      const tmp = `${TASK_LEDGER_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ updatedAt: Date.now(), items }, null, 2), 'utf8');
      fs.renameSync(tmp, TASK_LEDGER_FILE);
    } catch {
      /* 账本写失败不影响主流程 */
    }
  }, 300);
  if (ledgerWriteTimer.unref) ledgerWriteTimer.unref();
}

function ledgerRecordOf(entry) {
  return {
    id: String(entry.id),
    provider: entry.provider || DEFAULT_PROVIDER,
    projectId: entry.projectId || 'default',
    status: entry.status || 'queued',
    createdAt: entry.createdAt || Date.now(),
    updatedAt: entry.updatedAt || Date.now(),
    finishedAt: entry.finishedAt || null,
    model: entry.model || null,
    modelKey: entry.modelKey || null,
    estimate: entry.estimate || null,
    cost: entry.cost ?? null,
    draft: Boolean(entry.draft),
    draftFrom: entry.draftFrom || null,
    prompt: entry.prompt || '',
    resolution: entry.resolution || null,
    ratio: entry.ratio || null,
    duration: entry.duration ?? null,
    file: entry.file || null,
    path: entry.path || null,
    remoteUrl: entry.remoteUrl || null,
    error: entry.error || null,
    tokens: entry.tokens ?? null,
    klingVideoId: entry.klingVideoId || null,
    klingMeta: entry.klingMeta || null,
    lastFrameFile: entry.lastFrameFile || null,
  };
}

function ledgerUpsert(entry) {
  if (!entry || !entry.id) return;
  taskLedger.set(String(entry.id), ledgerRecordOf(entry));
  persistTaskLedger();
}

/** 账本记录 → 前端「最近任务」列表项（对齐火山方舟 listTasks 字段形状） */
function ledgerRecordToTaskItem(rec) {
  return {
    id: rec.id,
    provider: rec.provider || DEFAULT_PROVIDER,
    model: rec.model || null,
    status: rec.status || 'queued',
    created_at: Math.floor((rec.createdAt || 0) / 1000),
    updated_at: Math.floor((rec.updatedAt || rec.createdAt || 0) / 1000),
    resolution: rec.resolution || null,
    ratio: rec.ratio || null,
    duration: rec.duration ?? null,
    draft: Boolean(rec.draft),
    error: rec.error || null,
    klingVideoId: rec.klingVideoId || null,
    content: rec.remoteUrl ? { video_url: rec.remoteUrl } : undefined,
    source: 'ledger',
  };
}

function persistCompletedVideo({
  taskId,
  relPath,
  model,
  resolution,
  ratio,
  duration,
  fps,
  draft,
  prompt,
  tokens,
  cost,
  projectId = 'default',
  lastFrameRelPath = null,
  createdAt = null,
  source = 'web',
  klingVideoId = null,
}) {
  const archived = recordLocalVideo(OUTPUT_DIR, {
    taskId,
    klingVideoId,
    relPath,
    model,
    resolution,
    ratio,
    duration,
    fps,
    draft,
    prompt,
    tokens,
    cost,
    projectId,
    lastFrameRelPath,
    createdAt,
    source,
  });
  try {
    upsertVideoAssetByTaskId(PROJECT_DIR, projectId || 'default', {
      type: 'video',
      name: archived.name,
      url: archived.url,
      provider: DEFAULT_PROVIDER,
      model: model || null,
      prompt: prompt || '',
      params: {
        resolution: resolution || undefined,
        ratio: ratio || undefined,
        duration: duration ?? undefined,
        draft: Boolean(draft),
      },
      cost: cost ?? null,
      source: { kind: source === 'cloud-sync' ? 'cloud-sync' : 'generation', taskId: taskId || undefined },
    });
  } catch {
    /* 资产库写入异常不影响本地视频永久归档 */
  }
  return archived;
}

/**
 * 后台轻量补全历史本地视频的分辨率/画幅/时长（结果写入 output/.ark-videos.json，单文件只探测一次）。
 */
function scheduleProbeMissingVideos(items) {
  const todo = (items || []).filter((it) =>
    it &&
    it.relPath &&
    (!it.resolution || !it.duration || !it.ratio) &&
    it.probedMtimeMs !== it.mtimeMs &&
    !probingFiles.has(it.relPath)
  );
  if (!todo.length) return;
  let cursor = 0;
  const worker = async () => {
    while (cursor < todo.length) {
      const it = todo[cursor++];
      if (probingFiles.has(it.relPath)) continue;
      probingFiles.add(it.relPath);
      try {
        const abs = path.join(OUTPUT_DIR, it.relPath);
        if (!fs.existsSync(abs)) continue;
        const r = await probeVideo(abs, { taskType: 'auto' });
        if (r && r.ok) {
          recordLocalVideo(OUTPUT_DIR, {
            relPath: it.relPath,
            width: r.width,
            height: r.height,
            fps: r.fps ? Math.round(r.fps) : undefined,
            resolution: it.resolution || inferResolutionLabel(r.width, r.height),
            ratio: it.ratio || inferRatioLabel(r.width, r.height),
            duration: it.duration ?? Math.round(r.duration),
            probedMtimeMs: it.mtimeMs,
          });
        } else if (r && !r.skipped) {
          // 探测明确失败时记录 mtimeMs，避免每次请求重复探测坏文件
          recordLocalVideo(OUTPUT_DIR, { relPath: it.relPath, probedMtimeMs: it.mtimeMs });
        }
      } catch {
        /* ffprobe 不可用或单文件失败时静默跳过 */
      } finally {
        probingFiles.delete(it.relPath);
      }
    }
  };
  const concurrency = Math.min(2, todo.length);
  for (let i = 0; i < concurrency; i++) worker();
}

/**
 * 自动把云端 24 小时内尚未过期的成功成片静默下载到本地永久保存（只做 GET + 下载，绝不 POST）。
 */
async function syncCloudVideosToLocal({ apiKey, items = null, projectId = 'default' } = {}) {
  let key = apiKey;
  if (!key) {
    try { key = resolveApiKey().key; } catch { return { ok: false, skipped: true, newlyArchived: 0, skippedExpired: 0, errors: [] }; }
  }
  let cloudItems = items;
  if (!Array.isArray(cloudItems)) {
    const data = await listTasks({ apiKey: key, status: 'succeeded', pageSize: 50 });
    cloudItems = data.items || [];
  }
  const existingLocal = scanLocalVideos(OUTPUT_DIR, PROJECT_DIR);
  const localTaskIds = new Set(existingLocal.map((x) => x.taskId).filter(Boolean));
  const candidates = [];
  let skippedExpired = 0;
  for (const it of cloudItems) {
    if (!it || it.status !== 'succeeded' || !it.id) continue;
    if (localTaskIds.has(it.id) || archivingTasks.has(it.id)) continue;
    if (isCloudUrlExpired(it)) {
      skippedExpired++;
      continue;
    }
    candidates.push(it);
  }

  let newlyArchived = 0;
  const errors = [];
  let cursor = 0;
  const runWorker = async () => {
    while (cursor < candidates.length) {
      const it = candidates[cursor++];
      if (archivingTasks.has(it.id)) continue;
      archivingTasks.add(it.id);
      try {
        // 再次检查磁盘，避免竞态重复下载
        if (findLocalVideoByTaskId(OUTPUT_DIR, PROJECT_DIR, it.id)) continue;
        const videoUrl = it.content?.video_url;
        if (!videoUrl) continue;
        const ext = videoExtOf(videoUrl, it.output_format);
        const shortModel = slugify(String(it.model || 'seedance').replace(/^doubao-/, '').replace(/-\d{6}$/, ''), 24);
        const createdDate = it.created_at ? new Date(Number(it.created_at) * 1000) : new Date();
        const tag = [shortModel, it.resolution || '', it.duration ? `${it.duration}s` : ''].filter(Boolean).join('-');
        const filename = `${tag || 'video'}-${stamp(createdDate)}-${it.id}${ext}`;
        await download(videoUrl, OUTPUT_DIR, filename);
        let lastFrameRelPath = null;
        if (it.content?.last_frame_url) {
          try {
            const lfExt = lastFrameExtOf(it.content.last_frame_url);
            const lfName = filename.replace(/\.(mp4|mov)$/i, `-lastframe${lfExt}`);
            await download(it.content.last_frame_url, OUTPUT_DIR, lfName);
            lastFrameRelPath = lfName;
          } catch {}
        }
        persistCompletedVideo({
          taskId: it.id,
          relPath: filename,
          model: it.model || null,
          resolution: it.resolution || null,
          ratio: it.ratio || null,
          duration: it.duration ?? null,
          fps: it.framespersecond ?? null,
          draft: Boolean(it.draft),
          prompt: '',
          tokens: it.usage?.completion_tokens ?? it.usage?.total_tokens ?? null,
          projectId,
          lastFrameRelPath,
          createdAt: createdDate.toISOString(),
          source: 'cloud-sync',
        });
        newlyArchived++;
      } catch (err) {
        errors.push({ id: it.id, error: err.message });
      } finally {
        archivingTasks.delete(it.id);
      }
    }
  };

  if (candidates.length) {
    const concurrency = Math.min(2, candidates.length);
    await Promise.all(Array.from({ length: concurrency }, () => runWorker()));
  }

  lastCloudSyncAt = new Date().toISOString();
  lastCloudSyncSummary = { newlyArchived, skippedExpired, errors: errors.length };
  return { ok: true, newlyArchived, skippedExpired, errors };
}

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
  return Object.entries(MODELS).map(([key, m]) => {
    const pKey = m.provider || DEFAULT_PROVIDER;
    const p = PROVIDERS[pKey];
    return {
      provider: pKey,
      providerLabel: p ? p.label : pKey,
      key,
      label: m.label,
      id: m.id,
      resolutions: m.resolutions,
      ratios: m.ratios,
      duration: m.duration,
      audio: m.audio,
      draft: m.draft,
      limits: m.limits || null,
      capabilities: m.capabilities || null,
      pricePerSecond: m.pricePerSecond,
      note: m.note || null,
    };
  });
}

function imageModelList() {
  return Object.entries(IMAGE_MODELS).map(([key, m]) => ({
    provider: m.provider || DEFAULT_PROVIDER,
    key,
    label: m.label,
    id: m.id,
    apiPath: m.apiPath || null,
    sizes: m.sizes,
    ratios: m.ratios || null,
    formats: m.formats,
    group: m.group,
    series: Boolean(m.series),
    maxImages: m.maxImages,
    maxRefs: m.maxRefs,
    requiresRefs: Boolean(m.requiresRefs),
    async: Boolean(m.async),
    pricePerImage: m.pricePerImage,
    priceBySize: m.priceBySize || null,
    pricePerRef: m.pricePerRef || 0,
    priceTiers: m.priceTiers || null,
    sizeHint: m.sizeHint || null,
    note: m.note || null,
    tokenPlanUnavailable: Boolean(m.tokenPlanUnavailable),
    verified: m.verified !== false,
    verifiedNote: m.verifiedNote || null,
    deprecated: Boolean(m.deprecated),
    deprecatedNote: m.deprecatedNote || null,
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
      ledgerUpsert(entry);
      return;
    }
    remoteSucceeded = true;
    const url = task.content?.video_url;
    if (!url) throw new Error('任务成功但没有 video_url');
    const ext = videoExtOf(url, opts.outputFormat);
    const filename = `${slugify(opts.prompt || 'video')}-${stamp()}${ext}`;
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
        const lfExt = lastFrameExtOf(task.content.last_frame_url);
        const lfName = filename.replace(/\.(mp4|mov)$/i, `-lastframe${lfExt}`);
        await download(task.content.last_frame_url, OUTPUT_DIR, lfName);
        entry.lastFrameFile = lfName;
      } catch {
        // 尾帧下载失败不影响主产物
      }
    }
    persistCompletedVideo({
      taskId: id,
      relPath: filename,
      model: opts.model || task.model || entry.model,
      resolution: task.resolution || opts.resolution,
      ratio: task.ratio || opts.ratio,
      duration: task.duration ?? opts.duration,
      fps: task.framespersecond ?? null,
      draft: Boolean(task.draft),
      prompt: opts.prompt || entry.prompt || '',
      tokens: entry.tokens,
      cost: entry.cost ?? null,
      projectId: entry.projectId || 'default',
      lastFrameRelPath: entry.lastFrameFile || null,
      createdAt: entry.createdAt ? new Date(entry.createdAt).toISOString() : new Date().toISOString(),
      source: 'web',
    });
    ledgerUpsert(entry);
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
    ledgerUpsert(entry);
  }
}

/**
 * 页面自动保存里会留下 task id。服务端若刚好重启，内存任务表已空，
 * 这里先查本地永久归档库（避免重复下载，也让超过 24h 的已归档视频永久可播），
 * 本地没有时再用官方 GET 恢复状态；绝不重新 POST，避免重复计费。
 */
async function recoverTaskFromRemote({ id, apiKey }) {
  const existing = findLocalVideoByTaskId(OUTPUT_DIR, PROJECT_DIR, id);
  if (existing) {
    const entry = {
      id,
      status: 'succeeded',
      createdAt: Date.parse(existing.createdAt || '') || existing.mtimeMs || Date.now(),
      updatedAt: existing.mtimeMs || Date.now(),
      finishedAt: existing.mtimeMs || Date.now(),
      model: existing.model || null,
      estimate: null,
      draft: Boolean(existing.draft),
      draftFrom: null,
      prompt: existing.prompt || '',
      file: existing.relPath,
      path: existing.absPath,
      url: existing.url,
      resolution: existing.resolution,
      ratio: existing.ratio,
      duration: existing.duration,
      framespersecond: existing.fps,
      tokens: existing.tokens,
      lastFrameFile: existing.lastFrameRelPath || null,
      recovered: true,
      archivedLocally: true,
    };
    tasks.set(id, entry);
    return entry;
  }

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
  if (isCloudUrlExpired(task)) {
    entry.status = 'succeeded';
    entry.remoteUrl = remoteUrl;
    entry.expired = true;
    entry.resolution = task.resolution;
    entry.ratio = task.ratio;
    entry.duration = task.duration;
    entry.framespersecond = task.framespersecond;
    entry.tokens = task.usage?.completion_tokens ?? task.usage?.total_tokens ?? null;
    entry.finishedAt = Date.now();
    return entry;
  }
  const ext = videoExtOf(remoteUrl, task.output_format);
  const shortModel = slugify(String(task.model || 'seedance').replace(/^doubao-/, '').replace(/-\d{6}$/, ''), 24);
  const createdDate = task.created_at ? new Date(Number(task.created_at) * 1000) : new Date();
  const filename = `${shortModel}-${task.resolution || 'video'}-${task.duration ? `${task.duration}s-` : ''}${stamp(createdDate)}-${id}${ext}`;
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
  entry.tokens = task.usage?.completion_tokens ?? task.usage?.total_tokens ?? null;
  if (task.content?.last_frame_url) {
    try {
      const lfExt = lastFrameExtOf(task.content.last_frame_url);
      const lfName = filename.replace(/\.(mp4|mov)$/i, `-lastframe${lfExt}`);
      await download(task.content.last_frame_url, OUTPUT_DIR, lfName);
      entry.lastFrameFile = lfName;
    } catch {
      /* 尾帧恢复失败不影响主产物 */
    }
  }
  persistCompletedVideo({
    taskId: id,
    relPath: filename,
    model: task.model || null,
    resolution: task.resolution || null,
    ratio: task.ratio || null,
    duration: task.duration ?? null,
    fps: task.framespersecond ?? null,
    draft: Boolean(task.draft),
    prompt: '',
    tokens: entry.tokens,
    projectId: 'default',
    lastFrameRelPath: entry.lastFrameFile || null,
    createdAt: createdDate.toISOString(),
    source: 'recover',
  });
  return entry;
}

function runExternalTaskInBackground({ id, providerKey, meta, credentials, opts }) {
  const entry = tasks.get(id);
  (async () => {
    try {
      const task = await waitProviderVideoTask(providerKey, {
        id,
        meta,
        credentials,
        onTick: (t) => {
          entry.status = t.status || 'running';
          entry.updatedAt = Date.now();
          const rec = taskLedger.get(String(id));
          if (rec) rec.status = entry.status;
        },
      });
      entry.status = task.status;
      entry.updatedAt = Date.now();
      if (task.status !== 'succeeded' || !task.videoUrl) {
        entry.status = 'failed';
        entry.error = task.error || task.status || '任务失败';
        entry.finishedAt = Date.now();
        ledgerUpsert(entry);
        return;
      }
      const filename = `${slugify(opts.model.key || providerKey, 24)}-${opts.resolution || '720p'}-${opts.duration || 5}s-${stamp()}.mp4`;
      const saved = await downloadProviderVideo(task.videoUrl, OUTPUT_DIR, filename, task.downloadHeaders || {});
      entry.file = filename;
      entry.path = saved;
      entry.remoteUrl = task.videoUrl;
      if (task.klingVideoId) entry.klingVideoId = task.klingVideoId;
      entry.resolution = opts.resolution;
      entry.ratio = opts.ratio;
      entry.duration = opts.duration;
      entry.finishedAt = Date.now();
      persistCompletedVideo({
        taskId: id,
        klingVideoId: task.klingVideoId || null,
        relPath: filename,
        model: opts.modelId,
        resolution: opts.resolution || null,
        ratio: opts.ratio || null,
        duration: opts.duration ?? null,
        draft: Boolean(opts.draft),
        prompt: opts.prompt || '',
        projectId: entry.projectId || 'default',
        createdAt: new Date(entry.createdAt || Date.now()).toISOString(),
        source: `web:${providerKey}`,
      });
      ledgerUpsert(entry);
    } catch (err) {
      entry.status = 'failed';
      entry.error = err.message || String(err);
      entry.finishedAt = Date.now();
      ledgerUpsert(entry);
    }
  })();
}

/**
 * 服务启动时读账本：所有任务记录立即恢复到内存（/api/tasks 可见），
 * 未终态的任务继续只读轮询并在完成后自动落盘（绝不重新 POST，不会重复计费）。
 */
function resumeTaskLedgerOnStart() {
  if (ledgerRecoveryStarted) return;
  ledgerRecoveryStarted = true;
  readTaskLedgerFile();
  for (const rec of taskLedger.values()) {
    if (!rec?.id || tasks.has(rec.id)) continue;
    const entry = { ...rec };
    tasks.set(rec.id, entry);
    if (['succeeded', 'failed', 'cancelled', 'expired'].includes(entry.status)) continue;
    if (rec.provider === 'kling') {
      let credentials;
      try {
        credentials = resolveProviderCredentials('kling').values;
      } catch {
        continue; // 未配置可灵 Key 时保留账本记录即可
      }
      runExternalTaskInBackground({
        id: rec.id,
        providerKey: 'kling',
        meta: rec.klingMeta || { kind: 'kling-v2-task' },
        credentials,
        opts: {
          model: { key: rec.modelKey || rec.model || 'kling' },
          modelId: rec.model || undefined,
          resolution: rec.resolution || undefined,
          ratio: rec.ratio || undefined,
          duration: rec.duration ?? undefined,
          draft: Boolean(rec.draft),
          prompt: rec.prompt || '',
        },
      });
    } else if ((rec.provider || DEFAULT_PROVIDER) === DEFAULT_PROVIDER) {
      let apiKey;
      try {
        apiKey = resolveApiKey().key;
      } catch {
        continue;
      }
      runTaskInBackground({ id: rec.id, apiKey, opts: { prompt: rec.prompt || 'resume', model: rec.model || DEFAULT_MODEL }, payload: null });
    }
  }
}

async function handleCreate(body) {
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
      image: firstFrame || undefined,
      'last-frame': lastFrame || undefined,
      ref: refImages,
      video: Array.isArray(body.refVideos) ? body.refVideos : [],
      audio: Array.isArray(body.refAudios) ? body.refAudios : [],
      'task-type': body.taskType || 'auto',
      klingTaskType: body.klingTaskType || undefined,
      minimaxRegenFrom: body.minimaxRegenFrom || undefined,
      seed: body.seed === '' || body.seed === undefined ? undefined : body.seed,
      draft: Boolean(body.draft) && !body.draftFrom,
      'draft-from': body.draftFrom || undefined,
      'camera-fixed': Boolean(body.cameraFixed),
      'return-last-frame': Boolean(body.returnLastFrame),
      'output-format': body.outputFormat || undefined,
      'callback-url': body.callbackUrl || undefined,
      'safety-id': body.safetyIdentifier || undefined,
      expires: body.executionExpiresAfter || undefined,
      priority: body.priority === '' || body.priority === undefined ? undefined : body.priority,
    });
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message } };
  }

  let provider;
  try {
    // 若模型已绑定非默认厂商（如 google / dashscope / kling / minimax / runway），自动对齐
    const targetProvider = opts.model?.provider || body.provider || DEFAULT_PROVIDER;
    provider = resolveProvider(targetProvider, 'video');
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message, code: err.code } };
  }

  // 非火山方舟厂商：走统一多厂商适配器
  if (provider.key !== 'volcengine') {
    opts.generateAudio = body.generateAudio !== false;
    opts.watermark = Boolean(body.watermark);
    if (typeof body.negativePrompt === 'string' && body.negativePrompt.trim()) {
      opts.negativePrompt = body.negativePrompt.trim();
    }
    if (body.promptExtend !== undefined) opts.promptExtend = Boolean(body.promptExtend);
    if (body.shotType) opts.shotType = String(body.shotType).trim();
    if (body.cfgScale !== undefined && body.cfgScale !== '') {
      const n = Number(body.cfgScale);
      if (Number.isFinite(n)) opts.cfgScale = Math.max(0, Math.min(1, n));
    }
    if (body.klingMode) opts.klingMode = String(body.klingMode).trim();
    // 可灵专属能力参数（严格按 provider 与 model.capabilities 隔离，非可灵模型自动忽略）
    if (provider.key === 'kling') {
      const cap = opts.model?.capabilities || {};
      const kTask = String(body.klingTaskType || 'generate').trim().toLowerCase();
      if (kTask === 'extend' && cap.klingExtend) {
        opts.klingTaskType = 'extend';
        if (body.klingVideoId) opts.klingVideoId = String(body.klingVideoId).trim();
      } else if (kTask === 'lip-sync' && cap.klingLipSync) {
        opts.klingTaskType = 'lip-sync';
        if (body.klingVideoId) opts.klingVideoId = String(body.klingVideoId).trim();
        if (body.klingVideoUrl) opts.klingVideoUrl = String(body.klingVideoUrl).trim();
        if (body.klingLipSyncMode) opts.klingLipSyncMode = String(body.klingLipSyncMode).trim();
        if (body.klingLipSyncAudio) opts.klingLipSyncAudio = localizeRef(body.klingLipSyncAudio);
        if (body.klingLipSyncText) opts.klingLipSyncText = String(body.klingLipSyncText).trim();
        if (body.klingLipSyncVoiceId) opts.klingLipSyncVoiceId = String(body.klingLipSyncVoiceId).trim();
        if (body.klingLipSyncVoiceLang) opts.klingLipSyncVoiceLang = String(body.klingLipSyncVoiceLang).trim();
        if (body.klingLipSyncVoiceSpeed !== undefined && body.klingLipSyncVoiceSpeed !== '') {
          opts.klingLipSyncVoiceSpeed = Number(body.klingLipSyncVoiceSpeed);
        }
      } else {
        opts.klingTaskType = 'generate';
      }
      if (cap.klingCameraControl && body.klingCameraControl && typeof body.klingCameraControl === 'object') {
        opts.klingCameraControl = body.klingCameraControl;
      }
      if (cap.klingOmniVideo) {
        if (body.klingVideoReferType) opts.klingVideoReferType = String(body.klingVideoReferType).trim();
        if (body.klingKeepOriginalSound !== undefined) opts.klingKeepOriginalSound = Boolean(body.klingKeepOriginalSound);
      }
      if (cap.klingPrecisionMode && body.klingPrecisionMode !== undefined) {
        opts.klingPrecisionMode = Boolean(body.klingPrecisionMode);
      }
    }
    if (body.promptOptimizer !== undefined) opts.promptOptimizer = Boolean(body.promptOptimizer);
    if (body.fastPretreatment !== undefined) opts.fastPretreatment = Boolean(body.fastPretreatment);
    if (provider.key === 'minimax' && opts.model?.capabilities?.minimaxExpansionMode && body.minimaxExpansionMode) {
      opts.minimaxExpansionMode = String(body.minimaxExpansionMode).trim();
    }
    if (provider.key === 'minimax' && opts.model?.capabilities?.minimaxRegen2k && body.minimaxRegenFrom) {
      opts.minimaxRegenFrom = String(body.minimaxRegenFrom).trim();
      opts.resolution = '2k';
    }
    let credentials;
    try {
      credentials = resolveProviderCredentials(provider.key).values;
    } catch (err) {
      return { code: 400, body: { ok: false, error: err.message, code: err.code } };
    }
    let created;
    try {
      created = await createProviderVideoTask(provider.key, { opts, credentials });
    } catch (err) {
      return { code: 502, body: { ok: false, error: err.message } };
    }
    const id = created.id;
    const estCost = estimateCost(opts.model, opts.resolution, opts.duration);
    const estimate = estCost !== null
      ? `${provider.label} · ${opts.resolution || ''} ${opts.duration || ''}s · 约 ¥${estCost.toFixed(2)}（参考刊例价）`
      : `${provider.label} · ${opts.resolution || ''} ${opts.duration || ''}s（以官网计费为准）`;
    const entry = {
      id,
      provider: provider.key,
      projectId: body.projectId || 'default',
      status: 'queued',
      createdAt: Date.now(),
      model: opts.modelId,
      modelKey: opts.model?.key || null,
      estimate,
      cost: estCost,
      draft: Boolean(opts.draft),
      draftFrom: opts.draftFrom || null,
      prompt: opts.prompt || '',
      resolution: opts.resolution || null,
      ratio: opts.ratio || null,
      duration: opts.duration ?? null,
      klingMeta: created.meta || null,
    };
    tasks.set(id, entry);
    ledgerUpsert(entry);
    runExternalTaskInBackground({ id, providerKey: provider.key, meta: created.meta, credentials, opts });
    return { code: 200, body: { ok: true, id, provider: provider.key, estimate } };
  }
  // 官方硬规：基于 Draft 升清正式片（draftFrom）时，generate_audio 等自动复用参数禁止传入，传了必报错
  if (!opts.draftFrom) {
    opts.generateAudio = body.generateAudio !== false;
    opts.watermark = Boolean(body.watermark);
  } else if (body.watermark !== undefined) {
    opts.watermark = Boolean(body.watermark);
  }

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

  const hasKnownDuration = Number.isFinite(Number(opts.duration)) && Number(opts.duration) > 0;
  const cost = hasKnownDuration ? estimateCost(opts.model, opts.resolution, Number(opts.duration)) : null;
  const estimate = cost !== null
    ? `${opts.resolution} ${opts.duration}s ≈ ${cost} 元`
    : (opts.draftFrom ? `${opts.resolution} 正式片（按样片时长计费）` : null);
  const volcEntry = {
    id,
    provider: provider.key,
    projectId: body.projectId || 'default',
    status: 'queued',
    createdAt: Date.now(),
    model: opts.modelId,
    modelKey: opts.model?.key || null,
    estimate,
    cost,
    draft: Boolean(opts.draft),
    draftFrom: opts.draftFrom || null,
    prompt: opts.prompt || '',
    resolution: opts.resolution || null,
    ratio: opts.ratio || null,
    duration: opts.duration ?? null,
  };
  tasks.set(id, volcEntry);
  ledgerUpsert(volcEntry);
  runTaskInBackground({ id, apiKey, opts, payload });

  return { code: 200, body: { ok: true, id, provider: provider.key, estimate } };
}

/** 按模型所属厂商解析凭证：火山沿用方舟 apiKey 校验，其余厂商走多厂商配置文件 */
function resolveImageCredentials(providerKey) {
  if (!providerKey || providerKey === DEFAULT_PROVIDER) return { apiKey: resolveApiKey().key };
  return resolveProviderCredentials(providerKey).values;
}

/** 生图：等结果返回（同步厂商 10–40s；可灵/Runway 异步任务会轮询到出图），不写任务表。 */
async function handleImage(body) {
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

  const providerKey = opts.provider || opts.model.provider || DEFAULT_PROVIDER;
  let provider;
  try {
    provider = resolveProvider(providerKey, 'image');
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message, code: err.code } };
  }

  let credentials;
  try {
    credentials = resolveImageCredentials(providerKey);
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message, code: err.code } };
  }

  try {
    const result = await runImageBatch({
      credentials,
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

/** 多模型对比：{ prompt, models: ['seedream-4.0', 'minimax-h3-image', ...], size, ratio, refImages }；支持跨厂商，逐模型各用各的凭证 */
async function handleImageCompare(body) {
  const keys = (Array.isArray(body.models) ? body.models : []).filter(Boolean).slice(0, 4);
  if (keys.length < 2) return { code: 400, body: { ok: false, error: '对比至少需要 2 个模型' } };

  let opts;
  try {
    opts = normalizeImageOptions(
      {
        model: keys[0],
        prompt: body.prompt || '',
        size: body.size,
        ratio: body.ratio,
        n: 1,
        ref: (Array.isArray(body.refImages) ? body.refImages : body.refImages ? [body.refImages] : []).map(localizeRef),
        watermark: body.watermark,
      },
      { loose: true },
    );
  } catch (err) {
    return { code: 400, body: { ok: false, error: err.message } };
  }

  const providerOf = (k) => {
    try {
      return resolveImageModel(k).provider || DEFAULT_PROVIDER;
    } catch {
      return DEFAULT_PROVIDER;
    }
  };
  const credentialsFor = (providerKey) => resolveImageCredentials(providerKey);
  const distinct = [...new Set(keys.map(providerOf))];
  const providerKey = distinct.length === 1 ? distinct[0] : 'mixed';

  try {
    const result = await runImageCompare({
      credentialsFor,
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
        provider: providerKey,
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
          providers: providerStatuses(cfg),
          httpProxy: cfg.httpProxy || '',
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

      // 热重启：POST 一下即可让控制台换上新代码（改完 src 不用再点图标重开）。
      // 顺序：先回 200 → 派一个脱离自身的中继（bin/relaunch.mjs）等端口释放后拉起新实例 → 本进程退出。
      // 热重启：POST 一下即可让控制台换上新代码。
      // 回 200 → 关旧监听 → detached 直接派生新 node → 旧进程当看门狗，轮询新进程 pid 在端口应答
      // （最多 15s，失败重试一次），确认成功才退出。全程写 .relaunch.log，杜绝「旧的已死、新的没起」。
      if (req.method === 'POST' && p === '/api/server/restart') {
        const oldPid = process.pid;
        sendJson(res, 200, { ok: true, pid: oldPid, restarting: true });
        setTimeout(async () => {
          const appRoot = path.join(HERE, '..');
          const binEntry = path.join(appRoot, 'bin', 'ark.js');
          const passArgs = process.argv.slice(2).filter((a) => a !== '--open');
          const addr = server.address();
          const port = addr && addr.port;
          const logFile = path.join(process.cwd(), '.relaunch.log');
          const log = (m) => {
            try {
              fs.appendFileSync(logFile, `${new Date().toISOString()} [${oldPid}] ${m}\n`);
            } catch {}
          };
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          log(`restart requested oldPid=${oldPid} port=${port} args=${JSON.stringify(passArgs)}`);
          try {
            server.closeAllConnections?.();
          } catch {}
          try {
            server.close();
          } catch {}
          await sleep(150);
          for (let attempt = 1; attempt <= 2; attempt++) {
            let childPid = 0;
            try {
              const child = spawn(process.execPath, [binEntry, ...passArgs], {
                cwd: process.cwd(),
                detached: true,
                stdio: 'ignore',
                windowsHide: true,
                env: process.env,
              });
              child.on('error', (e) => log(`attempt${attempt} spawn error: ${e && (e.stack || e.message)}`));
              child.on('exit', (code, sig) => log(`attempt${attempt} child ${child.pid} exit code=${code} sig=${sig}`));
              child.unref();
              childPid = child.pid || 0;
              log(`attempt${attempt} spawned child pid=${childPid}`);
            } catch (e) {
              log(`attempt${attempt} spawn threw: ${e && (e.stack || e.message)}`);
            }
            if (!childPid) {
              await sleep(500);
              continue;
            }
            for (let i = 0; i < 50; i++) {
              await sleep(300);
              try {
                const r = await fetch(`http://127.0.0.1:${port}/api/state`, { signal: AbortSignal.timeout(800) });
                const j = await r.json();
                if (j && j.pid === childPid) {
                  log(`child pid=${childPid} healthy on :${port}; old exits`);
                  process.exit(0);
                }
              } catch {}
            }
            log(`attempt${attempt} child pid=${childPid} not healthy after 15s`);
          }
          log('restart FAILED: old process exits with 1');
          process.exit(1);
        }, 300);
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

        // 多厂商 API 密钥与代理配置
        const extraSecretFields = [
          'dashscopeApiKey',
          'klingApiKey',
          'klingAccessKey',
          'klingSecretKey',
          'minimaxApiKey',
          'runwayApiKey',
          'zhipuApiKey',
          'hunyuanApiKey',
          'viduApiKey',
          'siliconflowApiKey',
          'xaiApiKey',
          'bflApiKey',
        ];
        for (const f of extraSecretFields) {
          if (typeof body[f] === 'string' && body[f].trim()) {
            cfg[f] = body[f].trim();
            saved[f] = maskSecret(cfg[f]);
          }
        }
        for (const f of ['dashscopeWorkspaceId', 'dashscopeRegion']) {
          if (typeof body[f] === 'string' && body[f].trim()) {
            cfg[f] = body[f].trim();
            saved[f] = cfg[f];
          }
        }
        if (body.httpProxy !== undefined) {
          cfg.httpProxy = String(body.httpProxy || '').trim();
          saved.httpProxy = cfg.httpProxy || '已清空';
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

      if (req.method === 'POST' && p === '/api/minimax/context-ir') {
        const body = await readBody(req);
        let credentials;
        try {
          credentials = resolveProviderCredentials('minimax').values;
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message, code: err.code });
        }
        try {
          const out = await runMinimaxH3ContextIr({
            opts: {
              prompt: body.prompt || '',
              firstFrame: localizeRef(body.firstFrame),
              lastFrame: localizeRef(body.lastFrame),
              refImages: (Array.isArray(body.refImages) ? body.refImages : []).map(localizeRef),
              refVideos: Array.isArray(body.refVideos) ? body.refVideos : [],
              refAudios: Array.isArray(body.refAudios) ? body.refAudios : [],
              duration: body.duration,
              ratio: body.ratio,
            },
            credentials,
          });
          return sendJson(res, 200, { ok: true, taskId: out.taskId, prompt: out.prompt });
        } catch (err) {
          return sendJson(res, 502, { ok: false, error: err.message });
        }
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

      if (req.method === 'GET' && p === '/api/videos') {
        const items = scanLocalVideos(OUTPUT_DIR, PROJECT_DIR);
        scheduleProbeMissingVideos(items);
        return sendJson(res, 200, {
          ok: true,
          dir: OUTPUT_DIR,
          items,
          archiving: [...archivingTasks],
          lastSyncAt: lastCloudSyncAt,
          lastSyncSummary: lastCloudSyncSummary,
        });
      }

      if (req.method === 'POST' && p === '/api/videos/sync') {
        const body = await readBody(req, 1 * 1024 * 1024);
        const projectId = body?.projectId || 'default';
        let syncResult = { ok: true, newlyArchived: 0, skippedExpired: 0, errors: [] };
        try {
          syncResult = await syncCloudVideosToLocal({ projectId });
        } catch (err) {
          syncResult = { ok: false, error: err.message, newlyArchived: 0, skippedExpired: 0, errors: [] };
        }
        const items = scanLocalVideos(OUTPUT_DIR, PROJECT_DIR);
        scheduleProbeMissingVideos(items);
        return sendJson(res, 200, {
          ok: true,
          dir: OUTPUT_DIR,
          totalLocal: items.length,
          items,
          archiving: [...archivingTasks],
          sync: syncResult,
          lastSyncAt: lastCloudSyncAt,
        });
      }

      if (req.method === 'GET' && p === '/api/tasks') {
        const wantedStatus = url.searchParams.get('status') || '';
        const pageSize = Number(url.searchParams.get('size')) || 20;
        const warnings = [];
        const merged = new Map();

        // 1) 本地任务账本 + 内存任务：所有厂商（可灵/百炼/海螺/Runway/火山）先全部入列表
        for (const rec of taskLedger.values()) merged.set(String(rec.id), ledgerRecordToTaskItem(rec));
        for (const entry of tasks.values()) merged.set(String(entry.id), ledgerRecordToTaskItem(ledgerRecordOf(entry)));

        // 2) 火山方舟远端列表：Key 无效或网络失败只记 warning，不再让整张列表报错
        try {
          const apiKey = resolveApiKey().key;
          const data = await listTasks({ apiKey, status: wantedStatus || undefined, pageSize });
          const rawItems = data.items || [];
          for (const it of rawItems) {
            const prev = merged.get(String(it.id)) || {};
            merged.set(String(it.id), {
              ...it,
              provider: it.provider || prev.provider || DEFAULT_PROVIDER,
              model: it.model || prev.model || null,
              resolution: it.resolution || prev.resolution || null,
              ratio: it.ratio || prev.ratio || null,
              draft: Boolean(it.draft ?? prev.draft),
              created_at: it.created_at || prev.created_at || 0,
              localUrl: prev.localUrl,
              localFile: prev.localFile,
              localPath: prev.localPath,
            });
          }
          // 顺手异步把 24 小时内尚未落盘的云端成功成片拉到本地永久保存（不阻塞当前响应）
          syncCloudVideosToLocal({ apiKey, items: rawItems }).catch(() => {});
        } catch (err) {
          warnings.push('火山方舟任务列表不可用：' + String(err.message || err).split('\n')[0]);
        }

        // 3) 可灵远端列表（v1 只读列表接口；新版 /tasks 不支持罗列）
        try {
          const klingCreds = resolveProviderCredentials('kling').values;
          const k = await listKlingTasks({ credentials: klingCreds, pageSize, kinds: ['text2video', 'image2video', 'omni-video'] });
          for (const it of k.items) {
            const prev = merged.get(String(it.id)) || {};
            merged.set(String(it.id), {
              ...it,
              model: prev.model || it.model || null,
              resolution: prev.resolution || it.resolution || null,
              ratio: prev.ratio || it.ratio || null,
              draft: prev.draft ?? it.draft ?? false,
              created_at: it.created_at || prev.created_at || 0,
              // 远端已成功但没有本地账本信息时也保留，前端点开可走云端链接
            });
          }
          if (k.errors.length) {
            warnings.push('可灵任务列表部分不可用：' + k.errors.map((e) => `${e.kind}: ${String(e.error).split('\n')[0]}`).join('; '));
          }
        } catch (err) {
          warnings.push('可灵任务列表不可用：' + String(err.message || err).split('\n')[0]);
        }

        const localMap = new Map(
          scanLocalVideos(OUTPUT_DIR, PROJECT_DIR)
            .filter((x) => x.taskId)
            .map((x) => [String(x.taskId), x]),
        );
        const items = [...merged.values()]
          .filter((it) => it && it.id && (!wantedStatus || it.status === wantedStatus))
          .sort((a, b) => (b.created_at || 0) - (a.created_at || 0))
          .slice(0, Math.max(pageSize, 20))
          .map((it) => {
            const loc = localMap.get(String(it.id));
            return loc ? { ...it, localFile: loc.relPath, localUrl: loc.url, localPath: loc.absPath } : it;
          });
        return sendJson(res, 200, { ok: true, items, archiving: [...archivingTasks], warnings });
      }

      if (req.method === 'DELETE' && p.startsWith('/api/task/')) {
        const id = decodeURIComponent(p.slice('/api/task/'.length));
        const ledRec = taskLedger.get(String(id));
        if (ledRec && (ledRec.provider || DEFAULT_PROVIDER) !== DEFAULT_PROVIDER) {
          // 非火山厂商：只移除本地账本记录（不调用远端删除接口）
          taskLedger.delete(String(id));
          tasks.delete(String(id));
          persistTaskLedger();
          return sendJson(res, 200, { ok: true, id, localOnly: true });
        }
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
        if (!entry) entry = taskLedger.get(String(id)) || null;
        if (!entry) {
          const existing = findLocalVideoByTaskId(OUTPUT_DIR, PROJECT_DIR, id);
          if (existing) {
            entry = await recoverTaskFromRemote({ id, apiKey: null });
            return sendJson(res, 200, entry);
          }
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
          const input = body.asset || body;
          const asset = input?.type === 'video' && (input.source?.taskId || input.url) && !input.id
            ? upsertVideoAssetByTaskId(PROJECT_DIR, projectId, input)
            : upsertAsset(PROJECT_DIR, projectId, input);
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
        resumeTaskLedgerOnStart();
        // 启动后扫描本地成片并异步抢救云端 24 小时内未落盘成片；之后每 15 分钟静默巡检一次（仅 GET + 下载，绝不 POST）
        const runBgSync = () => {
          try {
            const local = scanLocalVideos(OUTPUT_DIR, PROJECT_DIR);
            scheduleProbeMissingVideos(local);
          } catch {}
          syncCloudVideosToLocal().catch(() => {});
        };
        setTimeout(runBgSync, 2000).unref();
        setInterval(runBgSync, 15 * 60 * 1000).unref();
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

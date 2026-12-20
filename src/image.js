// 多厂商生图：
//   volcengine 火山方舟 Seedream   POST /images/generations                         同步
//   dashscope  阿里云百炼 Qwen/Wan  POST /api/v1/services/aigc/multimodal-generation 同步
//   minimax    海螺 H3-Image        POST /v1/images/generations | /v1/images/edits   同步
//   kling      快手可灵 Kling Image  POST /image-generation/{model} + GET /tasks      异步
//   runway     Runway Gen-4 Image   POST /v1/text_to_image + GET /v1/tasks/{id}       异步
//   zhipu      智谱 GLM-Image / CogView-4   POST /api/paas/v4/images/generations      同步（纯文生图）
//   hunyuan    腾讯混元 Hy-Image-3.5 / 3.0  POST /v1/wand/hunyuan-image/generation   同步（TokenHub）
//   vidu       生数 Vidu Q2 Image   POST /ent/v2/reference2image + GET /ent/v2/tasks/{id}/creations  异步
//   siliconflow 硅基流动（FLUX/Z-Image/Kolors）POST /v1/images/generations           同步
//   xai        xAI Grok Imagine 2.0 POST /v1/images/generations | /v1/images/edits   同步
//   bfl        Black Forest Labs FLUX  POST /v1/{model} + GET polling_url（x-key）    异步
// 与视频（ark.js）完全独立：不写任务表、不需要公网 URL（参考图走 base64 或多厂商可访问 URL）。
import fs from 'node:fs';
import path from 'node:path';
import { BASE_URL, slugify, stamp, toRef } from './ark.js';
import { estimateImageCost, resolveImageModel } from './models.js';
import { resolveProviderCredentials } from './config.js';
import { resolveDashscopeBaseUrl, resolveKlingBaseUrl, signKlingJwt } from './adapters.js';
import { computeSize } from './image-size.js';

export { computeSize } from './image-size.js';

const MINIMAX_BASE = 'https://api.minimax.cn';
const RUNWAY_BASE = 'https://api.dev.runwayml.com';
const ZHIPU_BASE = 'https://open.bigmodel.cn/api/paas/v4';
const HUNYUAN_BASE = 'https://tokenhub.tencentmaas.com';
const VIDU_BASE = 'https://api.vidu.cn';
const SILICONFLOW_BASE = 'https://api.siliconflow.cn';
const XAI_BASE = 'https://api.x.ai';
const BFL_BASE = 'https://api.bfl.ai';
const RUNWAY_RATIO = {
  '1:1': '1024:1024',
  '16:9': '1920:1080',
  '9:16': '1080:1920',
  '4:3': '1440:1080',
  '3:4': '1080:1440',
  '21:9': '2112:912',
};
const PROVIDER_LABEL = {
  volcengine: '火山方舟',
  dashscope: '阿里云百炼',
  minimax: '海螺 MiniMax',
  kling: '快手可灵',
  runway: 'Runway',
  zhipu: '智谱 BigModel',
  hunyuan: '腾讯混元',
  vidu: '生数 Vidu',
  siliconflow: '硅基流动',
  xai: 'xAI Grok',
  bfl: 'Black Forest Labs',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 硅基流动运行时发现的白名单缓存：modelId → ['1024x1024', ...]（从 400 报错回传里解析） */
const sfSizeCache = new Map();

/** 从硅基流动的 400 报错文本里提取官方允许的 image_size 列表 */
function parseSiliconFlowSizes(message) {
  const m = /Supported image_size values:\s*([0-9xX,\s]+)/i.exec(String(message || ''));
  if (!m) return [];
  return m[1]
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^\d+x\d+$/.test(s));
}

/** 在允许的尺寸白名单里挑最接近目标宽高比的一个（比例差最小，差相同取面积大的）。 */
function pickWhitelistSize(allowed, desired) {
  const list = (Array.isArray(allowed) ? allowed : [])
    .map((s) => String(s).trim().toLowerCase())
    .filter((s) => /^\d+x\d+$/.test(s));
  if (!list.length) return null;
  const want = String(desired || '').trim().toLowerCase();
  if (list.includes(want)) return want;
  const m = /^(\d+)\s*x\s*(\d+)$/.exec(want);
  const aspect = m ? Number(m[1]) / Number(m[2]) : 1;
  let best = null;
  let bestDiff = Infinity;
  let bestArea = 0;
  for (const s of list) {
    const [w, h] = s.split('x').map(Number);
    const diff = Math.abs(Math.log(w / h / aspect));
    const area = w * h;
    if (diff < bestDiff - 1e-6 || (Math.abs(diff - bestDiff) <= 1e-6 && area > bestArea)) {
      best = s;
      bestDiff = diff;
      bestArea = area;
    }
  }
  return best;
}

/** 把 宽x高 夹到 [minSide, maxSide] 并按 step 对齐（部分厂商要求 16/32 倍数或有面积上限）。 */
function snapSize(px, { min = 256, max = 2048, step = 16, maxPixels = 0 } = {}) {
  const m = /^(\d+)\s*x\s*(\d+)$/i.exec(String(px).trim());
  if (!m) return String(px);
  const clamp = (v) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  let w = clamp(Number(m[1]));
  let h = clamp(Number(m[2]));
  if (maxPixels && w * h > maxPixels) {
    const k = Math.sqrt(maxPixels / (w * h));
    w = Math.max(min, Math.floor((w * k) / step) * step);
    h = Math.max(min, Math.floor((h * k) / step) * step);
  }
  return `${w}x${h}`;
}

function fail(message, code = 2) {
  const err = new Error(message);
  err.exitCode = code;
  throw err;
}

/** 未指定模型时给的默认按模型的尺寸/比例兜底 */
function defaultSizeOf(model) {
  if (Array.isArray(model?.sizes) && model.sizes.length) {
    if (model.defaultSize && model.sizes.includes(model.defaultSize)) return model.defaultSize;
    return model.sizes.includes('2K') ? '2K' : model.sizes[0];
  }
  return '2K';
}

function defaultRatioOf(model) {
  if (Array.isArray(model?.ratios) && model.ratios.length) {
    return model.ratios.includes('1:1') ? '1:1' : model.ratios[0];
  }
  return '1:1';
}

/** 校验并归一生图参数。CLI 与网页共用这一套，规则只写一遍。loose=true 用于多模型对比（跳过单模型约束，由 runImageCompare 逐模型校验）。 */
export function normalizeImageOptions(input = {}, { loose = false } = {}) {
  const model = resolveImageModel(input.model);
  const provider = model.provider || 'volcengine';
  const prompt = String(input.prompt ?? '').trim();
  const refs = (Array.isArray(input.ref) ? input.ref : input.ref ? [input.ref] : []).map((s) => String(s).trim()).filter(Boolean);
  const count = Number(input.n ?? input.count ?? 1);
  let size = input.size ? String(input.size).trim() : defaultSizeOf(model);
  let ratio = input.ratio ? String(input.ratio).trim() : defaultRatioOf(model);
  const format = input.format ? String(input.format).toLowerCase() : undefined;
  const watermark = Boolean(input.watermark);

  if (model.sizes?.length) {
    const hit = model.sizes.find((s) => s.toUpperCase() === size.toUpperCase());
    if (hit) size = hit;
  }

  if (!prompt && !refs.length) fail('至少要有提示词或一张参考图');
  if (!Number.isInteger(count) || count < 1) fail('张数必须是 ≥1 的整数');
  if (loose) return { model, modelId: model.id, provider, prompt, refs, count, size, ratio, format, watermark };

  if (model.maxImages && count > model.maxImages) fail(`${model.label} 单次最多 ${model.maxImages} 张`);
  if (model.group === false && count > 1) {
    fail(`${model.label} 仅支持单张，请把张数设为 1，或换支持多张的模型`);
  }
  if (model.requiresRefs && !refs.length) {
    fail(`${model.label} 必须提供 ${model.maxRefs === 1 ? '1 张' : `1–${model.maxRefs || 3} 张`}参考图（纯文生图请改用其他模型）`);
  }
  if (model.maxRefs === 0 && refs.length) {
    fail(`${model.label} 仅支持纯文生图，不接受参考图`);
  }
  if (model.maxRefs && refs.length > model.maxRefs) fail(`参考图最多 ${model.maxRefs} 张`);
  if (model.sizes?.length && size !== 'auto' && !/^\d+\s*x\s*\d+$/i.test(size)) {
    if (!model.sizes.includes(size)) fail(`${model.label} 支持尺寸 ${model.sizes.join(' / ')}，或直接写宽x高`);
  }
  if (model.ratios?.length && ratio !== 'auto' && !model.ratios.includes(ratio)) {
    fail(`${model.label} 支持比例 ${model.ratios.join(' / ')}`);
  }
  if (format && model.formats && !model.formats.includes(format)) {
    fail(`${model.label} 只支持输出 ${model.formats.join(' / ')}`);
  }

  return { model, modelId: model.id, provider, prompt, refs, count, size, ratio, format, watermark };
}

/** 火山方舟 Seedream 请求体。参考图有就带上（自动走图生图/编辑），没有就纯文生图。 */
export function buildImagePayload(opts) {
  const size = computeSize(opts.size, opts.ratio);
  const payload = {
    model: opts.modelId,
    prompt: opts.prompt || '以参考图主体为基础，生成一张同风格的图片',
    size,
    response_format: 'url',
    watermark: Boolean(opts.watermark),
  };
  if (opts.refs && opts.refs.length) {
    const refs = opts.refs.map((f) => toRef(f, '参考图'));
    payload.image = refs.length === 1 ? refs[0] : refs;
  }
  if (opts.count > 1) {
    payload.sequential_image_generation = 'auto';
    payload.max_images = opts.count;
  } else if (!opts.model || opts.model.group !== false) {
    // 5.0 pro / flash 不支持组图：连 sequential_image_generation="disabled" 都会 400
    // （实测报错：the parameter is not supported by the current model），所以整段省略
    payload.sequential_image_generation = 'disabled';
  }
  if (opts.format) payload.output_format = opts.format;
  return payload;
}

function normalizedPrompt(opts) {
  return opts.prompt || '以参考图主体为基础，生成一张同风格的图片';
}

/** 按模型厂商组装真实请求（离线可测；credentials 只用于拼域名与鉴权头）。 */
export function buildImageRequest(opts, credentials = {}) {
  const provider = opts.provider || opts.model?.provider || 'volcengine';
  const prompt = normalizedPrompt(opts);
  const refs = opts.refs || [];
  const count = Number(opts.count) > 0 ? Number(opts.count) : 1;

  if (provider === 'volcengine') {
    const body = buildImagePayload({ ...opts, count });
    return {
      provider,
      mode: 'sync',
      method: 'POST',
      endpoint: `${BASE_URL}/images/generations`,
      headers: { Authorization: `Bearer ${credentials.apiKey || ''}`, 'Content-Type': 'application/json' },
      body,
    };
  }

  if (provider === 'dashscope') {
    const baseUrl = resolveDashscopeBaseUrl(opts.modelId, credentials, { strict: Boolean(credentials.dashscopeApiKey) });
    const size = computeSize(opts.size, opts.ratio).replace(/x/i, '*');
    const content = [];
    for (const ref of refs) content.push({ image: toRef(ref, '参考图') });
    content.push({ text: prompt });
    const parameters = { size, n: count, watermark: Boolean(opts.watermark) };
    if (opts.format) parameters.output_format = opts.format;
    return {
      provider,
      mode: 'sync',
      method: 'POST',
      endpoint: `${baseUrl}/api/v1/services/aigc/multimodal-generation/generation`,
      headers: { Authorization: `Bearer ${credentials.dashscopeApiKey || ''}`, 'Content-Type': 'application/json' },
      body: { model: opts.modelId, input: { messages: [{ role: 'user', content }] }, parameters },
    };
  }

  if (provider === 'minimax') {
    const isEdit = refs.length > 0;
    const body = { model: opts.modelId, prompt, n: count, response_format: 'url' };
    if (opts.format) body.output_format = opts.format === 'jpg' ? 'jpeg' : opts.format;
    if (/^\d+\s*x\s*\d+$/i.test(String(opts.size))) {
      body.size = String(opts.size).replace(/\s/g, '').toLowerCase();
    } else {
      body.size = 'auto';
      if (opts.ratio && opts.ratio !== 'auto') body.aspect_ratio = opts.ratio;
      if (opts.size && String(opts.size).toUpperCase() !== 'AUTO') body.area = String(opts.size).toUpperCase();
    }
    if (isEdit) body.images = refs.map((r) => ({ image_url: toRef(r, '参考图') }));
    return {
      provider,
      mode: 'sync',
      method: 'POST',
      endpoint: `${MINIMAX_BASE}/v1/images/${isEdit ? 'edits' : 'generations'}`,
      headers: { Authorization: `Bearer ${credentials.minimaxApiKey || ''}`, 'Content-Type': 'application/json' },
      body,
    };
  }

  if (provider === 'kling') {
    const base = resolveKlingBaseUrl(credentials);
    const token = credentials.klingApiKey || signKlingJwt(credentials.klingAccessKey, credentials.klingSecretKey);
    const contents = [{ type: 'prompt', text: prompt }];
    refs.forEach((r, i) => contents.push({ type: 'refer_image', url: toRef(r, '参考图'), id: `ref${i + 1}` }));
    const resolution = /^\d+\s*x\s*\d+$/i.test(String(opts.size)) ? '2k' : String(opts.size).toLowerCase();
    const settings = { result_type: 'single', n: count, resolution };
    if (opts.ratio && opts.ratio !== 'auto') settings.aspect_ratio = opts.ratio;
    return {
      provider,
      mode: 'async',
      method: 'POST',
      endpoint: `${base}/image-generation/${opts.model?.apiPath || opts.modelId}`,
      headers: { Authorization: `Bearer ${token || ''}`, 'Content-Type': 'application/json' },
      body: { contents, settings },
      meta: { baseUrl: base },
    };
  }

  if (provider === 'runway') {
    const body = { model: opts.modelId, promptText: prompt, ratio: RUNWAY_RATIO[opts.ratio] || '1024:1024' };
    if (refs.length) body.referenceImages = refs.map((r, i) => ({ uri: toRef(r, '参考图'), tag: `img${i + 1}` }));
    return {
      provider,
      mode: 'async',
      method: 'POST',
      endpoint: `${RUNWAY_BASE}/v1/text_to_image`,
      headers: {
        Authorization: `Bearer ${credentials.runwayApiKey || ''}`,
        'X-Runway-Version': '2024-11-06',
        'Content-Type': 'application/json',
      },
      body,
    };
  }

  if (provider === 'zhipu') {
    if (refs.length) fail('智谱 GLM-Image / CogView-4 仅支持纯文生图，不接受参考图', 2);
    const isGlm = String(opts.modelId || '').startsWith('glm');
    const size = snapSize(computeSize(opts.size, opts.ratio), {
      min: 512,
      max: 2048,
      step: 32,
      maxPixels: isGlm ? 4194304 : 2097152,
    });
    const body = { model: opts.modelId, prompt, size };
    // 智谱 watermark_enabled 默认 true（不传 = 开显式「AI生成」角标）；必须显式传，关就是 false
    body.watermark_enabled = Boolean(opts.watermark);
    return {
      provider,
      mode: 'sync',
      method: 'POST',
      endpoint: `${ZHIPU_BASE}/images/generations`,
      headers: { Authorization: `Bearer ${credentials.zhipuApiKey || ''}`, 'Content-Type': 'application/json' },
      body,
    };
  }

  if (provider === 'hunyuan') {
    const headers = { Authorization: `Bearer ${credentials.hunyuanApiKey || ''}`, 'Content-Type': 'application/json' };
    if (opts.modelId === 'hy-image-v3') {
      const size = snapSize(computeSize(opts.size, opts.ratio), { min: 512, max: 2048, step: 8, maxPixels: 1048576 });
      const body = { model: opts.modelId, prompt, size };
      if (refs.length) body.images = refs.map((r) => toRef(r, '参考图'));
      return { provider, mode: 'sync', method: 'POST', endpoint: `${HUNYUAN_BASE}/v1/wand/hunyuan-image/v3-generation`, headers, body };
    }
    // Hy-Image-3.5：Chat messages 协议，带参考图必须显式 task_type=image2image
    const size = snapSize(computeSize(opts.size, opts.ratio), { min: 256, max: 2048, step: 16, maxPixels: 4194304 });
    const content = refs.length
      ? [
          ...refs.map((r) => ({ type: 'image_url', image_url: { url: toRef(r, '参考图') } })),
          { type: 'text', text: prompt },
        ]
      : prompt;
    const body = {
      model: opts.modelId,
      task_type: refs.length ? 'image2image' : 'text2image',
      messages: [{ role: 'user', content }],
      size,
    };
    return { provider, mode: 'sync', method: 'POST', endpoint: `${HUNYUAN_BASE}/v1/wand/hunyuan-image/generation`, headers, body };
  }

  if (provider === 'vidu') {
    const body = {
      model: opts.modelId,
      prompt,
      aspect_ratio: opts.ratio && opts.ratio !== 'auto' ? opts.ratio : '16:9',
      resolution: /^\d+\s*x\s*\d+$/i.test(String(opts.size)) ? '1080p' : String(opts.size || '1080p'),
    };
    if (refs.length) body.images = refs.map((r) => toRef(r, '参考图'));
    return {
      provider,
      mode: 'async',
      method: 'POST',
      endpoint: `${VIDU_BASE}/ent/v2/reference2image`,
      headers: { Authorization: `Token ${credentials.viduApiKey || ''}`, 'Content-Type': 'application/json' },
      body,
    };
  }

  if (provider === 'siliconflow') {
    const desired = snapSize(computeSize(opts.size, opts.ratio), { min: 256, max: 2048, step: 16 });
    // 静态白名单优先；没写死的模型用运行时从 400 报错里学到的白名单
    const allowed = opts.model?.sizeWhitelist?.length ? opts.model.sizeWhitelist : sfSizeCache.get(opts.model?.id);
    // 白名单只用于 1K 档（官方推荐值最稳）；1.5K/2K 及手写 WxH 是自定义尺寸，按算出的宽高直传（CN 站 Z-Image/Qwen-Image 接受任意 image_size）
    const tier = String(opts.size || '').toUpperCase();
    const useWhitelist = allowed?.length && (tier === '1K' || tier === '');
    const size = useWhitelist ? pickWhitelistSize(allowed, desired) || desired : desired;
    const body = {
      model: opts.modelId,
      prompt,
      image_size: size,
      batch_size: Math.min(4, Math.max(1, count)),
    };
    if (refs.length) body.image = toRef(refs[0], '参考图');
    if (opts.format) body.output_format = opts.format === 'jpg' ? 'jpeg' : opts.format;
    return {
      provider,
      mode: 'sync',
      method: 'POST',
      endpoint: `${SILICONFLOW_BASE}/v1/images/generations`,
      headers: {
        Authorization: `Bearer ${credentials.siliconflowApiKey || ''}`,
        'Content-Type': 'application/json',
        // 硅基流动默认给「AI生成」角标水印；X-Enable-Watermark: 0 关显式水印（隐式标识仍在）。
        // 平台条款：传 0 的下游需自行履行显式标识义务。这里只在用户勾选「AI 水印」时传 1。
        'X-Enable-Watermark': opts.watermark ? '1' : '0',
      },
      body,
    };
  }

  if (provider === 'xai') {
    const headers = { Authorization: `Bearer ${credentials.xaiApiKey || ''}`, 'Content-Type': 'application/json' };
    let resolution = String(opts.size || '1K').toLowerCase();
    const px = /^(\d+)\s*x\s*(\d+)$/i.exec(resolution);
    if (px) resolution = Number(px[1]) * Number(px[2]) > 1500000 ? '2k' : '1k';
    if (!['1k', '2k'].includes(resolution)) resolution = '1k';
    const ratio = opts.ratio && opts.ratio !== 'auto' ? opts.ratio : undefined;
    if (refs.length) {
      // 带参考图走 edits：image 为 {url, type:'image_url'}，不接受 n
      const body = { model: opts.modelId, prompt, image: { url: toRef(refs[0], '参考图'), type: 'image_url' }, response_format: 'url', resolution };
      if (ratio) body.aspect_ratio = ratio;
      return { provider, mode: 'sync', method: 'POST', endpoint: `${XAI_BASE}/v1/images/edits`, headers, body };
    }
    const body = { model: opts.modelId, prompt, response_format: 'url', resolution };
    if (ratio) body.aspect_ratio = ratio;
    if (count > 1) body.n = Math.min(10, count);
    return { provider, mode: 'sync', method: 'POST', endpoint: `${XAI_BASE}/v1/images/generations`, headers, body };
  }

  if (provider === 'bfl') {
    // FLUX 3.1 / 3 Klein：精确 width+height（0.25–16.8MP，最小边 177；Klein 最小 64）；images ≤10 张（URL 或 base64）
    const isKlein = /klein/i.test(String(opts.modelId || ''));
    const size = snapSize(computeSize(opts.size, opts.ratio), {
      min: isKlein ? 64 : 177,
      max: 4096,
      step: 8,
      maxPixels: 16777216,
    });
    const [width, height] = size.split('x').map(Number);
    const body = { prompt, width, height };
    if (refs.length) body.images = refs.map((r) => toRef(r, '参考图'));
    if (opts.format) body.output_format = opts.format === 'jpg' ? 'jpeg' : opts.format;
    return {
      provider,
      mode: 'async',
      method: 'POST',
      endpoint: `${BFL_BASE}/v1/${opts.modelId}`,
      headers: { 'x-key': String(credentials.bflApiKey || ''), 'Content-Type': 'application/json' },
      body,
    };
  }

  fail(`暂未实现该厂商生图：${provider}`, 2);
}

async function requestJson(url, { method = 'GET', headers = {}, body, timeoutMs = 180000, retries = 0, label = '生图请求' } = {}) {
  let attempt = 0;
  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') {
        const e = new Error(`${label}超时（${Math.round(timeoutMs / 1000)}s 未返回结果）`);
        e.exitCode = 1;
        throw e;
      }
      if (method === 'GET' && attempt < retries) {
        attempt++;
        await sleep(800 * attempt);
        continue;
      }
      const e = new Error(`${label}网络失败：${err.message}`);
      e.exitCode = 1;
      throw e;
    }
    clearTimeout(timer);
    const text = await res.text();
    let parsed;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text };
    }
    if (res.ok) return parsed;
    if (method === 'GET' && (res.status === 429 || res.status >= 500) && attempt < retries) {
      attempt++;
      await sleep(1000 * attempt);
      continue;
    }
    const msg = parsed?.error?.message || parsed?.message || parsed?.base_resp?.status_msg || parsed?.raw || JSON.stringify(parsed).slice(0, 300);
    const err = new Error(`${label}失败 HTTP ${res.status} ${msg || ''}`.trim());
    err.status = res.status;
    err.code = parsed?.error?.code || parsed?.code || parsed?.base_resp?.status_code;
    err.exitCode = 1;
    throw err;
  }
}

function decorateProviderError(provider, err) {
  if (!err || err.hinted) return err;
  const msg = String(err.message || '');
  let hint = '';
  if (err.status === 404) {
    if (provider === 'dashscope') hint = '（该模型不存在或当前 Token Plan 套餐不含它：Qwen-Image 3.0 / 2.1 系列需标准百炼 Key）';
    else if (provider === 'volcengine') hint = '（模型已下线或账号未开通：去方舟控制台「开通管理」开通，或用 --model 传完整 Model ID）';
    else if (provider === 'hunyuan') hint = '（模型 ID 不存在或 TokenHub 控制台未开启该模型「后付费」，去在线推理-视觉模型开通）';
    else if (provider === 'siliconflow') hint = '（模型 ID 不存在或已上下架，去硅基流动「模型广场-生图」核对 model id）';
    else if (provider === 'xai') hint = '（模型 ID 不存在或当前账号无权限，去 console.x.ai 核对）';
    else if (provider === 'bfl') hint = '（模型 ID 不存在或 BFL 账号无权限，去 dashboard.bfl.ai 核对）';
    else hint = '（模型 ID 不存在或账号未开通）';
  } else if (err.status === 401 || err.status === 403) {
    hint = '（API Key 无效或无权限，去「设置 → 多厂商 API 密钥」核对）';
  } else if (err.status === 422 || /moderation|审核|content_filter|sensitive/i.test(msg)) {
    hint = '（输入/输出触发内容安全审核，调整提示词或参考图后重试）';
  } else if (/credits|insufficient|balance|欠费|余额|quota|insufficient_quota/i.test(msg)) {
    hint = '（账户积分/余额不足，去对应厂商控制台充值后重试）';
  }
  if (!hint) return err;
  const out = new Error(`${msg}${hint}`);
  out.hinted = true;
  out.status = err.status;
  out.code = err.code;
  out.exitCode = 1;
  return out;
}

function extractSyncItems(provider, json) {
  if (provider === 'volcengine') {
    const list = Array.isArray(json?.data) ? json.data : [];
    return {
      items: list.map((it) => ({ url: it.url || null, b64_json: it.b64_json || null, size: it.size || null, output_format: it.output_format || null })),
      usage: json?.usage || null,
    };
  }
  if (provider === 'dashscope') {
    const choices = json?.output?.choices || [];
    const items = [];
    for (const ch of choices) {
      const content = ch?.message?.content;
      if (!Array.isArray(content)) continue;
      for (const c of content) {
        if (c?.image) items.push({ url: c.image, size: null, output_format: 'png' });
      }
    }
    return { items, usage: json?.usage || null };
  }
  if (provider === 'minimax') {
    const list = Array.isArray(json?.data) ? json.data : [];
    const items = list
      .filter((it) => it && (it.url || it.b64_json))
      .map((it) => ({
        url: it.url || null,
        b64_json: it.b64_json || null,
        size: it.size || null,
        output_format: it.output_format || json?.output_format || null,
      }));
    return { items, usage: json?.usage || null, raw: json };
  }
  if (provider === 'zhipu' || provider === 'xai') {
    const list = Array.isArray(json?.data) ? json.data : [];
    const items = list
      .filter((it) => it && (it.url || it.b64_json))
      .map((it) => ({ url: it.url || null, b64_json: it.b64_json || null, size: it.size || null, output_format: it.output_format || null }));
    return { items, usage: json?.usage || null, raw: json };
  }
  if (provider === 'hunyuan') {
    // 3.5：choices[].delta.image.url（组图会有多个 choice）；3.0：data[].url
    const choices = Array.isArray(json?.choices) ? json.choices : [];
    const items = choices
      .map((c) => c?.delta?.image)
      .filter((im) => im && im.url)
      .map((im) => ({ url: im.url, size: im.width && im.height ? `${im.width}x${im.height}` : null, output_format: 'png' }));
    if (items.length) return { items, usage: json?.usage || null, raw: json };
    if (json?.status === 'failed' || json?.error) {
      const e = json.error || {};
      const err = new Error(`腾讯混元生图失败：${e.message || e.code || json.status || '未知错误'}`);
      err.exitCode = 1;
      err.code = e.code;
      throw err;
    }
    const list = Array.isArray(json?.data) ? json.data : [];
    return {
      items: list.filter((it) => it && it.url).map((it) => ({ url: it.url, size: it.size || null, output_format: 'png' })),
      usage: json?.usage || null,
      raw: json,
    };
  }
  if (provider === 'siliconflow') {
    const list = Array.isArray(json?.images) ? json.images : [];
    const items = list.filter((it) => it && (it.url || it.b64_json)).map((it) => ({ url: it.url || null, b64_json: it.b64_json || null, size: null, output_format: null }));
    return { items, usage: null, raw: json };
  }
  return { items: [], usage: null, raw: json };
}

async function waitViduImage({ id, credentials, timeoutMs }) {
  const started = Date.now();
  let interval = 3000;
  while (true) {
    const res = await requestJson(`${VIDU_BASE}/ent/v2/tasks/${encodeURIComponent(id)}/creations`, {
      headers: { Authorization: `Token ${credentials.viduApiKey || ''}` },
      timeoutMs: 60000,
      retries: 2,
      label: '生数 Vidu 查生图任务',
    });
    const st = String(res?.state || '').toLowerCase();
    if (st === 'success') {
      const creations = Array.isArray(res?.creations) ? res.creations : [];
      const items = creations.filter((c) => c && (c.url || c.watermarked_url)).map((c) => ({ url: c.url || c.watermarked_url, size: null, output_format: 'png' }));
      return { items, usage: null, raw: res };
    }
    if (st === 'failed') {
      const e = new Error(`生数 Vidu 生图失败：${res?.err_code || res?.message || '任务失败'}`);
      e.exitCode = 1;
      throw e;
    }
    if (Date.now() - started >= timeoutMs) {
      const e = new Error(`生数 Vidu 生图超时（>${Math.round(timeoutMs / 1000)}s），任务 ID：${id}`);
      e.exitCode = 1;
      e.code = 'TIMEOUT';
      throw e;
    }
    await sleep(interval);
    interval = Math.min(8000, Math.round(interval * 1.25));
  }
}

async function waitKlingImage({ id, meta, credentials, timeoutMs }) {
  const started = Date.now();
  let interval = 2500;
  const base = meta?.baseUrl || resolveKlingBaseUrl(credentials);
  const token = credentials.klingApiKey || signKlingJwt(credentials.klingAccessKey, credentials.klingSecretKey);
  while (true) {
    const res = await requestJson(`${base}/tasks?task_ids=${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
      timeoutMs: 60000,
      retries: 2,
      label: '快手可灵查生图',
    });
    const item = Array.isArray(res?.data) ? res.data[0] : res?.data;
    const st = String(item?.status || '').toLowerCase();
    if (st === 'succeeded' || st === 'succeed') {
      const outputs = Array.isArray(item?.outputs) ? item.outputs : [];
      const items = outputs
        .map((o) => ({ url: o?.url || o?.watermark_url || null, size: o?.size || null, output_format: o?.output_format || null }))
        .filter((x) => x.url);
      return { items, usage: null, raw: res };
    }
    if (st === 'failed') {
      const e = new Error(`快手可灵生图失败：${item?.message || item?.status_msg || '任务失败'}`);
      e.exitCode = 1;
      throw e;
    }
    if (Date.now() - started >= timeoutMs) {
      const e = new Error(`快手可灵生图超时（>${Math.round(timeoutMs / 1000)}s），任务 ID：${id}`);
      e.exitCode = 1;
      e.code = 'TIMEOUT';
      throw e;
    }
    await sleep(interval);
    interval = Math.min(8000, Math.round(interval * 1.25));
  }
}

async function waitRunwayImage({ id, credentials, timeoutMs }) {
  const started = Date.now();
  let interval = 2500;
  while (true) {
    const res = await requestJson(`${RUNWAY_BASE}/v1/tasks/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${credentials.runwayApiKey}`, 'X-Runway-Version': '2024-11-06' },
      timeoutMs: 60000,
      retries: 2,
      label: 'Runway 查生图任务',
    });
    const st = String(res?.status || '').toUpperCase();
    if (st === 'SUCCEEDED') {
      const output = Array.isArray(res?.output) ? res.output : res?.output ? [res.output] : [];
      const items = output.filter((u) => typeof u === 'string' && u).map((u) => ({ url: u, size: null, output_format: 'jpeg' }));
      return { items, usage: null, raw: res };
    }
    if (st === 'FAILED' || st === 'CANCELLED') {
      const e = new Error(`Runway 生图失败：${res?.failure || res?.failureCode || st}`);
      e.exitCode = 1;
      throw e;
    }
    if (Date.now() - started >= timeoutMs) {
      const e = new Error(`Runway 生图超时（>${Math.round(timeoutMs / 1000)}s），任务 ID：${id}`);
      e.exitCode = 1;
      e.code = 'TIMEOUT';
      throw e;
    }
    await sleep(interval);
    interval = Math.min(8000, Math.round(interval * 1.25));
  }
}

/**
 * BFL 轮询：GET polling_url（带 x-key），status 走 Pending / Reasoning / Generating → Ready。
 * 失败态：Error / Request Moderated / Content Moderated / Task not found。
 * Ready 后 result.sample 是 1 小时过期的签名 URL，交给 saveOne 立刻下载。
 */
async function waitBflImage({ pollingUrl, credentials, timeoutMs }) {
  const started = Date.now();
  let interval = 1500;
  while (true) {
    const res = await requestJson(pollingUrl, {
      method: 'GET',
      headers: { 'x-key': String(credentials.bflApiKey || '') },
      timeoutMs: 60000,
      retries: 2,
      label: 'BFL 查生图任务',
    });
    const st = String(res?.status || '').toLowerCase();
    if (st === 'ready') {
      const sample = typeof res?.result?.sample === 'string' ? res.result.sample : null;
      return { items: sample ? [{ url: sample, size: null, output_format: null }] : [], usage: null, raw: res };
    }
    if (st === 'error' || st.includes('moderated') || st.includes('not found') || st === 'failed') {
      const detail = res?.result?.error || res?.detail || res?.status || '未知错误';
      const e = new Error(`BFL 生图失败：${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 200)}`);
      e.exitCode = 1;
      throw e;
    }
    if (Date.now() - started >= timeoutMs) {
      const e = new Error(`BFL 生图超时（>${Math.round(timeoutMs / 1000)}s）`);
      e.exitCode = 1;
      e.code = 'TIMEOUT';
      throw e;
    }
    await sleep(interval);
    interval = Math.min(6000, Math.round(interval * 1.25));
  }
}

/** 调对应厂商接口生成图片（同步直达或异步提交后轮询），返回统一形态 { items, usage, raw }。 */
export async function generateImages({ apiKey, credentials, opts, timeoutMs = 180000 }) {
  const provider = opts.provider || opts.model?.provider || 'volcengine';
  const creds = credentials || (provider === 'volcengine' && apiKey ? { apiKey } : resolveProviderCredentials(provider).values);
  let req;
  let json;
  const call = (r) =>
    requestJson(r.endpoint, {
      method: r.method,
      headers: r.headers,
      body: r.body,
      timeoutMs: r.mode === 'sync' ? timeoutMs : Math.min(timeoutMs, 90000),
      retries: 0,
      label: `${PROVIDER_LABEL[provider] || provider}生图`,
    });
  try {
    req = buildImageRequest(opts, creds);
    json = await call(req);
  } catch (err) {
    // 硅基流动按模型只接受固定 image_size 白名单；400 时从报错里读出允许值，自动换算最近比例重试一次（400 不计费）
    const allowed = provider === 'siliconflow' ? parseSiliconFlowSizes(err.message) : [];
    if (allowed.length && req?.body?.image_size) {
      const next = pickWhitelistSize(allowed, req.body.image_size);
      if (next && next !== String(req.body.image_size).toLowerCase()) {
        try {
          req.body.image_size = next;
          json = await call(req);
          if (opts.model?.id) sfSizeCache.set(opts.model.id, allowed);
        } catch (err2) {
          throw decorateProviderError(provider, err2);
        }
      } else {
        throw decorateProviderError(provider, err);
      }
    } else {
      throw decorateProviderError(provider, err);
    }
  }

  if (req.mode === 'sync') return extractSyncItems(provider, json);

  try {
    if (provider === 'kling') {
      const id = json?.data?.id || json?.data?.task_id;
      if (!id) fail(`快手可灵未返回任务 ID：${JSON.stringify(json).slice(0, 300)}`, 1);
      return await waitKlingImage({ id, meta: req.meta, credentials: creds, timeoutMs });
    }
    if (provider === 'runway') {
      const id = json?.id;
      if (!id) fail(`Runway 未返回任务 ID：${JSON.stringify(json).slice(0, 300)}`, 1);
      return await waitRunwayImage({ id, credentials: creds, timeoutMs });
    }
    if (provider === 'vidu') {
      const id = json?.task_id || json?.id;
      if (!id) fail(`生数 Vidu 未返回任务 ID：${JSON.stringify(json).slice(0, 300)}`, 1);
      return await waitViduImage({ id, credentials: creds, timeoutMs });
    }
    if (provider === 'bfl') {
      const pollingUrl = json?.polling_url;
      if (!pollingUrl) fail(`BFL 未返回 polling_url：${JSON.stringify(json).slice(0, 300)}`, 1);
      return await waitBflImage({ pollingUrl, credentials: creds, timeoutMs });
    }
  } catch (err) {
    throw decorateProviderError(provider, err);
  }
  return { items: [], usage: null, raw: json };
}

const EXT_BY_TYPE = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

async function saveOne(item, dir, base, index) {
  let buf;
  let ext = '.jpg';
  if (item?.url) {
    if (/^data:/i.test(item.url)) {
      const m = /^data:([^;]+);base64,(.+)$/i.exec(item.url);
      if (!m) fail('接口返回的 data URL 无法解析', 1);
      if (EXT_BY_TYPE[m[1].toLowerCase()]) ext = EXT_BY_TYPE[m[1].toLowerCase()];
      buf = Buffer.from(m[2], 'base64');
    } else {
      const res = await fetch(item.url);
      if (!res.ok) fail(`下载生成的图片失败 HTTP ${res.status}`, 1);
      const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (EXT_BY_TYPE[type]) ext = EXT_BY_TYPE[type];
      else if (item.output_format) ext = `.${String(item.output_format).toLowerCase()}`;
      buf = Buffer.from(await res.arrayBuffer());
    }
  } else if (item?.b64_json) {
    buf = Buffer.from(String(item.b64_json), 'base64');
    if (item.output_format) ext = `.${String(item.output_format).toLowerCase()}`;
  } else {
    fail('接口返回里既没有 url 也没有 b64_json', 1);
  }
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${base}-${index}${ext}`);
  fs.writeFileSync(file, buf);
  return { file, name: path.basename(file), bytes: buf.length, size: item.size || null, remoteUrl: item.url || null };
}

function displaySizeOf(opts) {
  const provider = opts.provider || opts.model?.provider || 'volcengine';
  if (provider === 'volcengine' || provider === 'dashscope' || provider === 'bfl') {
    try {
      return computeSize(opts.size, opts.ratio);
    } catch {
      return String(opts.size);
    }
  }
  return String(opts.size);
}

/** 价格估算入参：Seedream 按像素分档要算真实像素；其余厂商按档位名（1K/2K/4K/8K/1080p）匹配 priceBySize。 */
function costOptsOf(opts) {
  const m = opts.model || {};
  if (Array.isArray(m.priceTiers) && m.priceTiers.length) {
    let size = String(opts.size);
    try {
      size = computeSize(opts.size, opts.ratio);
    } catch {
      /* 保留原 size */
    }
    return { size, refCount: opts.refs?.length || 0 };
  }
  return { size: opts.size, refCount: opts.refs?.length || 0 };
}

function resolveCredsFor(model, { apiKey, credentials } = {}) {
  const provider = model?.provider || 'volcengine';
  if (credentials) return credentials;
  if (provider === 'volcengine' && apiKey) return { apiKey };
  return resolveProviderCredentials(provider).values;
}

/** 生成 + 落盘。返回结构化结果，CLI 负责打印、网页负责转 JSON。 */
export async function runImage({ apiKey, credentials, opts, outDir, timeoutMs = 180000, roundNo, tag }) {
  const started = Date.now();
  const provider = opts.provider || opts.model?.provider || 'volcengine';
  const creds = resolveCredsFor(opts.model, { apiKey, credentials });
  const gen = await generateImages({ opts, credentials: creds, timeoutMs });
  const list = Array.isArray(gen.items) ? gen.items : [];
  if (!list.length) fail(`接口没有返回图片：${JSON.stringify(gen.raw || gen.usage || {}).slice(0, 300)}`, 1);

  const round = roundNo ? `-r${roundNo}` : '';
  const tagPart = tag ? `-${slugify(tag, 16)}` : '';
  const base = `${slugify(opts.prompt || 'image', 32)}-${stamp()}${tagPart}${round}`;
  const files = [];
  for (let i = 0; i < list.length; i++) {
    files.push(await saveOne(list[i], outDir, base, i + 1));
  }
  const size = list.find((it) => it.size)?.size || displaySizeOf({ ...opts, provider });
  return {
    model: opts.model.label,
    modelKey: opts.model.key,
    modelId: opts.modelId,
    provider,
    size,
    requested: opts.count,
    got: files.length,
    files,
    cost: estimateImageCost(opts.model, files.length, costOptsOf(opts)),
    elapsedMs: Date.now() - started,
    usage: gen.usage || null,
  };
}

/**
 * 连发式多张：每次请求只保证 1 张，所以「要 N 张」= 发 N 次。
 * 第一次就失败说明是配置问题（模型没开通 / 参数非法），直接抛出，不继续烧钱。
 */
export async function runImageBatch({ apiKey, credentials, opts, outDir, timeoutMs = 180000, onRound }) {
  const started = Date.now();
  const provider = opts.provider || opts.model?.provider || 'volcengine';
  const creds = resolveCredsFor(opts.model, { apiKey, credentials });
  const files = [];
  const errors = [];
  let tokens = 0;

  for (let i = 1; i <= opts.count; i++) {
    try {
      const r = await runImage({ credentials: creds, opts: { ...opts, count: 1 }, outDir, timeoutMs, roundNo: opts.count > 1 ? i : 0 });
      files.push(...r.files);
      tokens += Number(r.usage?.total_tokens) || 0;
      onRound?.({ round: i, total: opts.count, got: r.files.length, error: null });
    } catch (err) {
      errors.push(`第 ${i} 张失败：${err.message}`);
      onRound?.({ round: i, total: opts.count, got: 0, error: err.message });
      if (i === 1) throw err;
    }
  }

  if (!files.length) fail(`全部 ${opts.count} 次都失败了：${errors.join('；')}`, 1);

  const size = displaySizeOf({ ...opts, provider });
  return {
    mode: 'batch',
    provider,
    model: opts.model.label,
    modelKey: opts.model.key,
    modelId: opts.modelId,
    size,
    requested: opts.count,
    got: files.length,
    files,
    cost: estimateImageCost(opts.model, files.length, costOptsOf(opts)),
    elapsedMs: Date.now() - started,
    usage: tokens ? { total_tokens: tokens } : null,
    errors,
  };
}

/** 对比时让每个模型用自己的合法尺寸/比例（不同厂商档位不同），并校验必须参考图等约束 */
function adaptOptsForModel(opts, model) {
  const provider = model.provider || 'volcengine';
  const next = { ...opts, model, modelId: model.id, provider, count: 1 };
  const rawSize = String(next.size || '');
  if (model.sizes?.length && !/^\d+\s*x\s*\d+$/i.test(rawSize)) {
    const hit = model.sizes.find((s) => s.toUpperCase() === rawSize.toUpperCase());
    next.size = hit || (model.defaultSize && model.sizes.includes(model.defaultSize) ? model.defaultSize : model.sizes.includes('2K') ? '2K' : model.sizes[0]);
  }
  if (model.ratios?.length && !model.ratios.includes(next.ratio)) {
    next.ratio = model.ratios.includes('1:1') ? '1:1' : model.ratios[0];
  }
  if (model.requiresRefs && !(next.refs || []).length) {
    throw new Error(`${model.label} 必须提供 ${model.maxRefs === 1 ? '1 张' : `1–${model.maxRefs || 3} 张`}参考图（纯文生图请取消勾选它）`);
  }
  if (model.maxRefs === 0 && (next.refs || []).length) {
    throw new Error(`${model.label} 仅支持纯文生图，不接受参考图`);
  }
  if (model.maxRefs && (next.refs || []).length > model.maxRefs) {
    throw new Error(`${model.label} 参考图最多 ${model.maxRefs} 张`);
  }
  return next;
}

/**
 * 多模型对比：同一提示词并行调多个模型，每个各出 1 张。
 * 支持跨厂商（每个模型用自己的厂商凭证）；单个失败不影响其他模型。
 */
export async function runImageCompare({ apiKey, credentialsFor, opts, modelKeys, outDir, timeoutMs = 180000 }) {
  const started = Date.now();
  const slots = new Array(modelKeys.length).fill(null);
  let total = 0;
  const credsOf =
    typeof credentialsFor === 'function'
      ? credentialsFor
      : (provider) => (provider === 'volcengine' && apiKey ? { apiKey } : resolveProviderCredentials(provider).values);

  await Promise.all(
    modelKeys.map(async (key, i) => {
      let model = null;
      try {
        model = resolveImageModel(key);
        const provider = model.provider || 'volcengine';
        const o = adaptOptsForModel(opts, model);
        const r = await runImage({ credentials: credsOf(provider), opts: o, outDir, timeoutMs, tag: key });
        total += r.cost || 0;
        slots[i] = {
          modelKey: key,
          model: r.model,
          modelId: r.modelId,
          provider,
          files: r.files,
          cost: r.cost,
          elapsedMs: r.elapsedMs,
        };
      } catch (e) {
        slots[i] = {
          modelKey: key,
          model: model?.label || key,
          modelId: model?.id || null,
          provider: model?.provider || 'volcengine',
          files: [],
          cost: 0,
          error: e.message,
        };
      }
    }),
  );

  const groups = slots.filter(Boolean);
  const failed = groups.filter((g) => !g.files.length);
  if (failed.length === groups.length) {
    fail(`所有模型都失败了：${failed.map((g) => `${g.model} ${g.error}`).join('；')}`, 1);
  }

  return {
    mode: 'compare',
    groups,
    requested: modelKeys.length,
    got: groups.reduce((n, g) => n + g.files.length, 0),
    files: groups.flatMap((g) => g.files),
    cost: Math.round(total * 100) / 100,
    elapsedMs: Date.now() - started,
    errors: failed.map((g) => `${g.model}：${g.error}`),
  };
}

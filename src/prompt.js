import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_URL } from './ark.js';
import { readConfig } from './config.js';
import { DEFAULT_LLM_MODEL, resolveLlmModel } from './models.js';

/**
 * 提示词优化：把用户随手写的描述交给对话模型，按 docs/prompt-pe.md 的方法论重写成 Seedance 标准提示词。
 *
 * 与 ark.js 的关系：这里不走 ark.js 的 request()，因为那条路径默认对 GET 重试；
 * 对话接口是 POST，重试会重复计费，所以只发一次。
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PE_GUIDE_FILE = path.join(HERE, '..', 'docs', 'prompt-pe.md');

/** 输入上限：提示词本身再长也用不到这么多字，超出直接拦，避免烧 token。 */
export const MAX_INPUT_CHARS = 4000;

let guideCache = null;

/** 读方法论（system prompt）。文件缺失直接报错，不静默降级成通用提示词。 */
export function readPeGuide() {
  if (guideCache === null) {
    try {
      guideCache = fs.readFileSync(PE_GUIDE_FILE, 'utf8');
    } catch {
      const err = new Error(`缺少方法论文件：${PE_GUIDE_FILE}（本命令的 system prompt 来源）`);
      err.exitCode = 2;
      throw err;
    }
  }
  return guideCache;
}

/** 选对话模型：显式参数 > 环境变量 ARK_PROMPT_MODEL > ~/.ark/config.json 的 promptModel > 默认。 */
export function resolveLlmTarget(requested) {
  if (requested && String(requested).trim()) {
    return { ...resolveLlmModel(requested), source: '命令行参数' };
  }
  const fromEnv = process.env.ARK_PROMPT_MODEL && process.env.ARK_PROMPT_MODEL.trim();
  if (fromEnv) return { ...resolveLlmModel(fromEnv), source: '环境变量 ARK_PROMPT_MODEL' };
  const cfg = readConfig();
  if (cfg.promptModel && String(cfg.promptModel).trim()) {
    return { ...resolveLlmModel(cfg.promptModel), source: '~/.ark/config.json promptModel' };
  }
  return { ...resolveLlmModel(DEFAULT_LLM_MODEL), source: '默认' };
}

/** 把当前出片参数整理成一行上下文，喂给模型。缺省字段一律省略，不写 "undefined"。 */
export function buildVideoContext(ctx = {}) {
  const parts = [];
  if (ctx.model) parts.push(`模型 ${ctx.model}`);
  if (ctx.resolution) parts.push(`分辨率 ${ctx.resolution}`);
  if (ctx.ratio) parts.push(`画幅 ${ctx.ratio}`);
  if (ctx.duration !== undefined && ctx.duration !== null && ctx.duration !== '') {
    parts.push(Number(ctx.duration) === -1 ? '时长 自动' : `时长 ${ctx.duration}s`);
  }
  if (ctx.taskType && ctx.taskType !== 'auto') parts.push(`任务类型 ${ctx.taskType}`);
  const n = (v) => (Array.isArray(v) ? v.length : Number(v) || 0);
  const imgs = n(ctx.refImageCount);
  const vids = n(ctx.refVideoCount);
  const auds = n(ctx.refAudioCount);
  const materials = [];
  if (ctx.hasFirstFrame) materials.push('首帧图 @图1');
  if (ctx.hasLastFrame) materials.push('尾帧图');
  if (imgs) materials.push(`参考图 ${imgs} 张`);
  if (vids) materials.push(`参考视频 ${vids} 段`);
  if (auds) materials.push(`参考音频 ${auds} 段`);
  // 「无素材」必须显式写出来。只靠字段缺省，模型会把「没说」当「不知道」，
  // 自行假想素材、凭空写出 @图1/@视频1（实测 doubao-seed-2.0-mini 会这样）。
  parts.push(
    materials.length ? `参考素材：${materials.join('、')}` : '参考素材：无 —— 禁止出现 @图N / @视频N / @音频N 引用',
  );
  return parts.join('；');
}

function userMessage(prompt, context) {
  const head = context ? `【当前出片参数】${context}\n\n` : '';
  return `${head}【用户原始提示词】\n${prompt}`;
}

/** 组请求体（纯函数，不发网络）。--dry-run 与 server 共用，保证「终端能跑 = 页面能跑」。 */
export function buildOptimizeRequest({ prompt, context = '', llm } = {}) {
  const text = String(prompt ?? '').trim();
  if (!text) {
    const err = new Error('缺少提示词。用法：ark prompt "你的原始提示词"');
    err.exitCode = 2;
    throw err;
  }
  if (text.length > MAX_INPUT_CHARS) {
    const err = new Error(`提示词 ${text.length} 字，超过 ${MAX_INPUT_CHARS} 字上限。请先精简再优化`);
    err.exitCode = 2;
    throw err;
  }
  const target = llm && llm.id ? llm : resolveLlmTarget(llm);
  const body = {
    model: target.id,
    messages: [
      { role: 'system', content: readPeGuide() },
      { role: 'user', content: userMessage(text, context) },
    ],
    temperature: 0.7,
    max_tokens: 2000,
    stream: false,
  };
  // 只对「关思考不报错」的模型显式关掉：省 token、快一半。
  // 2.1-pro 关思考会返回 404 ModelNotOpen（错误码误导），所以它必须不传。
  if (target.thinkingOptional) body.thinking = { type: 'disabled' };
  return { url: `${BASE_URL}/chat/completions`, body, llm: target };
}

/** analysis / notes 可能是字符串，也可能是数组（模型两种都会给），统一成一行文本。 */
function asText(v) {
  if (typeof v === 'string') return v.trim();
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean).join('；');
  return '';
}

/** JSON 坏了也能救：模型常把多行提示词直接塞进 JSON 字符串（换行不转义 → 不是合法 JSON）。 */
function lenientFields(text) {
  const unescape = (s) => s.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
  const field = (key, nextKeys) => {
    const stop = nextKeys.join('|');
    const re = new RegExp(`"${key}"\\s*:\\s*"([\\s\\S]*?)"\\s*,\\s*(?:"(?:${stop})"|\\})`, 'i');
    const m = text.match(re);
    return m ? unescape(m[1]) : '';
  };
  const arrField = (key) => {
    const m = text.match(new RegExp(`"${key}"\\s*:\\s*\\[([\\s\\S]*?)\\]`, 'i'));
    if (!m) return '';
    return (m[1].match(/"((?:[^"\\]|\\.)*)"/g) || []).map((s) => unescape(s.slice(1, -1))).join('；');
  };
  const prompt = field('prompt', ['analysis', 'notes']) || field('prompt', []);
  if (!prompt.trim()) return null;
  return {
    prompt,
    analysis: field('analysis', ['notes', 'prompt']) || arrField('analysis'),
    notes: field('notes', ['prompt', 'analysis']) || arrField('notes'),
    structured: true,
  };
}

/** 从模型输出里取 JSON。允许被 ```json 包裹，也允许前后有寒暄。取不到就整体当提示词。 */
export function parseOptimizeOutput(raw) {
  const text = String(raw ?? '').trim();
  const stripped = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  const pick = (s) => {
    const start = s.indexOf('{');
    const end = s.lastIndexOf('}');
    if (start === -1 || end <= start) return null;
    try {
      return JSON.parse(s.slice(start, end + 1));
    } catch {
      return null;
    }
  };
  const obj = pick(stripped) || pick(text);
  if (obj && typeof obj.prompt === 'string' && obj.prompt.trim()) {
    return {
      prompt: obj.prompt.trim(),
      analysis: asText(obj.analysis),
      notes: asText(obj.notes),
      structured: true,
    };
  }
  // JSON.parse 失败时再试一次宽松抽取：多行提示词没转义换行导致 JSON 不合法，这是实测会遇到的
  const loose = lenientFields(stripped) || lenientFields(text);
  if (loose && loose.prompt.trim()) return loose;
  return { prompt: stripped || text, analysis: '', notes: '', structured: false };
}

function pickContent(message) {
  const c = message?.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('');
  return '';
}

function mapChatError(status, payload, target) {
  const code = payload?.error?.code || '';
  const msg = payload?.error?.message || payload?.message || `HTTP ${status}`;
  let hint = '';
  if (code === 'ModelNotOpen') {
    hint =
      `\n对话模型 ${target.id} 存在但未开通。二选一：\n` +
      '  1) 到方舟控制台「开通管理」开通该模型：https://console.volcengine.com/ark/region:ark+cn-beijing/openManagement\n' +
      '  2) 换一个已开通的 ID：ark prompt "..." --llm doubao-seed-2.1-lite\n' +
      '注意：这只影响提示词优化，不影响视频/生图（它们用的是另外的模型）。';
  } else if (code === 'InvalidEndpointOrModel.NotFound') {
    hint = `\n模型 ID 不存在或已下线：${target.id}。用 ark prompt --list 看内置候选，或直接传完整 ID。`;
  } else if (status === 401 || status === 403) {
    hint = '\nAPI Key 无效或无权限：ark config set api-key <KEY>';
  }
  const err = new Error(`提示词优化失败 HTTP ${status}${code ? ` [${code}]` : ''} ${msg}${hint}`);
  err.exitCode = 1;
  err.status = status;
  err.code = code;
  return err;
}

/** 真正发请求。
 *  重试策略：只在 404 ModelNotOpen 时重试。理由（实测）：平台偶发把已开通模型的请求
 *  判成 ModelNotOpen，同一请求重发多半就成功；而 404 属前置校验失败，不建任务、不计费，
 *  所以重试不会重复花钱。其他任何状态码都不重试（POST 重试会重复计费）。
 */
export async function optimizePrompt({ apiKey, prompt, context = '', llm, timeoutMs, retries = 2 } = {}) {
  const { url, body, llm: target } = buildOptimizeRequest({ prompt, context, llm });
  // 不能关思考的模型（2.1-pro）会先推理再答，实测 8 秒片要 38–48s，90s 会误杀；
  // 能关思考的模型 3–15s 就回来，给 90s 足够。
  const limit = timeoutMs || (target.thinkingOptional ? 90000 : 200000);
  for (let attempt = 0; ; attempt++) {
    try {
      return await chatOnce({ url, body, apiKey, target, timeoutMs: limit });
    } catch (err) {
      const flaky = err.status === 404 && err.code === 'ModelNotOpen';
      if (!flaky || attempt >= retries) throw err;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
}

async function chatOnce({ url, body, apiKey, target, timeoutMs }) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  let res, payload;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ac.signal,
    });
    const text = await res.text();
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      payload = { raw: text };
    }
  } catch (e) {
    const err = new Error(
      e.name === 'AbortError' ? `提示词优化超时（${Math.round(timeoutMs / 1000)}s）` : `提示词优化请求失败：${e.message}`,
    );
    err.exitCode = 1;
    throw err;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw mapChatError(res.status, payload, target);

  const raw = pickContent(payload.choices?.[0]?.message);
  if (!raw.trim()) {
    const err = new Error('对话模型返回空内容' + (payload?.raw ? `：${String(payload.raw).slice(0, 200)}` : ''));
    err.exitCode = 1;
    throw err;
  }
  return { ...parseOptimizeOutput(raw), raw, model: target.id, usage: payload.usage || null };
}

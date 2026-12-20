/**
 * 多厂商官方视频 API 适配器（零依赖，纯 Node.js fetch + crypto）。
 *
 * 覆盖：
 *   - dashscope  : 阿里云百炼 HappyWan 1.0 / 通义万相 Wan 3.0 & 2.6
 *   - kling      : 快手可灵 Kling 4.0 / 3.0 / Omni（支持新版单 API Key 与旧版 JWT）
 *   - minimax    : 海螺 MiniMax H3 / H3 Max
 *   - runway     : Runway Gen-4.5 / Gen-4 Turbo
 *
 * 原则：
 *   1. POST 建任务绝不自动重试（防止重复计费）；仅 GET 查状态有限重试 429/5xx。
 *   2. buildProviderVideoPayload() 为纯离线函数，可被 --dry-run 与 --selftest 覆盖。
 *   3. 所有产物统一落盘到 output/，不只返回会过期的云端 URL。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { toRef } from './ark.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function b64url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/** 快手可灵官方 JWT HS256 签名（零依赖实现）。 */
export function signKlingJwt(accessKey, secretKey, nowSec = Math.floor(Date.now() / 1000)) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({ iss: accessKey, exp: nowSec + 1800, nbf: nowSec - 5 }));
  const data = `${header}.${payload}`;
  const sig = b64url(crypto.createHmac('sha256', secretKey).update(data).digest());
  return `${data}.${sig}`;
}

const DEFAULT_KLING_BASE_URL = 'https://api-beijing.klingai.com';

export function resolveKlingBaseUrl(credentials) {
  const custom = String(credentials?.klingBaseUrl || process.env.KLING_BASE_URL || '').trim();
  return (custom || DEFAULT_KLING_BASE_URL).replace(/\/+$/, '');
}

async function httpJson(url, { method = 'GET', headers = {}, body, retries = 2, label = '请求' } = {}) {
  let attempt = 0;
  while (true) {
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      if (method === 'GET' && attempt < retries) {
        attempt++;
        await sleep(800 * attempt);
        continue;
      }
      const e = new Error(`${label}网络失败：${err.message}`);
      e.cause = err;
      throw e;
    }

    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* 非 JSON 响应 */
    }

    if (res.ok) return json;

    if (method === 'GET' && (res.status === 429 || res.status >= 500) && attempt < retries) {
      attempt++;
      await sleep(1000 * attempt);
      continue;
    }

    const msg =
      json?.error?.message ||
      json?.message ||
      json?.base_resp?.status_msg ||
      text.slice(0, 300) ||
      res.statusText;
    const code = json?.error?.code || json?.code || json?.base_resp?.status_code || '';
    const err = new Error(`${label} HTTP ${res.status}${code ? ` [${code}]` : ''}: ${msg}`);
    err.status = res.status;
    err.code = code;
    err.response = json;
    throw err;
  }
}

function resolveRefList(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(Boolean).map((x) => toRef(x));
}

function parseDataUrl(dataUrl) {
  const m = /^data:([^;]+);base64,(.+)$/i.exec(String(dataUrl || ''));
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

function runwayRatioOf(ratio) {
  const map = {
    '16:9': '1280:720',
    '9:16': '720:1280',
    '1:1': '960:960',
    '4:3': '1104:832',
    '3:4': '832:1104',
    '21:9': '1584:672',
  };
  return map[ratio] || '1280:720';
}

function isDashscopeWorkspaceModel(modelId) {
  // 视频 HappyWan/Wan3 + 生图 Qwen-Image / Wan2.7：普通 Key 必须走业务空间专属域名
  return /^(happywan|wan3\.|qwen-image|wan2\.7)/i.test(String(modelId || ''));
}

function isDashscopeTokenPlanKey(apiKey) {
  return /^sk-sp-/i.test(String(apiKey || '').trim());
}

function wan26SizeOf(resolution, ratio) {
  const res = String(resolution || '720p').toLowerCase();
  const r = String(ratio || '16:9');
  const table = {
    '480p': { '16:9': '832*480', '9:16': '480*832', '1:1': '624*624', '4:3': '832*480', '3:4': '480*832' },
    '720p': { '16:9': '1280*720', '9:16': '720*1280', '1:1': '960*960', '4:3': '1088*832', '3:4': '832*1088' },
    '1080p': { '16:9': '1920*1080', '9:16': '1080*1920', '1:1': '1440*1440', '4:3': '1632*1248', '3:4': '1248*1632' },
  };
  return table[res]?.[r] || table['720p'][r] || '1280*720';
}

export function resolveDashscopeBaseUrl(modelId, credentials = {}, { strict = false } = {}) {
  const region = String(credentials?.dashscopeRegion || 'cn-beijing').trim() || 'cn-beijing';
  if (isDashscopeTokenPlanKey(credentials?.dashscopeApiKey)) {
    return `https://token-plan.${region}.maas.aliyuncs.com`;
  }
  if (!isDashscopeWorkspaceModel(modelId)) {
    return 'https://dashscope.aliyuncs.com';
  }
  const ws = String(credentials?.dashscopeWorkspaceId || '').trim();
  if (!ws) {
    if (strict) {
      const err = new Error(
        `模型 ${modelId} 在阿里云百炼必须使用业务空间专属域名（{WorkspaceId}.${region}.maas.aliyuncs.com）或 Token Plan 专属 Key（sk-sp- 开头），不支持公共域名。` +
          `请在「设置 → 多厂商 API 密钥 → 阿里云百炼」填入业务空间 ID（如 llm-xxxx），或替换为 sk-sp- 开头的 Token Plan Key。`,
      );
      err.code = 'DASHSCOPE_WORKSPACE_REQUIRED';
      throw err;
    }
    return `https://{WorkspaceId}.${region}.maas.aliyuncs.com`;
  }
  return `https://${ws}.${region}.maas.aliyuncs.com`;
}

/* ---------------- 离线组包（供 --dry-run / --selftest 与真实提交共用） ---------------- */

export function buildProviderVideoPayload(providerKey, opts) {
  const modelId = opts.modelId || opts.model?.id;
  const prompt = String(opts.prompt || '').trim();
  const duration = Number(opts.duration) > 0 ? Number(opts.duration) : (opts.model?.duration?.auto || 5);
  const resolution = opts.resolution || (opts.model?.resolutions?.[0] || '720p');
  const ratio = opts.ratio && opts.ratio !== 'adaptive' ? opts.ratio : '16:9';
  const firstFrame = opts.firstFrame ? toRef(opts.firstFrame) : null;
  const lastFrame = opts.lastFrame ? toRef(opts.lastFrame) : null;
  const refImages = resolveRefList(opts.refImages);
  const refVideos = resolveRefList(opts.refVideos);
  const refAudios = resolveRefList(opts.refAudios);

  if (providerKey === 'dashscope') {
    const unified = isDashscopeWorkspaceModel(modelId);
    const baseUrl = resolveDashscopeBaseUrl(modelId, opts.credentials, { strict: false });
    const negPrompt = typeof opts.negativePrompt === 'string' && opts.negativePrompt.trim()
      ? opts.negativePrompt.trim().slice(0, 500)
      : null;

    if (unified) {
      const media = [];
      const hasRefs = refImages.length || refVideos.length || refAudios.length;
      if (hasRefs) {
        for (const u of refImages) media.push({ type: 'reference_image', url: u });
        for (const u of refVideos) media.push({ type: 'reference_video', url: u });
        for (const u of refAudios) media.push({ type: 'reference_audio', url: u });
      } else {
        if (firstFrame) media.push({ type: 'first_frame', url: firstFrame });
        if (lastFrame) media.push({ type: 'last_frame', url: lastFrame });
      }
      const input = {
        prompt,
        ...(media.length ? { media } : {}),
      };
      const isWan3 = /^wan3\./i.test(modelId);
      return {
        endpoint: `${baseUrl}/api/v1/services/aigc/video-generation/video-synthesis`,
        baseUrl,
        kind: 'dashscope-maas',
        payload: {
          model: modelId,
          input,
          parameters: {
            ...(!isWan3 ? { reference_task_type: hasRefs ? 'reference' : 'auto' } : {}),
            resolution: resolution.toUpperCase(),
            ratio: opts.ratio || 'adaptive',
            duration,
            audio: opts.generateAudio !== false,
            ...(isWan3 && opts.promptExtend !== undefined ? { prompt_extend: Boolean(opts.promptExtend) } : {}),
            ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
            ...(opts.watermark !== undefined ? { watermark: Boolean(opts.watermark) } : {}),
          },
        },
      };
    }

    // Wan 2.6 等公共域名模型：文生用 size（如 480*832），首帧图生切 -i2v + img_url + resolution
    let targetModel = modelId;
    const input = {
      prompt,
      ...(negPrompt ? { negative_prompt: negPrompt } : {}),
    };
    const shotType = opts.shotType === 'multi' ? 'multi' : 'single';
    // 百炼官方硬规：Wan 2.6 开启多镜头（shot_type=multi）必须联动开启 prompt_extend=true
    const promptExtend = shotType === 'multi' ? true : Boolean(opts.promptExtend);
    const parameters = {
      duration,
      audio: opts.generateAudio !== false,
      prompt_extend: promptExtend,
      ...(shotType === 'multi' ? { shot_type: 'multi' } : {}),
      ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
      ...(opts.watermark !== undefined ? { watermark: Boolean(opts.watermark) } : {}),
    };
    if (firstFrame) {
      if (/-t2v$/i.test(targetModel)) targetModel = targetModel.replace(/-t2v$/i, '-i2v');
      input.img_url = firstFrame;
      parameters.resolution = resolution.toUpperCase();
    } else {
      parameters.size = wan26SizeOf(resolution, ratio);
    }

    return {
      endpoint: `${baseUrl}/api/v1/services/aigc/video-generation/video-synthesis`,
      baseUrl,
      kind: 'dashscope',
      payload: {
        model: targetModel,
        input,
        parameters,
      },
    };
  }

  if (providerKey === 'kling') {
    const klingTaskType = String(opts.klingTaskType || 'generate').trim().toLowerCase();

    const klingBase = resolveKlingBaseUrl(opts.credentials);
    const isKlingV4Next = modelId === 'kling-4.5-preview' || modelId === 'kling-4.0' || modelId === 'kling-4.0-flash';

    // 0) Kling 4.5 Preview 样片生正片（480p -> 1080p）：POST /draft-to-video/kling-4.5-preview
    if (opts.draftFrom) {
      return {
        endpoint: `${klingBase}/draft-to-video/${modelId}`,
        kind: 'kling-v2-task',
        payload: {
          draft_id: String(opts.draftFrom).trim(),
          settings: { resolution: '1080p' },
          ...(opts.watermark !== undefined ? { options: { watermark_info: { enabled: Boolean(opts.watermark) } } } : {}),
        },
      };
    }

    // 1) 视频续拍 / 延长：POST /v1/videos/video-extend
    if (klingTaskType === 'extend') {
      const videoId = String(opts.klingVideoId || '').trim();
      if (!videoId) throw new Error('可灵视频续拍需要提供源视频 video_id（可在已生成的可灵视频下方一键点「续拍」自动带入）');
      const payload = { video_id: videoId };
      if (prompt) payload.prompt = prompt;
      if (typeof opts.negativePrompt === 'string' && opts.negativePrompt.trim()) {
        payload.negative_prompt = opts.negativePrompt.trim().slice(0, 2500);
      }
      if (opts.cfgScale !== undefined && Number.isFinite(Number(opts.cfgScale))) {
        payload.cfg_scale = Math.max(0, Math.min(1, Number(opts.cfgScale)));
      }
      return {
        endpoint: `${klingBase}/v1/videos/video-extend`,
        kind: 'video-extend',
        payload,
      };
    }

    // 2) 后期对口型：POST /v1/videos/lip-sync
    if (klingTaskType === 'lip-sync') {
      const videoId = String(opts.klingVideoId || '').trim();
      const videoUrl = String(opts.klingVideoUrl || '').trim();
      if (!videoId && !videoUrl) {
        throw new Error('可灵对口型需要提供源视频 video_id 或公网 video_url');
      }
      const lipMode = opts.klingLipSyncMode === 'text2video' ? 'text2video' : 'audio2video';
      const input = {
        ...(videoId ? { video_id: videoId } : { video_url: videoUrl }),
        mode: lipMode,
      };
      if (lipMode === 'text2video') {
        const text = String(opts.klingLipSyncText || prompt || '').trim();
        if (!text) throw new Error('可灵文字配音对口型需要填写对白台词');
        input.text = text.slice(0, 120);
        input.voice_id = String(opts.klingLipSyncVoiceId || 'genshin_vindi2').trim() || 'genshin_vindi2';
        input.voice_language = opts.klingLipSyncVoiceLang === 'en' ? 'en' : 'zh';
        const spd = Number(opts.klingLipSyncVoiceSpeed);
        input.voice_speed = Number.isFinite(spd) ? Math.max(0.8, Math.min(2.0, spd)) : 1.0;
      } else {
        const rawAudio = String(opts.klingLipSyncAudio || (refAudios[0] || '')).trim();
        if (!rawAudio) throw new Error('可灵音频对口型需要提供音频 URL 或上传本地音频文件');
        if (/^https?:\/\//i.test(rawAudio)) {
          input.audio_type = 'url';
          input.audio_url = rawAudio;
        } else {
          // 支持 data:audio/...;base64,xxx 或本地文件路径
          let b64 = rawAudio;
          const m = rawAudio.match(/^data:[^;]+;base64,(.+)$/i);
          if (m) {
            b64 = m[1];
          } else if (fs.existsSync(rawAudio)) {
            b64 = fs.readFileSync(rawAudio).toString('base64');
          }
          input.audio_type = 'file';
          input.audio_file = b64;
        }
      }
      return {
        endpoint: `${klingBase}/v1/videos/lip-sync`,
        kind: 'lip-sync',
        payload: { input },
      };
    }

    // 构造结构化运镜 camera_control（可选，预设或 6 轴 simple）
    const buildKlingCameraControl = (cc) => {
      if (!cc || typeof cc !== 'object') return null;
      const type = String(cc.type || '').trim();
      if (!type || type === 'none') return null;
      const presets = new Set(['down_back', 'forward_up', 'right_turn_forward', 'left_turn_forward']);
      if (presets.has(type)) return { type };
      if (type === 'simple' && cc.config && typeof cc.config === 'object') {
        const clampAxis = (v) => {
          const n = Number(v);
          return Number.isFinite(n) ? Math.max(-10, Math.min(10, n)) : 0;
        };
        const config = {
          horizontal: clampAxis(cc.config.horizontal),
          vertical: clampAxis(cc.config.vertical),
          pan: clampAxis(cc.config.pan),
          tilt: clampAxis(cc.config.tilt),
          roll: clampAxis(cc.config.roll),
          zoom: clampAxis(cc.config.zoom),
        };
        if (Object.values(config).some((v) => v !== 0)) {
          return { type: 'simple', config };
        }
      }
      return null;
    };

    const mode = opts.klingMode === 'pro' || opts.klingMode === 'std'
      ? opts.klingMode
      : (resolution === '4k' && modelId === 'kling-v3' ? '4k' : (resolution === '1080p' || resolution === '4k' ? 'pro' : 'std'));
    const allowedRatios = ['16:9', '9:16', '1:1', '21:9'];
    const aspectRatio = allowedRatios.includes(ratio) ? ratio : '16:9';
    const supportsOmniVideo = Boolean(opts.model?.capabilities?.klingOmniVideo) || modelId === 'kling-v3-omni';
    const forceOmniEndpoint = modelId === 'kling-v3-omni' || modelId === 'kling-video-o1';
    const precisionFlag = Boolean(opts.klingPrecisionMode && opts.model?.capabilities?.klingPrecisionMode);
    const draftFlag = Boolean(opts.draft && opts.model?.draft);
    const effectiveResolution = draftFlag ? '480p' : (resolution || (modelId === 'kling-4.5-preview' ? '1080p' : '720p'));
    const v4AllowedRatios = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16', 'adaptive'];
    const v4AspectRatio = v4AllowedRatios.includes(ratio) ? ratio : (modelId === 'kling-4.5-preview' ? 'adaptive' : '16:9');

    // 2.5) Kling 4.5 Preview / Kling 4.0 官方新版 REST 架构（POST /text-to-video | /image-to-video | /omni-video/{modelId}，查任务 GET /tasks?task_ids=...）
    if (isKlingV4Next) {
      const options = { watermark_info: { enabled: Boolean(opts.watermark) } };
      // Kling 4.0 全能参考（有参考图或参考视频时走 /omni-video/kling-4.0，自动分配 image_N / video_N 供 @image_1 / @video_1 引用）
      if (modelId === 'kling-4.0' && (refImages.length > 0 || refVideos.length > 0)) {
        const contents = [];
        let imgIdx = 1;
        let vidIdx = 1;
        if (prompt) contents.push({ type: 'prompt', text: prompt });
        if (firstFrame) contents.push({ type: 'first_frame', id: `image_${imgIdx++}`, url: firstFrame });
        if (lastFrame) contents.push({ type: 'last_frame', id: `image_${imgIdx++}`, url: lastFrame });
        for (const img of refImages) contents.push({ type: 'refer_image', id: `image_${imgIdx++}`, url: img });
        const vidType = opts.klingVideoReferType === 'base' ? 'base_video' : 'feature_video';
        for (const vid of refVideos) contents.push({ type: vidType, id: `video_${vidIdx++}`, url: vid });
        const settings = {
          resolution: effectiveResolution,
          dynamic_range: 'sdr',
          duration: Number(duration),
          aspect_ratio: v4AspectRatio,
          audio: opts.klingKeepOriginalSound && refVideos.length ? 'original' : 'native',
        };
        return {
          endpoint: `${klingBase}/omni-video/${modelId}`,
          kind: 'kling-v2-task',
          payload: { contents, settings, options },
        };
      }

      // 图生视频（有首帧时走 /image-to-video/{modelId}，自动分配 image_1 / image_2 供 @image_1 / @image_2 引用，不传 aspect_ratio）
      if (firstFrame) {
        const contents = [];
        if (prompt) contents.push({ type: 'prompt', text: prompt });
        contents.push({ type: 'first_frame', id: 'image_1', url: firstFrame });
        if (lastFrame) contents.push({ type: 'last_frame', id: 'image_2', url: lastFrame });
        const settings = {
          resolution: effectiveResolution,
          duration: Number(duration),
          ...(modelId === 'kling-4.5-preview' ? { prompt_mode: precisionFlag ? 'precision' : 'director' } : { dynamic_range: 'sdr' }),
        };
        return {
          endpoint: `${klingBase}/image-to-video/${modelId}`,
          kind: 'kling-v2-task',
          payload: { contents, settings, options },
        };
      }

      // 文生视频：POST /text-to-video/{modelId}
      const settings = {
        resolution: effectiveResolution,
        aspect_ratio: modelId === 'kling-4.0' && v4AspectRatio === 'adaptive' ? '16:9' : v4AspectRatio,
        duration: Number(duration),
        ...(modelId === 'kling-4.5-preview' ? { prompt_mode: precisionFlag ? 'precision' : 'director' } : { dynamic_range: 'sdr' }),
      };
      return {
        endpoint: `${klingBase}/text-to-video/${modelId}`,
        kind: 'kling-v2-task',
        payload: { prompt, settings, options },
      };
    }

    // 3) 全能参考 / 视频编辑（Kling 3.0 Omni 默认走 omni-video；其他支持模型带参考视频时走 omni-video）：POST /v1/videos/omni-video
    if (forceOmniEndpoint || (supportsOmniVideo && refVideos.length > 0)) {
      const referType = opts.klingVideoReferType === 'base' ? 'base' : 'feature';
      const keepSound = opts.klingKeepOriginalSound ? 'yes' : 'no';
      const imageList = [];
      if (firstFrame) imageList.push({ image_url: firstFrame, type: 'first_frame' });
      if (lastFrame) imageList.push({ image_url: lastFrame, type: 'end_frame' });
      for (const img of refImages) imageList.push({ image_url: img });
      const payload = {
        model_name: modelId,
        prompt,
        aspect_ratio: aspectRatio,
        duration: String(duration),
        resolution: effectiveResolution,
        mode,
        sound: opts.generateAudio !== false ? 'on' : 'off',
      };
      if (refVideos.length) {
        payload.video_list = refVideos.map((v) => ({
          video_url: v,
          refer_type: referType,
          keep_original_sound: keepSound,
        }));
      }
      if (imageList.length) payload.image_list = imageList;
      if (typeof opts.negativePrompt === 'string' && opts.negativePrompt.trim()) {
        payload.negative_prompt = opts.negativePrompt.trim().slice(0, 2500);
      }
      if (opts.cfgScale !== undefined && Number.isFinite(Number(opts.cfgScale))) {
        payload.cfg_scale = Math.max(0, Math.min(1, Number(opts.cfgScale)));
      }
      if (precisionFlag) payload.precision_mode = true;
      if (draftFlag) payload.draft = true;
      return {
        endpoint: `${klingBase}/v1/videos/omni-video`,
        kind: 'omni-video',
        payload,
      };
    }

    // 4) 标准文生 / 图生视频：POST /v1/videos/text2video | image2video
    const isI2v = Boolean(firstFrame);
    const kind = isI2v ? 'image2video' : 'text2video';
    const payload = {
      model_name: modelId,
      prompt,
      aspect_ratio: aspectRatio,
      duration: String(duration),
      resolution: effectiveResolution,
      mode,
      sound: opts.generateAudio !== false ? 'on' : 'off',
    };
    if (typeof opts.negativePrompt === 'string' && opts.negativePrompt.trim()) {
      payload.negative_prompt = opts.negativePrompt.trim().slice(0, 2500);
    }
    if (opts.cfgScale !== undefined && Number.isFinite(Number(opts.cfgScale))) {
      payload.cfg_scale = Math.max(0, Math.min(1, Number(opts.cfgScale)));
    }
    const camCtrl = buildKlingCameraControl(opts.klingCameraControl);
    if (camCtrl) payload.camera_control = camCtrl;
    if (precisionFlag) payload.precision_mode = true;
    if (draftFlag) payload.draft = true;
    if (firstFrame) payload.image = firstFrame;
    if (lastFrame) payload.image_tail = lastFrame;
    if (refImages.length && !firstFrame) payload.reference_images = refImages;
    return {
      endpoint: `${klingBase}/v1/videos/${kind}`,
      kind,
      payload,
    };
  }

  if (providerKey === 'minimax') {
    const isH3V2 = /^MiniMax-H3/i.test(modelId);
    // MiniMax-H3 专属：768P → 2K 升清重生成（POST /v2/video_regeneration，¥0.30/s）
    if (isH3V2 && opts.minimaxRegenFrom) {
      return {
        endpoint: 'https://api.minimax.cn/v2/video_regeneration',
        kind: 'minimax-v2',
        payload: {
          model: 'MiniMax-H3',
          source_task_id: String(opts.minimaxRegenFrom).trim(),
        },
      };
    }
    if (isH3V2) {
      const content = [];
      if (prompt) content.push({ type: 'text', text: prompt });
      const hasRefs = refImages.length || refVideos.length || refAudios.length;
      if (hasRefs) {
        for (const img of refImages) content.push({ type: 'image_url', image_url: { url: img }, role: 'reference_image' });
        for (const vid of refVideos) content.push({ type: 'video_url', video_url: { url: vid }, role: 'reference_video' });
        for (const aud of refAudios) content.push({ type: 'audio_url', audio_url: { url: aud }, role: 'reference_audio' });
      } else {
        if (firstFrame) content.push({ type: 'image_url', image_url: { url: firstFrame }, role: 'first_frame' });
        if (lastFrame) content.push({ type: 'image_url', image_url: { url: lastFrame }, role: 'last_frame' });
      }
      const isT2v = !hasRefs && !firstFrame && !lastFrame;
      const allowedRatios = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16', 'adaptive'];
      let targetRatio = allowedRatios.includes(ratio) ? ratio : '16:9';
      // 官方硬规：V2 文生视频与 MiniMax-H3-Lite 的 R2V 均不支持 adaptive，自动兜底为 16:9
      if ((isT2v || (modelId === 'MiniMax-H3-Lite' && hasRefs)) && targetRatio === 'adaptive') {
        targetRatio = '16:9';
      }
      const payload = {
        model: modelId,
        content,
        resolution: resolution.toUpperCase(),
        duration: Number(duration),
        ratio: targetRatio,
        generate_audio: opts.generateAudio !== false,
        aigc_watermark: Boolean(opts.watermark),
      };
      if (modelId === 'MiniMax-H3-Max' && opts.minimaxExpansionMode && ['disabled', 'balanced', 'quality'].includes(opts.minimaxExpansionMode)) {
        payload.extra = { prompt_expansion_mode: opts.minimaxExpansionMode };
      }
      return {
        endpoint: 'https://api.minimax.cn/v2/video_generation',
        kind: 'minimax-v2',
        payload,
      };
    }

    // 历史 V1 系列（MiniMax-Hailuo-2.3 / 02 / S2V-01）
    const promptOptimizer = opts.promptOptimizer !== false;
    const payload = {
      model: modelId,
      prompt,
      duration: Number(duration),
      resolution: resolution.toUpperCase(),
      prompt_optimizer: promptOptimizer,
      aigc_watermark: Boolean(opts.watermark),
      ...(promptOptimizer && opts.fastPretreatment ? { fast_pretreatment: true } : {}),
    };
    if (firstFrame) payload.first_frame_image = firstFrame;
    if (lastFrame) payload.last_frame_image = lastFrame;
    if (refImages.length) {
      payload.subject_reference = refImages.map((img) => ({ type: 'character', image: [img] }));
    }
    return {
      endpoint: 'https://api.minimax.cn/v1/video_generation',
      kind: 'minimax-v1',
      payload,
    };
  }

  if (providerKey === 'runway') {
    // 1) Aleph 2.0 视频编辑：POST /v1/video_to_video
    if (modelId === 'aleph2') {
      const videoUri = refVideos[0];
      if (!videoUri) throw new Error('Runway Aleph 2.0 视频编辑需要先在「音视频」标签页添加 1 段公网参考视频（≤30s）');
      const payload = {
        model: 'aleph2',
        videoUri,
        ...(prompt ? { promptText: prompt.slice(0, 1000) } : {}),
        ...(ratio && ['16:9', '4:3', '3:2', '1:1', '2:3', '3:4', '9:16', '21:9'].includes(ratio) ? { targetAspectRatio: ratio } : {}),
        ...(refImages.length ? { keyframes: refImages.slice(0, 5).map((uri, i) => ({ uri, seconds: i === 0 ? 0 : i })) } : {}),
        ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
      };
      return {
        endpoint: 'https://api.dev.runwayml.com/v1/video_to_video',
        kind: 'video_to_video',
        payload,
      };
    }

    // 2) Act-Two 角色表演驱动：POST /v1/character_performance
    if (modelId === 'act_two') {
      if (!firstFrame || !refVideos[0]) {
        throw new Error('Runway Act-Two 需要同时提供「首帧（目标角色图）」与「参考视频（3–30s 一镜到底驱动视频）」');
      }
      const payload = {
        model: 'act_two',
        character: { type: 'image', uri: firstFrame },
        reference: { type: 'video', uri: refVideos[0] },
        ratio: runwayRatioOf(ratio),
        bodyControl: true,
        expressionIntensity: 3,
        ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
      };
      return {
        endpoint: 'https://api.dev.runwayml.com/v1/character_performance',
        kind: 'character_performance',
        payload,
      };
    }

    // 3) Gen-4.5 / Gen-4 Turbo 文生与首帧图生
    const isI2v = Boolean(firstFrame);
    const kind = isI2v ? 'image_to_video' : 'text_to_video';
    let rwRatio = runwayRatioOf(ratio);
    // 官方硬规：gen4.5 T2V 仅支持 1280:720 与 720:1280
    if (modelId === 'gen4.5' && !isI2v && rwRatio !== '1280:720' && rwRatio !== '720:1280') {
      rwRatio = ratio === '9:16' || ratio === '3:4' ? '720:1280' : '1280:720';
    }
    const payload = {
      model: modelId,
      ...(prompt ? { promptText: prompt.slice(0, 1000) } : {}),
      ratio: rwRatio,
      duration: Number(duration),
      ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
    };
    if (firstFrame) payload.promptImage = firstFrame;
    return {
      endpoint: `https://api.dev.runwayml.com/v1/${kind}`,
      kind,
      payload,
    };
  }

  throw new Error(`暂未实现厂商适配器：${providerKey}`);
}

/* ---------------- 真实提交、查询与轮询 ---------------- */

export async function createProviderVideoTask(providerKey, { opts, credentials }) {
  const built = buildProviderVideoPayload(providerKey, { ...opts, credentials });

  if (providerKey === 'dashscope') {
    const baseUrl = resolveDashscopeBaseUrl(built.payload.model, credentials, { strict: true });
    const endpoint = `${baseUrl}/api/v1/services/aigc/video-generation/video-synthesis`;
    const res = await httpJson(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credentials.dashscopeApiKey}`,
        'X-DashScope-Async': 'enable',
      },
      body: built.payload,
      retries: 0,
      label: '阿里云百炼建任务',
    });
    const id = res?.output?.task_id || res?.task_id;
    if (!id) throw new Error('阿里云百炼未返回 task_id：' + JSON.stringify(res));
    return { id, meta: { kind: built.kind, baseUrl }, payload: built.payload, raw: res };
  }

  if (providerKey === 'kling') {
    const token = credentials.klingApiKey || signKlingJwt(credentials.klingAccessKey, credentials.klingSecretKey);
    const res = await httpJson(built.endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: built.payload,
      retries: 0,
      label: '快手可灵建任务',
    });
    const id = res?.data?.id || res?.data?.task_id || res?.task_id;
    if (!id) throw new Error('快手可灵未返回 task_id：' + JSON.stringify(res));
    return { id, meta: { kind: built.kind }, payload: built.payload, raw: res };
  }

  if (providerKey === 'minimax') {
    const res = await httpJson(built.endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${credentials.minimaxApiKey}` },
      body: built.payload,
      retries: 0,
      label: '海螺 MiniMax 建任务',
    });
    const id = res?.task_id;
    if (!id) throw new Error('海螺 MiniMax 未返回 task_id：' + JSON.stringify(res));
    return { id, meta: { kind: built.kind || 'minimax-v2' }, payload: built.payload, raw: res };
  }

  if (providerKey === 'runway') {
    if (built.payload.model === 'gen4_turbo' && !built.payload.promptImage) {
      throw new Error('Runway Gen-4 Turbo 仅支持图生视频（Image-to-Video），请先在「首尾帧」中上传首帧图。');
    }
    const res = await httpJson(built.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credentials.runwayApiKey}`,
        'X-Runway-Version': '2024-11-06',
      },
      body: built.payload,
      retries: 0,
      label: 'Runway 建任务',
    });
    const id = res?.id;
    if (!id) throw new Error('Runway 未返回任务 ID：' + JSON.stringify(res));
    return { id, meta: { kind: built.kind }, payload: built.payload, raw: res };
  }

  throw new Error(`暂未实现厂商适配器：${providerKey}`);
}

export async function queryProviderVideoTask(providerKey, { id, meta = {}, credentials }) {
  if (providerKey === 'dashscope') {
    const region = String(credentials?.dashscopeRegion || 'cn-beijing').trim() || 'cn-beijing';
    const fallbackBase = isDashscopeTokenPlanKey(credentials?.dashscopeApiKey)
      ? `https://token-plan.${region}.maas.aliyuncs.com`
      : 'https://dashscope.aliyuncs.com';
    const baseUrl = meta.baseUrl || fallbackBase;
    const res = await httpJson(`${baseUrl}/api/v1/tasks/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${credentials.dashscopeApiKey}` },
      label: '阿里云百炼查任务',
    });
    const st = String(res?.output?.task_status || '').toUpperCase();
    if (st === 'SUCCEEDED') {
      return { id, status: 'succeeded', videoUrl: res?.output?.video_url || null, raw: res };
    }
    if (st === 'FAILED' || st === 'CANCELED') {
      return { id, status: 'failed', error: res?.output?.message || res?.message || st, raw: res };
    }
    return { id, status: st === 'PENDING' ? 'queued' : 'running', raw: res };
  }

  if (providerKey === 'kling') {
    const token = credentials.klingApiKey || signKlingJwt(credentials.klingAccessKey, credentials.klingSecretKey);
    const kind = meta.kind || 'text2video';
    const klingBase = resolveKlingBaseUrl(credentials);

    // 新版 REST 接口（Kling 4.5 Preview / Kling 4.0 / 样片生正片）：GET /tasks?task_ids={id}
    if (kind === 'kling-v2-task') {
      const res = await httpJson(`${klingBase}/tasks?task_ids=${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}` },
        label: '快手可灵查任务',
      });
      const item = Array.isArray(res?.data) ? res.data[0] : res?.data;
      const st = String(item?.status || '').toLowerCase();
      if (st === 'succeeded' || st === 'succeed') {
        const out0 = item?.outputs?.[0] || null;
        const uri = out0?.url || out0?.watermark_url || null;
        const klingVideoId = out0?.id || null;
        return { id, status: uri ? 'succeeded' : 'failed', videoUrl: uri, klingVideoId, error: uri ? null : '未返回视频 URL', raw: res };
      }
      if (st === 'failed') {
        return { id, status: 'failed', error: item?.message || '可灵任务失败', raw: res };
      }
      return { id, status: st === 'submitted' ? 'queued' : 'running', raw: res };
    }

    // 旧版 v1 接口（Kling 3.0 / 3.0 Omni / video-extend / lip-sync）
    const res = await httpJson(`${klingBase}/v1/videos/${kind}/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
      label: '快手可灵查任务',
    });
    const st = String(res?.data?.task_status || '').toLowerCase();
    if (st === 'succeed' || st === 'succeeded') {
      const firstVid = res?.data?.task_result?.videos?.[0] || null;
      const uri = firstVid?.url || null;
      const klingVideoId = firstVid?.id || null;
      return { id, status: uri ? 'succeeded' : 'failed', videoUrl: uri, klingVideoId, error: uri ? null : '未返回视频 URL', raw: res };
    }
    if (st === 'failed') {
      return { id, status: 'failed', error: res?.data?.task_status_msg || '可灵任务失败', raw: res };
    }
    return { id, status: st === 'submitted' ? 'queued' : 'running', raw: res };
  }

  if (providerKey === 'minimax') {
    if (meta.kind === 'minimax-v2') {
      const res = await httpJson(`https://api.minimax.cn/v2/query/video_generation/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${credentials.minimaxApiKey}` },
        label: '海螺 MiniMax V2 查任务',
      });
      const taskObj = res?.task || res;
      const st = String(taskObj?.status || '').toLowerCase();
      if (st === 'succeeded' || st === 'success') {
        const videoUrl = taskObj?.content?.url || taskObj?.url || null;
        return { id, status: videoUrl ? 'succeeded' : 'failed', videoUrl, error: videoUrl ? null : '未获取到成片链接', raw: res };
      }
      if (st === 'failed' || st === 'fail' || st === 'cancelled') {
        return { id, status: 'failed', error: taskObj?.error?.message || res?.base_resp?.status_msg || `海螺任务 ${st}`, raw: res };
      }
      return { id, status: st === 'queued' ? 'queued' : 'running', raw: res };
    }

    const res = await httpJson(`https://api.minimax.cn/v1/query/video_generation?task_id=${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${credentials.minimaxApiKey}` },
      label: '海螺 MiniMax 查任务',
    });
    const st = String(res?.status || '').toLowerCase();
    if (st === 'success' || st === 'succeeded') {
      let videoUrl = res?.video_url || null;
      if (!videoUrl && res?.file_id) {
        const fileRes = await httpJson(
          `https://api.minimax.cn/v1/files/retrieve?file_id=${encodeURIComponent(res.file_id)}`,
          { headers: { Authorization: `Bearer ${credentials.minimaxApiKey}` }, label: '海螺获取成片链接' },
        );
        videoUrl = fileRes?.file?.download_url || null;
      }
      return { id, status: videoUrl ? 'succeeded' : 'failed', videoUrl, error: videoUrl ? null : '未获取到成片下载链接', raw: res };
    }
    if (st === 'fail' || st === 'failed') {
      return { id, status: 'failed', error: res?.base_resp?.status_msg || '海螺任务失败', raw: res };
    }
    return { id, status: st === 'queueing' || st === 'preparing' ? 'queued' : 'running', raw: res };
  }

  if (providerKey === 'runway') {
    const res = await httpJson(`https://api.dev.runwayml.com/v1/tasks/${encodeURIComponent(id)}`, {
      headers: {
        Authorization: `Bearer ${credentials.runwayApiKey}`,
        'X-Runway-Version': '2024-11-06',
      },
      label: 'Runway 查任务',
    });
    const st = String(res?.status || '').toUpperCase();
    if (st === 'SUCCEEDED') {
      const uri = Array.isArray(res?.output) ? res.output[0] : res?.output || null;
      return { id, status: uri ? 'succeeded' : 'failed', videoUrl: uri, error: uri ? null : 'Runway 未返回视频链接', raw: res };
    }
    if (st === 'FAILED' || st === 'CANCELLED') {
      return { id, status: 'failed', error: res?.failure || res?.failureCode || st, raw: res };
    }
    return { id, status: st === 'PENDING' ? 'queued' : 'running', raw: res };
  }

  throw new Error(`暂未实现厂商适配器：${providerKey}`);
}

/**
 * 列出可灵账号下最近的视频任务（官方 v1 列表接口，全部为 GET 只读，不产生计费）。
 * 说明：新版 /tasks 必须带 task_ids，无法罗列；v1 的 5 个列表接口能列出同一账号的新旧任务。
 */
const KLING_LIST_KINDS = ['text2video', 'image2video', 'omni-video', 'video-extend', 'lip-sync'];

function mapKlingListStatus(st) {
  const s = String(st || '').toLowerCase();
  if (s === 'succeed' || s === 'succeeded' || s === 'success') return 'succeeded';
  if (s === 'failed') return 'failed';
  if (s === 'submitted') return 'queued';
  if (s === 'processing' || s === 'running') return 'running';
  return s || 'queued';
}

export async function listKlingTasks({ credentials, pageSize = 20, kinds = KLING_LIST_KINDS } = {}) {
  const token = credentials.klingApiKey || signKlingJwt(credentials.klingAccessKey, credentials.klingSecretKey);
  const base = resolveKlingBaseUrl(credentials);
  const items = [];
  const errors = [];
  await Promise.all(
    kinds.map(async (kind) => {
      try {
        const res = await httpJson(`${base}/v1/videos/${kind}?pageNum=1&pageSize=${encodeURIComponent(String(pageSize))}`, {
          headers: { Authorization: `Bearer ${token}` },
          retries: 1,
          label: '快手可灵任务列表',
        });
        for (const it of Array.isArray(res?.data) ? res.data : []) {
          const vid = it?.task_result?.videos?.[0] || null;
          const createdMs = Number(it?.created_at) || 0;
          const id = String(it?.task_id || '');
          if (!id) continue;
          items.push({
            id,
            provider: 'kling',
            model: null,
            status: mapKlingListStatus(it?.task_status),
            created_at: createdMs ? Math.floor(createdMs / 1000) : 0,
            updated_at: it?.updated_at ? Math.floor(Number(it.updated_at) / 1000) : undefined,
            resolution: null,
            ratio: null,
            duration: vid?.duration ? Math.round(Number(vid.duration)) : null,
            draft: false,
            klingTaskKind: kind,
            klingVideoId: vid?.id || null,
            error: it?.task_status_msg || null,
            content: vid?.url ? { video_url: vid.url } : null,
            source: 'kling-list',
          });
        }
      } catch (err) {
        errors.push({ kind, error: err.message });
      }
    }),
  );
  return { items, errors };
}

export async function waitProviderVideoTask(
  providerKey,
  { id, meta, credentials, timeoutMs = 20 * 60 * 1000, minInterval = 3500, maxInterval = 12000, onTick } = {},
) {
  const started = Date.now();
  let interval = minInterval;
  while (true) {
    const task = await queryProviderVideoTask(providerKey, { id, meta, credentials });
    const elapsedMs = Date.now() - started;
    if (onTick) onTick(task, elapsedMs);
    if (['succeeded', 'failed'].includes(task.status)) return task;
    if (elapsedMs >= timeoutMs) {
      const err = new Error(`等待超时（>${Math.round(timeoutMs / 1000)}s），任务 ID：${id}`);
      err.code = 'TIMEOUT';
      throw err;
    }
    await sleep(interval);
    interval = Math.min(maxInterval, Math.round(interval * 1.25));
  }
}

export async function downloadProviderVideo(url, dir, filename, headers = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, filename);
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`下载视频失败 HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(target, buf);
  return target;
}

/** MiniMax-H3 专属：官方多模态上下文提示词扩写（POST /v2/h3_context_ir + 轮询返回扩写后的结构化导演 Prompt）。 */
export function buildMinimaxContextIrPayload(opts = {}) {
  const prompt = String(opts.prompt || '').trim();
  const firstFrame = opts.firstFrame ? toRef(opts.firstFrame) : null;
  const lastFrame = opts.lastFrame ? toRef(opts.lastFrame) : null;
  const refImages = resolveRefList(opts.refImages);
  const refVideos = resolveRefList(opts.refVideos);
  const refAudios = resolveRefList(opts.refAudios);
  const content = [];
  if (prompt) content.push({ type: 'text', text: prompt });
  const hasRefs = refImages.length || refVideos.length || refAudios.length;
  if (hasRefs) {
    for (const img of refImages) content.push({ type: 'image_url', image_url: { url: img }, role: 'reference_image' });
    for (const vid of refVideos) content.push({ type: 'video_url', video_url: { url: vid }, role: 'reference_video' });
    for (const aud of refAudios) content.push({ type: 'audio_url', audio_url: { url: aud }, role: 'reference_audio' });
  } else {
    if (firstFrame) content.push({ type: 'image_url', image_url: { url: firstFrame }, role: 'first_frame' });
    if (lastFrame) content.push({ type: 'image_url', image_url: { url: lastFrame }, role: 'last_frame' });
  }
  if (!content.length) throw new Error('H3-Context-IR 扩写至少需要填写提示词或提供参考素材');
  const isT2v = !hasRefs && !firstFrame && !lastFrame;
  const allowedRatios = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16', 'adaptive'];
  let ratio = allowedRatios.includes(opts.ratio) ? opts.ratio : '16:9';
  if (isT2v && ratio === 'adaptive') ratio = '16:9';
  const duration = Math.max(4, Math.min(15, Number(opts.duration) || 6));
  return {
    endpoint: 'https://api.minimax.cn/v2/h3_context_ir',
    payload: { model: 'MiniMax-H3', content, duration, ratio },
  };
}

export async function runMinimaxH3ContextIr({ opts, credentials, timeoutMs = 120 * 1000 }) {
  const built = buildMinimaxContextIrPayload(opts);
  const created = await httpJson(built.endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${credentials.minimaxApiKey}` },
    body: built.payload,
    retries: 0,
    label: '海螺 H3-Context-IR 扩写',
  });
  const taskId = created?.task_id;
  if (!taskId) throw new Error('H3-Context-IR 未返回 task_id：' + JSON.stringify(created));
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    await sleep(1800);
    const res = await httpJson(`https://api.minimax.cn/v2/query/video_generation/${encodeURIComponent(taskId)}`, {
      headers: { Authorization: `Bearer ${credentials.minimaxApiKey}` },
      label: '海螺 H3-Context-IR 查状态',
    });
    const taskObj = res?.task || res;
    const st = String(taskObj?.status || '').toLowerCase();
    if (st === 'succeeded' || st === 'success') {
      const expanded = taskObj?.content?.prompt || taskObj?.prompt || '';
      if (!expanded) throw new Error('H3-Context-IR 返回成功但未包含扩写提示词：' + JSON.stringify(res));
      return { taskId, prompt: expanded, raw: res };
    }
    if (st === 'failed' || st === 'fail' || st === 'cancelled') {
      throw new Error(taskObj?.error?.message || res?.base_resp?.status_msg || `H3-Context-IR 失败（${st}）`);
    }
  }
  throw new Error(`H3-Context-IR 等待超时，任务 ID：${taskId}`);
}

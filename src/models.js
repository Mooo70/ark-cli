// 模型目录：唯一的模型 ID 事实来源。改模型只改这里，不要在别处硬编码 ID。
// 价格单位：元/秒（16:9 基准，各比例像素数接近，可近似通用）。数据源见 docs/seedance-2-5.md。
//
// 元/秒 的推导（官方只给「元/百万 token」+ token 用量公式，除 2.5 外没有现成每秒价）：
//   tokens/s = 宽 × 高 × 帧率 / 1024
//   元/秒   = tokens/s × token单价 / 1e6
// 尺寸与帧率：480p 854×480、720p 1280×720、1080p 1920×1080、4k 3840×2160，均 24fps。
// 已用 2.5 官方价格示例四点校验：480p 0.6725→0.67、720p 1.512→1.51、1080p 3.7422→3.74、4k 6.0264→6.03（全部吻合）。
// 2.5-flash 两点校验：480p 0.4419→0.44（5s 2.21）、720p 0.9936→0.99（5s 4.97）（全部吻合）。
// 表中数值按「输入不含视频」计，属保守上界；带参考视频时 token 单价更低。

const VOLC_CAPS = {
  firstFrame: true,
  lastFrame: true,
  refImages: true,
  refVideos: true,
  refAudios: true,
  arkAssetUrl: true,
  requireFirstFrame: false,
  seed: true,
  watermark: true,
  negativePrompt: false,
  taskType: true,
  outputFormat: true,
  expires: true,
  priority: true,
  callback: true,
  safetyId: true,
  cameraFixed: true,
  returnLastFrame: true,
  promptExtend: false,
  shotType: false,
  cfgScale: false,
  klingMode: false,
  promptOptimizer: false,
  fastPretreatment: false,
};

export const MODELS = {
  'seedance-2.5': {
    id: 'doubao-seedance-2-5-260628',
    label: 'Doubao-Seedance-2.5',
    provider: 'volcengine',
    resolutions: ['480p', '720p', '1080p', '4k'],
    ratios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive'],
    duration: { min: 4, max: 30, auto: -1 },
    audio: true,
    draft: true,
    limits: { images: 30, videos: 10, audios: 10 },
    capabilities: { ...VOLC_CAPS },
    pricePerSecond: { '480p': 0.672, '720p': 1.512, '1080p': 3.742, '4k': 6.026 },
  },
  'seedance-2.5-flash': {
    id: 'doubao-seedance-2-5-flash-261115',
    label: 'Doubao-Seedance-2.5-flash',
    provider: 'volcengine',
    // 官方能力表：2.5-flash 支持 480p / 720p，4-30s，支持 mp4/mov，不支持 draft 样片
    resolutions: ['480p', '720p'],
    ratios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive'],
    duration: { min: 4, max: 30, auto: -1 },
    audio: true,
    draft: false,
    limits: { images: 10, videos: 5, audios: 5 },
    capabilities: { ...VOLC_CAPS },
    pricePerSecond: { '480p': 0.442, '720p': 0.994 },
  },
  'seedance-2.0': {
    id: 'doubao-seedance-2-0-260128',
    label: 'Doubao-Seedance-2.0',
    provider: 'volcengine',
    resolutions: ['480p', '720p', '1080p', '4k'],
    ratios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive'],
    duration: { min: 4, max: 15, auto: -1 },
    audio: true,
    draft: false,
    capabilities: { ...VOLC_CAPS },
    pricePerSecond: { '480p': 0.442, '720p': 0.994, '1080p': 2.479, '4k': 5.054 },
  },
  'seedance-2.0-fast': {
    id: 'doubao-seedance-2-0-fast-260128',
    label: 'Doubao-Seedance-2.0-fast',
    provider: 'volcengine',
    // 官方能力表：2.0-fast 只支持 480p / 720p（无 1080p、无 4k）
    resolutions: ['480p', '720p'],
    ratios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive'],
    duration: { min: 4, max: 15, auto: -1 },
    audio: true,
    draft: false,
    capabilities: { ...VOLC_CAPS },
    pricePerSecond: { '480p': 0.355, '720p': 0.799 },
  },
  'seedance-2.0-mini': {
    id: 'doubao-seedance-2-0-mini-260615',
    label: 'Doubao-Seedance-2.0-mini',
    provider: 'volcengine',
    resolutions: ['480p', '720p'],
    ratios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive'],
    duration: { min: 4, max: 15, auto: -1 },
    audio: true,
    draft: false,
    capabilities: { ...VOLC_CAPS },
    pricePerSecond: { '480p': 0.221, '720p': 0.497 },
  },

  /* ---------------- 阿里云百炼：HappyWan & 通义万相 Wan ---------------- */
  'happywan-1.0': {
    id: 'happywan',
    label: 'HappyWan（阿里旗舰）',
    provider: 'dashscope',
    requiresWorkspace: true,
    resolutions: ['480p', '720p', '1080p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
    duration: { min: 2, max: 45, auto: -1 },
    audio: true,
    draft: false,
    limits: { images: 50, videos: 10, audios: 10 },
    capabilities: {
      firstFrame: true, lastFrame: true, refImages: true, refVideos: true, refAudios: true,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: true, watermark: true, negativePrompt: false,
      promptExtend: false, shotType: false, cfgScale: false, klingMode: false, promptOptimizer: false, fastPretreatment: false,
    },
    pricePerSecond: { '480p': 0.3, '720p': 0.6, '1080p': 1.2 },
    note: '阿里云百炼 HappyWan 标准版（需填业务空间 ID）：2–45s（支持 -1 智能时长）、最多 50 图 + 10 视频 + 10 音频（与首尾帧互斥）',
  },
  'happywan-prime': {
    id: 'happywan-prime',
    label: 'HappyWan Prime（加速旗舰 · 4K）',
    provider: 'dashscope',
    requiresWorkspace: true,
    resolutions: ['480p', '720p', '1080p', '4k'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
    duration: { min: 2, max: 45, auto: -1 },
    audio: true,
    draft: false,
    limits: { images: 50, videos: 10, audios: 10 },
    capabilities: {
      firstFrame: true, lastFrame: true, refImages: true, refVideos: true, refAudios: true,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: true, watermark: true, negativePrompt: false,
      promptExtend: false, shotType: false, cfgScale: false, klingMode: false, promptOptimizer: false, fastPretreatment: false,
    },
    pricePerSecond: { '480p': 0.45, '720p': 0.9, '1080p': 1.8, '4k': 3.3 },
    note: '阿里云百炼 HappyWan 优速版（需填业务空间 ID）：2–45s 全模态参考，额外支持 4K 输出（¥3.3/s）',
  },
  'wan-3.0': {
    id: 'wan3.0-video',
    label: '通义万相 Wan 3.0',
    provider: 'dashscope',
    requiresWorkspace: true,
    resolutions: ['480p', '720p', '1080p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
    duration: { min: 2, max: 30, auto: 5 },
    audio: true,
    draft: false,
    limits: { images: 10, videos: 5, audios: 5 },
    capabilities: {
      firstFrame: true, lastFrame: true, refImages: true, refVideos: true, refAudios: true,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: true, watermark: true, negativePrompt: false,
      promptExtend: true, shotType: false, cfgScale: false, klingMode: false, promptOptimizer: false, fastPretreatment: false,
    },
    pricePerSecond: { '480p': 0.3, '720p': 0.6, '1080p': 1.2 },
    note: '阿里云百炼通义万相 3.0（需填业务空间 ID）：2–30s、最多 10 图 + 5 视频 + 5 音频（合计 ≤20），支持智能扩写',
  },
  'wan-2.6': {
    id: 'wan2.6-t2v',
    label: '通义万相 Wan 2.6',
    provider: 'dashscope',
    requiresWorkspace: false,
    resolutions: ['720p', '1080p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
    duration: { min: 2, max: 15, auto: 5 },
    audio: true,
    draft: false,
    limits: { images: 0, videos: 0, audios: 0 },
    capabilities: {
      firstFrame: true, lastFrame: false, refImages: false, refVideos: false, refAudios: false,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: true, watermark: true, negativePrompt: true,
      promptExtend: true, shotType: true, cfgScale: false, klingMode: false, promptOptimizer: false, fastPretreatment: false,
    },
    pricePerSecond: { '720p': 0.6, '1080p': 1.0 },
    note: '阿里云百炼通义万相 2.6（公共域名免填空间 ID）：720P / 1080P、2–15s，支持单/多镜头、智能扩写与独立负向词',
  },

  /* ---------------- 快手可灵 Kling ---------------- */
  'kling-4.5-preview': {
    id: 'kling-4.5-preview',
    label: '可灵 Kling 4.5 Preview',
    provider: 'kling',
    resolutions: ['480p', '1080p'],
    ratios: ['adaptive', '16:9', '9:16', '1:1', '21:9', '4:3', '3:4'],
    duration: { min: 3, max: 45, auto: 5 },
    audio: true,
    draft: true,
    limits: { images: 2, videos: 0, audios: 0 },
    capabilities: {
      firstFrame: true, lastFrame: true, refImages: false, refVideos: false, refAudios: false,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: false, watermark: true, negativePrompt: false,
      promptExtend: false, shotType: false, cfgScale: false, klingMode: false,
      klingCameraControl: false, klingExtend: false, klingLipSync: false, klingTaskModes: false,
      klingOmniVideo: false, klingPrecisionMode: true,
      promptOptimizer: false, fastPretreatment: false,
    },
    pricePerSecond: { '480p': 0.30, '1080p': 1.20 },
    note: '快手可灵 4.5 Preview（官方新版 API）：3–45s 直出、480p 样片（¥0.3/s 特惠）→ 1080p 正片（¥1.2/s 特惠）、首尾帧、精准脚本模式（prompt_mode: precision）',
  },
  'kling-4.0': {
    id: 'kling-4.0',
    label: '可灵 Kling 4.0',
    provider: 'kling',
    resolutions: ['720p', '1080p', '4k'],
    ratios: ['adaptive', '16:9', '9:16', '1:1', '21:9', '4:3', '3:4'],
    duration: { min: 3, max: 30, auto: 5 },
    audio: true,
    draft: false,
    limits: { images: 10, videos: 5, audios: 0 },
    capabilities: {
      firstFrame: true, lastFrame: true, refImages: true, refVideos: true, refAudios: false,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: false, watermark: true, negativePrompt: false,
      promptExtend: false, shotType: false, cfgScale: false, klingMode: false,
      klingCameraControl: false, klingExtend: false, klingLipSync: false, klingTaskModes: false,
      klingOmniVideo: true, klingPrecisionMode: false,
      promptOptimizer: false, fastPretreatment: false,
    },
    pricePerSecond: { '720p': 1.00, '1080p': 1.50, '4k': 3.50 },
    note: '快手可灵 4.0（官方新版 API）：3–30s、720p / 1080p / 4K、文生 / 首尾帧 / 10 图 + 5 视频全能参考（omni-video/kling-4.0）',
  },
  'kling-3.0': {
    id: 'kling-v3',
    label: '可灵 Kling 3.0',
    provider: 'kling',
    resolutions: ['720p', '1080p', '4k'],
    ratios: ['16:9', '9:16', '1:1'],
    duration: { min: 5, max: 15, auto: 5 },
    audio: true,
    draft: false,
    limits: { images: 4, videos: 0, audios: 0 },
    capabilities: {
      firstFrame: true, lastFrame: true, refImages: true, refVideos: false, refAudios: false,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: false, watermark: false, negativePrompt: true,
      promptExtend: false, shotType: false, cfgScale: true, klingMode: true,
      klingCameraControl: true, klingExtend: true, klingLipSync: true, klingTaskModes: true,
      klingOmniVideo: false, klingPrecisionMode: false,
      promptOptimizer: false, fastPretreatment: false,
    },
    pricePerSecond: { '720p': 0.90, '1080p': 1.20, '4k': 3.00 },
    pricePerSecondSilent: { '720p': 0.60, '1080p': 0.80, '4k': 3.00 },
    note: '快手可灵 3.0（性价比主力）：支持 5–15s、720p / 1080p / 4K、首尾帧、结构化运镜、视频续拍与后期对口型',
  },
  'kling-omni': {
    id: 'kling-v3-omni',
    label: '可灵 Kling 3.0 Omni',
    provider: 'kling',
    resolutions: ['720p', '1080p', '4k'],
    ratios: ['16:9', '9:16', '1:1', '21:9'],
    duration: { min: 3, max: 30, auto: 5 },
    audio: true,
    draft: false,
    limits: { images: 10, videos: 5, audios: 0 },
    capabilities: {
      firstFrame: true, lastFrame: true, refImages: true, refVideos: true, refAudios: false,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: false, watermark: false, negativePrompt: true,
      promptExtend: false, shotType: false, cfgScale: true, klingMode: true,
      klingCameraControl: true, klingExtend: true, klingLipSync: true, klingTaskModes: true,
      klingOmniVideo: true, klingPrecisionMode: false,
      promptOptimizer: false, fastPretreatment: false,
    },
    pricePerSecond: { '720p': 0.80, '1080p': 1.00, '4k': 3.00 },
    pricePerSecondSilent: { '720p': 0.60, '1080p': 0.80, '4k': 3.00 },
    note: '快手可灵 Omni：支持 3–30s、10 图 + 5 视频全能参考/原片编辑、4K / 21:9、结构化运镜、续拍与对口型',
  },

  /* ---------------- 海螺 MiniMax ---------------- */
  'minimax-h3': {
    id: 'MiniMax-H3',
    label: '海螺 MiniMax-H3（最新最强旗舰 · 2K）',
    provider: 'minimax',
    resolutions: ['768p', '2k'],
    ratios: ['adaptive', '16:9', '9:16', '1:1', '21:9', '4:3', '3:4'],
    duration: { min: 4, max: 15, auto: 6 },
    audio: true,
    draft: false,
    limits: { images: 9, videos: 3, audios: 3 },
    capabilities: {
      firstFrame: true, lastFrame: true, refImages: true, refVideos: true, refAudios: true,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: false, watermark: true, negativePrompt: false,
      promptExtend: false, shotType: false, cfgScale: false, klingMode: false,
      promptOptimizer: false, fastPretreatment: false, minimaxExpansionMode: false,
      minimaxRegen2k: true, minimaxContextIr: true,
    },
    pricePerSecond: { '768p': 0.50, '2k': 0.80 },
    freeImageQuota: 5,
    extraImagePrice: 0.20,
    note: '海螺 MiniMax-H3（V2 最强旗舰）：4–15s、768P（¥0.5/s）/ 2K（¥0.8/s）、9图+3视+3音全模态参考、原生音画同步、官方 H3-Context-IR 扩写与 768P→2K 升清（¥0.3/s）',
  },
  'minimax-h3-highspeed': {
    id: 'MiniMax-H3-Highspeed',
    label: '海螺 MiniMax-H3-Highspeed（均衡主力）',
    provider: 'minimax',
    resolutions: ['480p', '768p'],
    ratios: ['adaptive', '16:9', '9:16', '1:1', '21:9', '4:3', '3:4'],
    duration: { min: 4, max: 15, auto: 6 },
    audio: true,
    draft: false,
    limits: { images: 9, videos: 3, audios: 3 },
    capabilities: {
      firstFrame: true, lastFrame: true, refImages: true, refVideos: true, refAudios: true,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: false, watermark: true, negativePrompt: false,
      promptExtend: false, shotType: false, cfgScale: false, klingMode: false,
      promptOptimizer: false, fastPretreatment: false, minimaxExpansionMode: false,
    },
    pricePerSecond: { '480p': 0.26, '768p': 0.40 },
    freeImageQuota: 5,
    extraImagePrice: 0.20,
    note: '海螺 H3-Highspeed（V2 均衡版）：兼顾速度与画质，4–15s、480P（¥0.26/s）/ 768P（¥0.40/s）、全模态参考与原生音频',
  },
  'minimax-h3-lite': {
    id: 'MiniMax-H3-Lite',
    label: '海螺 MiniMax-H3-Lite（最低成本抽卡）',
    provider: 'minimax',
    resolutions: ['480p', '768p'],
    ratios: ['16:9', '9:16', '1:1', '21:9', '4:3', '3:4'],
    duration: { min: 4, max: 15, auto: 6 },
    audio: true,
    draft: false,
    limits: { images: 9, videos: 3, audios: 3 },
    capabilities: {
      firstFrame: true, lastFrame: true, refImages: true, refVideos: true, refAudios: true,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: false, watermark: true, negativePrompt: false,
      promptExtend: false, shotType: false, cfgScale: false, klingMode: false,
      promptOptimizer: false, fastPretreatment: false, minimaxExpansionMode: false,
    },
    pricePerSecond: { '480p': 0.16, '768p': 0.26 },
    freeImageQuota: 5,
    extraImagePrice: 0.13,
    note: '海螺 H3-Lite（V2 轻量低价版）：480P 仅 ¥0.16/s、768P ¥0.26/s，适合创意试错与批量生成（不支持 adaptive 比例）',
  },
  'minimax-h3-max': {
    id: 'MiniMax-H3-Max',
    label: '海螺 MiniMax-H3-Max（极速多素材）',
    provider: 'minimax',
    resolutions: ['480p', '768p'],
    ratios: ['adaptive', '16:9', '9:16', '1:1', '21:9', '4:3', '3:4'],
    duration: { min: 5, max: 15, auto: 6 },
    audio: true,
    draft: false,
    limits: { images: 9, videos: 3, audios: 3 },
    capabilities: {
      firstFrame: true, lastFrame: true, refImages: true, refVideos: true, refAudios: true,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: false, watermark: true, negativePrompt: false,
      promptExtend: false, shotType: false, cfgScale: false, klingMode: false,
      promptOptimizer: false, fastPretreatment: false, minimaxExpansionMode: true,
    },
    pricePerSecond: { '480p': 0.33, '768p': 0.50 },
    freeImageQuota: 2,
    extraImagePrice: 0.50,
    note: '海螺 H3-Max（V2 极速版）：5–15s、480P（¥0.33/s）/ 768P（¥0.50/s），支持 prompt_expansion_mode（前 2 图免费）',
  },
  'minimax-hailuo-2.3': {
    id: 'MiniMax-Hailuo-2.3',
    label: '海螺 Hailuo 2.3（经典 V1 · 按条计费）',
    provider: 'minimax',
    resolutions: ['768p', '1080p'],
    ratios: ['16:9'],
    duration: { min: 6, max: 10, auto: 6 },
    audio: false,
    draft: false,
    limits: { images: 0, videos: 0, audios: 0 },
    capabilities: {
      firstFrame: true, lastFrame: false, refImages: false, refVideos: false, refAudios: false,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: false, watermark: true, negativePrompt: false,
      promptExtend: false, shotType: false, cfgScale: false, klingMode: false,
      promptOptimizer: true, fastPretreatment: true, minimaxExpansionMode: false,
    },
    pricePerVideo: { '768p_6': 2.00, '768p_10': 4.00, '1080p_6': 3.50 },
    pricePerSecond: { '768p': 0.333, '1080p': 0.583 },
    note: '海螺 Hailuo 2.3（V1 经典版，无原生音频，按条计费：768P 6s ¥2 / 10s ¥4，1080P 仅 6s ¥3.5）：支持 15 种方括号运镜与 prompt_optimizer',
  },

  /* ---------------- Runway ---------------- */
  'runway-gen4.5': {
    id: 'gen4_5',
    label: 'Runway Gen-4.5',
    provider: 'runway',
    resolutions: ['720p', '1080p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    duration: { min: 5, max: 10, auto: 5 },
    audio: false,
    draft: false,
    limits: { images: 0, videos: 0, audios: 0 },
    capabilities: {
      firstFrame: true, lastFrame: false, refImages: false, refVideos: false, refAudios: false,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: true, watermark: false, negativePrompt: false,
      promptExtend: false, shotType: false, cfgScale: false, klingMode: false, promptOptimizer: false, fastPretreatment: false,
    },
    pricePerSecond: { '720p': 0.86, '1080p': 0.86 },
    note: 'Runway Gen-4.5：支持文生与首帧图生、随机种子复现（无原生音频）',
  },
  'runway-gen4-turbo': {
    id: 'gen4_turbo',
    label: 'Runway Gen-4 Turbo',
    provider: 'runway',
    resolutions: ['720p', '1080p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
    duration: { min: 5, max: 10, auto: 5 },
    audio: false,
    draft: false,
    limits: { images: 0, videos: 0, audios: 0 },
    capabilities: {
      firstFrame: true, lastFrame: false, refImages: false, refVideos: false, refAudios: false,
      arkAssetUrl: false, requireFirstFrame: true,
      seed: true, watermark: false, negativePrompt: false,
      promptExtend: false, shotType: false, cfgScale: false, klingMode: false, promptOptimizer: false, fastPretreatment: false,
    },
    pricePerSecond: { '720p': 0.36, '1080p': 0.36 },
    note: 'Runway Gen-4 Turbo：仅支持首帧图生视频（必填首帧图），高速出片',
  },
};

export const DEFAULT_MODEL = 'seedance-2.5';

/** 接受别名（seedance-2.5 / 2.5 / happywan / wan3 / kling / hailuo / runway / 完整 model id）。 */
export function resolveModel(input) {
  if (!input) return { key: DEFAULT_MODEL, ...MODELS[DEFAULT_MODEL] };
  const raw = String(input).trim().toLowerCase();
  if (MODELS[raw]) return { key: raw, ...MODELS[raw] };
  const squeezed = raw.replace(/[\s._-]/g, '');
  for (const [key, m] of Object.entries(MODELS)) {
    if (key.replace(/[\s._-]/g, '') === squeezed) return { key, ...m };
    if (m.id.toLowerCase() === raw) return { key, ...m };
  }
  const aliases = {
    '25': 'seedance-2.5',
    '25flash': 'seedance-2.5-flash',
    '20': 'seedance-2.0',
    happywan: 'happywan-1.0',
    happywan10: 'happywan-1.0',
    wan: 'wan-3.0',
    wan3: 'wan-3.0',
    wan30: 'wan-3.0',
    wan26: 'wan-2.6',
    kling: 'kling-4.0',
    kling45: 'kling-4.5-preview',
    'kling-4.5': 'kling-4.5-preview',
    'kling-v4.5': 'kling-4.5-preview',
    'kling-v4-5': 'kling-4.5-preview',
    kling4: 'kling-4.0',
    kling3: 'kling-3.0',
    hailuo: 'minimax-h3',
    h3: 'minimax-h3',
    'h3-highspeed': 'minimax-h3-highspeed',
    'h3-lite': 'minimax-h3-lite',
    'h3-max': 'minimax-h3-max',
    'hailuo-2.3': 'minimax-hailuo-2.3',
    h3max: 'minimax-h3-max',
    runway: 'runway-gen4.5',
    gen45: 'runway-gen4.5',
    gen4turbo: 'runway-gen4-turbo',
  };
  if (aliases[squeezed]) {
    const k = aliases[squeezed];
    return { key: k, ...MODELS[k] };
  }
  // 未知 ID 直接透传，交给服务端校验（避免 CLI 成为新模型的瓶颈）
  return {
    key: 'custom',
    id: String(input).trim(),
    label: String(input).trim(),
    provider: 'volcengine',
    resolutions: null,
    ratios: null,
    duration: null,
    audio: null,
    draft: null,
    pricePerSecond: null,
  };
}

/** 估算费用（元）。返回 null 表示没有内置价格。 */
export function estimateCost(model, resolution, seconds) {
  const table = model.pricePerSecond;
  if (!table) return null;
  const rate = table[resolution];
  if (!rate) return null;
  return Math.round(rate * seconds * 100) / 100;
}

/* ---------------- 图片生成模型（Seedream 系列） ----------------
 * 接口与视频完全不同：POST /images/generations，同步返回，没有任务轮询。
 * 价格单位：元/张。数据源：官方「模型价格」页 + 模型详情页，采集于 2026-11。
 * 除 5.5 外输入图不计费；5.5 的输入参考图每张 0.05 元，输出图按像素分三档。
 * sizes 是官方「分辨率」档位；formats 是该模型可输出的图片格式。
 *
 * 5.5    doubao-seedream-5-5-261028       1K/1.5K/2K  png/jpeg  不支持组图  最多 10 张参考图  0.13 元/张起
 *        输出档位：≤261 万像素 0.13 / ≤463 万 0.23 / ≤830 万 0.52。加收输入图 0.05 元/张
 *   注意 2K 1:1 = 2048x2048（419 万像素）落在第二档，是 0.23 不是 0.13
 *
 * 5.0 有三条独立产品线，ID 与能力都不同，别混：
 *   flash  doubao-seedream-5-0-flash-260915  1K/1.5K/2K  png/jpeg  不支持组图  0.12 元/张（最快最便宜）
 *   pro    doubao-seedream-5-0-pro-260628    1K/1.5K/2K  png/jpeg  不支持组图  0.30 元/张起
 *   lite   doubao-seedream-5-0-260128        2K/3K/4K    png/jpeg  支持组图    0.22 元/张（官方标注即将下线）
 * 开通状态与模型是否存在是两件事：控制台显示「已开通」但不在本表里，下拉就不会出现——按 ID 补一条即可。
 * 注意：4.0 的旧 ID doubao-seedream-4-0-250828 已下线（实测 404），主线换成 20260415。
 */
export const IMAGE_MODELS = {
  'seedream-5.5': {
    id: 'doubao-seedream-5-5-261028',
    label: 'Doubao-Seedream-5.5',
    sizes: ['1K', '1.5K', '2K'],
    formats: ['png', 'jpeg'],
    // 官方能力表：5.5 不支持生成组图（图层拆分是另一回事）
    group: false,
    maxImages: 1,
    // 官方：最多输入 10 张参考图
    maxRefs: 10,
    // 官方按输出图像素分三档：≤261 万 0.13 / ≤463 万 0.23 / ≤830 万 0.52；另收输入图 0.05 元/张。
    pricePerImage: 0.13,
    pricePerRef: 0.05,
    priceTiers: [
      { maxPixels: 2610000, price: 0.13 },
      { maxPixels: 4630000, price: 0.23 },
      { maxPixels: 8300000, price: 0.52 },
    ],
    // 2026-11-29 真机验证：1K 文生图 14.4s 出 png，订阅生效
    verified: true,
  },
  'seedream-4.0': {
    id: 'doubao-seedream-4-0-20260415',
    label: 'Doubao-Seedream-4.0',
    sizes: ['1K', '2K', '4K'],
    formats: ['jpeg'],
    group: true,
    maxImages: 15,
    maxRefs: 14,
    pricePerImage: 0.2,
    verified: true,
  },
  'seedream-4.5': {
    id: 'doubao-seedream-4-5-251128',
    label: 'Doubao-Seedream-4.5',
    sizes: ['2K', '4K'],
    formats: ['jpeg'],
    group: true,
    maxImages: 15,
    maxRefs: 14,
    pricePerImage: 0.25,
    deprecated: true,
    deprecatedNote: '官方已于 2026-11-24 下线（EOS），建议改用 seedream-5.5 或 5.0-pro',
  },
  'seedream-5.0-flash': {
    id: 'doubao-seedream-5-0-flash-260915',
    label: 'Doubao-Seedream-5.0 flash',
    sizes: ['1K', '1.5K', '2K'],
    formats: ['png', 'jpeg'],
    // 官方能力表：5.0 pro / flash 暂不支持生成组图；图层拆分是另一回事，不在本工具的组图开关里
    group: false,
    maxImages: 1,
    // 官方：最多输入 10 张参考图
    maxRefs: 10,
    pricePerImage: 0.12,
  },
  'seedream-5.0-lite': {
    id: 'doubao-seedream-5-0-260128',
    label: 'Doubao-Seedream-5.0 lite',
    sizes: ['2K', '3K', '4K'],
    formats: ['png', 'jpeg'],
    group: true,
    maxImages: 15,
    maxRefs: 14,
    pricePerImage: 0.22,
    deprecated: true,
    deprecatedNote: '官方已于 2026-11-24 下线（EOS），建议改用 seedream-5.5 或 5.0-pro',
  },
  'seedream-5.0-pro': {
    id: 'doubao-seedream-5-0-pro-260628',
    label: 'Doubao-Seedream-5.0 pro',
    sizes: ['1K', '1.5K', '2K'],
    formats: ['png', 'jpeg'],
    // 官方能力表：5.0 pro 暂不支持生成组图
    group: false,
    maxImages: 1,
    // 官方：最多输入 10 张参考图
    maxRefs: 10,
    // 官方按像素分档：≤261 万 0.30 元，更大 0.60 元
    pricePerImage: 0.3,
    priceTiers: [
      { maxPixels: 2610000, price: 0.3 },
      { maxPixels: null, price: 0.6 },
    ],
  },
};

export const DEFAULT_IMAGE_MODEL = 'seedream-4.0';

/** 接受别名（4.0 / seedream4 / seedream-4-0 / 完整 model id）。 */
export function resolveImageModel(input) {
  if (!input) return { key: DEFAULT_IMAGE_MODEL, ...IMAGE_MODELS[DEFAULT_IMAGE_MODEL] };
  const raw = String(input).trim().toLowerCase();
  if (IMAGE_MODELS[raw]) return { key: raw, ...IMAGE_MODELS[raw] };
  const squeezed = raw.replace(/[\s._-]/g, '');
  for (const [key, m] of Object.entries(IMAGE_MODELS)) {
    if (key.replace(/[\s._-]/g, '') === squeezed) return { key, ...m };
    if (m.id.toLowerCase() === raw) return { key, ...m };
  }
  if (squeezed === '4' || squeezed === '40') return { key: 'seedream-4.0', ...IMAGE_MODELS['seedream-4.0'] };
  if (squeezed === '45') return { key: 'seedream-4.5', ...IMAGE_MODELS['seedream-4.5'] };
  if (squeezed === '50flash' || squeezed === 'flash') return { key: 'seedream-5.0-flash', ...IMAGE_MODELS['seedream-5.0-flash'] };
  if (squeezed === '50lite' || squeezed === 'lite') return { key: 'seedream-5.0-lite', ...IMAGE_MODELS['seedream-5.0-lite'] };
  if (squeezed === '50pro' || squeezed === 'pro') return { key: 'seedream-5.0-pro', ...IMAGE_MODELS['seedream-5.0-pro'] };
  if (squeezed === '55') return { key: 'seedream-5.5', ...IMAGE_MODELS['seedream-5.5'] };
  // 未知 ID 透传，交给服务端校验
  return {
    key: 'custom',
    id: String(input).trim(),
    label: String(input).trim(),
    sizes: null,
    formats: null,
    group: null,
    maxImages: 15,
    maxRefs: 14,
    pricePerImage: null,
  };
}

/** 解析像素字符串（如 2048x2048 / 2048×2048）为总像素数；无法解析返回 null。 */
export function parseImagePixels(size) {
  if (typeof size === 'number' && Number.isFinite(size) && size > 0) return size;
  const m = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(String(size ?? '').trim());
  return m ? Number(m[1]) * Number(m[2]) : null;
}

/**
 * 计算单张生图成本（元）：输出像素分档价 + 输入参考图费用（如有）。
 * 未传 size/pixels 时按最低档 pricePerImage 算，保持旧调用兼容。
 */
export function unitImagePrice(model, { size, pixels, refCount = 0 } = {}) {
  if (!model) return null;
  const px = pixels ?? parseImagePixels(size);
  let outPrice = model.pricePerImage;
  if (Array.isArray(model.priceTiers) && model.priceTiers.length && px) {
    const hit =
      model.priceTiers.find((t) => t.maxPixels == null || px <= t.maxPixels) ||
      model.priceTiers[model.priceTiers.length - 1];
    outPrice = hit.price;
  }
  if (outPrice == null) return null;
  const refs = Math.max(0, Number(refCount) || 0);
  const refPrice = Number(model.pricePerRef) || 0;
  return Math.round((outPrice + refPrice * refs) * 10000) / 10000;
}

/** 估算生图费用（元）。返回 null 表示没有内置价格。
 *  支持 estimateImageCost(model, count) 与 estimateImageCost(model, count, { size, pixels, refCount })。
 */
export function estimateImageCost(model, count = 1, opts = {}) {
  const unit = unitImagePrice(model, opts);
  if (unit == null) return null;
  return Math.round(unit * count * 100) / 100;
}

/* ---------------- 对话模型（提示词优化用） ----------------
 * 只用于 `ark prompt` 与网页「优化提示词」按钮，不参与出片。
 * 接口：POST /chat/completions（OpenAI 兼容），与视频/生图完全不同的链路。
 * ID 采集自官方「模型列表」（docs.volcengine.com/docs/82379/1330310，2026-11）。
 * 价格：官方按 token 计费，未在此硬编码 —— pricePerMillion 为 null 即「以官网为准」。
 * 注意：ID 存在 ≠ 已开通。未开通时接口返回 404 ModelNotOpen，需去控制台开通。
 *
 * thinkingOptional 是实测出来的行为，不是猜的（2026-11-12 实测）：
 *   2.1-pro 传 thinking:{type:disabled} 会返回 404 ModelNotOpen（错误码误导，实际是「该模型不允许关思考」）；
 *           不传则正常。所以这里必须是 false —— 显式关思考反而让用户以为没开通。
 *   2.0-mini / 2.0-lite 传不传都正常，关掉更省 token，所以 true。
 */
export const LLM_MODELS = {
  'doubao-seed-2.1-pro': {
    id: 'doubao-seed-2-1-pro-260915',
    label: 'Doubao-Seed-2.1-pro',
    thinkingOptional: false,
    pricePerMillion: null,
  },
  'doubao-seed-2.1-lite': {
    id: 'doubao-seed-2-1-lite-260915',
    label: 'Doubao-Seed-2.1-lite',
    thinkingOptional: true,
    pricePerMillion: null,
  },
  'doubao-seed-2.1-turbo': {
    id: 'doubao-seed-2-1-turbo-260628',
    label: 'Doubao-Seed-2.1-turbo',
    thinkingOptional: true,
    pricePerMillion: null,
  },
  'doubao-seed-2.0-lite': {
    id: 'doubao-seed-2-0-lite-260428',
    label: 'Doubao-Seed-2.0-lite',
    thinkingOptional: true,
    pricePerMillion: null,
  },
  'doubao-seed-2.0-mini': {
    id: 'doubao-seed-2-0-mini-260428',
    label: 'Doubao-Seed-2.0-mini（最省）',
    thinkingOptional: true,
    pricePerMillion: null,
  },
};

export const DEFAULT_LLM_MODEL = 'doubao-seed-2.1-pro';

/** 提示词优化是「够用就行」的活，默认挑便宜的那个；改默认不影响出片。 */
export const CHEAPEST_LLM_MODEL = 'doubao-seed-2.0-mini';

/** 接受别名（2.1-pro / pro / seed-2.1-pro / 完整 model id）。未知名透传给服务端校验。 */
export function resolveLlmModel(input) {
  if (!input) return { key: DEFAULT_LLM_MODEL, ...LLM_MODELS[DEFAULT_LLM_MODEL] };
  const raw = String(input).trim().toLowerCase();
  if (LLM_MODELS[raw]) return { key: raw, ...LLM_MODELS[raw] };
  const squeezed = raw.replace(/[\s._-]/g, '');
  for (const [key, m] of Object.entries(LLM_MODELS)) {
    if (key.replace(/[\s._-]/g, '') === squeezed) return { key, ...m };
    if (m.id.toLowerCase() === raw) return { key, ...m };
    if (key.replace('doubao-seed-', '').replace(/[\s._-]/g, '') === squeezed) return { key, ...m };
    // 短别名：lite / pro / turbo（按表内顺序取第一个匹配，2.1 优先于 2.0）
    if (raw.length >= 3 && key.endsWith(`-${raw}`)) return { key, ...m };
  }
  return { key: 'custom', id: String(input).trim(), label: String(input).trim(), thinkingOptional: false, pricePerMillion: null };
}


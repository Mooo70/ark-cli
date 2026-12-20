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
    id: 'gen4.5',
    label: 'Runway Gen-4.5（最新最强旗舰）',
    provider: 'runway',
    resolutions: ['720p', '1080p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    duration: { min: 2, max: 10, auto: 5 },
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
    note: 'Runway Gen-4.5（官方 ID gen4.5，12 credits/s ≈ ¥0.86/s）：2–10s 文生/首帧图生、seed 复现；T2V 仅支持 16:9/9:16，I2V 支持 6 比例（无原生音频）',
  },
  'runway-gen4-turbo': {
    id: 'gen4_turbo',
    label: 'Runway Gen-4 Turbo（极速低价 I2V）',
    provider: 'runway',
    resolutions: ['720p', '1080p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    duration: { min: 2, max: 10, auto: 5 },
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
    note: 'Runway Gen-4 Turbo（5 credits/s ≈ ¥0.36/s）：2–10s 必填首帧图生视频，高速省积分抽卡（无原生音频）',
  },
  'runway-aleph2': {
    id: 'aleph2',
    label: 'Runway Aleph 2.0（视频编辑 V2V）',
    provider: 'runway',
    resolutions: ['1080p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    duration: { min: 2, max: 30, auto: 5 },
    audio: false,
    draft: false,
    limits: { images: 5, videos: 1, audios: 0 },
    capabilities: {
      firstFrame: false, lastFrame: false, refImages: true, refVideos: true, refAudios: false,
      arkAssetUrl: false, requireFirstFrame: false,
      seed: true, watermark: false, negativePrompt: false,
      promptExtend: false, shotType: false, cfgScale: false, klingMode: false, promptOptimizer: false, fastPretreatment: false,
    },
    pricePerSecond: { '1080p': 2.02 },
    note: 'Runway Aleph 2.0（28 credits/s ≈ ¥2.02/s，最低 56 credits）：上传 1 段 ≤30s 参考视频进行局部修改、换背景、重打光与画幅外绘',
  },
  'runway-act-two': {
    id: 'act_two',
    label: 'Runway Act-Two（角色表演驱动）',
    provider: 'runway',
    resolutions: ['720p', '1080p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    duration: { min: 3, max: 30, auto: 5 },
    audio: false,
    draft: false,
    limits: { images: 0, videos: 1, audios: 0 },
    capabilities: {
      firstFrame: true, lastFrame: false, refImages: false, refVideos: true, refAudios: false,
      arkAssetUrl: false, requireFirstFrame: true,
      seed: true, watermark: false, negativePrompt: false,
      promptExtend: false, shotType: false, cfgScale: false, klingMode: false, promptOptimizer: false, fastPretreatment: false,
    },
    pricePerSecond: { '720p': 0.36, '1080p': 0.36 },
    note: 'Runway Act-Two（5 credits/s ≈ ¥0.36/s）：首帧放目标角色图 + 参考视频放 3–30s 一镜到底真人驱动视频，迁移表情与肢体表演',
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
    'gen4.5': 'runway-gen4.5',
    aleph2: 'runway-aleph2',
    'act-two': 'runway-act-two',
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
  /* ---------------- 火山方舟 Seedream ---------------- */
  'seedream-5.5': {
    id: 'doubao-seedream-5-5-261028',
    label: 'Doubao-Seedream-5.5',
    provider: 'volcengine',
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
    provider: 'volcengine',
    sizes: ['1K', '2K', '4K'],
    formats: ['jpeg'],
    group: true,
    maxImages: 15,
    maxRefs: 14,
    pricePerImage: 0.2,
    verified: true,
  },
  'seedream-5.0-flash': {
    id: 'doubao-seedream-5-0-flash-260915',
    label: 'Doubao-Seedream-5.0 flash',
    provider: 'volcengine',
    sizes: ['1K', '1.5K', '2K'],
    formats: ['png', 'jpeg'],
    // 官方能力表：5.0 pro / flash 暂不支持生成组图；图层拆分是另一回事，不在本工具的组图开关里
    group: false,
    maxImages: 1,
    // 官方：最多输入 10 张参考图
    maxRefs: 10,
    pricePerImage: 0.12,
  },
  'seedream-5.0-pro': {
    id: 'doubao-seedream-5-0-pro-260628',
    label: 'Doubao-Seedream-5.0 pro',
    provider: 'volcengine',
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

  /* ---------------- 阿里云百炼 Qwen-Image / Wan 2.7 ---------------- */
  'qwen-image-3.0-pro': {
    id: 'qwen-image-3.0-pro',
    label: '通义千问 Qwen-Image 3.0 Pro',
    provider: 'dashscope',
    sizes: ['1K', '2K'],
    ratios: ['1:1', '3:4', '4:3', '9:16', '16:9', '3:2', '2:3', '21:9'],
    formats: ['png'],
    group: true,
    maxImages: 6,
    maxRefs: 3,
    priceBySize: { '1K': 0.25, '2K': 0.5 },
    pricePerImage: 0.25,
    pricePerRef: 0.02,
    async: false,
    sizeHint: '长边档位 1K / 2K（按输出像素档计价，PNG）',
    note: '旗舰文生图/图像编辑；参考图最多 3 张（每张输入图 0.02 元）；1K ¥0.25 / 2K ¥0.50 每张',
    verified: true,
  },
  'qwen-image-3.0': {
    id: 'qwen-image-3.0',
    label: '通义千问 Qwen-Image 3.0',
    provider: 'dashscope',
    sizes: ['1K', '2K'],
    ratios: ['1:1', '3:4', '4:3', '9:16', '16:9', '3:2', '2:3', '21:9'],
    formats: ['png'],
    group: true,
    maxImages: 6,
    maxRefs: 3,
    priceBySize: { '1K': 0.18, '2K': 0.18 },
    pricePerImage: 0.18,
    pricePerRef: 0.02,
    async: false,
    tokenPlanUnavailable: true,
    sizeHint: '长边档位 1K / 2K（1K/2K 同价，PNG）',
    note: '标准版 3.0；需要标准百炼 Key（Token Plan 套餐不含此模型，会报 Model not exist）',
    verified: false,
  },
  'qwen-image-2.1-pro': {
    id: 'qwen-image-2.1-pro',
    label: '通义千问 Qwen-Image 2.1 Pro',
    provider: 'dashscope',
    sizes: ['1K', '2K'],
    ratios: ['1:1', '3:4', '4:3', '9:16', '16:9', '3:2', '2:3', '21:9'],
    formats: ['png'],
    group: true,
    maxImages: 6,
    maxRefs: 10,
    priceBySize: { '1K': 0.25, '2K': 0.25 },
    pricePerImage: 0.25,
    async: false,
    tokenPlanUnavailable: true,
    sizeHint: '长边档位 1K / 2K（PNG）',
    note: '2.1 Pro：图生图最多 10 张参考图；需要标准百炼 Key（Token Plan 套餐不含）',
    verified: false,
  },
  'qwen-image-2.1-turbo': {
    id: 'qwen-image-2.1-turbo',
    label: '通义千问 Qwen-Image 2.1 Turbo',
    provider: 'dashscope',
    sizes: ['1K', '2K'],
    ratios: ['1:1', '3:4', '4:3', '9:16', '16:9', '3:2', '2:3', '21:9'],
    formats: ['png'],
    group: true,
    maxImages: 6,
    maxRefs: 10,
    priceBySize: { '1K': 0.1, '2K': 0.1 },
    pricePerImage: 0.1,
    async: false,
    tokenPlanUnavailable: true,
    sizeHint: '长边档位 1K / 2K（1K/2K 同价，PNG）',
    note: '2.1 Turbo：性价比最高，图生图最多 10 张参考图；需要标准百炼 Key（Token Plan 套餐不含）',
    verified: false,
  },
  'wan2.7-image': {
    id: 'wan2.7-image',
    label: '通义万相 Wan 2.7 Image',
    provider: 'dashscope',
    sizes: ['1K', '2K'],
    ratios: ['1:1', '3:4', '4:3', '9:16', '16:9', '3:2', '2:3', '21:9'],
    formats: ['png'],
    group: true,
    maxImages: 4,
    maxRefs: 3,
    priceBySize: { '1K': 0.2, '2K': 0.2 },
    pricePerImage: 0.2,
    async: false,
    sizeHint: '长边档位 1K / 2K（按张计费，与分辨率无关）',
    note: '万相 2.7 图像生成与编辑；¥0.20/张，支持多图参考与组图',
    verified: true,
  },
  'wan2.7-image-pro': {
    id: 'wan2.7-image-pro',
    label: '通义万相 Wan 2.7 Image Pro',
    provider: 'dashscope',
    sizes: ['1K', '2K'],
    ratios: ['1:1', '3:4', '4:3', '9:16', '16:9', '3:2', '2:3', '21:9'],
    formats: ['png'],
    group: true,
    maxImages: 4,
    maxRefs: 3,
    priceBySize: { '1K': 0.5, '2K': 0.5 },
    pricePerImage: 0.5,
    async: false,
    sizeHint: '长边档位 1K / 2K（按张计费，与分辨率无关）',
    note: '万相 2.7 Pro：文字渲染、主体一致性与复杂指令更强；¥0.50/张',
    verified: true,
  },

  /* ---------------- 海螺 MiniMax ---------------- */
  'minimax-h3-image': {
    id: 'MiniMax-H3-Image',
    label: '海螺 MiniMax-H3-Image',
    provider: 'minimax',
    sizes: ['1K', '2K', '4K'],
    ratios: ['1:1', '3:4', '4:3', '9:16', '16:9', '3:2', '2:3', '21:9'],
    formats: ['jpeg', 'png', 'webp'],
    group: true,
    maxImages: 10,
    maxRefs: 16,
    priceBySize: { '1K': 0.14, '2K': 0.15, '4K': 0.45 },
    pricePerImage: 0.15,
    async: false,
    sizeHint: '面积档位 1K / 2K / 4K（服务端按比例折算宽高）',
    note: '文生图走 /v1/images/generations，带参考图自动走 /v1/images/edits（最多 16 张）；按 token 计费，单价为估算值',
    verified: true,
  },
  'minimax-h3-image-highspeed': {
    id: 'MiniMax-H3-Image-Highspeed',
    label: '海螺 MiniMax-H3-Image Highspeed',
    provider: 'minimax',
    sizes: ['1K', '2K', '4K'],
    ratios: ['1:1', '3:4', '4:3', '9:16', '16:9', '3:2', '2:3', '21:9'],
    formats: ['jpeg', 'png', 'webp'],
    group: true,
    maxImages: 10,
    maxRefs: 16,
    priceBySize: { '1K': 0.23, '2K': 0.24, '4K': 0.86 },
    pricePerImage: 0.24,
    async: false,
    sizeHint: '面积档位 1K / 2K / 4K（服务端按比例折算宽高）',
    note: '极速版，参数与 H3-Image 相同；按 token 计费，单价为估算值',
    verified: true,
  },

  /* ---------------- 快手可灵 Kling Image ---------------- */
  'kling-image-4.0': {
    id: 'kling-4.0',
    apiPath: 'kling-4.0',
    label: '可灵 Kling Image 4.0',
    provider: 'kling',
    sizes: ['2K', '4K', '8K'],
    ratios: ['auto', '1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'],
    formats: ['png', 'jpeg'],
    group: true,
    series: true,
    maxImages: 10,
    maxRefs: 10,
    priceBySize: { '2K': 0.45, '4K': 0.67, '8K': 1.12 },
    pricePerImage: 0.45,
    pricePerRef: 0.02,
    async: true,
    sizeHint: '分辨率档位 2K / 4K / 8K（原生直出）',
    note: '原生 8K、单图最多 2000 字排版、一次最多 10 张组图；参考图按张计费；价格为积分折算估算',
    verified: true,
  },
  'kling-image-3.0-omni': {
    id: 'kling-3.0-omni',
    apiPath: 'kling-3.0-omni',
    label: '可灵 Kling Image 3.0 Omni',
    provider: 'kling',
    sizes: ['1K', '2K', '4K'],
    ratios: ['1:1', '16:9', '9:16'],
    formats: ['png', 'jpeg'],
    group: true,
    series: true,
    maxImages: 9,
    maxRefs: 10,
    priceBySize: { '1K': 0.2, '2K': 0.2, '4K': 0.4 },
    pricePerImage: 0.2,
    pricePerRef: 0.02,
    async: true,
    sizeHint: '分辨率档位 1K / 2K / 4K',
    note: '3.0 Omni：叙事感与组图连续性强，支持一次最多 9 张系列组图；价格为估算',
    verified: true,
  },
  'kling-image-3.0': {
    id: 'kling-3.0',
    apiPath: 'kling-3.0',
    label: '可灵 Kling Image 3.0',
    provider: 'kling',
    sizes: ['1K', '2K'],
    ratios: ['1:1', '16:9', '9:16'],
    formats: ['png', 'jpeg'],
    group: true,
    series: false,
    maxImages: 9,
    maxRefs: 10,
    priceBySize: { '1K': 0.2, '2K': 0.2 },
    pricePerImage: 0.2,
    pricePerRef: 0.02,
    async: true,
    sizeHint: '分辨率档位 1K / 2K',
    note: '3.0：强化一致性，自由多参考图；价格为估算',
    verified: false,
  },
  'kling-image-o1': {
    id: 'kling-image-o1',
    apiPath: 'kling-image-o1',
    label: '可灵 Kling Image O1',
    provider: 'kling',
    sizes: ['1K', '2K'],
    ratios: ['1:1', '16:9', '9:16'],
    formats: ['png', 'jpeg'],
    group: true,
    series: false,
    maxImages: 9,
    maxRefs: 10,
    priceBySize: { '1K': 0.2, '2K': 0.2 },
    pricePerImage: 0.2,
    pricePerRef: 0.02,
    async: true,
    sizeHint: '分辨率档位 1K / 2K',
    note: 'O1：高特征一致性、精准细节修改、风格迁移；价格为估算',
    verified: true,
  },

  /* ---------------- Runway Gen-4 Image ---------------- */
  'runway-gen4-image': {
    id: 'gen4_image',
    label: 'Runway Gen-4 Image',
    provider: 'runway',
    sizes: ['1080p'],
    ratios: ['1:1', '16:9', '9:16', '4:3', '3:4', '21:9'],
    formats: ['jpeg', 'png'],
    group: false,
    maxImages: 1,
    maxRefs: 3,
    priceBySize: { '1080p': 0.58 },
    pricePerImage: 0.58,
    async: true,
    sizeHint: '固定 1080p 输出（比例决定 1920:1080 等尺寸）',
    note: 'Gen-4 Image 标准版：画质优先，最多 3 张参考图；8 credits/张 ≈ ¥0.58；需账户有 Runway 积分',
    verified: false,
    verifiedNote: 'Key 有效但当前账户积分不足，尚未完成真机出图',
  },
  'runway-gen4-image-turbo': {
    id: 'gen4_image_turbo',
    label: 'Runway Gen-4 Image Turbo',
    provider: 'runway',
    sizes: ['1080p'],
    ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'],
    formats: ['jpeg', 'png'],
    group: false,
    maxImages: 1,
    maxRefs: 3,
    requiresRefs: true,
    priceBySize: { '1080p': 0.14 },
    pricePerImage: 0.14,
    async: true,
    sizeHint: '固定 1080p 输出；必须带 1–3 张参考图',
    note: 'Gen-4 Image Turbo：2 credits/张 ≈ ¥0.14，必须提供 1–3 张参考图（纯文生图请用 Gen-4 Image）；需账户有 Runway 积分',
    verified: false,
    verifiedNote: 'Key 有效但当前账户积分不足，尚未完成真机出图',
  },

  /* ---------------- 智谱 BigModel（同步，纯文生图，单张） ---------------- */
  'glm-image': {
    id: 'glm-image',
    label: '智谱 GLM-Image',
    provider: 'zhipu',
    sizes: ['1K', '1.5K', '2K'],
    ratios: ['1:1', '4:3', '3:4', '16:9', '9:16'],
    formats: ['png', 'jpeg'],
    group: false,
    maxImages: 1,
    maxRefs: 0,
    pricePerImage: 0.1,
    async: false,
    sizeHint: '长边 1K / 1.5K / 2K（宽高 512–2048 且为 32 倍数）',
    note: '智谱旗舰图像模型（16B，自回归+扩散）；海报 / 科普图 / 中文画面文字强；纯文生图，¥0.10/次',
    verified: false,
  },
  'cogview-4': {
    id: 'cogview-4',
    label: '智谱 CogView-4',
    provider: 'zhipu',
    sizes: ['1K'],
    ratios: ['1:1', '4:3', '3:4', '16:9', '9:16'],
    formats: ['png', 'jpeg'],
    group: false,
    maxImages: 1,
    maxRefs: 0,
    pricePerImage: 0.06,
    async: false,
    sizeHint: '长边 1K（宽高 512–2048，面积 ≤ 2^21）',
    note: '¥0.06/次，中文出字强，性价比款；纯文生图',
    verified: false,
  },
  'cogview-3-flash': {
    id: 'cogview-3-flash',
    label: '智谱 CogView-3-Flash（免费）',
    provider: 'zhipu',
    sizes: ['1K'],
    defaultSize: '1K',
    ratios: ['1:1', '4:3', '3:4', '16:9', '9:16'],
    formats: ['png', 'jpeg'],
    group: false,
    maxImages: 1,
    maxRefs: 0,
    pricePerImage: 0,
    async: false,
    sizeHint: '长边 1K（免费；宽高 512–2048、16 倍数、总面积 ≤2^21）',
    note: '智谱免费文生图（CogView-3-Flash）；可零成本验证智谱 Key 与整条链路，画质基础',
    verified: false,
  },

  /* ---------------- 腾讯混元 Hy-Image（TokenHub，同步） ---------------- */
  'hunyuan-image-3.5': {
    id: 'hy-image-v3.5',
    label: '腾讯混元 Hy-Image 3.5',
    provider: 'hunyuan',
    sizes: ['1K', '2K'],
    ratios: ['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3'],
    formats: ['png', 'jpeg'],
    group: false,
    maxImages: 1,
    maxRefs: 5,
    priceBySize: { '1K': 0.2, '2K': 0.2 },
    pricePerImage: 0.2,
    async: false,
    sizeHint: '长边 1K / 2K（最高 2048×2048，面积 ≤ 4.19MP）',
    note: '透明 Alpha 图 / 多轮编辑 / 多语种画面文字；Chat messages 协议同步出图；2K ¥0.20/张（单次 1 张，参考图最多 5 张）',
    verified: false,
  },
  'hunyuan-image-3.0': {
    id: 'hy-image-v3',
    label: '腾讯混元 Hy-Image 3.0',
    provider: 'hunyuan',
    sizes: ['1K'],
    ratios: ['1:1', '4:3', '3:4', '16:9', '9:16'],
    formats: ['png', 'jpeg'],
    group: false,
    maxImages: 1,
    maxRefs: 3,
    pricePerImage: 0.15,
    async: false,
    sizeHint: '宽高 512–2048，面积 ≤ 1024×1024（37 组预设尺寸）',
    note: '上一代混元生图，支持 0–3 张参考图；约 ¥0.15/张（估算），2K 以上请用 3.5',
    verified: false,
  },

  /* ---------------- 生数 Vidu（异步任务） ---------------- */
  'vidu-image-q2': {
    id: 'viduq2',
    label: '生数 Vidu Q2 Image',
    provider: 'vidu',
    sizes: ['1080p', '2K', '4K'],
    ratios: ['16:9', '9:16', '1:1', '3:4', '4:3', '21:9', '2:3', '3:2'],
    formats: ['png', 'jpeg'],
    group: false,
    maxImages: 1,
    maxRefs: 7,
    priceBySize: { '1080p': 0.1875, '2K': 0.25, '4K': 0.3125 },
    pricePerImage: 0.1875,
    async: true,
    sizeHint: '分辨率档位 1080p / 2K / 4K（比例 16:9 ~ 3:2，含 21:9）',
    note: '影视级图像生成 / 参考编辑；0–7 张参考图；1080p ¥0.1875、4K ¥0.3125（积分折算估算）',
    verified: false,
  },

  /* ---------------- 硅基流动 SiliconFlow（CN 站实测可用：Z-Image / Z-Image Turbo / Kolors；无 FLUX/Kontext） ---------------- */
  'siliconflow-z-image': {
    id: 'Tongyi-MAI/Z-Image',
    label: 'Z-Image（硅基流动）',
    provider: 'siliconflow',
    sizes: ['1K', '2K'],
    defaultSize: '1K',
    ratios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3'],
    formats: ['png', 'jpeg'],
    group: true,
    maxImages: 4,
    maxRefs: 0,
    pricePerImage: 0.3,
    async: false,
    sizeHint: '长边 1K / 2K（image_size 宽x高，按 16 对齐；官方总像素上限 2048×2048）',
    note: '阿里通义 Z-Image 未蒸馏全容量版（6B，支持 CFG / 负向提示词）；¥0.30/张；纯文生图；允许自定义 image_size（官方推荐 512²–1024 档，上限 2048²）；已实测 2K 1:1→2048x2048（47s）',
    verified: true,
    verifiedNote: '2026-12-19 2K 1:1 实测 47s 出图（用户运行，费用 ¥0.30）',
  },
  'siliconflow-qwen-image': {
    id: 'Qwen/Qwen-Image',
    label: 'Qwen-Image（硅基流动）',
    provider: 'siliconflow',
    sizes: ['1K', '1.5K', '2K'],
    defaultSize: '1K',
    ratios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3'],
    // 1K 档按官方推荐尺寸自动选最接近值；1.5K/2K 为自定义宽高（实测 CN 站不校验任意 image_size）
    sizeWhitelist: ['1328x1328', '1664x928', '928x1664', '1472x1140', '1140x1472', '1584x1056', '1056x1584'],
    formats: ['png', 'jpeg'],
    group: true,
    maxImages: 4,
    maxRefs: 0,
    pricePerImage: 0.3,
    async: false,
    sizeHint: '1K 档按官方推荐自动选（1328x1328 / 1664x928 / 928x1664 / 1472x1140 / 1140x1472 / 1584x1056 / 1056x1584）；1.5K / 2K 按比例计算（≤2048）',
    note: '通义 Qwen-Image（硅基流动托管版）；¥0.30/张；官方推荐 1.33K–1.66K；1.5K/2K 为自定义尺寸（2048² 上限，未实测）',
    verified: false,
  },
  'siliconflow-z-image-turbo': {
    id: 'Tongyi-MAI/Z-Image-Turbo',
    label: 'Z-Image Turbo（硅基流动）',
    provider: 'siliconflow',
    sizes: ['1K', '2K'],
    defaultSize: '1K',
    ratios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3'],
    formats: ['png', 'jpeg'],
    group: true,
    maxImages: 4,
    maxRefs: 1,
    pricePerImage: 0.1,
    async: false,
    sizeHint: '长边 1K / 2K（image_size 宽x高，按 16 对齐；实测 1K 16:9→1280x720；2K 上限 2048）',
    note: '阿里通义 Z-Image Turbo，最快档；国内站官方价 ¥0.10/张；实测 16:9 1280x720 出图 6.5s；允许自定义 image_size',
    verified: true,
  },
  'siliconflow-kolors': {
    id: 'Kwai-Kolors/Kolors',
    label: '可图 Kolors（硅基流动）',
    provider: 'siliconflow',
    sizes: ['1K'],
    ratios: ['1:1', '3:4', '9:16', '1:2'],
    // 2026-12-19 实测报错回传的官方白名单（无 4:3 / 16:9；960x1280 与 768x1024 同为 3:4，取面积大的）
    sizeWhitelist: ['1024x1024', '960x1280', '768x1024', '720x1440', '720x1280'],
    formats: ['png', 'jpeg'],
    group: true,
    maxImages: 4,
    maxRefs: 1,
    pricePerImage: 0,
    async: false,
    sizeHint: '官方允许 1024x1024 / 960x1280 / 768x1024 / 720x1440 / 720x1280（按比例自动选）',
    note: '快手可图 Kolors，中文海报基础款；硅基流动限时免费（¥0）；无 4:3 / 16:9 尺寸',
    verified: true,
  },

  /* ---------------- xAI Grok Imagine（OpenAI 兼容 images，同步） ---------------- */
  'grok-imagine-image-2.0': {
    id: 'grok-imagine-image-2.0',
    label: 'Grok Imagine Image 2.0',
    provider: 'xai',
    sizes: ['1K', '2K'],
    ratios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'],
    formats: ['jpeg', 'png'],
    group: true,
    maxImages: 10,
    maxRefs: 1,
    priceBySize: { '1K': 0.29, '2K': 0.43 },
    pricePerImage: 0.29,
    pricePerRef: 0.07,
    async: false,
    sizeHint: '分辨率档位 1K / 2K（默认 low 质量；带参考图走 /v1/images/edits）',
    note: 'xAI Grok Imagine 2.0；low 质量 1K $0.04 / 2K $0.06（≈¥0.29 / ¥0.43），参考图每张 +$0.01；需代理',
    verified: false,
  },

  /* ---------------- Black Forest Labs FLUX（异步提交 + polling_url 轮询，x-key 鉴权） ----------------
   * 官方价（blackforestlabs.ai/pricing，2026-12-19 核对）：
   *   FLUX 3.1 Image  quality 按像素档：1MP $0.030 / 2MP $0.042 / 4MP $0.060 / 8MP $0.130 / 12MP $0.203 / 16MP $0.280
   *                   （fast 模式更便宜；2026-12-17~31 自动 25% off）
   *   FLUX 3 Image Klein：768² $0.008 / 1K $0.009 / 1.5K $0.011 / 2K $0.014 / 4K $0.036
   * 请求体用精确 width/height（computeSize 按档位+比例换算），不走 aspect_ratio/resolution。
   * 结果 URL（result.sample）1 小时过期 → 轮询到 Ready 必须立刻下载。
   */
  'flux-3.1-image': {
    id: 'flux-3.1-image',
    label: 'FLUX 3.1 Image',
    provider: 'bfl',
    sizes: ['1K', '2K', '4K'],
    ratios: ['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'],
    formats: ['jpeg', 'png'],
    group: false,
    maxImages: 1,
    maxRefs: 10,
    // 官方 quality 档 $/张 → 人民币按 7.2 折算
    pricePerImage: 0.22,
    priceTiers: [
      { maxPixels: 1048576, price: 0.22 }, // 1MP  $0.030
      { maxPixels: 2097152, price: 0.3 }, // 2MP  $0.042
      { maxPixels: 4194304, price: 0.43 }, // 4MP  $0.060
      { maxPixels: 8388608, price: 0.94 }, // 8MP  $0.130
      { maxPixels: 12582912, price: 1.46 }, // 12MP $0.203
      { maxPixels: null, price: 2.02 }, // 16MP $0.280
    ],
    async: true,
    sizeHint: '按输出像素计费：1K(1MP) / 2K(4MP) / 4K(16MP)；按比例换算精确宽高（最小边 177，≤16.8MP）',
    note: 'FLUX 3.1 Image（quality 模式）：4K、最多 10 张参考图、多参考融合 / 编辑；官方 $0.030–0.280/张（≈¥0.22–2.02，2026-12-31 前自动 25% off）；需代理',
    verified: false,
  },
  'flux-3-image-klein': {
    id: 'flux-3-image-klein',
    label: 'FLUX 3 Image Klein（草稿·超便宜）',
    provider: 'bfl',
    sizes: ['1K', '2K', '4K'],
    ratios: ['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'],
    formats: ['jpeg', 'png'],
    group: false,
    maxImages: 1,
    maxRefs: 10,
    // Klein：768² $0.008 / 1K $0.009 / 1.5K $0.011 / 2K $0.014 / 4K $0.036
    pricePerImage: 0.06,
    priceTiers: [
      { maxPixels: 1048576, price: 0.06 }, // 1K   $0.009
      { maxPixels: 2097152, price: 0.08 }, // 1.5K $0.011
      { maxPixels: 4194304, price: 0.1 }, // 2K   $0.014
      { maxPixels: null, price: 0.26 }, // 4K   $0.036
    ],
    async: true,
    sizeHint: '1K / 2K / 4K（16.8MP 内精确宽高）；改图默认跟首张参考图同尺寸',
    note: 'FLUX 3 Image Klein（5.6B 开源权重版，API 自动提示词增强）：草稿 / 批量试稿首选，1K $0.009（≈¥0.06）、4K $0.036（≈¥0.26）；需代理',
    verified: false,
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
  if (squeezed === '50flash' || squeezed === 'flash') return { key: 'seedream-5.0-flash', ...IMAGE_MODELS['seedream-5.0-flash'] };
  if (squeezed === '50pro' || squeezed === 'pro') return { key: 'seedream-5.0-pro', ...IMAGE_MODELS['seedream-5.0-pro'] };
  if (squeezed === '55') return { key: 'seedream-5.5', ...IMAGE_MODELS['seedream-5.5'] };
  const aliases = {
    qwen3pro: 'qwen-image-3.0-pro',
    qwen3: 'qwen-image-3.0',
    qwen21pro: 'qwen-image-2.1-pro',
    qwen21turbo: 'qwen-image-2.1-turbo',
    qwpro: 'qwen-image-3.0-pro',
    qw: 'qwen-image-3.0',
    wan27: 'wan2.7-image',
    wan27pro: 'wan2.7-image-pro',
    wanimage: 'wan2.7-image',
    h3image: 'minimax-h3-image',
    h3imagehighspeed: 'minimax-h3-image-highspeed',
    minimaximage: 'minimax-h3-image',
    klingimage: 'kling-image-4.0',
    kling40image: 'kling-image-4.0',
    kling4image: 'kling-image-4.0',
    kling30omni: 'kling-image-3.0-omni',
    klingimage30omni: 'kling-image-3.0-omni',
    klingomni: 'kling-image-3.0-omni',
    klingo1: 'kling-image-o1',
    klingimageo1: 'kling-image-o1',
    gen4image: 'runway-gen4-image',
    runwayimage: 'runway-gen4-image',
    gen4imageturbo: 'runway-gen4-image-turbo',
    glm: 'glm-image',
    glmtimage: 'glm-image',
    zhipuimage: 'glm-image',
    cogview: 'cogview-4',
    cogview4: 'cogview-4',
    cogview3flash: 'cogview-3-flash',
    cogviewflash: 'cogview-3-flash',
    hyimage: 'hunyuan-image-3.5',
    hyimage35: 'hunyuan-image-3.5',
    hunyuanimage: 'hunyuan-image-3.5',
    hunyuan35: 'hunyuan-image-3.5',
    hyimage30: 'hunyuan-image-3.0',
    hyimagev3: 'hunyuan-image-3.0',
    hunyuan30: 'hunyuan-image-3.0',
    vidu: 'vidu-image-q2',
    viduq2: 'vidu-image-q2',
    viduimage: 'vidu-image-q2',
    viduimageq2: 'vidu-image-q2',
    zimage: 'siliconflow-z-image',
    zimagebase: 'siliconflow-z-image',
    zimageturbo: 'siliconflow-z-image-turbo',
    qwimage: 'siliconflow-qwen-image',
    qwenimage: 'siliconflow-qwen-image',
    kolors: 'siliconflow-kolors',
    grok: 'grok-imagine-image-2.0',
    grokimage: 'grok-imagine-image-2.0',
    grokimagine: 'grok-imagine-image-2.0',
    grok2: 'grok-imagine-image-2.0',
    flux: 'flux-3.1-image',
    flux3: 'flux-3.1-image',
    flux31: 'flux-3.1-image',
    flux31image: 'flux-3.1-image',
    fluximage: 'flux-3.1-image',
    bfl: 'flux-3.1-image',
    klein: 'flux-3-image-klein',
    fluxklein: 'flux-3-image-klein',
    flux3klein: 'flux-3-image-klein',
    flux3imageklein: 'flux-3-image-klein',
  };
  if (aliases[squeezed]) {
    const k = aliases[squeezed];
    return { key: k, ...IMAGE_MODELS[k] };
  }
  // 未知 ID 透传，交给服务端校验
  return {
    key: 'custom',
    id: String(input).trim(),
    label: String(input).trim(),
    provider: 'volcengine',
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
  // 按尺寸档位定价（Qwen / 万相 / 海螺 / 可灵 / Runway）：size 可能是 1K/2K/4K/8K 或 1080p
  if (model.priceBySize && size != null && String(size).trim()) {
    const want = String(size).trim().toUpperCase();
    const hitKey = Object.keys(model.priceBySize).find((k) => k.toUpperCase() === want);
    if (hitKey) {
      outPrice = model.priceBySize[hitKey];
    } else if (outPrice == null) {
      outPrice = Object.values(model.priceBySize)[0];
    }
  }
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


/**
 * 模型厂商注册表。
 *
 * 网页、画布、项目资产、CLI 与任务记录都只依赖这里暴露的 provider 元数据。
 * 以后接入新厂商时新增注册项与对应适配器即可，避免把厂商判断散落到各处。
 */
export const DEFAULT_PROVIDER = 'volcengine';

export const PROVIDERS = {
  volcengine: {
    key: 'volcengine',
    label: '火山方舟',
    shortLabel: '火山',
    enabled: true,
    kinds: ['video', 'image', 'chat'],
    adapter: 'ark',
    credentialFields: ['apiKey'],
    envVars: { apiKey: 'ARK_API_KEY' },
    consoleUrl: 'https://console.volcengine.com/ark/region:ark+cn-beijing/apikey',
    description: 'Seedance 视频 + Seedream 生图 + Doubao 对话（国内直连）',
  },
  dashscope: {
    key: 'dashscope',
    label: '阿里云百炼',
    shortLabel: '百炼',
    enabled: true,
    kinds: ['video', 'image'],
    adapter: 'dashscope',
    credentialFields: ['dashscopeApiKey'],
    optionalCredentialFields: ['dashscopeWorkspaceId', 'dashscopeRegion'],
    envVars: {
      dashscopeApiKey: 'DASHSCOPE_API_KEY',
      dashscopeWorkspaceId: 'DASHSCOPE_WORKSPACE_ID',
      dashscopeRegion: 'DASHSCOPE_REGION',
    },
    consoleUrl: 'https://bailian.console.aliyun.com/?apiKey=1',
    description: '视频 HappyWan/Wan + 生图 Qwen-Image 3.0 Pro / Wan2.7（Token Plan 或业务空间 ID）',
  },
  kling: {
    key: 'kling',
    label: '快手可灵',
    shortLabel: '可灵',
    enabled: true,
    kinds: ['video', 'image'],
    adapter: 'kling',
    credentialFields: ['klingApiKey'],
    envVars: { klingApiKey: 'KLING_API_KEY' },
    consoleUrl: 'https://app.klingai.com/cn/dev/console',
    description: '视频 Kling 3.0/4.0/Omni + 生图 Kling Image 4.0 / 3.0 Omni / 3.0 / O1',
  },
  minimax: {
    key: 'minimax',
    label: '海螺 MiniMax',
    shortLabel: '海螺',
    enabled: true,
    kinds: ['video', 'image'],
    adapter: 'minimax',
    credentialFields: ['minimaxApiKey'],
    envVars: { minimaxApiKey: 'MINIMAX_API_KEY' },
    consoleUrl: 'https://platform.minimax.cn/user-center/basic-information/interface-key',
    description: '视频 MiniMax-H3 全系 + 生图 MiniMax-H3-Image / Highspeed',
  },
  runway: {
    key: 'runway',
    label: 'Runway',
    shortLabel: 'Runway',
    enabled: true,
    kinds: ['video', 'image'],
    adapter: 'runway',
    credentialFields: ['runwayApiKey'],
    envVars: { runwayApiKey: 'RUNWAYML_API_SECRET' },
    needsProxyHint: true,
    consoleUrl: 'https://dev.runwayml.com/',
    description: '视频 Gen-4.5 / Gen-4 Turbo + 生图 Gen-4 Image / Turbo（需账户积分）',
  },
  zhipu: {
    key: 'zhipu',
    label: '智谱 BigModel',
    shortLabel: '智谱',
    enabled: true,
    kinds: ['image'],
    adapter: 'zhipu',
    credentialFields: ['zhipuApiKey'],
    envVars: { zhipuApiKey: 'ZHIPU_API_KEY' },
    consoleUrl: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',
    description: '生图 GLM-Image / CogView-4（中文海报与画面文字渲染，同步单张）',
  },
  hunyuan: {
    key: 'hunyuan',
    label: '腾讯混元',
    shortLabel: '混元',
    enabled: true,
    kinds: ['image'],
    adapter: 'hunyuan',
    credentialFields: ['hunyuanApiKey'],
    envVars: { hunyuanApiKey: 'HUNYUAN_API_KEY' },
    consoleUrl: 'https://console.cloud.tencent.com/tokenhub/apikey',
    description: '生图 Hy-Image-3.5 / 3.0（TokenHub，透明图 / 组图 / 多轮编辑，同步）',
  },
  vidu: {
    key: 'vidu',
    label: '生数 Vidu',
    shortLabel: 'Vidu',
    enabled: true,
    kinds: ['image'],
    adapter: 'vidu',
    credentialFields: ['viduApiKey'],
    envVars: { viduApiKey: 'VIDU_API_KEY' },
    consoleUrl: 'https://platform.vidu.cn',
    description: '生图 Vidu Q2 Image（1080p / 2K / 4K，最多 7 张参考图，异步任务）',
  },
  siliconflow: {
    key: 'siliconflow',
    label: '硅基流动',
    shortLabel: '硅基',
    enabled: true,
    kinds: ['image'],
    adapter: 'siliconflow',
    credentialFields: ['siliconflowApiKey'],
    envVars: { siliconflowApiKey: 'SILICONFLOW_API_KEY' },
    consoleUrl: 'https://cloud.siliconflow.cn/account/ak',
    description: '生图 Qwen-Image / Z-Image / Z-Image Turbo（1K–2K）/ 可图 Kolors（免费，需余额≥0）',
  },
  xai: {
    key: 'xai',
    label: 'xAI Grok',
    shortLabel: 'Grok',
    enabled: true,
    kinds: ['image'],
    adapter: 'xai',
    credentialFields: ['xaiApiKey'],
    envVars: { xaiApiKey: 'XAI_API_KEY' },
    needsProxyHint: true,
    consoleUrl: 'https://console.x.ai/',
    description: '生图 Grok Imagine Image 2.0（OpenAI 兼容 images 接口，1K / 2K）',
  },
  bfl: {
    key: 'bfl',
    label: 'Black Forest Labs',
    shortLabel: 'Flux',
    enabled: true,
    kinds: ['image'],
    adapter: 'bfl',
    credentialFields: ['bflApiKey'],
    envVars: { bflApiKey: 'BFL_API_KEY' },
    needsProxyHint: true,
    consoleUrl: 'https://dashboard.bfl.ai',
    description: '生图 FLUX 3.1 Image / FLUX 3 Image Klein（4K、最多 10 张参考图；异步提交 + 轮询，需代理）',
  },
};

export function providerList() {
  return Object.values(PROVIDERS).map((p) => ({
    ...p,
    kinds: [...p.kinds],
    credentialFields: [...p.credentialFields],
    envVars: p.envVars ? { ...p.envVars } : {},
  }));
}

export function resolveProvider(input, kind) {
  const key = String(input || DEFAULT_PROVIDER).trim().toLowerCase();
  const provider = PROVIDERS[key];
  if (!provider || !provider.enabled) {
    const err = new Error(`尚未启用模型厂商：${key || '未指定'}`);
    err.code = 'PROVIDER_NOT_ENABLED';
    throw err;
  }
  if (kind && !provider.kinds.includes(kind)) {
    const err = new Error(`${provider.label} 暂不支持 ${kind}`);
    err.code = 'PROVIDER_CAPABILITY_MISMATCH';
    throw err;
  }
  return provider;
}

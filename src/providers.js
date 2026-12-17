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
    kinds: ['video'],
    adapter: 'dashscope',
    credentialFields: ['dashscopeApiKey'],
    optionalCredentialFields: ['dashscopeWorkspaceId', 'dashscopeRegion'],
    envVars: {
      dashscopeApiKey: 'DASHSCOPE_API_KEY',
      dashscopeWorkspaceId: 'DASHSCOPE_WORKSPACE_ID',
      dashscopeRegion: 'DASHSCOPE_REGION',
    },
    consoleUrl: 'https://bailian.console.aliyun.com/?apiKey=1',
    description: 'HappyWan / Wan 3.0 需填业务空间 ID（如 llm-xxxx），Wan 2.6 仅需 API Key',
  },
  kling: {
    key: 'kling',
    label: '快手可灵',
    shortLabel: '可灵',
    enabled: true,
    kinds: ['video'],
    adapter: 'kling',
    credentialFields: ['klingApiKey'],
    envVars: { klingApiKey: 'KLING_API_KEY' },
    consoleUrl: 'https://app.klingai.com/cn/dev/console',
    description: 'Kling 3.0 / 4.0 / Omni（复杂动作与物理交互）',
  },
  minimax: {
    key: 'minimax',
    label: '海螺 MiniMax',
    shortLabel: '海螺',
    enabled: true,
    kinds: ['video'],
    adapter: 'minimax',
    credentialFields: ['minimaxApiKey'],
    envVars: { minimaxApiKey: 'MINIMAX_API_KEY' },
    consoleUrl: 'https://platform.minimax.cn/user-center/basic-information/interface-key',
    description: 'MiniMax-H3 全系（V2 原生音画 + 2K + 全模态参考）与 Hailuo 2.3',
  },
  runway: {
    key: 'runway',
    label: 'Runway',
    shortLabel: 'Runway',
    enabled: true,
    kinds: ['video'],
    adapter: 'runway',
    credentialFields: ['runwayApiKey'],
    envVars: { runwayApiKey: 'RUNWAYML_API_SECRET' },
    needsProxyHint: true,
    consoleUrl: 'https://dev.runwayml.com/',
    description: 'Gen-4.5 / Gen-4 Turbo（影视运镜与世界一致性）',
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

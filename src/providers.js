/**
 * 模型厂商注册表。
 *
 * 当前只启用火山方舟，但网页、画布、项目资产和任务记录都只依赖这里
 * 暴露的 provider key。以后接入新厂商时新增注册项和对应适配器，避免
 * 把厂商判断散落到 UI 与业务代码中。
 */
export const DEFAULT_PROVIDER = 'volcengine';

export const PROVIDERS = {
  volcengine: {
    key: 'volcengine',
    label: '火山方舟',
    enabled: true,
    kinds: ['video', 'image', 'chat'],
    adapter: 'ark',
    credentialFields: ['apiKey'],
  },
};

export function providerList() {
  return Object.values(PROVIDERS).map((p) => ({ ...p, kinds: [...p.kinds], credentialFields: [...p.credentialFields] }));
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


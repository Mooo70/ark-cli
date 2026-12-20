import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_PROVIDER, PROVIDERS } from './providers.js';

export const CONFIG_DIR = process.env.ARK_CONFIG_DIR || path.join(os.homedir(), '.ark');
export const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

export function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return {};
  }
}

export function writeConfig(next) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2) + '\n', 'utf8');
  try {
    fs.chmodSync(CONFIG_FILE, 0o600);
  } catch {
    // Windows 上 chmod 基本无效，忽略
  }
  return CONFIG_FILE;
}

export function maskSecret(value) {
  const s = String(value || '').trim();
  if (!s) return null;
  if (s.length <= 10) return s.slice(0, 2) + '…' + s.slice(-2);
  return s.slice(0, 6) + '…' + s.slice(-4);
}

/** Key 优先级：环境变量 ARK_API_KEY > ~/.ark/config.json。都没有就报错并给出修复命令。 */
export function resolveApiKey() {
  const fromEnv = process.env.ARK_API_KEY && process.env.ARK_API_KEY.trim();
  if (fromEnv) return { key: fromEnv, source: 'env ARK_API_KEY' };
  const cfg = readConfig();
  if (cfg.apiKey && String(cfg.apiKey).trim()) {
    return { key: String(cfg.apiKey).trim(), source: CONFIG_FILE };
  }
  const err = new Error(
    '没有找到 API Key。二选一：\n' +
      '  1) ark config set api-key <你的方舟APIKey>\n' +
      '  2) 设置环境变量 ARK_API_KEY\n' +
      '获取地址：https://console.volcengine.com/ark/region:ark+cn-beijing/apikey',
  );
  err.exitCode = 2;
  throw err;
}

/** 解析指定厂商的凭证（环境变量优先，其次 ~/.ark/config.json）。 */
export function resolveProviderCredentials(providerKey = DEFAULT_PROVIDER, cfg = readConfig()) {
  const key = String(providerKey || DEFAULT_PROVIDER).trim().toLowerCase();
  const provider = PROVIDERS[key];
  if (!provider) {
    const err = new Error(`未知模型厂商：${providerKey}`);
    err.exitCode = 2;
    throw err;
  }
  const values = {};
  const sources = {};
  const missing = [];
  for (const field of provider.credentialFields) {
    const envName = provider.envVars?.[field];
    const fromEnv = envName && process.env[envName] && process.env[envName].trim();
    const fromCfg = cfg[field] && String(cfg[field]).trim();
    if (fromEnv) {
      values[field] = fromEnv;
      sources[field] = `env ${envName}`;
    } else if (fromCfg) {
      values[field] = fromCfg;
      sources[field] = CONFIG_FILE;
    } else {
      missing.push(field);
    }
  }
  for (const field of provider.optionalCredentialFields || []) {
    const envName = provider.envVars?.[field];
    const fromEnv = envName && process.env[envName] && process.env[envName].trim();
    const fromCfg = cfg[field] && String(cfg[field]).trim();
    if (fromEnv) {
      values[field] = fromEnv;
      sources[field] = `env ${envName}`;
    } else if (fromCfg) {
      values[field] = fromCfg;
      sources[field] = CONFIG_FILE;
    }
  }
  if (missing.length) {
    const cliHints = {
      apiKey: 'ark config set api-key <KEY>',
      dashscopeApiKey: 'ark config set dashscope-key <KEY>',
      klingApiKey: 'ark config set kling-key <KEY>',
      klingAccessKey: 'ark config set kling-ak <AK>',
      klingSecretKey: 'ark config set kling-sk <SK>',
      minimaxApiKey: 'ark config set minimax-key <KEY>',
      runwayApiKey: 'ark config set runway-key <KEY>',
      zhipuApiKey: 'ark config set zhipu-key <KEY>',
      hunyuanApiKey: 'ark config set hunyuan-key <KEY>',
      viduApiKey: 'ark config set vidu-key <KEY>',
      siliconflowApiKey: 'ark config set siliconflow-key <KEY>',
      xaiApiKey: 'ark config set xai-key <KEY>',
      bflApiKey: 'ark config set bfl-key <KEY>',
    };
    const cmds = missing.map((f) => '  - ' + (cliHints[f] || `在设置中填写 ${f}`)).join('\n');
    const err = new Error(
      `尚未配置「${provider.label}」API 密钥（缺少 ${missing.join(', ')}）。\n` +
        `请在网页「设置 → 多厂商 API 密钥」填写，或运行：\n${cmds}` +
        (provider.consoleUrl ? `\n获取地址：${provider.consoleUrl}` : ''),
    );
    err.exitCode = 2;
    err.code = 'PROVIDER_KEY_MISSING';
    throw err;
  }
  return { provider, values, sources };
}

/** 汇总所有已注册厂商的密钥配置状态（不含明文，安全暴露给前端）。 */
export function providerStatuses(cfg = readConfig()) {
  return Object.values(PROVIDERS).map((p) => {
    const fields = {};
    let configured = true;
    for (const field of p.credentialFields) {
      const envName = p.envVars?.[field];
      const fromEnv = envName && process.env[envName] && process.env[envName].trim();
      const fromCfg = cfg[field] && String(cfg[field]).trim();
      if (fromEnv) {
        fields[field] = { configured: true, hint: `环境变量 ${envName}` };
      } else if (fromCfg) {
        fields[field] = { configured: true, hint: maskSecret(fromCfg) };
      } else {
        fields[field] = { configured: false, hint: null };
        configured = false;
      }
    }
    for (const field of p.optionalCredentialFields || []) {
      const envName = p.envVars?.[field];
      const fromEnv = envName && process.env[envName] && process.env[envName].trim();
      const fromCfg = cfg[field] && String(cfg[field]).trim();
      if (fromEnv) {
        fields[field] = { configured: true, hint: fromEnv, optional: true };
      } else if (fromCfg) {
        fields[field] = { configured: true, hint: fromCfg, optional: true };
      } else {
        fields[field] = { configured: false, hint: null, optional: true };
      }
    }
    return {
      key: p.key,
      label: p.label,
      shortLabel: p.shortLabel || p.label,
      enabled: p.enabled,
      kinds: [...p.kinds],
      adapter: p.adapter,
      credentialFields: [...p.credentialFields],
      optionalCredentialFields: [...(p.optionalCredentialFields || [])],
      configured,
      fields,
      needsProxyHint: Boolean(p.needsProxyHint),
      consoleUrl: p.consoleUrl || null,
      description: p.description || '',
    };
  });
}

export function resolveProxyUrl(cfg = readConfig()) {
  const fromCfg = cfg.httpProxy && String(cfg.httpProxy).trim();
  if (fromCfg) return fromCfg;
  return (process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || '').trim() || null;
}

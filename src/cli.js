import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_FILE, CONFIG_DIR, maskSecret, providerStatuses, readConfig, resolveApiKey, resolveProviderCredentials, writeConfig } from './config.js';
import { MODELS, DEFAULT_MODEL, DEFAULT_IMAGE_MODEL, IMAGE_MODELS, LLM_MODELS, DEFAULT_LLM_MODEL, resolveModel, resolveImageModel, resolveLlmModel, estimateCost, estimateImageCost, unitImagePrice } from './models.js';
import { BASE_URL, buildContent, buildDraftContent, buildPayload, createTask, deleteTask, download, lastFrameExtOf, listTasks, queryTask, waitTask, slugify, stamp, videoExtOf } from './ark.js';
import { buildMinimaxContextIrPayload, buildProviderVideoPayload, createProviderVideoTask, downloadProviderVideo, signKlingJwt, waitProviderVideoTask } from './adapters.js';
import { buildImagePayload, buildImageRequest, computeSize, normalizeImageOptions, runImageBatch, runImageCompare } from './image.js';
import { BALANCE_THRESHOLD, assess, buildAccountReport, nameMatches, resolveAccessKey } from './account.js';
import { canonicalQuery, signedRequest, toXDate } from './sign.js';
import { PRESET_ORDER, resolvePreset } from './presets.js';
import { buildOptimizeRequest, buildVideoContext, optimizePrompt, parseOptimizeOutput, resolveLlmTarget } from './prompt.js';
import { DEFAULT_PROVIDER, providerList, resolveProvider } from './providers.js';
import {
  createProject,
  findLocalVideoByTaskId,
  isCloudUrlExpired,
  listAssets,
  listProjects,
  recordLocalVideo,
  scanLocalVideos,
  upsertAsset,
  upsertVideoAssetByTaskId,
} from './workspace.js';

const HELP = `ark — 火山方舟生视频 CLI（Seedance 系列）

用法
  ark video "<提示词>" [选项]        创建视频任务 → 轮询 → 下载到 ./output
  ark image "<提示词>" [选项]        生成图片（Seedream，同步返回）→ 下载到 ./output/images
  ark prompt "<原始提示词>" [选项]    按 Seedance 方法论把粗糙描述重写成标准提示词（不消耗视频额度）
  ark task <任务ID>                  查询/继续等待某个任务
  ark models                         列出内置模型与价格
  ark account                        查余额、开通状态、免费额度（需要 Access Key）
  ark cost [选项]                    只估算费用，不发起请求
  ark ui [--port 5173] [--open]      启动本地网页控制台（--open 自动开浏览器）
  ark tasks [--status succeeded]     查询任务列表（官方接口，含样片与尾帧）
  ark cancel <任务ID>                取消排队中的任务 / 删除已结束记录
  ark config set api-key <KEY>       保存 API Key 到 ${CONFIG_FILE}
  ark config set access-key <AK>     保存 Access Key（查余额/开通状态用）
  ark config set secret-key <SK>     保存 Secret Key
  ark config show                    查看当前配置

video 选项
  -m, --model <名>        ${DEFAULT_MODEL}（默认）| seedance-2.5-flash | seedance-2.0 | 2.0-fast | 2.0-mini | 完整 model id
  -R, --resolution <档>   480p | 720p（默认）| 1080p | 4k（2.5 / 2.0 支持 4k）
      --ratio <比例>      16:9 | 4:3 | 1:1 | 3:4 | 9:16 | 21:9 | adaptive（默认 adaptive）
  -d, --duration <秒>     4-30，或 -1 让模型自选（默认 -1）
  -i, --image <文件>      首帧图（本地路径或 URL）
      --last-frame <文件> 尾帧图
  -r, --ref <文件>        参考图，可重复（最多 30 张）
      --video <文件>      参考视频 / 待编辑视频，可重复
      --audio <文件>      参考音频，可重复
      --task-type <类型>  auto（默认）| reference | edit | extend
      --preset <预设>     clay（白模参考）| green-gen（绿幕生成）| green-edit（绿幕换实景）
                          套用预设的参数与提示词骨架；你显式写的 flag 优先于预设
      --with-audio        强制开原生音频（预设默认静音，--mute 强制关）
      --mute              不生成原生音频（省钱）
      --watermark         加「AI生成」水印
      --seed <整数>       固定随机种子
      --draft             样片模式（仅 Seedance 2.5，480p 低成本试片）
      --draft-from <ID>   用样片任务 ID 出正式片（其余参数由平台复用）

image 选项（多厂商生图：火山 Seedream / 百炼 Qwen·Wan / 海螺 H3 / 可灵 / Runway / 智谱 / 混元 / Vidu / 硅基流动 / Grok / Flux）
  -m, --model <名>        ${DEFAULT_IMAGE_MODEL}（默认）| seedream-5.5 | flash | pro |
                          qwen-image-3.0-pro | qwen3pro | wan2.7-image-pro | h3image |
                          kling-image-4.0 | kling-o1 | runway-gen4-image |
                          glm-image | cogview-4 | hunyuan-image-3.5 | vidu-image-q2 |
                          zimage | zimageturbo | qwenimage | kolors | grok |
                          flux（FLUX 3.1 Image）| klein（FLUX 3 Klein）| 完整 model id
      --size <档>         按模型：1K | 1.5K | 2K | 4K | 8K | 1080p（默认取模型 2K / 首档）
      --ratio <比例>      1:1（默认）| 3:4 | 4:3 | 9:16 | 16:9 | 3:2 | 2:3 | 21:9 | auto（可灵）
  -n, --n <张数>          1-15；>1 时按张连发（平台一次只保证 1 张），按实际张数计费
      --compare <列表>    多模型对比，逗号分隔，可跨厂商：--compare seedream-5.5,qwen-image-3.0-pro,h3image
  -r, --ref <文件>        参考图，可重复（上限按模型：Seedream 10-14 / 百炼 3-10 / 海螺 16 / 可灵 10 / Runway 3 / 混元 3-5 / Vidu 7 / Kontext 1 / Grok 1）
      --format <格式>     按模型：jpeg | png | webp
      --watermark         加「AI生成」水印（方舟 / 百炼 / 智谱）
  -o, --out <目录>        落盘目录（默认 ./output/images）
  凭证：方舟用 apiKey；其余厂商用 ~/.ark/config.json 的多厂商密钥（ark config set zhipu-key / hunyuan-key / vidu-key / siliconflow-key / xai-key / bfl-key …）
  注意：kling-image-4.0 需 2K/4K/8K；runway-gen4-image-turbo 必须带参考图；智谱 / 混元 / Vidu / 硅基流动单次 1 张（Z-Image 系列纯文生图）

高级选项
      --seed <整数>               固定随机种子，同参数可复现
      --camera-fixed              锁定虚拟相机（固定机位）
      --output-format <格式>      mp4（默认）| mov（H.264+yuv444p，编辑/延长推荐）
      --return-last-frame         同时返回尾帧图（接续下一段用）
      --callback-url <URL>        Webhook 回调地址，替代轮询
      --expires <秒>              任务超时阈值 3600-259200（默认 48 小时）
      --priority <0-9>            调度优先级，越大越优先
      --safety-id <字符串>        终端用户标识（风控/审计用）
  -o, --out <目录>        产物目录（默认 ./output）
      --timeout <秒>      轮询上限（默认 1200）
      --body '<JSON>'     透传/覆盖请求体字段
      --json              机器可读输出
      --dry-run           只打印将要发送的请求体，不真正创建任务

account
  ark account                        余额 + 200 元门槛 + 各模型开通状态/免费额度
  ark account --json                 同一份数据的 JSON（网页控制台也走这个）
  需要 Access Key：ark config set access-key <AK> / secret-key <SK>
  （方舟 API Key 只能调模型，查余额和开通状态必须用 AK/SK）

prompt 选项（提示词优化，走对话模型，不计视频额度）
  -m, --model <名>        对话模型：doubao-seed-2.1-pro（默认）| 2.1-lite | 2.1-turbo | 2.0-lite | 完整 ID
                          也可写成 --llm <名>；默认值可用环境变量 ARK_PROMPT_MODEL 或
                          ~/.ark/config.json 的 promptModel 覆盖
      --ratio/--resolution/--duration  当前出片参数，会作为上下文一起给模型
      --image/--last-frame/--ref       有素材时用来告诉模型「已有首帧/参考图」，只影响写法
      --json              输出 {prompt, analysis, notes, model, usage}
      --dry-run           只打印将要发送的请求体（含 system prompt 长度），不发请求
  ark prompt --list       列出内置对话模型（含是否已开通的提示）
  提示：方法论来自 docs/prompt-pe.md；模型未开通会返回 404 ModelNotOpen 并给出开通地址

示例
  ark config set api-key sk-xxxx
  ark video "夜晚的东京街头，霓虹倒影，镜头缓慢推进" -R 480p -d 5 --mute
  ark video "让画面里的女孩微笑着回头" -i ./girl.png --task-type reference
  ark video "把背景音乐去掉" --video ./clip.mp4 --task-type edit
  ark video --preset clay --video ./白模.mp4 -R 720p        # 白模预演 → 实拍质感
  ark video "五只奶蛙端着蛋糕直立行走" --preset green-gen    # 出可抠像绿幕素材
  ark video --preset green-edit --video ./green.mp4         # 绿幕素材补全环境
  ark cost -R 480p -d 8
  ark prompt "公园里一只猫玩球，天气晴朗" -R 720p -d 10   # 先优化提示词，再拿去出片
  ark image "一只圆头奶蛙站在木地板上，暖光，产品摄影" --size 2K --ratio 1:1
  ark image "把背景换成纯白" --ref ./奶蛙.png
  ark image "奶蛙端着蛋糕，四种配色" -n 4 --size 2K
  ark image "奶蛙" --compare seedream-4.0,seedream-5.5 --size 1K
  ark image "奶蛙" -m qwen-image-3.0-pro --size 1K --ratio 1:1      # 阿里云百炼 Qwen-Image
  ark image "手办模型" -m h3image -r ./ref.png --size 2K            # 海螺 H3-Image 图生图
  ark image "电影海报" -m kling-image-4.0 --size 2K                 # 可灵 Image 4.0（2K/4K/8K）
  ark image "中文标题海报" -m glm-image --size 1.5K --ratio 3:4      # 智谱 GLM-Image
  ark image "透明素材" -m hyimage --size 2K                         # 腾讯混元 Hy-Image 3.5
  ark image "分镜首帧" -m viduq2 --size 2K --ratio 21:9             # 生数 Vidu Q2 Image
  ark image "一只橘猫" -m kolors --size 1K --ratio 3:4             # 硅基流动 可图 Kolors（免费，1:1/3:4/9:16/1:2）
  ark image "赛博城市" -m grok --size 2K --ratio 16:9               # xAI Grok Imagine 2.0
  ark image "法式插画少女" -m flux --size 2K --ratio 3:4            # Black Forest Labs FLUX 3.1 Image
  ark image "分镜草稿" -m klein --size 1K --ratio 16:9               # FLUX 3 Image Klein（草稿，≈¥0.06）
  ark image "真假对比" --compare seedream-5.5,glm-image,hyimage --size 2K --ratio 1:1
`;

/* ---------------- 参数解析 ---------------- */

const VALUE_FLAGS = new Set([
  'model', 'm', 'resolution', 'R', 'ratio', 'duration', 'd', 'image', 'i', 'last-frame',
  'ref', 'r', 'video', 'audio', 'task-type', 'seed', 'out', 'o', 'timeout', 'body',
  'port', 'host', 'output-format', 'callback-url', 'expires', 'priority', 'safety-id',
  'service-tier', 'draft-from', 'status', 'page-size', 'size', 'n', 'format', 'compare',
  'preset', 'with-audio', 'llm',
]);
const MULTI_FLAGS = new Set(['ref', 'r', 'video', 'audio']);
const BOOL_FLAGS = new Set([
  'mute', 'watermark', 'draft', 'json', 'dry-run', 'help', 'h', 'selftest', 'yes', 'open',
  'camera-fixed', 'return-last-frame', 'with-audio', 'list',
]);

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--') {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (!token.startsWith('-') || token === '-') {
      positional.push(token);
      continue;
    }
    let name = token.replace(/^--?/, '');
    let inline = null;
    const eq = name.indexOf('=');
    if (eq !== -1) {
      inline = name.slice(eq + 1);
      name = name.slice(0, eq);
    }
    if (BOOL_FLAGS.has(name)) {
      flags[name] = inline === null ? true : inline !== 'false';
      continue;
    }
    if (!VALUE_FLAGS.has(name)) {
      fail(`未知参数 --${name}，用 ark --help 查看可用参数`);
    }
    const value = inline !== null ? inline : argv[++i];
    if (value === undefined) fail(`参数 --${name} 缺少值`);
    if (MULTI_FLAGS.has(name)) {
      flags[name] = flags[name] || [];
      flags[name].push(value);
    } else {
      flags[name] = value;
    }
  }
  return { flags, positional };
}

function fail(message, code = 2) {
  const err = new Error(message);
  err.exitCode = code;
  throw err;
}

const pick = (flags, ...names) => {
  for (const n of names) if (flags[n] !== undefined) return flags[n];
  return undefined;
};

/* ---------------- 任务参数校验 ---------------- */

export function normalizeVideoOptions(flags) {
  /* 预设只负责填空：用户显式写出的 flag 永远优先于预设 */
  const presetInput = pick(flags, 'preset');
  const preset = presetInput ? resolvePreset(presetInput) : null;
  if (presetInput && !preset) {
    fail(`未知预设「${presetInput}」；可选：${PRESET_ORDER.join(' / ')}`);
  }
  const profile = (preset && preset.preset) || {};

  const model = resolveModel(pick(flags, 'model', 'm'));
  const providerKey = model.provider || DEFAULT_PROVIDER;
  const prompt = (pick(flags, 'prompt') || '').toString() || (preset ? preset.text : '');
  const defaultRes = model.resolutions
    ? (model.resolutions.includes('720p') ? '720p' : model.resolutions[0])
    : undefined;
  const resolution = pick(flags, 'resolution', 'R') || defaultRes;
  const supportsAdaptive = !model.ratios || model.ratios.includes('adaptive');
  const defaultRatio = supportsAdaptive ? 'adaptive' : (model.ratios[0] || '16:9');
  const ratio = pick(flags, 'ratio') || profile.ratio || defaultRatio;
  const rawDuration = pick(flags, 'duration', 'd');
  const duration =
    rawDuration === undefined
      ? (profile.duration !== undefined ? profile.duration : model.duration ? model.duration.auto : -1)
      : Number(rawDuration);
  const firstFrame = pick(flags, 'image', 'i');
  const lastFrame = pick(flags, 'last-frame');
  const refImages = pick(flags, 'ref', 'r') || [];
  const refVideos = pick(flags, 'video') || [];
  const refAudios = pick(flags, 'audio') || [];
  const taskType = pick(flags, 'task-type') || profile.taskType || 'auto';
  const seed = pick(flags, 'seed');
  const draftFrom = pick(flags, 'draft-from');
  const cameraFixed = flags['camera-fixed'] ? true : undefined;
  const returnLastFrame = flags['return-last-frame'] ? true : undefined;
  const outputFormat = pick(flags, 'output-format') || profile.outputFormat;
  const callbackUrl = pick(flags, 'callback-url');
  const safetyIdentifier = pick(flags, 'safety-id');
  const serviceTier = pick(flags, 'service-tier');

  if (outputFormat && !['mp4', 'mov'].includes(outputFormat)) fail('--output-format 只支持 mp4 / mov');
  if (callbackUrl && !/^https?:\/\//i.test(callbackUrl)) fail('--callback-url 必须是 http(s) 地址');
  if (serviceTier && serviceTier !== 'default') {
    fail('火山方舟视频生成接口未开放 service_tier（flex 低优半价仅支持文本 Chat/Responses API）');
  }

  let executionExpiresAfter;
  const rawExpires = pick(flags, 'expires');
  if (rawExpires !== undefined) {
    const n = Number(rawExpires);
    if (!Number.isFinite(n) || n < 3600 || n > 259200) fail('--expires 取值 3600-259200 秒（默认 172800 = 48 小时）');
    executionExpiresAfter = n;
  }
  let priority;
  const rawPriority = pick(flags, 'priority');
  if (rawPriority !== undefined) {
    const n = Number(rawPriority);
    if (!Number.isInteger(n) || n < 0 || n > 9) fail('--priority 取值 0-9 的整数，越大越优先');
    priority = n;
  }

  // 用样片任务 ID 出正式片：只传 model + draft_task + resolution(1080p/4k) + 可选可重设项，其余自动复用参数严禁传入
  if (draftFrom) {
    if (!model.draft) {
      fail(`样片升清仅支持带 draft 能力的模型（当前仅 Seedance 2.5），${model.label} 不支持`);
    }
    const explicitRes = pick(flags, 'resolution', 'R');
    const allowedDraftFinalRes = ['1080p', '4k'].filter((r) => !model.resolutions || model.resolutions.includes(r));
    if (!explicitRes || !allowedDraftFinalRes.includes(explicitRes)) {
      fail(`基于样片（--draft-from）生成正式片时，必须显式指定分辨率为 ${allowedDraftFinalRes.join(' 或 ')}（官方不支持 480p / 720p），收到 ${explicitRes || '空'}`);
    }
    return {
      model,
      modelId: model.id,
      prompt: '',
      draftFrom: String(draftFrom).trim(),
      resolution: explicitRes,
      ratio: undefined,
      duration: undefined,
      firstFrame: undefined,
      lastFrame: undefined,
      refImages: [],
      refVideos: [],
      refAudios: [],
      taskType: 'auto',
      seed: undefined,
      generateAudio: undefined,
      watermark: flags.watermark ? true : undefined,
      draft: false,
      cameraFixed: undefined,
      returnLastFrame,
      outputFormat,
      callbackUrl,
      executionExpiresAfter,
      priority,
      safetyIdentifier,
      serviceTier,
      extra: null,
    };
  }

  if (model.resolutions && !model.resolutions.includes(resolution)) {
    fail(`模型 ${model.label} 支持的分辨率：${model.resolutions.join(' / ')}，收到 ${resolution}`);
  }
  if (Number.isNaN(duration)) fail(`--duration 必须是数字，收到 ${rawDuration}`);
  if (duration !== -1) {
    const min = model.duration ? model.duration.min : 4;
    const max = model.duration ? model.duration.max : 30;
    if (duration < min || duration > max) fail(`--duration 取值 ${min}-${max} 或 -1，收到 ${duration}`);
  }
  if (lastFrame && !firstFrame) fail('给了 --last-frame 就必须同时给 --image（首帧）');
  if (taskType === 'edit') {
    if (ratio !== 'adaptive') fail('视频编辑任务要求 --ratio 必须为 adaptive');
    if (duration !== -1) fail('视频编辑任务要求 --duration 必须为 -1（自动跟随原片时长）');
    if (refVideos.length === 0) fail('视频编辑任务需要至少一个 --video');
  }
  if (taskType === 'extend' && refVideos.length === 0) fail('视频延长任务需要至少一个 --video');
  if (taskType === 'edit' || taskType === 'extend') {
    if (ratio !== 'adaptive') fail(`${taskType} 任务要求 --ratio 必须为 adaptive`);
  }
  if (firstFrame && supportsAdaptive && ratio !== 'adaptive') {
    fail('首帧/首尾帧任务要求 --ratio 必须为 adaptive（输出比例自动跟随首帧图片）');
  }
  if (firstFrame && lastFrame && model.duration?.firstLastMax && duration !== -1 && duration > model.duration.firstLastMax) {
    fail(`${model.label} 首尾帧插值时长上限为 ${model.duration.firstLastMax}s，收到 ${duration}s`);
  }
  const isKlingSpecialTask = providerKey === 'kling'
    && ['extend', 'lip-sync'].includes(String(pick(flags, 'klingTaskType') || '').trim().toLowerCase());
  const isMinimaxRegen = providerKey === 'minimax' && Boolean(pick(flags, 'minimaxRegenFrom'));
  if (!isKlingSpecialTask && !isMinimaxRegen && !prompt.trim() && !firstFrame && refImages.length === 0 && refVideos.length === 0 && refAudios.length === 0) {
    fail('至少要给一句提示词，或一张首帧/参考图，或一段参考视频/音频');
  }
  if (model.limits) {
    if (model.limits.images !== undefined && refImages.length > model.limits.images) {
      fail(`${model.label} 最多支持 ${model.limits.images} 张参考图，收到 ${refImages.length} 张`);
    }
    if (model.limits.videos !== undefined && refVideos.length > model.limits.videos) {
      fail(`${model.label} 最多支持 ${model.limits.videos} 个参考视频，收到 ${refVideos.length} 个`);
    }
    if (model.limits.audios !== undefined && refAudios.length > model.limits.audios) {
      fail(`${model.label} 最多支持 ${model.limits.audios} 段参考音频，收到 ${refAudios.length} 段`);
    }
  }

  // 样片模式：官方只出 480p，resolution 传什么都不影响这一步，所以直接按 480p 提交。
  // 留着 1080p 一起发只会让人以为这一步按 1080p 计费。
  const draft = Boolean(flags.draft);
  if (draft && !model.draft) {
    fail(`样片模式只有支持 draft 的模型能用：${model.label} 不支持，当前仅 Seedance 2.5`);
  }

  let extra = null;
  const bodyFlag = pick(flags, 'body');
  if (bodyFlag) {
    try {
      extra = JSON.parse(bodyFlag);
    } catch {
      fail('--body 不是合法 JSON');
    }
  }

  return {
    model,
    provider: providerKey,
    modelId: model.id,
    prompt,
    resolution: draft ? '480p' : resolution,
    ratio,
    duration,
    firstFrame,
    lastFrame,
    refImages,
    refVideos,
    refAudios,
    taskType,
    seed,
    generateAudio: flags.mute ? false : flags['with-audio'] ? true : profile.genAudio !== undefined ? profile.genAudio : true,
    presetKey: preset ? preset.key : undefined,
    presetName: preset ? preset.name : undefined,
    presetHint: preset ? preset.hint : undefined,
    watermark: Boolean(flags.watermark),
    draft,
    cameraFixed,
    returnLastFrame,
    outputFormat,
    callbackUrl,
    executionExpiresAfter,
    priority,
    safetyIdentifier,
    serviceTier,
    draftFrom: undefined,
    extra,
  };
}

/* ---------------- 命令 ---------------- */

/* ---------------- 账户 ---------------- */

const fmtNum = (n) => (n >= 10000 ? `${(n / 1000).toFixed(0)}k` : String(n));

async function cmdAccount(flags) {
  const { ak, sk, source } = resolveAccessKey();
  const report = await buildAccountReport({ ak, sk });
  const json = Boolean(flags.json);

  if (json) {
    const { balance, entries, others, ...rest } = report;
    console.log(
      JSON.stringify(
        {
          ok: true,
          source,
          balance: balance ? { ...balance, raw: undefined } : null,
          models: entries,
          others,
          ...rest,
        },
        null,
        2,
      ),
    );
    return;
  }

  const b = report.balance;
  console.log(`凭证      ${source}`);
  if (b) {
    console.log(`账户      ${b.accountId ?? '—'} · ${b.currency}`);
    console.log(`可用余额  ¥ ${b.available.toFixed(2)}`);
    console.log(`明细      现金 ${b.cash.toFixed(2)} · 冻结 ${b.freeze.toFixed(2)} · 欠费 ${b.arrears.toFixed(2)} · 信控 ${b.credit.toFixed(2)}`);
  } else {
    console.log('可用余额  查询失败');
  }

  if (report.met === true) {
    console.log(`开通门槛  ✅ 可用余额 ≥ ${BALANCE_THRESHOLD} 元（余量 ¥${(report.available - BALANCE_THRESHOLD).toFixed(2)}）`);
    if (report.locked) console.log(`锁定      其中 ¥${report.locked.toFixed(2)} 在模型开通期间不可提现`);
  } else if (report.met === false) {
    console.log(`开通门槛  ❌ 还差 ¥${(BALANCE_THRESHOLD - report.available).toFixed(2)}，现在无法开通 Seedance 视频模型`);
  }

  if (report.available !== null) {
    const per = MODELS['seedance-2.5'].pricePerSecond['480p'];
    const secs = Math.floor(report.available / per);
    console.log(`出片能力  ≈ ${secs} 秒 480p 成片（约 ${Math.floor(secs / 8)} 条 8 秒片）`);
  }

  console.log('\n模型开通');
  for (const e of report.entries) {
    const icon = e.state === 'Available' ? '✅' : e.state === 'Unavailable' ? '⬜' : '❔';
    const state = e.state === 'Available' ? '已开通' : e.state === 'Unavailable' ? '未开通' : '未查到';
    const quota = e.freeTotal ? `${fmtNum(e.freeConsumed)}/${fmtNum(e.freeTotal)}` : '—';
    console.log(`  ${icon} ${e.label.padEnd(26)} ${state}   免费额度 ${quota}`);
  }
  if (!report.entries.some((e) => e.found)) {
    console.log('  （开通列表里没匹配到 Seedance，可能是账号无权查看或模型尚未上线）');
  }

  if (report.others.length) {
    console.log(`\n其他已开通模型（${report.others.length} 个，免费额度用完后直接扣余额）`);
    for (const o of report.others.slice(0, 8)) {
      const quota = o.freeTotal ? `${fmtNum(o.freeConsumed)}/${fmtNum(o.freeTotal)}` : '无额度';
      console.log(`  · ${String(o.label).padEnd(30)} 免费额度 ${quota}${o.overdue ? '  ⚠ 欠费' : ''}`);
    }
    if (report.others.length > 8) console.log(`  …还有 ${report.others.length - 8} 个，用 ark account --json 看全量`);
  }

  const notes = [...report.errors, ...report.warnings];
  if (notes.length) {
    console.log('');
    for (const n of notes) console.log(`⚠ ${n}`);
  }
  console.log('\n规则      200 元是「可用余额门槛」，不是费用；开通期间这部分锁定不可提现');
}

async function cmdConfig(flags, positional) {
  const [, action, key, value] = positional;
  if (!action || action === 'show') {
    const cfg = readConfig();
    const masked = maskSecret(cfg.apiKey);
    const maskAk = cfg.accessKey ? String(cfg.accessKey).slice(0, 8) + '…' : null;
    console.log(`配置文件  ${CONFIG_FILE}`);
    console.log(`apiKey    ${masked || '（未设置）'}`);
    console.log(`accessKey ${maskAk || '（未设置，ark account 需要）'}`);
    console.log(`secretKey ${cfg.secretKey ? '已设置' : '（未设置）'}`);
    if (process.env.ARK_API_KEY) console.log('环境变量  ARK_API_KEY 已设置（优先生效）');
    if (process.env.VOLC_ACCESS_KEY) console.log('环境变量  VOLC_ACCESS_KEY 已设置（优先于配置文件）');
    console.log(`baseUrl   ${BASE_URL}`);
    console.log(`httpProxy ${cfg.httpProxy || '（未设置）'}`);
    console.log('\n多厂商密钥状态：');
    for (const st of providerStatuses(cfg)) {
      if (st.key === 'volcengine') continue;
      const hint = st.configured
        ? Object.values(st.fields).map((f) => f.hint).filter(Boolean).join(' / ')
        : '（未设置）';
      console.log(`  ${st.label.padEnd(14)} ${hint}`);
    }
    return;
  }
  if (action === 'set') {
    const keyMap = {
      'api-key': 'apiKey',
      apikey: 'apiKey',
      'access-key': 'accessKey',
      ak: 'accessKey',
      'secret-key': 'secretKey',
      sk: 'secretKey',
      'dashscope-key': 'dashscopeApiKey',
      'dashscope-workspace': 'dashscopeWorkspaceId',
      'dashscope-region': 'dashscopeRegion',
      'kling-key': 'klingApiKey',
      'kling-ak': 'klingAccessKey',
      'kling-sk': 'klingSecretKey',
      'minimax-key': 'minimaxApiKey',
      'runway-key': 'runwayApiKey',
      'zhipu-key': 'zhipuApiKey',
      'hunyuan-key': 'hunyuanApiKey',
      'vidu-key': 'viduApiKey',
      'siliconflow-key': 'siliconflowApiKey',
      'xai-key': 'xaiApiKey',
      'bfl-key': 'bflApiKey',
      proxy: 'httpProxy',
      'http-proxy': 'httpProxy',
    };
    const field = keyMap[key];
    if (!field) {
      fail('支持的配置项：api-key | access-key | secret-key | dashscope-key | kling-key | kling-ak | kling-sk | minimax-key | runway-key | zhipu-key | hunyuan-key | vidu-key | siliconflow-key | xai-key | bfl-key | proxy');
    }
    if (!value) fail(`用法：ark config set ${key} <值>`);
    const cfg = readConfig();
    cfg[field] = value.trim();
    cfg.updatedAt = new Date().toISOString();
    const file = writeConfig(cfg);
    console.log(`已写入  ${file}`);
    console.log(`字段    ${field} (${field === 'httpProxy' ? cfg[field] : maskSecret(cfg[field])})`);
    if (cfg.accessKey && cfg.secretKey && (field === 'accessKey' || field === 'secretKey')) {
      console.log('下一步  ark account');
    }
    return;
  }
  fail(`未知配置命令：${action}`);
}

function printEstimate(opts) {
  const seconds = opts.duration === -1 ? null : opts.duration;
  const cost = seconds ? estimateCost(opts.model, opts.resolution, seconds) : null;
  if (cost === null) {
    console.log(`预估费用  ${opts.model.pricePerSecond ? '该分辨率无内置单价' : '该模型未内置单价，以官网计费为准'}`);
    return;
  }
  console.log(`预估费用  ≈ ${cost} 元（${opts.resolution} × ${seconds}s，仅供参考，按 token 实际结算）`);
  if (opts.generateAudio) console.log('提示      已开启原生音频生成；加 --mute 更省');
}

async function runVideo(opts, flags) {
  const providerKey = opts.provider || opts.model?.provider || DEFAULT_PROVIDER;
  const json = Boolean(flags.json);

  // 非火山方舟厂商：走统一多厂商适配器
  if (providerKey !== 'volcengine') {
    const built = buildProviderVideoPayload(providerKey, opts);
    if (flags['dry-run']) {
      console.log(JSON.stringify({ provider: providerKey, url: built.endpoint, body: built.payload }, null, 2));
      return;
    }
    const { provider, values: credentials } = resolveProviderCredentials(providerKey);
    if (!json) {
      console.log(`厂商      ${provider.label}（${provider.key}）`);
      console.log(`模型      ${opts.model.label}（${opts.modelId}）`);
      console.log(`参数      ${opts.resolution} · ${opts.ratio} · ${opts.duration}s`);
      printEstimate(opts);
    }
    const created = await createProviderVideoTask(providerKey, { opts, credentials });
    if (json) process.stderr.write(`task ${created.id}\n`);
    else console.log(`任务      ${created.id}  已提交，开始轮询…`);
    const task = await waitProviderVideoTask(providerKey, {
      id: created.id,
      meta: created.meta,
      credentials,
      timeoutMs: (Number(pick(flags, 'timeout')) || 1200) * 1000,
      onTick: (t, elapsed) => {
        if (json) return;
        process.stdout.write(`\r状态      ${t.status}  ${Math.round(elapsed / 1000)}s   `);
      },
    });
    if (!json) process.stdout.write('\n');
    if (task.status !== 'succeeded' || !task.videoUrl) {
      fail(`任务未成功：${task.error || task.status}`);
    }
    const outDir = path.resolve(pick(flags, 'out', 'o') || './output');
    const filename = `${slugify(opts.model.key, 24)}-${opts.resolution}-${opts.duration}s-${stamp()}.mp4`;
    const saved = await downloadProviderVideo(task.videoUrl, outDir, filename, task.downloadHeaders || {});
    if (json) console.log(JSON.stringify({ ok: true, provider: providerKey, id: created.id, file: saved }, null, 2));
    else console.log(`已落盘    ${saved}`);
    return;
  }

  const content = opts.draftFrom ? buildDraftContent(opts.draftFrom) : buildContent(opts);
  const payload = buildPayload({ ...opts, content });

  if (flags['dry-run']) {
    console.log(JSON.stringify({ url: `${BASE_URL}/contents/generations/tasks`, body: payload }, null, 2));
    return;
  }

  const { key: apiKey, source } = resolveApiKey();
  if (!json) {
    if (opts.draftFrom) {
      console.log(`模式      样片转正式片（复用样片 ${opts.draftFrom} 的文案/素材/时长/画幅/种子）`);
      console.log(`模型      ${opts.model.label}（${opts.modelId}）`);
      console.log(`分辨率    ${opts.resolution || '未指定 → 平台默认 720p'}${opts.resolution ? '' : '（要 1080p 请加 -R 1080p）'}`);
      console.log('计费      这一步按目标分辨率全额计费，样片那一步已单独扣过');
    } else {
      console.log(`模型      ${opts.model.label}（${opts.modelId}）`);
      if (opts.presetName) {
        console.log(`预设      ${opts.presetName}`);
        if (opts.presetHint) console.log(`          ${opts.presetHint}`);
      }
      console.log(`参数      ${opts.resolution} · ${opts.ratio} · ${opts.duration === -1 ? '时长自动' : opts.duration + 's'} · 音频${opts.generateAudio ? '开' : '关'}${opts.draft ? ' · 样片模式' : ''}${opts.outputFormat ? ` · 输出 ${opts.outputFormat}` : ''}`);
      console.log(`素材      ${content.filter((c) => c.type !== 'text').length} 个`);
      const adv = [];
      if (opts.seed !== undefined) adv.push(`seed=${opts.seed}`);
      if (opts.cameraFixed) adv.push('锁机位');
      if (opts.outputFormat) adv.push(opts.outputFormat);
      if (opts.returnLastFrame) adv.push('返回尾帧');
      if (opts.priority !== undefined) adv.push(`priority=${opts.priority}`);
      if (opts.executionExpiresAfter) adv.push(`超时${Math.round(opts.executionExpiresAfter / 3600)}h`);
      if (opts.callbackUrl) adv.push('Webhook');
      if (adv.length) console.log(`高级      ${adv.join(' · ')}`);
      printEstimate(opts);
    }
    console.log(`Key       ${source}`);
  }

  const created = await createTask({ apiKey, payload });
  const id = created.id;
  if (!id) fail(`创建任务未返回任务 ID：${JSON.stringify(created)}`);
  if (json) process.stderr.write(`task ${id}\n`);
  else console.log(`任务      ${id}  已提交，开始轮询…`);

  const task = await waitTask({
    apiKey,
    id,
    timeoutMs: (Number(pick(flags, 'timeout')) || 1200) * 1000,
    onTick: (t, elapsed) => {
      if (json) return;
      const sec = Math.round(elapsed / 1000);
      process.stdout.write(`\r状态      ${t.status}  ${sec}s   `);
    },
  });
  if (!json) process.stdout.write('\n');

  if (task.status !== 'succeeded') {
    const reason = task.error?.message || task.error?.code || task.status;
    fail(`任务未成功：${reason}\n任务 ID ${id}，可用 ark task ${id} 复查`);
  }

  const url = task.content?.video_url;
  if (!url) fail(`任务成功但没有 video_url：${JSON.stringify(task)}`);

  const outDir = path.resolve(pick(flags, 'out', 'o') || 'output');
  const ext = videoExtOf(url, opts.outputFormat);
  const filename = `${slugify(opts.prompt || 'video')}-${stamp()}${ext}`;
  const saved = await download(url, outDir, filename);

  const tokens = task.usage?.completion_tokens ?? task.usage?.total_tokens;
  let lastFrameRelPath = null;
  if (task.content?.last_frame_url) {
    const lfExt = lastFrameExtOf(task.content.last_frame_url);
    const lfName = filename.replace(/\.(mp4|mov)$/i, `-lastframe${lfExt}`);
    try {
      await download(task.content.last_frame_url, outDir, lfName);
      lastFrameRelPath = lfName;
    } catch {
      /* 尾帧下载失败不影响主产物 */
    }
  }
  try {
    const cliCost = estimateCost(opts.model, task.resolution || opts.resolution, task.duration || opts.duration);
    recordLocalVideo(outDir, {
      taskId: id,
      relPath: filename,
      model: opts.model || task.model || null,
      resolution: task.resolution || opts.resolution || null,
      ratio: task.ratio || opts.ratio || null,
      duration: task.duration ?? opts.duration ?? null,
      fps: task.framespersecond ?? null,
      draft: Boolean(task.draft),
      prompt: opts.prompt || '',
      tokens: tokens ?? null,
      cost: cliCost ?? null,
      lastFrameRelPath,
      source: 'cli',
    });
  } catch {
    /* 索引写入异常不影响 CLI 正常返回 */
  }
  if (json) {
    console.log(JSON.stringify({ id, status: task.status, file: saved, url, usage: task.usage || null, resolution: task.resolution, ratio: task.ratio, duration: task.duration }, null, 2));
    return;
  }
  console.log(`完成      ${saved}`);
  console.log(`规格      ${task.resolution || opts.resolution} · ${task.ratio || opts.ratio} · ${task.duration || opts.duration}s · ${task.framespersecond || '?'}fps`);
  if (lastFrameRelPath) {
    console.log(`尾帧      ${path.join(outDir, lastFrameRelPath)}`);
  }
  if (task.draft) console.log(`样片      这是 480p 样片，满意后出正式片：ark video --draft-from ${id}`);
  if (tokens) {
    const cost = estimateCost(opts.model, task.resolution || opts.resolution, task.duration || opts.duration);
    console.log(`用量      ${tokens} tokens${cost ? `（≈ ${cost} 元）` : ''}`);
  }
  console.log(`提醒      产物 URL 24 小时有效、下载上限 100 次，已落盘可直接用`);
}

async function cmdImage(flags, positional) {
  const prompt = positional.slice(1).join(' ').trim();
  const compareKeys = flags.compare
    ? String(flags.compare)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const opts = normalizeImageOptions(
    {
      model: pick(flags, 'model', 'm'),
      prompt,
      size: pick(flags, 'size'),
      ratio: pick(flags, 'ratio'),
      n: pick(flags, 'n'),
      ref: flags.ref || flags.r || [],
      watermark: Boolean(flags.watermark),
      format: pick(flags, 'format'),
    },
    { loose: Boolean(compareKeys.length) },
  );
  const providerKey = opts.provider || opts.model.provider || DEFAULT_PROVIDER;
  const json = Boolean(flags.json);

  if (flags['dry-run']) {
    let creds = {};
    try {
      creds = providerKey === 'volcengine' ? { apiKey: resolveApiKey().key } : resolveProviderCredentials(providerKey).values;
    } catch {
      creds = {};
    }
    let req;
    try {
      req = buildImageRequest({ ...opts, count: opts.count || 1 }, creds);
      for (const k of Object.keys(req.headers || {})) {
        if (/^Authorization$/i.test(k)) req.headers[k] = req.headers[k].replace(/Bearer\s+.+/, 'Bearer <YOUR_API_KEY>');
      }
    } catch (err) {
      req = { provider: providerKey, model: opts.modelId, error: err.message };
    }
    console.log(JSON.stringify(req, null, 2));
    return;
  }

  const outDir = path.resolve(pick(flags, 'out', 'o') || path.join('output', 'images'));
  const timeoutMs = (Number(pick(flags, 'timeout')) || 180) * 1000;
  // 费用估算入参：Seedream 按像素分档要算真实像素；其余厂商按档位名匹配 priceBySize
  const costOpts = {
    size: Array.isArray(opts.model.priceTiers) && opts.model.priceTiers.length ? computeSize(opts.size, opts.ratio) : opts.size,
    refCount: opts.refs.length,
  };

  if (compareKeys.length) {
    if (compareKeys.length < 2) fail('--compare 至少要 2 个模型，用逗号分隔，例如 --compare seedream-4.0,minimax-h3-image');
    if (!json) {
      const specs = compareKeys.map((k) => {
        const m = resolveImageModel(k);
        const est = estimateImageCost(m, 1, { size: opts.size, refCount: opts.refs.length });
        return `${m.label}（${m.provider || 'volcengine'}${est == null ? '' : ` ≈¥${est}`}）`;
      });
      console.log(`对比      ${specs.join(' / ')}`);
      console.log(`规格      ${opts.size} · ${opts.ratio} · 每个模型 1 张${opts.refs.length ? ` · 参考图 ${opts.refs.length} 张` : ''}`);
    }
    const r = await runImageCompare({
      opts,
      modelKeys: compareKeys,
      outDir,
      timeoutMs,
    });
    if (json) {
      console.log(JSON.stringify(r, null, 2));
      return;
    }
    for (const g of r.groups) {
      const file = g.files[0];
      console.log(
        `${String(g.model).padEnd(24)} [${g.provider || 'volcengine'}] ${file ? `${file.file}  ${(file.bytes / 1024).toFixed(0)}KB` : `失败：${g.error}`}`,
      );
    }
    console.log(`完成      ${r.got} 张，用时 ${(r.elapsedMs / 1000).toFixed(1)}s，费用 ≈ ${r.cost} 元`);
    return;
  }

  let credentials;
  let keySource = '';
  try {
    if (providerKey === 'volcengine') {
      const info = resolveApiKey();
      credentials = { apiKey: info.key };
      keySource = info.source;
    } else {
      const info = resolveProviderCredentials(providerKey);
      credentials = info.values;
      keySource = [...new Set(Object.values(info.sources || {}))].join(', ') || CONFIG_FILE;
    }
  } catch (err) {
    fail(err.message, err.exitCode || 2);
  }

  if (!json) {
    const specSize =
      providerKey === 'volcengine' || providerKey === 'dashscope' ? computeSize(opts.size, opts.ratio) : opts.size;
    console.log(`模型      ${opts.model.label}（${opts.modelId}）· ${providerKey}`);
    console.log(
      `规格      ${specSize} · ${opts.ratio} · 连发 ${opts.count} 次` +
        `${opts.refs.length ? ` · 参考图 ${opts.refs.length} 张` : ''}${opts.watermark ? ' · 水印' : ''}`,
    );
    const cost = estimateImageCost(opts.model, opts.count, costOpts);
    const outUnit = unitImagePrice(opts.model, { size: costOpts.size, refCount: 0 });
    const unit = unitImagePrice(opts.model, costOpts);
    const detail =
      opts.model.pricePerRef && opts.refs.length
        ? `出图 ${outUnit} + 参考图 ${opts.model.pricePerRef}×${opts.refs.length} = ${unit} × ${opts.count} 张，仅供参考`
        : `${unit} × ${opts.count} 张，仅供参考`;
    console.log(`预估费用  ${cost === null ? '该模型未内置单价，以官网计费为准' : `≈ ${cost} 元（${detail}）`}`);
    console.log(`Key       ${keySource}`);
  }

  const started = Date.now();
  const ticker = json
    ? null
    : setInterval(() => {
        process.stdout.write(`\r状态      生成中  ${Math.round((Date.now() - started) / 1000)}s   `);
      }, 1000);
  let result;
  try {
    result = await runImageBatch({
      credentials,
      opts,
      outDir,
      timeoutMs,
      onRound: ({ round, total, error }) => {
        if (json || total < 2) return;
        if (error) console.log(`\r第 ${round}/${total} 张失败：${String(error).slice(0, 60)}`);
      },
    });
  } finally {
    if (ticker) {
      clearInterval(ticker);
      process.stdout.write('\r' + ' '.repeat(44) + '\r');
    }
  }

  if (json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  console.log(`完成      ${result.got} 张，用时 ${(result.elapsedMs / 1000).toFixed(1)}s`);
  for (const f of result.files) {
    console.log(`          ${f.file}  ${(f.bytes / 1024).toFixed(0)}KB${f.size ? `  ${f.size}` : ''}`);
  }
  (result.errors || []).forEach((e) => console.log(`失败      ${e}`));
  if (result.cost !== null && result.cost !== undefined) {
    console.log(`费用      ≈ ${result.cost} 元（按实际 ${result.got} 张计）`);
  }
  console.log('提醒      远端 URL 24 小时有效，本地文件已落盘可直接用');
}

async function runTask(flags, positional) {
  const id = positional[1];
  if (!id) fail('用法：ark task <任务ID>');
  const { key: apiKey } = resolveApiKey();
  const json = Boolean(flags.json);
  let first = true;
  const task = await waitTask({
    apiKey,
    id,
    timeoutMs: (Number(pick(flags, 'timeout')) || 300) * 1000,
    onTick: (t, elapsed) => {
      if (json) return;
      if (first || elapsed % 3000 < 1000) {
        process.stdout.write(`\r状态      ${t.status}  ${Math.round(elapsed / 1000)}s   `);
        first = false;
      }
    },
  }).catch(async (err) => {
    // 超时不代表失败：把当前状态打出来
    const now = await queryTask({ apiKey, id });
    if (json) console.log(JSON.stringify(now, null, 2));
    else {
      process.stdout.write('\n');
      console.log(`状态      ${now.status}（仍在跑，稍后再查）`);
      if (now.content?.video_url) console.log(`地址      ${now.content.video_url}`);
    }
    throw err;
  });
  if (json) {
    console.log(JSON.stringify(task, null, 2));
    return;
  }
  process.stdout.write('\n');
  console.log(`状态      ${task.status}`);
  if (task.content?.video_url) {
    console.log(`地址      ${task.content.video_url}`);
    console.log(`提示      ark video 加 --out 可直接下载；这里不自动落盘避免覆盖`);
  }
  if (task.error) console.log(`错误      ${task.error.message || JSON.stringify(task.error)}`);
  if (task.usage?.completion_tokens) console.log(`用量      ${task.usage.completion_tokens} tokens`);
}

async function cmdTasks(flags) {
  const { key: apiKey } = resolveApiKey();
  const status = pick(flags, 'status');
  const pageSize = Number(pick(flags, 'page-size')) || 20;
  const data = await listTasks({ apiKey, status, pageSize });
  const items = data.items || [];
  const json = Boolean(flags.json);
  if (json) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  if (!items.length) {
    console.log('没有任务记录');
    return;
  }
  const map = { queued: '排队', running: '生成中', succeeded: '成功', failed: '失败', cancelled: '已取消', expired: '超时' };
  console.log('状态    分辨率  时长  创建时间          任务 ID');
  for (const t of items) {
    const when = t.created_at ? new Date(t.created_at * 1000).toLocaleString('zh-CN', { hour12: false }) : '—';
    console.log(
      `${(map[t.status] || t.status).padEnd(7)}${String(t.resolution || '—').padEnd(9)}` +
        `${String(t.duration ?? '—').padEnd(6)}${when.padEnd(18)}${t.id}${t.draft ? '  [样片]' : ''}`,
    );
    if (t.error?.message) console.log(`         └ ${t.error.code || ''} ${t.error.message}`);
  }
  console.log(`\n共 ${items.length} 条${status ? `（status=${status}）` : ''}；详情 ark task <id>`);
}

async function cmdCancel(flags, positional) {
  const id = positional[1];
  if (!id) fail('用法：ark cancel <任务ID>');
  const { key: apiKey } = resolveApiKey();
  await deleteTask({ apiKey, id });
  console.log(`已处理  ${id}`);
  console.log('说明    排队中的任务会变成 cancelled；已结束的任务是删除记录，之后无法再查询');
}

function cmdModels() {
  console.log('模型别名             Model ID                        分辨率                时长        内置单价（元/秒）');
  for (const [key, m] of Object.entries(MODELS)) {
    const price = m.pricePerSecond
      ? Object.entries(m.pricePerSecond).map(([r, v]) => `${r}:${v}`).join(' ')
      : '—';
    console.log(
      `${key.padEnd(20)}${m.id.padEnd(33)}${(m.resolutions || []).join('/').padEnd(23)}` +
        `${`${m.duration.min}-${m.duration.max}`.padEnd(12)}${price}`,
    );
  }
  console.log('\n图片模型（ark image，单价按输出张数计；5.5 按像素分档且输入图另计 0.05 元/张）');
  console.log('别名                 Model ID                        尺寸              格式        元/张         组图');
  for (const [key, m] of Object.entries(IMAGE_MODELS)) {
    const priceLabel =
      m.pricePerImage == null
        ? '—'
        : m.pricePerRef
          ? `${m.pricePerImage}起+${m.pricePerRef}/图`
          : m.priceTiers
            ? `${m.pricePerImage}起`
            : String(m.pricePerImage);
    console.log(
      `${key.padEnd(21)}${m.id.padEnd(33)}${(m.sizes || []).join('/').padEnd(18)}` +
        `${(m.formats || []).join('/').padEnd(12)}${priceLabel.padEnd(14)}${m.group ? '支持' : '不支持'}${m.deprecated ? '  [已下线]' : ''}`,
    );
  }
  console.log(`\n默认模型 ${DEFAULT_MODEL}（视频）/ ${DEFAULT_IMAGE_MODEL}（图片）；换模型用 -m，也可直接传完整 Model ID`);
  console.log('单价来源：官方 token 单价 × token 用量公式折算（2.5 四档与 2.5-flash 两档均已与官方示例校验），仅供参考，实际按 token 结算');
}

function cmdCost(flags) {
  const opts = normalizeVideoOptions({ ...flags, prompt: flags.prompt || 'cost' });
  console.log(`模型      ${opts.model.label}`);
  if (opts.duration === -1) {
    console.log('时长      自动（-1），无法估算；用 -d 指定秒数再算');
    if (opts.model.pricePerSecond) {
      const table = opts.model.pricePerSecond[opts.resolution];
      if (table) console.log(`参考      ${opts.resolution} 每 5s ≈ ${(Math.round(table * 500) / 100).toFixed(2)} 元`);
    }
    return;
  }
  const cost = estimateCost(opts.model, opts.resolution, opts.duration);
  if (cost === null) {
    console.log('该模型/分辨率没有内置单价，以官网计费为准');
    return;
  }
  console.log(`规格      ${opts.resolution} · ${opts.ratio} · ${opts.duration}s`);
  console.log(`费用      ≈ ${cost} 元`);
}

/* ---------------- 提示词优化 ---------------- */

async function cmdPrompt(flags, positional) {
  if (flags.list) {
    const cur = resolveLlmTarget(pick(flags, 'llm', 'model', 'm'));
    console.log('对话模型（提示词优化用）');
    for (const [key, m] of Object.entries(LLM_MODELS)) {
      const mark = m.id === cur.id ? ' ← 当前' : '';
      console.log(`  ${key.padEnd(22)} ${m.id}${mark}`);
    }
    console.log(`\n当前生效：${cur.id}（来源：${cur.source}）`);
    console.log('未开通会返回 404 ModelNotOpen，到控制台开通管理页开通即可');
    return;
  }

  const text = positional.slice(1).join(' ').trim();
  if (!text) fail('缺少提示词。用法：ark prompt "你的原始提示词"');

  const ctx = buildVideoContext({
    model: pick(flags, 'model', 'm'),
    resolution: pick(flags, 'resolution', 'R'),
    ratio: pick(flags, 'ratio'),
    duration: pick(flags, 'duration', 'd'),
    taskType: pick(flags, 'task-type'),
    hasFirstFrame: Boolean(pick(flags, 'image', 'i')),
    hasLastFrame: Boolean(pick(flags, 'last-frame')),
    refImageCount: (pick(flags, 'ref', 'r') || []).length,
    refVideoCount: (pick(flags, 'video') || []).length,
    refAudioCount: (pick(flags, 'audio') || []).length,
  });

  const requested = pick(flags, 'llm') || pick(flags, 'model', 'm');
  const llm = resolveLlmTarget(requested);

  if (flags['dry-run']) {
    const { url, body } = buildOptimizeRequest({ prompt: text, context: ctx, llm });
    if (flags.json) {
      console.log(JSON.stringify({ url, body }, null, 2));
      return;
    }
    const sysLen = body.messages[0].content.length;
    console.log(`[dry-run] POST ${url}`);
    console.log(`  模型      ${body.model}`);
    console.log(`  system    ${sysLen} 字（docs/prompt-pe.md）`);
    console.log(`  上下文    ${ctx || '（无）'}`);
    console.log(`  用户输入  ${text.slice(0, 60)}${text.length > 60 ? '…' : ''}`);
    console.log(`\n请求体\n${JSON.stringify(body, null, 2)}`);
    return;
  }

  const apiKey = resolveApiKey().key;
  console.log(`优化中…（${llm.id}${llm.source !== '命令行参数' ? ` · ${llm.source}` : ''}）`);
  const r = await optimizePrompt({ apiKey, prompt: text, context: ctx, llm });

  if (flags.json) {
    console.log(JSON.stringify({ ok: true, model: r.model, usage: r.usage, prompt: r.prompt, analysis: r.analysis, notes: r.notes }, null, 2));
    return;
  }
  console.log('');
  console.log('优化后提示词');
  console.log('-'.repeat(60));
  console.log(r.prompt);
  console.log('-'.repeat(60));
  if (r.analysis) console.log(`\n原提示词的问题\n${r.analysis}`);
  if (r.notes) console.log(`\n改了什么\n${r.notes}`);
  if (r.usage) console.log(`\ntokens  输入 ${r.usage.prompt_tokens ?? '?'} / 输出 ${r.usage.completion_tokens ?? '?'}`);
  if (!r.structured) console.log('\n（模型未按 JSON 返回，已把整段当成提示词，analysis/notes 为空）');
  console.log(`\n下一步：ark video "<上面的提示词>" -R 480p -d 5`);
}

/* ---------------- 自检（离线，不发请求） ---------------- */

async function selftest() {
  const checks = [];
  const check = (name, fn) => {
    try {
      fn();
      checks.push([true, name]);
    } catch (e) {
      checks.push([false, `${name} → ${e.message}`]);
    }
  };
  const assert = (cond, msg) => {
    if (!cond) throw new Error(msg);
  };

  check('模型别名 seedance-2.5 → 官方 ID', () => {
    assert(resolveModel('seedance-2.5').id === 'doubao-seedance-2-5-260628', 'ID 不匹配');
    assert(resolveModel('2.5').id === 'doubao-seedance-2-5-260628', '别名 2.5 失效');
    assert(resolveModel('seedance25').id === 'doubao-seedance-2-5-260628', '别名 25 失效');
  });
  check('未知 model id 透传', () => {
    assert(resolveModel('doubao-xxx-1').id === 'doubao-xxx-1', '未透传');
  });
  check('厂商适配边界：默认火山方舟，未知厂商被拒绝', () => {
    assert(DEFAULT_PROVIDER === 'volcengine', '默认厂商错误');
    assert(providerList().some((p) => p.key === 'volcengine' && p.kinds.includes('video') && p.kinds.includes('image')), '厂商能力缺失');
    let threw = false;
    try { resolveProvider('unknown-vendor', 'video'); } catch (err) { threw = err.code === 'PROVIDER_NOT_ENABLED'; }
    assert(threw, '未知厂商没有被明确拒绝');
  });
  check('项目资产：独立持久化、搜索、收藏与费用汇总', () => {
    const root = path.join(CONFIG_DIR, '_selftest_workspace');
    fs.mkdirSync(root, { recursive: true });
    for (const file of fs.readdirSync(root)) if (file.endsWith('.json')) fs.unlinkSync(path.join(root, file));
    const project = createProject(root, '自检项目');
    const asset = upsertAsset(root, project.id, { type: 'character', name: '女主', text: '红色短发', tags: ['角色'], favorite: true, cost: 1.25 });
    assert(listAssets(root, project.id, { q: '短发' })[0].id === asset.id, '资产搜索失败');
    assert(listAssets(root, project.id, { favorite: true }).length === 1, '收藏筛选失败');
    const summary = listProjects(root).find((p) => p.id === project.id);
    assert(summary.assetCount === 1 && summary.spend === 1.25, '项目汇总错误');
  });
  check('费用折算 480p 8s = 5.38 元', () => {
    const cost = estimateCost(resolveModel('seedance-2.5'), '480p', 8);
    assert(cost === 5.38, `得到 ${cost}`);
  });
  check('分辨率非法时被拦截', () => {
    let threw = 0;
    try {
      normalizeVideoOptions({ resolution: '8k', prompt: 'x' });
    } catch {
      threw++;
    }
    try {
      normalizeVideoOptions({ model: 'seedance-2.5-flash', resolution: '1080p', prompt: 'x' });
    } catch {
      threw++;
    }
    assert(threw === 2, `只拦下 ${threw} 条`);
  });
  check('时长越界被拦截', () => {
    let threw = false;
    try {
      normalizeVideoOptions({ duration: '60', prompt: 'x' });
    } catch {
      threw = true;
    }
    assert(threw, '60s 应该被拒');
  });
  check('编辑任务强制 ratio=adaptive / duration=-1', () => {
    let threw = false;
    try {
      normalizeVideoOptions({ 'task-type': 'edit', video: ['a.mp4'], ratio: '16:9', prompt: 'x' });
    } catch {
      threw = true;
    }
    assert(threw, '应被拒');
  });
  check('请求体字段名符合官方（resolution/ratio/duration/generate_audio）', () => {
    const opts = normalizeVideoOptions({ prompt: 'hello', resolution: '480p', duration: '5' });
    const payload = buildPayload({ ...opts, content: buildContent(opts) });
    assert(payload.model === 'doubao-seedance-2-5-260628', 'model 错');
    assert(payload.resolution === '480p', 'resolution 错');
    assert(payload.duration === 5, 'duration 应为数字');
    assert(payload.generate_audio === true, 'generate_audio 错');
    assert(Array.isArray(payload.content) && payload.content[0].type === 'text', 'content 错');
  });
  check('data URL 引用本地图片', () => {
    const tmp = path.join(CONFIG_DIR, '_selftest.png');
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(tmp, Buffer.from('89504e470d0a1a0a', 'hex'));
    const ref = buildContent({ prompt: '', firstFrame: tmp })[0];
    assert(ref.role === 'first_frame', 'role 错');
    assert(ref.image_url.url.startsWith('data:image/png;base64,'), 'data url 错');
    fs.unlinkSync(tmp);
  });
  check('asset:// 方舟资产 URI 原样透传（图/视频/音频）', () => {
    const items = buildContent({
      prompt: '图片1的角色',
      refImages: ['asset://asset-20261127142427-ffd5b'],
      refVideos: ['asset://asset-20261127142427-vid01'],
      refAudios: ['asset://asset-20261127142427-aud01'],
    });
    assert(items[1].image_url.url === 'asset://asset-20261127142427-ffd5b', 'image asset URI 错');
    assert(items[2].video_url.url === 'asset://asset-20261127142427-vid01', 'video asset URI 错');
    assert(items[3].audio_url.url === 'asset://asset-20261127142427-aud01', 'audio asset URI 错');
  });
  check('文件名安全化', () => {
    assert(slugify('a/b:c*?"<>|d') === 'abcd', `得到 ${slugify('a/b:c*?"<>|d')}`);
  });
  check('价格表：五个视频模型 480p 8s 均可估算', () => {
    const cases = [
      ['seedance-2.5', 5.38],
      ['seedance-2.5-flash', 3.54],
      ['seedance-2.0', 3.54],
      ['seedance-2.0-fast', 2.84],
      ['seedance-2.0-mini', 1.77],
    ];
    for (const [key, want] of cases) {
      const got = estimateCost(MODELS[key], '480p', 8);
      assert(got === want, `${key} 得到 ${got}，期望 ${want}`);
    }
  });
  check('能力边界：2.5-flash/2.0-fast/mini 只到 720p，2.5 与 2.0 支持 4k', () => {
    assert(!MODELS['seedance-2.5-flash'].resolutions.includes('1080p'), '2.5-flash 不该有 1080p');
    assert(!MODELS['seedance-2.0-fast'].resolutions.includes('1080p'), 'fast 不该有 1080p');
    assert(!MODELS['seedance-2.0-mini'].resolutions.includes('1080p'), 'mini 不该有 1080p');
    assert(MODELS['seedance-2.0'].resolutions.includes('4k'), '2.0 应有 4k');
    assert(MODELS['seedance-2.5'].resolutions.includes('4k'), '2.5 应有 4k');
  });
  check('Seedance 2.5-flash：别名/时长/不支持 draft/素材上限拦截', () => {
    const m = resolveModel('2.5-flash');
    assert(m.id === 'doubao-seedance-2-5-flash-261115', `ID 错：${m.id}`);
    assert(resolveModel('25flash').key === 'seedance-2.5-flash', '别名 25flash 失效');
    assert(m.duration.max === 30 && m.draft === false, '2.5-flash 时长或 draft 属性错');
    assert(estimateCost(m, '480p', 5) === 2.21 && estimateCost(m, '720p', 5) === 4.97, '2.5-flash 5s 定价错');
    let threw = 0;
    try { normalizeVideoOptions({ model: '2.5-flash', prompt: 'x', draft: true }); } catch { threw++; }
    const refs11 = Array.from({ length: 11 }, (_, i) => `https://example.com/${i}.png`);
    try { normalizeVideoOptions({ model: '2.5-flash', prompt: 'x', ref: refs11 }); } catch { threw++; }
    const vids6 = Array.from({ length: 6 }, (_, i) => `https://example.com/${i}.mp4`);
    try { normalizeVideoOptions({ model: '2.5-flash', prompt: 'x', video: vids6 }); } catch { threw++; }
    assert(threw === 3, `2.5-flash 约束只拦下 ${threw}/3 条`);
  });
  check('Seedance 2.5 4K：定价 5s=30.13 元且支持 draft 升清 4K', () => {
    const m = resolveModel('seedance-2.5');
    assert(estimateCost(m, '4k', 5) === 30.13, `2.5 4k 5s 得到 ${estimateCost(m, '4k', 5)}`);
    const opts = normalizeVideoOptions({ 'draft-from': 'cgt-4k', resolution: '4k' });
    assert(opts.resolution === '4k' && opts.draft === false, 'draft 升清 4k 失败');
  });
  check('视频接口拦截 service-tier=flex 且不透传 service_tier', () => {
    let threw = false;
    try { normalizeVideoOptions({ prompt: 'x', 'service-tier': 'flex' }); } catch { threw = true; }
    assert(threw, 'flex 应被拒');
    const opts = normalizeVideoOptions({ prompt: 'x', resolution: '480p', duration: 5 });
    const payload = buildPayload({ ...opts, serviceTier: 'flex', content: buildContent(opts) });
    assert(!('service_tier' in payload), 'buildPayload 不应透传 service_tier');
  });
  check('落盘后缀推导：mov/mp4 与尾帧 jpg/png 准确区分', () => {
    assert(videoExtOf('https://cdn.example/a.mp4?sign=1', 'mov') === '.mov', 'outputFormat=mov 应存 .mov');
    assert(videoExtOf('https://cdn.example/a.mov?sign=1') === '.mov', 'mov URL 应存 .mov');
    assert(videoExtOf('https://cdn.example/a.mp4?sign=1') === '.mp4', '默认应存 .mp4');
    assert(lastFrameExtOf('https://cdn.example/frame.jpeg?sign=1') === '.jpg', '尾帧默认应存 .jpg');
    assert(lastFrameExtOf('https://cdn.example/frame.png?sign=1') === '.png', 'png 尾帧应存 .png');
  });
  check('生图模型表：无已下线型号残留', () => {
    assert(!IMAGE_MODELS['seedream-4.5'] && !IMAGE_MODELS['seedream-5.0-lite'], '下线型号仍残留');
    assert(IMAGE_MODELS['seedream-5.5'] && IMAGE_MODELS['seedream-4.0'] && IMAGE_MODELS['seedream-5.0-flash'] && IMAGE_MODELS['seedream-5.0-pro'], '在役型号缺失');
    assert(Object.values(IMAGE_MODELS).every((m) => !m.deprecated), '仍有标记 deprecated 的型号');
  });
  check('签名 x-date 格式', () => {
    assert(toXDate(new Date('2026-11-05T04:40:00.123Z')) === '20261105T044000Z', '格式错');
  });
  check('查询串字典序 + RFC3986 编码', () => {
    assert(canonicalQuery({ Version: '2022-01-01', Action: 'QueryBalanceAcct' }) === 'Action=QueryBalanceAcct&Version=2022-01-01', '排序错');
    assert(canonicalQuery({ q: 'a b' }) === 'q=a%20b', '编码错');
  });
  check('签名 scope 与结构', () => {
    const r = signedRequest({
      method: 'GET',
      host: 'billing.volcengineapi.com',
      service: 'billing',
      query: { Action: 'QueryBalanceAcct', Version: '2022-01-01' },
      ak: 'AKTEST',
      sk: 'SKTEST',
      now: new Date('2026-11-05T04:40:00Z'),
    });
    assert(/Credential=AKTEST\/20261105\/cn-beijing\/billing\/request/.test(r.headers.authorization), r.headers.authorization);
    assert(/Signature=[0-9a-f]{64}$/.test(r.headers.authorization), '签名长度不对');
    assert(r.url.startsWith('https://billing.volcengineapi.com/?Action=QueryBalanceAcct'), r.url);
  });
  check('POST 签名含 x-content-sha256', () => {
    const r = signedRequest({
      method: 'POST',
      host: 'ark.cn-beijing.volcengineapi.com',
      service: 'ark',
      query: { Action: 'ListModelActivations', Version: '2024-01-01' },
      body: { PageNumber: 1 },
      ak: 'AK',
      sk: 'SK',
    });
    assert(/^[0-9a-f]{64}$/.test(r.headers['x-content-sha256']), 'sha256 错');
    assert(r.headers.authorization.includes('SignedHeaders=content-type;host;x-content-sha256;x-date'), 'SignedHeaders 错');
  });
  check('门槛判定：余额 213.5 → 达标且锁定 200', () => {
    const r = assess({
      balance: { available: 213.5 },
      activations: [{ FoundationModelName: 'doubao-seedance-2-5', DisplayName: 'Doubao Seedance 2.5', State: 'Available' }],
    });
    assert(r.met === true, 'met 应为 true');
    assert(r.locked === 200, `locked 得到 ${r.locked}`);
    assert(r.entries.find((e) => e.key === 'seedance-2.5').state === 'Available', '2.5 应已开通');
  });
  check('门槛判定：余额 150 → 未达标并给警告', () => {
    const r = assess({ balance: { available: 150 }, activations: [] });
    assert(r.met === false, 'met 应为 false');
    assert(r.warnings.some((w) => w.includes('低于 200')), '缺少余额警告');
  });
  check('官方模型名前后缀匹配（不把 2.5 误匹配为 2.5-flash）', () => {
    assert(nameMatches('doubao-seedance-2-5', 'doubao-seedance-2-5-260628'), '前缀匹配失效');
    assert(!nameMatches('doubao-seedance-2-5', 'doubao-seedance-2-5-flash-261115'), '2.5 误匹配到 2.5-flash');
    assert(nameMatches('doubao-seedance-2-5-flash', 'doubao-seedance-2-5-flash-261115'), '2.5-flash 匹配失效');
    assert(!nameMatches('doubao-seed-1-8', 'doubao-seedance-2-5-260628'), '误匹配');
  });

  check('生图模型别名与 4.0 主线 ID', () => {
    assert(resolveImageModel('4').id === 'doubao-seedream-4-0-20260415', '别名 4 失效');
    assert(resolveImageModel('seedream-4.0').id === 'doubao-seedream-4-0-20260415', '4.0 ID 不对');
    assert(resolveImageModel('5.0-lite').key === 'custom', '已下线的 lite 不应再命中内置模型');
    assert(resolveImageModel('pro').group === false, 'pro 不该支持组图');
  });
  check('5.0 flash 是独立产品线（ID / 档位 / 组图 / 价格都不同）', () => {
    const flash = resolveImageModel('flash');
    assert(flash.id === 'doubao-seedream-5-0-flash-260915', `flash ID 不对：${flash.id}`);
    assert(flash.key === 'seedream-5.0-flash', 'flash key 不对');
    assert(flash.sizes.join() === '1K,1.5K,2K', `flash 档位不对：${flash.sizes}`);
    assert(flash.group === false, 'flash 不支持组图');
    assert(flash.pricePerImage === 0.12, 'flash 单价应为 0.12');
    // flash 支持 png，4.0 只支持 jpeg
    assert(flash.formats.includes('png'), 'flash 应支持 png');
    let threw = false;
    try {
      normalizeImageOptions({ model: 'flash', prompt: 'x', count: 2 });
    } catch {
      threw = true;
    }
    assert(threw, 'flash 张数 >1 应被拒');
  });
  check('5.5 是独立模型（ID / 档位 / 参考图上限 / 组图 / 价格都不同）', () => {
    const m = resolveImageModel('5.5');
    assert(m.id === 'doubao-seedream-5-5-261028', `5.5 ID 不对：${m.id}`);
    assert(m.key === 'seedream-5.5', '5.5 key 不对');
    assert(m.sizes.join() === '1K,1.5K,2K', `5.5 档位不对：${m.sizes}`);
    assert(m.group === false && m.maxImages === 1, '5.5 不支持组图');
    assert(m.maxRefs === 10, '5.5 参考图上限应为 10');
    assert(m.pricePerImage === 0.13, '5.5 单价应为 0.13');
    assert(resolveImageModel('doubao-seedream-5-5-261028').key === 'seedream-5.5', '完整 ID 应能反查');
    assert(resolveImageModel('Seedream-5.5').key === 'seedream-5.5', '别名 seedream-5.5 失效');
    const payload = buildImagePayload(normalizeImageOptions({ model: '5.5', prompt: 'x', size: '2K', ratio: '1:1' }));
    assert(payload.model === 'doubao-seedream-5-5-261028', '请求体 model 不对');
    assert(!('sequential_image_generation' in payload), '5.5 不该带组图参数');
    assert(payload.size === '2048x2048', `5.5 2K 1:1 尺寸不对：${payload.size}`);
    let threw = 0;
    try {
      normalizeImageOptions({ model: '5.5', prompt: 'x', count: 2 });
    } catch {
      threw++;
    }
    try {
      normalizeImageOptions({ model: '5.5', prompt: 'x', size: '4K' });
    } catch {
      threw++;
    }
    assert(threw === 2, '5.5 张数 >1 与 4K 档位应被拒');
  });
  check('生图像素折算：2K 9:16 → 1152x2048', () => {
    assert(computeSize('2K', '9:16') === '1152x2048', `得到 ${computeSize('2K', '9:16')}`);
    assert(computeSize('2K', '1:1') === '2048x2048', `得到 ${computeSize('2K', '1:1')}`);
  });
  check('生图像素下限夹取：1K 9:16 → 720x1280', () => {
    assert(computeSize('1K', '9:16') === '720x1280', `得到 ${computeSize('1K', '9:16')}`);
  });
  check('生图费用：4.0 三张 = 0.6 元', () => {
    assert(estimateImageCost(resolveImageModel('4.0'), 3) === 0.6, '费用算错');
  });
  check('5.5 / 5.0-pro 分档计费与 5.5 输入参考图计费', () => {
    const m55 = resolveImageModel('5.5');
    assert(estimateImageCost(m55, 1, { size: computeSize('1K', '1:1'), refCount: 0 }) === 0.13, '5.5 1K 1:1 应为 0.13');
    assert(estimateImageCost(m55, 1, { size: computeSize('2K', '16:9'), refCount: 0 }) === 0.13, '5.5 2K 16:9 应为 0.13');
    assert(estimateImageCost(m55, 1, { size: computeSize('2K', '1:1'), refCount: 0 }) === 0.23, '5.5 2K 1:1 应为 0.23');
    assert(estimateImageCost(m55, 1, { size: '2880x2880', refCount: 0 }) === 0.52, '5.5 2880x2880 应为 0.52');
    assert(estimateImageCost(m55, 1, { size: computeSize('2K', '1:1'), refCount: 2 }) === 0.33, '5.5 2K 1:1 + 2参考图 应为 0.33');
    assert(estimateImageCost(m55, 1, { size: computeSize('1K', '1:1'), refCount: 3 }) === 0.28, '5.5 1K 1:1 + 3参考图 应为 0.28');
    const pro = resolveImageModel('5.0-pro');
    assert(estimateImageCost(pro, 1, { size: computeSize('2K', '16:9'), refCount: 2 }) === 0.3, '5.0-pro 2K 16:9 应为 0.30');
    assert(estimateImageCost(pro, 1, { size: computeSize('2K', '1:1'), refCount: 2 }) === 0.6, '5.0-pro 2K 1:1 应为 0.60');
  });
  check('5.0 pro / flash 参考图上限统一为 10', () => {
    assert(resolveImageModel('5.0-pro').maxRefs === 10, '5.0-pro maxRefs 应为 10');
    assert(resolveImageModel('5.0-flash').maxRefs === 10, '5.0-flash maxRefs 应为 10');
    let threw = 0;
    const refs11 = Array.from({ length: 11 }, (_, i) => `https://example.com/${i}.png`);
    try { normalizeImageOptions({ model: '5.0-pro', prompt: 'x', ref: refs11 }); } catch { threw++; }
    try { normalizeImageOptions({ model: '5.0-flash', prompt: 'x', ref: refs11 }); } catch { threw++; }
    assert(threw === 2, `11 张参考图只拦下 ${threw} 条`);
  });
  check('生图参数拦截：pro 张数 >1 被拒，尺寸越界被拒', () => {
    let threw = 0;
    try { normalizeImageOptions({ model: 'pro', prompt: 'x', n: 2 }); } catch { threw++; }
    try { normalizeImageOptions({ model: '4.0', prompt: 'x', size: '8K' }); } catch { threw++; }
    assert(threw === 2, `只拦下 ${threw} 条`);
  });
  check('生图请求体：有参考图带 image，单图关组图', () => {
    const opts = normalizeImageOptions({ model: '4.0', prompt: 'x', size: '1K', ratio: '1:1' });
    const p = buildImagePayload(opts);
    assert(p.model === 'doubao-seedream-4-0-20260415', 'model 错');
    assert(p.size === '1024x1024', `size 错 ${p.size}`);
    assert(p.sequential_image_generation === 'disabled', '单图应 disabled');
    assert(!('image' in p), '无参考图不该带 image');
  });

  check('多厂商生图：十一家厂商声明 image 能力且模型表 31 个', () => {
    for (const k of ['dashscope', 'kling', 'minimax', 'runway', 'zhipu', 'hunyuan', 'vidu', 'siliconflow', 'xai', 'bfl']) {
      const p = providerList().find((x) => x.key === k);
      assert(p && p.kinds.includes('image'), `${k} 未声明 image 能力`);
    }
    const keys = Object.keys(IMAGE_MODELS);
    assert(keys.length === 31, `生图模型应 31 个，实际 ${keys.length}`);
    for (const [k, m] of Object.entries(IMAGE_MODELS)) {
      assert(m.provider, `${k} 缺 provider`);
      assert(m.label && m.id, `${k} 缺 label/id`);
    }
    assert(resolveImageModel('qwen3pro').key === 'qwen-image-3.0-pro', 'qwen3pro 别名失效');
    assert(resolveImageModel('h3image').key === 'minimax-h3-image', 'h3image 别名失效');
    assert(resolveImageModel('kling-4.0-image').key === 'kling-image-4.0', 'kling-4.0-image 别名失效');
    assert(resolveImageModel('runway-image').provider === 'runway', 'runway-image provider 错');
    assert(resolveImageModel('qwen-image-3.0-pro').provider === 'dashscope', 'qwen provider 错');
    assert(resolveImageModel('seedream-4.0').provider === 'volcengine', 'seedream provider 错');
    assert(resolveImageModel('glm').key === 'glm-image' && resolveImageModel('cogview').key === 'cogview-4' && resolveImageModel('cogview3flash').key === 'cogview-3-flash', '智谱别名失效');
    assert(resolveImageModel('hyimage').key === 'hunyuan-image-3.5' && resolveImageModel('hyimage30').key === 'hunyuan-image-3.0', '混元别名失效');
    assert(resolveImageModel('viduq2').key === 'vidu-image-q2', 'vidu 别名失效');
    assert(resolveImageModel('zimage').key === 'siliconflow-z-image' && resolveImageModel('zimageturbo').provider === 'siliconflow' && resolveImageModel('kolors').provider === 'siliconflow' && resolveImageModel('qwenimage').key === 'siliconflow-qwen-image', '硅基流动别名失效');
    assert(resolveImageModel('grok').provider === 'xai', 'grok 别名失效');
    assert(resolveImageModel('flux').key === 'flux-3.1-image' && resolveImageModel('flux').provider === 'bfl', 'flux 别名失效');
    assert(resolveImageModel('klein').key === 'flux-3-image-klein', 'klein 别名失效');
  });

  check('多厂商生图：priceBySize 按档计价 + 参考图附加', () => {
    assert(unitImagePrice(resolveImageModel('qwen3pro'), { size: '1K' }) === 0.25, 'qwen3pro 1K 应为 0.25');
    assert(unitImagePrice(resolveImageModel('qwen3pro'), { size: '2K' }) === 0.5, 'qwen3pro 2K 应为 0.5');
    assert(unitImagePrice(resolveImageModel('h3image'), { size: '4K' }) === 0.45, 'h3image 4K 应为 0.45');
    assert(unitImagePrice(resolveImageModel('kling-image-4.0'), { size: '8K' }) === 1.12, 'kling 8K 应为 1.12');
    assert(unitImagePrice(resolveImageModel('kling-image-4.0'), { size: '2K', refCount: 2 }) === 0.49, 'kling 2K+2图 应为 0.49');
    assert(unitImagePrice(resolveImageModel('runway-gen4-image'), { size: '1080p' }) === 0.58, 'runway 应为 0.58');
  });

  check('多厂商生图：各厂商请求体按契约组装', () => {
    const ref = 'https://example.com/a.png';
    const ds = buildImageRequest(
      normalizeImageOptions({ model: 'qwen3pro', prompt: '猫', size: '1K', ratio: '1:1', ref: [ref] }),
      { dashscopeApiKey: 'sk-sp-test' },
    );
    assert(ds.endpoint === 'https://token-plan.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation', `百炼域名错：${ds.endpoint}`);
    assert(ds.body.model === 'qwen-image-3.0-pro', '百炼 model 错');
    assert(ds.body.input.messages[0].content.some((c) => c.image === ref), '百炼参考图未带');
    assert(ds.body.input.messages[0].content.some((c) => c.text === '猫'), '百炼提示词未带');
    assert(ds.body.parameters.size === '1024*1024' && ds.body.parameters.n === 1, `百炼参数错：${JSON.stringify(ds.body.parameters)}`);

    const mm = buildImageRequest(
      normalizeImageOptions({ model: 'h3image', prompt: '猫', size: '2K', ratio: '16:9', ref: [ref] }),
      { minimaxApiKey: 'k' },
    );
    assert(mm.endpoint === 'https://api.minimax.cn/v1/images/edits', `海螺带参考图应走 edits：${mm.endpoint}`);
    assert(mm.body.aspect_ratio === '16:9' && mm.body.area === '2K' && mm.body.size === 'auto', `海螺尺寸参数错：${JSON.stringify(mm.body)}`);
    assert(mm.body.images[0].image_url === ref, '海螺参考图错');
    const mmT2i = buildImageRequest(normalizeImageOptions({ model: 'h3image', prompt: '猫', size: '1K', ratio: '3:4' }), { minimaxApiKey: 'k' });
    assert(mmT2i.endpoint.endsWith('/v1/images/generations'), '海螺无参考图应走 generations');

    const kl = buildImageRequest(
      normalizeImageOptions({ model: 'kling-image-4.0', prompt: '猫', size: '4K', ratio: '16:9', ref: [ref] }),
      { klingApiKey: 'k' },
    );
    assert(kl.endpoint === 'https://api-beijing.klingai.com/image-generation/kling-4.0', `可灵端点错：${kl.endpoint}`);
    assert(kl.mode === 'async', '可灵应为异步任务');
    assert(kl.body.settings.resolution === '4k' && kl.body.settings.aspect_ratio === '16:9', `可灵参数错：${JSON.stringify(kl.body.settings)}`);
    assert(kl.body.contents.some((c) => c.type === 'refer_image' && c.url === ref), '可灵参考图错');

    const rwOpts = normalizeImageOptions({ model: 'runway-gen4-image', prompt: '猫', size: '1080p', ratio: '1:1', ref: [ref] });
    const rw = buildImageRequest(rwOpts, { runwayApiKey: 'k' });
    assert(rw.endpoint === 'https://api.dev.runwayml.com/v1/text_to_image', `Runway 端点错：${rw.endpoint}`);
    assert(rw.headers['X-Runway-Version'] === '2024-11-06', 'Runway 版本头缺失');
    assert(rw.body.model === 'gen4_image' && rw.body.ratio === '1024:1024', `Runway 参数错：${JSON.stringify(rw.body)}`);
    assert(rw.body.referenceImages[0].uri === ref && rw.body.referenceImages[0].tag === 'img1', 'Runway 参考图错');
  });

  check('多厂商生图：Turbo 必须带参考图、比例白名单拦截', () => {
    let threw = 0;
    try { normalizeImageOptions({ model: 'runway-gen4-image-turbo', prompt: '猫', size: '1080p' }); } catch { threw++; }
    try { normalizeImageOptions({ model: 'kling-image-4.0', prompt: '猫', size: '2K', ratio: '4:5' }); } catch { threw++; }
    assert(threw === 2, `应拦下 2 条，实际 ${threw}`);
    const ok = normalizeImageOptions({ model: 'runway-gen4-image-turbo', prompt: '猫', size: '1080p', ratio: '1:1', ref: ['https://example.com/r.png'] });
    assert(ok.model.requiresRefs === true && ok.provider === 'runway', 'Turbo 合法参数未通过');
  });

  check('新增五厂生图：智谱 / 混元 / Vidu / 硅基流动 / Grok 请求体契约', () => {
    const ref = 'https://example.com/ref.png';
    // 智谱 GLM-Image：纯文生图，尺寸按 32 对齐且有面积上限
    const zp = buildImageRequest(normalizeImageOptions({ model: 'glm-image', prompt: '猫', size: '1.5K', ratio: '3:4' }), { zhipuApiKey: 'k' });
    assert(zp.endpoint === 'https://open.bigmodel.cn/api/paas/v4/images/generations', `智谱端点错：${zp.endpoint}`);
    assert(zp.body.model === 'glm-image' && /^\d+x\d+$/.test(zp.body.size), `智谱参数错：${JSON.stringify(zp.body)}`);
    const [zw, zh] = zp.body.size.split('x').map(Number);
    assert(zw % 32 === 0 && zh % 32 === 0 && zw <= 2048 && zh <= 2048 && zw * zh <= 4194304, `智谱尺寸越界：${zp.body.size}`);
    assert(zp.body.watermark_enabled === false, '智谱默认必须显式传 watermark_enabled: false（官方默认 true 会加「AI生成」水印）');
    const zpWm = buildImageRequest(normalizeImageOptions({ model: 'glm-image', prompt: '猫', size: '1.5K', ratio: '3:4', watermark: true }), { zhipuApiKey: 'k' });
    assert(zpWm.body.watermark_enabled === true, '勾选 AI 水印时智谱应传 watermark_enabled: true');
    let threw = 0;
    try { buildImageRequest(normalizeImageOptions({ model: 'cogview-4', prompt: '猫', size: '1K', ref: [ref] }), { zhipuApiKey: 'k' }); } catch { threw++; }
    assert(threw === 1, '智谱带参考图应被拦下');

    // 腾讯混元 3.5：Chat messages 协议；带参考图 task_type=image2image
    const hyT = buildImageRequest(normalizeImageOptions({ model: 'hyimage', prompt: '猫', size: '2K', ratio: '1:1' }), { hunyuanApiKey: 'k' });
    assert(hyT.endpoint === 'https://tokenhub.tencentmaas.com/v1/wand/hunyuan-image/generation', `混元 3.5 端点错：${hyT.endpoint}`);
    assert(hyT.body.model === 'hy-image-v3.5' && hyT.body.task_type === 'text2image', `混元 3.5 model/task_type 错：${JSON.stringify(hyT.body)}`);
    assert(hyT.body.messages[0].content === '猫' && hyT.body.size === '2048x2048', `混元 3.5 参数错：${JSON.stringify(hyT.body)}`);
    const hyI = buildImageRequest(normalizeImageOptions({ model: 'hyimage', prompt: '猫', size: '1K', ratio: '16:9', ref: [ref] }), { hunyuanApiKey: 'k' });
    assert(hyI.body.task_type === 'image2image' && Array.isArray(hyI.body.messages[0].content), '混元 3.5 带参考图应走 image2image 数组 content');
    assert(hyI.body.messages[0].content.some((c) => c.type === 'image_url' && c.image_url.url === ref), '混元 3.5 参考图未带');
    const hy3 = buildImageRequest(normalizeImageOptions({ model: 'hyimage30', prompt: '猫', size: '1K', ratio: '1:1', ref: [ref] }), { hunyuanApiKey: 'k' });
    assert(hy3.endpoint === 'https://tokenhub.tencentmaas.com/v1/wand/hunyuan-image/v3-generation', `混元 3.0 端点错：${hy3.endpoint}`);
    assert(hy3.body.model === 'hy-image-v3' && hy3.body.images[0] === ref && hy3.body.size === '1024x1024', `混元 3.0 参数错：${JSON.stringify(hy3.body)}`);

    // Vidu Q2：异步任务，Token 鉴权
    const vd = buildImageRequest(normalizeImageOptions({ model: 'viduq2', prompt: '猫', size: '2K', ratio: '16:9', ref: [ref] }), { viduApiKey: 'vda_x' });
    assert(vd.endpoint === 'https://api.vidu.cn/ent/v2/reference2image' && vd.mode === 'async', `Vidu 端点/模式错：${vd.endpoint}`);
    assert(vd.headers.Authorization === 'Token vda_x', `Vidu 鉴权头错：${vd.headers.Authorization}`);
    assert(vd.body.model === 'viduq2' && vd.body.resolution === '2K' && vd.body.aspect_ratio === '16:9' && vd.body.images[0] === ref, `Vidu 参数错：${JSON.stringify(vd.body)}`);

    // 硅基流动：OpenAI 风格 image_size/batch_size；Z-Image 纯文生图（不接受参考图）
    let zThrew = 0;
    try { normalizeImageOptions({ model: 'zimage', prompt: '猫', size: '1K', ratio: '1:1', ref: [ref] }); } catch { zThrew++; }
    assert(zThrew === 1, 'Z-Image 带参考图应被拦下');
    const sf = buildImageRequest(normalizeImageOptions({ model: 'zimage', prompt: '猫', size: '1K', ratio: '16:9' }), { siliconflowApiKey: 'sk-x' });
    assert(sf.endpoint === 'https://api.siliconflow.cn/v1/images/generations', `硅基端点错：${sf.endpoint}`);
    assert(sf.body.model === 'Tongyi-MAI/Z-Image' && /^\d+x\d+$/.test(sf.body.image_size) && !('image' in sf.body), `Z-Image 参数错：${JSON.stringify(sf.body)}`);
    assert(sf.headers['X-Enable-Watermark'] === '0', '硅基流动默认应传 X-Enable-Watermark: 0 关闭显式水印');
    const sfWm = buildImageRequest(normalizeImageOptions({ model: 'kolors', prompt: '猫', size: '1K', ratio: '1:1', watermark: true }), { siliconflowApiKey: 'sk-x' });
    assert(sfWm.headers['X-Enable-Watermark'] === '1', '勾选 AI 水印应传 X-Enable-Watermark: 1');
    const sf2 = buildImageRequest(normalizeImageOptions({ model: 'zimageturbo', prompt: '猫', size: '1K', ratio: '1:1', n: 3 }), { siliconflowApiKey: 'sk-x' });
    assert(sf2.body.batch_size === 3 && !('image' in sf2.body), `硅基 batch_size 错：${JSON.stringify(sf2.body)}`);
    // 硅基流动只接受固定 image_size 白名单：按比例映射（Kolors 实测白名单）
    const kc = buildImageRequest(normalizeImageOptions({ model: 'kolors', prompt: '猫', size: '1K', ratio: '3:4' }), { siliconflowApiKey: 'sk-x' });
    assert(kc.body.image_size === '960x1280', `Kolors 3:4 应映射 960x1280，实际 ${kc.body.image_size}`);
    const kc11 = buildImageRequest(normalizeImageOptions({ model: 'kolors', prompt: '猫', size: '1K', ratio: '1:1' }), { siliconflowApiKey: 'sk-x' });
    assert(kc11.body.image_size === '1024x1024', `Kolors 1:1 应映射 1024x1024，实际 ${kc11.body.image_size}`);
    const qw = buildImageRequest(normalizeImageOptions({ model: 'qwenimage', prompt: '猫', size: '1K', ratio: '16:9' }), { siliconflowApiKey: 'sk-x' });
    assert(qw.body.model === 'Qwen/Qwen-Image' && qw.body.image_size === '1664x928', `Qwen-Image 16:9 应映射 1664x928，实际 ${JSON.stringify(qw.body)}`);
    const qw2 = buildImageRequest(normalizeImageOptions({ model: 'qwenimage', prompt: '猫', size: '2K', ratio: '16:9' }), { siliconflowApiKey: 'sk-x' });
    assert(qw2.body.image_size === '2048x1152', `Qwen-Image 2K 应 2048x1152，实际 ${qw2.body.image_size}`);
    const qw15 = buildImageRequest(normalizeImageOptions({ model: 'qwenimage', prompt: '猫', size: '1.5K', ratio: '1:1' }), { siliconflowApiKey: 'sk-x' });
    assert(qw15.body.image_size === '1536x1536', `Qwen-Image 1.5K 应 1536x1536，实际 ${qw15.body.image_size}`);
    const zt2 = buildImageRequest(normalizeImageOptions({ model: 'zimageturbo', prompt: '猫', size: '2K', ratio: '16:9' }), { siliconflowApiKey: 'sk-x' });
    assert(zt2.body.image_size === '2048x1152', `Z-Image Turbo 2K 应 2048x1152，实际 ${zt2.body.image_size}`);
    const zi2 = buildImageRequest(normalizeImageOptions({ model: 'zimage', prompt: '猫', size: '2K', ratio: '1:1' }), { siliconflowApiKey: 'sk-x' });
    assert(zi2.body.image_size === '2048x2048', `Z-Image 2K 应 2048x2048，实际 ${zi2.body.image_size}`);

    // xAI Grok：文生图 / 带参考图走 edits
    const gk = buildImageRequest(normalizeImageOptions({ model: 'grok', prompt: '猫', size: '2K', ratio: '16:9' }), { xaiApiKey: 'xai-x' });
    assert(gk.endpoint === 'https://api.x.ai/v1/images/generations', `Grok 端点错：${gk.endpoint}`);
    assert(gk.body.model === 'grok-imagine-image-2.0' && gk.body.resolution === '2k' && gk.body.aspect_ratio === '16:9', `Grok 参数错：${JSON.stringify(gk.body)}`);
    const gkE = buildImageRequest(normalizeImageOptions({ model: 'grok', prompt: '猫', size: '1K', ratio: '1:1', ref: [ref] }), { xaiApiKey: 'xai-x' });
    assert(gkE.endpoint === 'https://api.x.ai/v1/images/edits' && gkE.body.image.url === ref && gkE.body.image.type === 'image_url', `Grok edits 参数错：${JSON.stringify(gkE.body)}`);

    // BFL FLUX：异步（polling_url）+ x-key；精确 width/height 直传；带参考图走 images 数组
    const fl = buildImageRequest(normalizeImageOptions({ model: 'flux', prompt: '猫', size: '1K', ratio: '1:1' }), { bflApiKey: 'bf-x' });
    assert(fl.endpoint === 'https://api.bfl.ai/v1/flux-3.1-image' && fl.mode === 'async', `FLUX 端点/模式错：${fl.endpoint}/${fl.mode}`);
    assert(fl.headers['x-key'] === 'bf-x' && fl.body.prompt === '猫' && fl.body.width === 1024 && fl.body.height === 1024, `FLUX 参数错：${JSON.stringify(fl.body)}`);
    assert(!('images' in fl.body) && !('aspect_ratio' in fl.body) && !('resolution' in fl.body), 'FLUX 纯文生图不该带 images/aspect_ratio/resolution');
    const flRef = buildImageRequest(normalizeImageOptions({ model: 'flux', prompt: '猫', size: '2K', ratio: '16:9', ref: [ref], format: 'png' }), { bflApiKey: 'bf-x' });
    assert(flRef.body.width === 2048 && flRef.body.height === 1152, `FLUX 2K 16:9 尺寸错：${flRef.body.width}x${flRef.body.height}`);
    assert(flRef.body.images?.[0] === ref && flRef.body.output_format === 'png', `FLUX 参考图/格式错：${JSON.stringify(flRef.body)}`);
    const fl4k = buildImageRequest(normalizeImageOptions({ model: 'flux', prompt: '猫', size: '4K', ratio: '1:1' }), { bflApiKey: 'bf-x' });
    assert(fl4k.body.width * fl4k.body.height <= 16777216, `FLUX 4K 越界：${fl4k.body.width}x${fl4k.body.height}`);
    const kl = buildImageRequest(normalizeImageOptions({ model: 'klein', prompt: '猫', size: '1K', ratio: '1:1' }), { bflApiKey: 'bf-x' });
    assert(kl.endpoint === 'https://api.bfl.ai/v1/flux-3-image-klein' && kl.mode === 'async', `Klein 端点错：${kl.endpoint}`);
    assert(kl.body.width === 1024 && kl.body.height === 1024, `Klein 尺寸错：${JSON.stringify(kl.body)}`);

    // 计价
    assert(unitImagePrice(resolveImageModel('viduq2'), { size: '4K' }) === 0.3125, 'Vidu 4K 应 0.3125');
    assert(unitImagePrice(resolveImageModel('hyimage'), { size: '2K' }) === 0.2, '混元 2K 应 0.2');
    assert(unitImagePrice(resolveImageModel('grok'), { size: '2K', refCount: 1 }) === 0.5, 'Grok 2K+1 参考图应 0.5');
    assert(unitImagePrice(resolveImageModel('flux'), { size: '1024x1024' }) === 0.22, 'FLUX 3.1 1MP 应 0.22');
    assert(unitImagePrice(resolveImageModel('flux'), { size: '2048x2048' }) === 0.43, 'FLUX 3.1 4MP 应 0.43');
    assert(unitImagePrice(resolveImageModel('klein'), { size: '1024x1024' }) === 0.06, 'Klein 1K 应 0.06');
  });

  check('预设：三套骨架与参数齐备', () => {
    assert(PRESET_ORDER.length === 3, '预设数量应为 3');
    for (const k of PRESET_ORDER) {
      const p = resolvePreset(k);
      assert(p, `缺少预设 ${k}`);
      assert(p.text && p.text.length > 100, `${k} 提示词过短`);
      assert(p.preset && typeof p.preset === 'object', `${k} 缺参数`);
    }
    /* 别名的容错 */
    assert(resolvePreset('白模') === resolvePreset('clay'), '中文别名失效');
    assert(resolvePreset('green') === resolvePreset('green-gen'), 'green 别名失效');
    assert(resolvePreset('不存在') === null, '未知预设应为 null');
  });

  check('预设：用户显式 flag 优先于预设', () => {
    const o = normalizeVideoOptions({ preset: 'clay', video: ['a.mp4'], ratio: '16:9' });
    assert(o.taskType === 'reference', '预设任务类型未生效');
    assert(o.ratio === '16:9', '用户显式 ratio 未优先生效');
    assert(o.outputFormat === 'mov', '预设输出格式未生效');
    assert(o.generateAudio === false, '预设应关闭原生音频');
  });

  check('预设：绿幕换实景锁定 edit 的强制参数', () => {
    const o = normalizeVideoOptions({ preset: 'green-edit', video: ['a.mp4'] });
    assert(o.taskType === 'edit', '应为 edit');
    assert(o.ratio === 'adaptive' && o.duration === -1, 'edit 要求 adaptive + duration -1');
    assert(o.outputFormat === 'mov', '绿幕必须 mov（yuv444p 保色度）');
  });

  check('预设：未知预设名被拦截', () => {
    let threw = false;
    try { normalizeVideoOptions({ preset: 'nope', prompt: 'x' }); } catch { threw = true; }
    assert(threw, '未知预设想报错但没报');
  });

  check('样片：draft 强制 480p，正式片仅放行 1080p/4k 且不带 generate_audio', () => {
    const a = normalizeVideoOptions({ prompt: 'x', draft: true, duration: 5, resolution: '720p' });
    assert(a.resolution === '480p', '样片应强制 480p，收到 ' + a.resolution);
    assert(a.draft === true, 'draft 未透传到请求体');
    const b = normalizeVideoOptions({ 'draft-from': 'cgt-1', resolution: '1080p', 'output-format': 'mov', watermark: true });
    assert(b.resolution === '1080p', '正式片未显式带分辨率');
    assert(b.draft === false && b.draftFrom === 'cgt-1', '正式片不该再带 draft');
    assert(b.generateAudio === undefined, '正式片禁止带 generate_audio');
    assert(b.outputFormat === 'mov' && b.watermark === true, '正式片应允许重设 output_format / watermark');
    const b4k = normalizeVideoOptions({ 'draft-from': 'cgt-1', resolution: '4k' });
    assert(b4k.resolution === '4k', '正式片应支持 4k');
    const finalPayload = buildPayload({ ...b, content: buildDraftContent(b.draftFrom) });
    assert(!('generate_audio' in finalPayload), '正式片请求体不得包含 generate_audio');
    let rejected = 0;
    for (const bad of [
      { 'draft-from': 'cgt-1' },
      { 'draft-from': 'cgt-1', resolution: '720p' },
      { 'draft-from': 'cgt-1', resolution: '480p' },
      { 'draft-from': 'cgt-1', model: 'seedance-2.5-flash', resolution: '1080p' },
      { prompt: 'x', model: 'seedance-2.0', draft: true },
    ]) {
      try { normalizeVideoOptions(bad); } catch { rejected++; }
    }
    assert(rejected === 5, `样片非法参数应全部拦截（5 项），实际拦截 ${rejected} 项`);
  });

  check('对话模型别名与默认 ID', () => {
    assert(resolveLlmModel('2.1-pro').id === 'doubao-seed-2-1-pro-260915', '别名 2.1-pro 失效');
    assert(resolveLlmModel('doubao-seed-2.1-lite').id === 'doubao-seed-2-1-lite-260915', '别名 2.1-lite 失效');
    assert(resolveLlmModel('lite').id === 'doubao-seed-2-1-lite-260915', '短别名 lite 失效');
    assert(resolveLlmModel('my-endpoint-1').id === 'my-endpoint-1', '未知 ID 应透传');
    assert(DEFAULT_LLM_MODEL in LLM_MODELS, '默认对话模型不在表里');
  });
  check('提示词优化请求体：system 为方法论、不重试、模型来自模型表', () => {
    // 显式指定模型，避免自检受 ~/.ark/config.json 的 promptModel 影响
    const { url, body } = buildOptimizeRequest({ prompt: '公园里一只猫玩球', context: buildVideoContext({ ratio: '16:9', duration: 5 }), llm: DEFAULT_LLM_MODEL });
    assert(url.endsWith('/chat/completions'), `url 错 ${url}`);
    assert(body.model === LLM_MODELS[DEFAULT_LLM_MODEL].id, `model 错 ${body.model}`);
    assert(body.messages.length === 2 && body.messages[0].role === 'system', 'messages 结构错');
    assert(body.messages[0].content.length > 500, 'system prompt 过短，方法论可能没读到');
    assert(body.messages[1].content.includes('公园里一只猫玩球'), '用户提示词没进 user message');
    assert(body.messages[1].content.includes('16:9'), '出片参数上下文没带进去');
    // 2.1-pro 关思考会 404 ModelNotOpen，所以默认模型必须不带 thinking
    assert(!('thinking' in body), '默认模型不该带 thinking 参数');
    const mini = buildOptimizeRequest({ prompt: 'x', llm: 'doubao-seed-2.0-mini' });
    assert(mini.body.thinking?.type === 'disabled', 'mini 应关闭深度思考');
  });
  check('提示词优化：空输入与超长输入被拦', () => {
    let threw = 0;
    try { buildOptimizeRequest({ prompt: '   ' }); } catch { threw++; }
    try { buildOptimizeRequest({ prompt: 'x'.repeat(4001) }); } catch { threw++; }
    assert(threw === 2, `只拦下 ${threw} 条`);
  });
  check('提示词优化：JSON 输出解析与纯文本兜底', () => {
    const a = parseOptimizeOutput('```json\n{"prompt":"@图1 为女主。0-5 秒：…","analysis":"太短","notes":"补了分镜"}\n```');
    assert(a.structured === true, '带围栏的 JSON 没解析出来');
    assert(a.prompt.startsWith('@图1'), 'prompt 字段丢了');
    assert(a.notes === '补了分镜', 'notes 丢了');
    const b = parseOptimizeOutput('这里是优化后的提示词，没有 JSON');
    assert(b.structured === false && b.prompt.includes('优化后的提示词'), '纯文本兜底失效');
    // 实测会遇到：模型把多行提示词直接塞进 JSON 字符串（换行不转义 → 非法 JSON），且 analysis 是数组
    const broken = '{"prompt": "第一段。\n\n0-5 秒：动作。", "analysis": ["问题一", "问题二"], "notes": ["改动一"]}';
    const c = parseOptimizeOutput(broken);
    assert(c.structured === true, '非法 JSON 没被宽松解析救回来');
    assert(!/"prompt"\s*:/.test(c.prompt), 'prompt 里残留 JSON 结构');
    assert(c.prompt.includes('0-5 秒'), '多行提示词内容丢失');
    assert(c.analysis === '问题一；问题二' && c.notes === '改动一', '数组形式的 analysis/notes 没合并');
  });

  check('永久成片库：全目录扫描、子目录挪动自愈与恢复副本去重', () => {
    const tmpOut = path.join(CONFIG_DIR, '_selftest_videos');
    const tmpProj = path.join(CONFIG_DIR, '_selftest_videos_proj');
    fs.rmSync(tmpOut, { recursive: true, force: true });
    fs.rmSync(tmpProj, { recursive: true, force: true });
    fs.mkdirSync(path.join(tmpOut, '子目录'), { recursive: true });
    fs.mkdirSync(tmpProj, { recursive: true });
    const f1 = path.join(tmpOut, '测试成片-20261129.mp4');
    const fDup = path.join(tmpOut, '恢复任务-cgt-20261129221652-abc12.mp4');
    const fSub = path.join(tmpOut, '子目录', '历史夜景.mov');
    fs.writeFileSync(f1, Buffer.from('0000002066747970', 'hex'));
    fs.writeFileSync(fDup, Buffer.from('0000002066747970', 'hex'));
    fs.writeFileSync(fSub, Buffer.from('00000020667479706d6f', 'hex'));
    recordLocalVideo(tmpOut, {
      taskId: 'cgt-20261129221652-abc12',
      relPath: '测试成片-20261129.mp4',
      resolution: '720p',
      ratio: '9:16',
      duration: 8,
    });
    const list1 = scanLocalVideos(tmpOut, tmpProj);
    assert(list1.length === 2, `恢复副本应折叠去重，期望 2 条，实得 ${list1.length}`);
    const hit = findLocalVideoByTaskId(tmpOut, tmpProj, 'cgt-20261129221652-abc12');
    assert(hit && hit.relPath === '测试成片-20261129.mp4' && hit.resolution === '720p', '按 taskId 优先命中正式文件失败');
    // 模拟用户手动把文件挪进子目录，校验路径自愈与元数据保留
    fs.renameSync(f1, path.join(tmpOut, '子目录', '测试成片-20261129.mp4'));
    const hitMoved = findLocalVideoByTaskId(tmpOut, tmpProj, 'cgt-20261129221652-abc12');
    assert(hitMoved && hitMoved.relPath === '子目录/测试成片-20261129.mp4' && hitMoved.resolution === '720p', '挪入子目录后未能自愈路径');
    fs.rmSync(tmpOut, { recursive: true, force: true });
    fs.rmSync(tmpProj, { recursive: true, force: true });
  });

  check('永久成片库：项目视频资产按 taskId 幂等去重', () => {
    const tmpProj = path.join(CONFIG_DIR, '_selftest_video_dedup');
    fs.rmSync(tmpProj, { recursive: true, force: true });
    fs.mkdirSync(tmpProj, { recursive: true });
    const a1 = upsertVideoAssetByTaskId(tmpProj, 'default', {
      name: 'clip.mp4',
      url: '/api/file/clip.mp4',
      prompt: '一只猫',
      params: { resolution: '480p', duration: 5 },
      source: { kind: 'generation', taskId: 'cgt-20261130000001-t0001' },
    });
    const a2 = upsertVideoAssetByTaskId(tmpProj, 'default', {
      name: 'clip.mp4',
      url: '/api/file/clip.mp4',
      prompt: '',
      params: { ratio: '9:16' },
      source: { kind: 'generation', taskId: 'cgt-20261130000001-t0001' },
    });
    const all = listAssets(tmpProj, 'default', { type: 'video' });
    assert(all.length === 1 && a1.id === a2.id, `同 taskId 不应重复写入，实得 ${all.length} 条`);
    assert(all[0].prompt === '一只猫' && all[0].params.resolution === '480p' && all[0].params.ratio === '9:16', '幂等更新应保留并合并字段');
    fs.rmSync(tmpProj, { recursive: true, force: true });
  });

  check('云端视频链接 24h 过期判定（X-Tos-Date + X-Tos-Expires）', () => {
    const nowMs = Date.UTC(2026, 10, 30, 12, 0, 0);
    const fresh = { content: { video_url: 'https://example.com/a.mp4?X-Tos-Date=20261130T000000Z&X-Tos-Expires=86400' } };
    const stale = { content: { video_url: 'https://example.com/a.mp4?X-Tos-Date=20261128T000000Z&X-Tos-Expires=86400' } };
    assert(isCloudUrlExpired(fresh, nowMs) === false, '24h 内链接误判为过期');
    assert(isCloudUrlExpired(stale, nowMs) === true, '超 24h 链接未判为过期');
    assert(isCloudUrlExpired({}, nowMs) === true, '空链接应判为过期');
  });

  check('多厂商注册与主流视频模型别名解析（HappyWan / Wan / Kling / MiniMax / Runway）', () => {
    const keys = providerList().map((p) => p.key);
    for (const k of ['volcengine', 'dashscope', 'kling', 'minimax', 'runway']) {
      assert(keys.includes(k), `缺少厂商 ${k}`);
    }
    assert(!keys.includes('google'), 'google 厂商应已移除');
    assert(resolveModel('happywan').id === 'happywan' && resolveModel('happywan').provider === 'dashscope', 'happywan 别名解析错误');
    assert(resolveModel('wan3').id === 'wan3.0-video' && resolveModel('wan3').provider === 'dashscope', 'wan3 别名解析错误');
    assert(resolveModel('kling').provider === 'kling', 'kling 别名解析错误');
    assert(resolveModel('hailuo').provider === 'minimax', 'hailuo 别名解析错误');
    assert(resolveModel('runway').provider === 'runway', 'runway 别名解析错误');
  });

  check('多厂商离线组包与参数边界校验（HappyWan 45s / Kling JWT / MiniMax / Runway）', () => {
    const hwOpts = normalizeVideoOptions({ model: 'happywan-1.0', prompt: '45秒长镜头', resolution: '1080p', ratio: '16:9', duration: 45 });
    const hwBuilt = buildProviderVideoPayload('dashscope', { ...hwOpts, credentials: { dashscopeWorkspaceId: 'llm-test123' } });
    assert(hwBuilt.payload.model === 'happywan' && hwBuilt.payload.parameters.duration === 45 && hwBuilt.payload.parameters.ratio === '16:9', 'HappyWan 45s 组包错误');
    assert(hwBuilt.endpoint.includes('llm-test123.cn-beijing.maas.aliyuncs.com'), 'HappyWan 专属域名错误');

    const w26Built = buildProviderVideoPayload('dashscope', {
      ...normalizeVideoOptions({ model: 'wan-2.6', prompt: '咖啡特写', resolution: '720p', ratio: '9:16', duration: 15 }),
      negativePrompt: '模糊，水印',
      shotType: 'multi',
    });
    assert(
      w26Built.payload.model === 'wan2.6-t2v' &&
        w26Built.payload.parameters.size === '720*1280' &&
        w26Built.payload.parameters.shot_type === 'multi' &&
        w26Built.payload.parameters.prompt_extend === true &&
        w26Built.payload.input.negative_prompt === '模糊，水印',
      'Wan 2.6 多镜头与负向提示词组包错误',
    );

    const hwPrime4k = buildProviderVideoPayload('dashscope', {
      ...normalizeVideoOptions({ model: 'happywan-prime', prompt: '4K 长镜头', resolution: '4k', ratio: '16:9', duration: 30 }),
      credentials: { dashscopeWorkspaceId: 'llm-test123' },
    });
    assert(hwPrime4k.payload.parameters.resolution === '4K' && hwPrime4k.payload.input.negative_prompt === undefined, 'HappyWan Prime 4K 组包错误');

    const klBuilt = buildProviderVideoPayload('kling', {
      ...normalizeVideoOptions({ model: 'kling-4.0', prompt: '奔跑', ratio: '21:9', duration: 20 }),
    });
    assert(
      klBuilt.endpoint.endsWith('/text-to-video/kling-4.0')
      && klBuilt.payload.settings?.aspect_ratio === '21:9'
      && klBuilt.payload.settings?.duration === 20
      && klBuilt.kind === 'kling-v2-task',
      'Kling 4.0 新一代文生视频组包错误',
    );

    const kl4Omni = buildProviderVideoPayload('kling', {
      ...normalizeVideoOptions({ model: 'kling-4.0', prompt: '参考视频动作', video: ['https://example.com/src.mp4'], duration: 5 }),
      klingVideoReferType: 'feature',
    });
    assert(
      kl4Omni.endpoint.endsWith('/omni-video/kling-4.0')
      && kl4Omni.payload.contents?.some((x) => x.type === 'feature_video'),
      'Kling 4.0 全能参考组包错误',
    );

    const kl3Built = buildProviderVideoPayload('kling', {
      ...normalizeVideoOptions({ model: 'kling-3.0', prompt: '奔跑', duration: 5 }),
      klingMode: 'pro',
      cfgScale: 0.7,
      negativePrompt: '模糊',
    });
    assert(
      kl3Built.endpoint.endsWith('/v1/videos/text2video')
      && kl3Built.payload.mode === 'pro'
      && kl3Built.payload.cfg_scale === 0.7
      && kl3Built.payload.negative_prompt === '模糊',
      'Kling 3.0 专属参数组包错误',
    );

    const klExt = buildProviderVideoPayload('kling', {
      ...normalizeVideoOptions({ model: 'kling-3.0', prompt: '继续向前走' }),
      klingTaskType: 'extend',
      klingVideoId: 'vid_123456',
    });
    assert(klExt.endpoint.endsWith('/v1/videos/video-extend') && klExt.payload.video_id === 'vid_123456', 'Kling 视频续拍组包错误');

    const klLip = buildProviderVideoPayload('kling', {
      ...normalizeVideoOptions({ model: 'kling-3.0', prompt: '', klingTaskType: 'lip-sync' }),
      klingTaskType: 'lip-sync',
      klingVideoId: 'vid_123456',
      klingLipSyncMode: 'audio2video',
      klingLipSyncAudio: 'https://example.com/voice.mp3',
    });
    assert(klLip.endpoint.endsWith('/v1/videos/lip-sync') && klLip.payload.input?.audio_url === 'https://example.com/voice.mp3', 'Kling 对口型组包错误');

    const kl45 = buildProviderVideoPayload('kling', {
      ...normalizeVideoOptions({ model: 'kling-4.5-preview', prompt: '45秒一镜到底长镜头', resolution: '480p', ratio: '21:9', duration: 45, draft: true }),
      klingPrecisionMode: true,
    });
    assert(
      kl45.endpoint.endsWith('/text-to-video/kling-4.5-preview')
      && kl45.payload.settings?.duration === 45
      && kl45.payload.settings?.resolution === '480p'
      && kl45.payload.settings?.prompt_mode === 'precision',
      'Kling 4.5 Preview 45s / Draft / Precision 组包错误',
    );

    const kl45Up = buildProviderVideoPayload('kling', {
      ...normalizeVideoOptions({ model: 'kling-4.5-preview', prompt: '升清', 'draft-from': 'draft_out_999', resolution: '1080p' }),
    });
    assert(
      kl45Up.endpoint.endsWith('/draft-to-video/kling-4.5-preview')
      && kl45Up.payload.draft_id === 'draft_out_999'
      && kl45Up.payload.settings?.resolution === '1080p',
      'Kling 4.5 Preview 样片生正片组包错误',
    );

    const klOmni = buildProviderVideoPayload('kling', {
      ...normalizeVideoOptions({ model: 'kling-omni', prompt: '把主角换成穿红衣的女孩', video: ['https://example.com/src.mp4'], duration: 5 }),
      klingVideoReferType: 'base',
      klingKeepOriginalSound: true,
    });
    assert(
      klOmni.endpoint.endsWith('/v1/videos/omni-video')
      && klOmni.payload.video_list?.[0]?.refer_type === 'base'
      && klOmni.payload.video_list?.[0]?.keep_original_sound === 'yes',
      'Kling Omni 参考视频组包错误',
    );

    const jwt = signKlingJwt('test-ak', 'test-sk', 1700000000);
    assert(jwt.split('.').length === 3, 'Kling JWT 格式错误');

    const mmBuilt = buildProviderVideoPayload('minimax', {
      ...normalizeVideoOptions({ model: 'minimax-h3', prompt: 'hello', resolution: '2k', duration: 6 }),
    });
    assert(
      mmBuilt.endpoint.endsWith('/v2/video_generation')
      && mmBuilt.payload.model === 'MiniMax-H3'
      && mmBuilt.payload.resolution === '2K'
      && mmBuilt.payload.content?.[0]?.type === 'text',
      'MiniMax H3 V2 组包错误',
    );

    const mmMaxBuilt = buildProviderVideoPayload('minimax', {
      ...normalizeVideoOptions({ model: 'minimax-h3-max', prompt: 'hello', resolution: '768p', duration: 6 }),
      minimaxExpansionMode: 'quality',
    });
    assert(mmMaxBuilt.payload.extra?.prompt_expansion_mode === 'quality', 'MiniMax H3 Max 扩展模式组包错误');

    const mmV1Built = buildProviderVideoPayload('minimax', {
      ...normalizeVideoOptions({ model: 'minimax-hailuo-2.3', prompt: 'hello', resolution: '768p', duration: 6 }),
      promptOptimizer: true,
      fastPretreatment: true,
    });
    assert(mmV1Built.endpoint.endsWith('/v1/video_generation') && mmV1Built.payload.model === 'MiniMax-Hailuo-2.3' && mmV1Built.payload.fast_pretreatment === true, 'MiniMax V1 组包错误');

    const mmRegen = buildProviderVideoPayload('minimax', {
      ...normalizeVideoOptions({ model: 'minimax-h3', prompt: '', resolution: '2k', duration: 6, minimaxRegenFrom: 'task_768p_001' }),
      minimaxRegenFrom: 'task_768p_001',
    });
    assert(mmRegen.endpoint.endsWith('/v2/video_regeneration') && mmRegen.payload.source_task_id === 'task_768p_001', 'MiniMax H3 2K 升清组包错误');

    const mmIr = buildMinimaxContextIrPayload({ prompt: '雨夜咖啡馆', duration: 6, ratio: 'adaptive' });
    assert(mmIr.endpoint.endsWith('/v2/h3_context_ir') && mmIr.payload.ratio === '16:9' && mmIr.payload.content?.[0]?.text === '雨夜咖啡馆', 'MiniMax H3 Context-IR 组包错误');

    const rwBuilt = buildProviderVideoPayload('runway', normalizeVideoOptions({ model: 'runway-gen4.5', prompt: 'cinematic', ratio: '9:16', duration: 5 }));
    assert(rwBuilt.payload.model === 'gen4.5' && rwBuilt.payload.ratio === '720:1280', 'Runway Gen-4.5 ID 或比例映射错误');

    const rwAleph = buildProviderVideoPayload('runway', normalizeVideoOptions({ model: 'runway-aleph2', prompt: 'Relight to sunset', video: ['https://example.com/v.mp4'], ratio: '16:9', duration: 5 }));
    assert(rwAleph.endpoint.endsWith('/v1/video_to_video') && rwAleph.payload.model === 'aleph2' && rwAleph.payload.videoUri === 'https://example.com/v.mp4', 'Runway Aleph 2.0 组包错误');

    const rwAct = buildProviderVideoPayload('runway', normalizeVideoOptions({ model: 'runway-act-two', prompt: 'act', image: 'https://example.com/char.jpg', video: ['https://example.com/drv.mp4'], ratio: '16:9', duration: 5 }));
    assert(rwAct.endpoint.endsWith('/v1/character_performance') && rwAct.payload.model === 'act_two' && rwAct.payload.reference?.uri === 'https://example.com/drv.mp4', 'Runway Act-Two 组包错误');
  });

  let failed = 0;
  for (const [ok, name] of checks) {
    if (!ok) failed++;
    console.log(`${ok ? '[PASS]' : '[FAIL]'} ${name}`);
  }
  console.log(`\n${checks.length - failed}/${checks.length} 通过`);
  if (failed) {
    const err = new Error('自检未通过');
    err.exitCode = 1;
    throw err;
  }
}

/* ---------------- 入口 ---------------- */

export async function main(argv) {
  if (argv.includes('--selftest') || argv[0] === 'selftest') return selftest();
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h') || argv[0] === 'help') {
    console.log(HELP);
    return;
  }

  const { flags, positional } = parseArgs(argv);
  const command = positional[0];

  switch (command) {
    case 'config':
      return cmdConfig(flags, positional);
    case 'models':
      return cmdModels();
    case 'account':
    case 'balance':
      return cmdAccount(flags);
    case 'video':
    case 'gen': {
      // 提示词：命令行第一个位置参数之后的全部内容（支持不带引号）
      const prompt = positional.slice(1).join(' ').trim();
      if (!prompt && !flags.preset && !flags.image && !flags.i && !flags['last-frame'] && !flags.ref && !flags.r && !flags['draft-from']) {
        fail('缺少提示词。用法：ark video "你的提示词"');
      }
      const opts = normalizeVideoOptions({ ...flags, prompt });
      await runVideo(opts, flags);
      return;
    }
    case 'image':
    case 'img':
      return cmdImage(flags, positional);
    case 'prompt':
    case 'pe':
      return cmdPrompt(flags, positional);
    case 'task':
      return runTask(flags, positional);
    case 'cost':
      return cmdCost(flags);
    case 'tasks':
    case 'list':
      return cmdTasks(flags);
    case 'cancel':
    case 'rm':
      return cmdCancel(flags, positional);
    case 'ui':
    case 'web': {
      const { startServer } = await import('./server.js');
      startServer({
        port: Number(pick(flags, 'port')) || 5173,
        host: pick(flags, 'host') || '127.0.0.1',
        open: Boolean(flags.open),
      });
      return;
    }
    default:
      if (command && !command.startsWith('-')) fail(`未知命令 ${command}，用 ark --help 查看用法`);
      console.log(HELP);
  }
}

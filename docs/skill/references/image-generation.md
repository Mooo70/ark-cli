# 生图链路（火山 Seedream + 百炼 / 海螺 / 可灵 / Runway / 智谱 / 混元 / Vidu / 硅基流动 / Grok / Flux）

生图与视频是两条独立链路。方舟 Seedream、百炼、海螺、智谱、混元、硅基流动、Grok 是**同步**；可灵、Runway、Vidu、BFL（Flux）是**异步任务**（提交后轮询），但对外都收敛成同一套 `runImage` 结果结构，不写视频任务表。

## 最小可用链路

```
normalizeImageOptions(input, { loose })   // 校验 + 归一化；model.provider 决定链路
      ↓
buildImageRequest(opts, credentials)      // 按厂商组 endpoint / headers / body（离线可测）
      ↓
generateImages({ opts, credentials })     // 同步直达 或 提交 + 轮询；统一返回 { items, usage }
      ↓
saveOne(item, dir, base, i)               // 逐张下载落盘（url / dataURL / b64_json）
```

`runImage()` 做落盘与汇总；`runImageBatch()` 做连发多张；`runImageCompare()` 做多模型并行对比（可跨厂商，每个模型用自己的凭证）。三者返回同构结果，CLI 打印、网页转 JSON 都吃它。

凭证：方舟 `resolveApiKey()`，其他厂商 `resolveProviderCredentials(providerKey)`（环境变量优先，其次 `~/.ark/config.json`）。

## 十一家厂商路由表

| provider | 模型 | 请求 | 形态 | 关键参数 |
|---|---|---|---|---|
| `volcengine` | Seedream 5.5 / 4.0 / 5.0 flash / 5.0 pro | `POST {BASE_URL}/images/generations` | 同步 | 见 `docs/seedream.md` |
| `dashscope` | Qwen-Image 3.0 Pro / 3.0 / 2.1 Pro / 2.1 Turbo、Wan2.7 Image / Pro | `POST {baseUrl}/api/v1/services/aigc/multimodal-generation/generation` | 同步 | `input.messages[0].content` 里 `[{image},...,{text}]`；`parameters.size` 用 `*` 连接（`2048*2048`） |
| `minimax` | MiniMax-H3-Image / Highspeed | 无参考图 `POST /v1/images/generations`；有参考图 `POST /v1/images/edits` | 同步 | `size:'auto'` + `aspect_ratio` + `area`（1K/2K/4K），或直接 `size:'宽x高'`；参考图 `images:[{image_url}]` |
| `kling` | Kling Image 4.0 / 3.0 Omni / 3.0 / O1 | `POST /image-generation/{apiPath}` → `GET /tasks?task_ids={id}` | 异步 | `contents:[{type:'prompt'},{type:'refer_image',url,id}]`；`settings:{result_type:'single',n,resolution,aspect_ratio}` |
| `runway` | Gen-4 Image / Gen-4 Image Turbo | `POST /v1/text_to_image` → `GET /v1/tasks/{id}` | 异步 | `{model,promptText,ratio:'1024:1024',referenceImages:[{uri,tag}]}`；必须带 `X-Runway-Version: 2024-11-06` |
| `zhipu` | GLM-Image / CogView-4 | `POST https://open.bigmodel.cn/api/paas/v4/images/generations` | 同步 | `{model,prompt,size:'宽x高'}`；**纯文生图**，宽高 512–2048 且 32 倍数（GLM ≤ 2^22 像素，CogView ≤ 2^21）；默认只出 1 张 |
| `hunyuan` | Hy-Image-3.5 / 3.0 | 3.5：`POST /v1/wand/hunyuan-image/generation`；3.0：`POST /v1/wand/hunyuan-image/v3-generation`（`https://tokenhub.tencentmaas.com`） | 同步 | 3.5：`{model,task_type:'text2image'\|'image2image',messages:[{role:'user',content}],size}`，图在 `choices[].delta.image.url`；3.0：`{model,prompt,size,images?}`，图在 `data[].url` |
| `vidu` | Vidu Q2 Image（`viduq2`） | `POST https://api.vidu.cn/ent/v2/reference2image` → `GET /ent/v2/tasks/{id}/creations` | 异步 | `{model,prompt,aspect_ratio,resolution:'1080p'\|'2K'\|'4K',images?}`；`Authorization: Token <key>`；图在 `creations[].url` |
| `siliconflow` | Z-Image / Z-Image Turbo / 可图 Kolors（**CN 站无 FLUX/Kontext**，2026-12-19 `/v1/models` 实测） | `POST https://api.siliconflow.cn/v1/images/generations` | 同步 | `{model,prompt,image_size:'宽x高',batch_size}`；响应 `images[].url`；纯文生图（不接受参考图）；**余额必须 ≥0**，负数连免费模型也 402 |
| `xai` | Grok Imagine Image 2.0 | 无参考图 `POST /v1/images/generations`；有参考图 `POST /v1/images/edits` | 同步 | `{model,prompt,response_format:'url',resolution:'1k'\|'2k',aspect_ratio,n?}`；edits 传 `image:{url,type:'image_url'}` |
| `bfl` | FLUX 3.1 Image（`flux`）/ FLUX 3 Image Klein（`klein`） | `POST https://api.bfl.ai/v1/{model}` → `GET polling_url` | 异步 | `{prompt,width,height,images?,output_format?}` 精确宽高直传；鉴权头 `x-key`（不是 Bearer）；maxRefs 10 |

### 鉴权与域名

- **百炼**：`sk-sp-` 开头 Token Plan Key → `https://token-plan.{region}.maas.aliyuncs.com`；普通 Key 必须配业务空间 ID → `https://{WorkspaceId}.{region}.maas.aliyuncs.com`（`resolveDashscopeBaseUrl` 已把 `qwen-image*` / `wan2.7*` 也算作业务空间模型）。
- **海螺**：`https://api.minimax.cn`，`Authorization: Bearer minimaxApiKey`。
- **可灵**：`https://api-beijing.klingai.com`（可配 `KLING_BASE_URL`），新版单 Key `Authorization: Bearer klingApiKey`，旧版 AK/SK 走 JWT。
- **Runway**：`https://api.dev.runwayml.com`，除 Bearer 外**必须**带 `X-Runway-Version: 2024-11-06`。
- **智谱**：`Authorization: Bearer zhipuApiKey`，`https://open.bigmodel.cn/api/paas/v4`。
- **混元**：TokenHub `Authorization: Bearer hunyuanApiKey`，`https://tokenhub.tencentmaas.com`（需在 TokenHub 控制台「在线推理-视觉模型」开启后付费；返回 URL 带鉴权，仅 12–24h 有效）。
- **Vidu**：`Authorization: Token viduApiKey`（注意不是 Bearer），国内域名 `https://api.vidu.cn`。
- **硅基流动**：`Authorization: Bearer siliconflowApiKey`，`https://api.siliconflow.cn/v1`，OpenAI 风格。
- **xAI**：`Authorization: Bearer xaiApiKey`，`https://api.x.ai/v1`，需代理。
- **Black Forest Labs**：请求头 `x-key: bflApiKey`（**不是 Bearer**），`https://api.bfl.ai`，需代理。全局端点自动路由；FLUX 3.1 不在 EU 区（`api.eu.bfl.ai` 不可用），轮询用返回的 `polling_url` 原样请求。

### 尺寸 / 比例

- 方舟 / 百炼：档位折算改自 `src/image-size.js`（长边、8 倍数、夹到 [1280×720, 4096×4096]）。
- 海螺：传 `size:'auto'` + `aspect_ratio` + `area`（`1K/2K/4K`），实际宽高以 `data[].size` 为准。
- 可灵：`resolution` 传 `1k/2k/4k/8k`，`aspect_ratio` 传比例（`auto` 时省略）。
- Runway：固定 `1080p`，`ratio` 映射到官方允许的像素比：`1:1→1024:1024`、`16:9→1920:1080`、`9:16→1080:1920`、`4:3→1440:1080`、`3:4→1080:1440`、`21:9→2112:912`。
- 智谱：`computeSize` 后按 32 对齐并夹到 512–2048（GLM 1K/1.5K/2K；CogView 1K），带面积上限。
- 混元：3.5 按 16 对齐、夹到 256–2048、面积 ≤ 4.19MP；3.0 夹到 512–2048、面积 ≤ 1024×1024。
- Vidu：直接传 `resolution`（1080p/2K/4K）+ `aspect_ratio`，不折算像素。
- 硅基流动：先按 `computeSize` 算目标宽高。Kolors **固定 5 尺寸白名单**（1024x1024/960x1280/768x1024/720x1440/720x1280，只有 1K、无 4:3/16:9），`pickWhitelistSize()` 按比例选最近；Qwen-Image 的 `sizeWhitelist`（官方推荐 7 值：1328x1328/1664x928/928x1664/1472x1140/1140x1472/1584x1056/1056x1584）只在 `1K` 档生效，`1.5K`/`2K` 及 Z-Image / Z-Image Turbo 直接传按比例算出的宽高（CN 站不校验任意 `image_size`，官方总像素上限 2048×2048）。任意模型 400 带 `Supported image_size values:` 时 `parseSiliconFlowSizes()` 解析并换最近比例重试一次（400 不计费）。
- Grok：`1K/2K` 映射为 `resolution: '1k'/'2k'`，`aspect_ratio` 透传。
- BFL：`computeSize` + `snapSize`（8 对齐、≤16.8MP）后直接传 `width`/`height`；1K≈1MP、2K≈1.5–4MP、4K≈9–16MP（按实际像素落计费档）。Klein 最小边 64px，FLUX 3.1 最小边 177px。

## 参考图怎么传

| 厂商 | 参考图字段 | 实测结论 |
|---|---|---|
| 方舟 | `image`（URL / dataURL / 数组，≤14 张） | base64 可用 |
| 百炼 | `content` 里的 `{image: ...}` 项 | **必须 base64 dataURL 或公网可达 URL**；内网/OSS 加速地址会报 `internal address` |
| 海螺 | `images:[{image_url}]`（1–16 张） | data URI 可用（本地文件经 `toRef` 转 `data:image/...;base64,...`）；总请求体 ≤64MiB |
| 可灵 | `contents` 里的 `{type:'refer_image', url, id}` | 旧 CDN URL 可能取不到；dataURL 实测成功 |
| Runway | `referenceImages:[{uri,tag}]`（≤3 张，Turbo 必填 1–3 张） | HTTPS URL 或 data URI（单图 ≤5MB）；`tag` 3–16 位小写字母/数字/下划线，提示词里可用 `@img1` 指代 |
| 智谱 | 无（`maxRefs: 0`） | 纯文生图，带参考图会被拦截 |
| 混元 3.5 | `messages[0].content[]` 里 `{type:'image_url',image_url:{url}}` + `{type:'text',text}`，并显式 `task_type:'image2image'`（≤5 张） | URL 或 data URI |
| 混元 3.0 | `images: [url\|dataURL]`（≤3 张） | URL 或 Base64 |
| Vidu | `images: [url\|dataURL]`（0–7 张；0 张即文生图） | URL 或 data URI |
| 硅基流动 | 无（Z-Image 系 / Kolors 纯文生图，`maxRefs: 0`） | 带参考图会被拦截；Qwen-Image-Edit 支持 `image` / `image2` / `image3`（未接入） |
| Grok | `image: {url, type:'image_url'}`（走 `/v1/images/edits`，≤1 张） | URL 或 data URI |
| Flux（BFL） | `images: [url\|dataURL]`（≤10 张，单张 ≤20MB） | 文档写 URL 或 base64；本地文件经 `toRef` 转 dataURI 直传 |

`toRef()` 会把本地路径转成 dataURL，http(s)/data/asset 原样返回。大图注意各厂商体积上限。

## 异步厂商轮询

- `POST` 建任务**不重试**（防重复计费）；`GET` 查询对 429/5xx 有限重试。
- 可灵：提交返回 `data.id`；`GET /tasks?task_ids=` → `data[0].status`（`submitted/processing/succeeded/failed`），成品在 `outputs[].url`。
- Runway：提交返回 `id`；`GET /v1/tasks/{id}` → `status`（`PENDING/RUNNING/SUCCEEDED/FAILED/CANCELLED`），成品在 `output[]`。
- Vidu：提交返回 `task_id`；`GET /ent/v2/tasks/{id}/creations` → `state`（`created/queueing/processing/success/failed`），成品在 `creations[].url`。
- BFL：提交返回 `{ id, polling_url }`；`GET polling_url`（带 `x-key`）→ `status`：`Pending/Reasoning/Generating` 继续轮询，`Ready` 时图在 `result.sample`（签名 URL，**1 小时过期**，立即下载，下载时不要带 x-key），失败态 `Error` / `Request Moderated` / `Content Moderated` / `Task not found`。
- 轮询间隔 2.5s 起（Vidu 3s，BFL 1.5s），×1.25 递增，上限 6–8s；总超时沿用调用方 `timeoutMs`（默认 180s）。

## 计费

- 方舟：`pricePerImage` / `priceTiers`（5.5 按像素分档）/ `pricePerRef`（5.5 输入图 0.05）。
- 新厂商：`priceBySize`（按档位名匹配，大小写不敏感）+ `pricePerRef`。`unitImagePrice(model, {size, refCount})` 同时支持两者。
- 估价为参考值：可灵按积分折算、海螺按 token 估算、Runway 按 credits 估算；智谱 ¥0.1 / ¥0.06（官方）、混元 2K ¥0.20、Vidu 积分折算（1080p ¥0.1875 / 4K ¥0.3125）、硅基流动按国内站人民币价（Z-Image ¥0.30 / Z-Image Turbo ¥0.10 / Qwen-Image ¥0.30 / Kolors ¥0）、Grok 按 low 质量 $0.04/1K、$0.06/2K 折人民币（≈¥0.29 / ¥0.43）+ 参考图 ¥0.07。
- 连发/对比前先按张数×单价估算，超过页面上限直接阻止提交。

## 模型与真机验证状态（2026-12-18 探测）

- **方舟 4 个 Seedream**：4.0 / 5.5 / 5.0 flash / 5.0 pro 均可用（4.5 与 5.0-lite 已下线移除）。
- **百炼**：`qwen-image-3.0-pro` ✓、`wan2.7-image` ✓、`wan2.7-image-pro` ✓；`qwen-image-3.0` / `2.1-pro` / `2.1-turbo` 在当前 Token Plan Key 下返回 404 `Model not exist`，模型表标 `tokenPlanUnavailable: true`，需标准百炼 Key + 业务空间 ID。
- **海螺**：`MiniMax-H3-Image` ✓（文生图与本地图 dataURI 走 edits 均实测通过）；Highspeed ✓。
- **可灵**：`kling-image-4.0` ✓、`kling-image-3.0-omni` ✓、`kling-image-o1` ✓；`kling-image-3.0` 端点存在但未真机出图（`verified:false`）。
- **Runway**：接口与 Key 均有效，但账户积分不足（提交返回 `400 You do not have enough credits`），两个模型均标 `verified:false`；充值后即可用。
- **硅基流动**：默认给所有成图加右下角「AI生成」显式角标 + 平台隐式数字水印；请求头 `X-Enable-Watermark: 0` 关显式角标（隐式仍在）。`buildImageRequest` 在 `opts.watermark=false` 时固定传 `0`、勾选「AI 水印」传 `1`。2026-12-19 实测 Kolors 传 0 后成图右下角无字（平台条款：传 0 的下游需自行履行显式标识义务）。
- **硅基流动**：`siliconflow-kolors` ✓（2026-12-19 实测：1:1 出 1024x1024、3:4 出 960x1280；免费）、`siliconflow-z-image-turbo` ✓（16:9 出 1280x720，6.5s；国内站官方价 **¥0.10/张**，之前写的 ≈¥0.04 是国际站 $0.005 换算、已改）、`siliconflow-z-image` / `siliconflow-qwen-image` 未按干净尺寸实测（各 ¥0.30/张；2026-12-19 用无效尺寸 `999x999` 探测时两家都返回 200 直接出图，说明 CN 站不校验自定义 `image_size`——该次误触 3 张计费，从全平台代金券扣款）。**尺寸能力**：模型表 `sizes` 原先全写 `['1K']` 是漏同步——Z-Image / Turbo 实际支持 1K+2K（官方总像素 ≤2048²），Qwen-Image 1K 档走官方推荐（1.33K–1.66K）+ 1.5K/2K 自定义，Kolors 才是真只有 5 个 1K 固定尺寸。**旧的 flux2-pro/flex、kontext pro/dev、flux11-pro 已删**——CN 站 `/v1/models` 已无 FLUX/Kontext，调用 404。**余额为负时全部 402（含免费 Kolors）**：充值拉正即恢复。**代金券**：旧的「赠金等额代金券」限"相关模型"清单（含 Qwen-Image 系，不含 Z-Image/Kolors）；2026-12 认证专享礼 ¥16「认证奖励券」为全平台通用（官方口径含生图、Pro/高速模型），以结算页为准。
- **智谱**：`watermark_enabled` 官方默认 `true`（不传 = 右下角带「AI生成」显式水印 + 隐式数字水印）。`buildImageRequest` 现在始终显式传 `watermark_enabled: Boolean(opts.watermark)`，不勾选「AI 水印」即传 `false`。2026-12-19 用户实测 CogView-3-Flash 默认出水印上报后修复。（官方备注 false 面向已签免责声明客户；若某账号传 false 仍带水印或被拒，属账号侧策略。）
- **智谱 / 混元 / Vidu / Grok**：按官方文档组包并在 `selftest` 覆盖；**尚未配 Key 真机出图**，全部 `verified:false`。智谱已补免费 `cogview-3-flash`（¥0，同步 `/images/generations`，宽高 512–2048、16 倍数、≤2^21 像素），配好 `zhipu-key` 后可零成本验证。
- **Flux（BFL）**：`flux-3.1-image`（2026-12-03 正式版，Elo 榜 Flux 系最高）与 `flux-3-image-klein`（5.6B 开源版，草稿价）；按官方文档组包 + selftest 覆盖，**尚未配 `bfl-key` 真机出图**，`verified:false`。官方定价（blackforestlabs.ai/pricing，2026-12-19）：FLUX 3.1 quality 按像素档 1MP $0.030 / 2MP $0.042 / 4MP $0.060 / 8MP $0.130 / 12MP $0.203 / 16MP $0.280（2026-12-17~31 自动 25% off）；Klein 1K $0.009 / 2K $0.014 / 4K $0.036。报价按 7.2 汇率折人民币写入 `priceTiers`。

## 网页与 CLI

- 生图页有「厂商」chips（全部 / 火山 / 百炼 / 可灵 / 海螺 / Runway / 智谱 / 混元 / Vidu / 硅基流动 / Grok / Flux），按 `provider` 过滤模型下拉；绿点=已配 Key，灰点=未配。
- 尺寸档、比例 chips 按当前模型的 `sizes` / `ratios` 动态渲染；`requiresRefs`（Runway Turbo）没带参考图会被前端拦截并提示。
- 多模型对比支持跨厂商勾选；单个模型失败只标在它自己的分组里。
- 自定义 Model ID 仍走火山方舟（`provider: 'volcengine'`）。
- CLI：`ark image -m qwen-image-3.0-pro --size 1K --ratio 1:1`；`--compare seedream-5.5,qwen-image-3.0-pro,h3image`；`--dry-run` 打印真实 endpoint/headers/body（Key 脱敏）。
- 新增厂商 Key 配置：`ark config set zhipu-key <KEY>` / `hunyuan-key` / `vidu-key` / `siliconflow-key` / `xai-key` / `bfl-key`，或网页「设置 → 多厂商 API 密钥」。

## 验证清单

```
node bin/ark.js --selftest
node bin/ark.js image "测试" -m qwen3pro --size 1K --dry-run
node bin/ark.js image "一只红苹果" -m h3image --size 1K --ratio 1:1
node bin/ark.js image "换成青苹果" -m h3image -r ./a.jpg --size 1K
node bin/ark.js image "电影海报" -m kling-image-4.0 --size 2K --ratio 1:1
node bin/ark.js image "对比" --compare seedream-5.5,qwen3pro,h3image --size 1K --ratio 1:1
node bin/ark.js image "中文海报" -m glm-image --size 1.5K --ratio 3:4 --dry-run
node bin/ark.js image "透明图" -m hyimage --size 2K --ratio 1:1 --dry-run
node bin/ark.js image "分镜" -m viduq2 --size 2K --ratio 21:9 --dry-run
node bin/ark.js image "一只橘猫" -m kolors --size 1K --ratio 3:4 --dry-run
node bin/ark.js image "雪山" -m zimageturbo --size 1K --ratio 16:9 --dry-run
node bin/ark.js image "赛博城市" -m grok --size 2K --ratio 16:9 --dry-run
```

注意：`--compare` 会按每个模型自己的合法尺寸/比例兜底（例如 Runway 只能 1080p），但费用仍按各自单价累加。

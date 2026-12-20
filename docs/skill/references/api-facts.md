# 接口事实速查（方舟视频 + 生图）

> 所有数字都来自真机调用或官方文档摘录，采集于 2026-11。**价格与 Model ID 会变**，动手前用官方页面复核一次，不要在代码里写死后再也不看。
> 视频参数的完整表在 `assets/baseline/docs/seedance-2-5.md`，本文件只补它没覆盖的部分（生图、错误码、轮询、下载）。

## 1. 两套接口，形态完全不同

| | 视频（Seedance） | 生图（Seedream + 多厂商） |
|---|---|---|
| 路径 | `POST /contents/generations/tasks` | 方舟 `/images/generations`；百炼 `multimodal-generation`；海螺 `/v1/images/generations|edits`；可灵 `POST /image-generation/{model}` + `GET /tasks`；Runway `POST /v1/text_to_image` + `GET /v1/tasks/{id}` |
| 形态 | **异步**，先拿 task id 再轮询 | 方舟/百炼/海螺**同步**；可灵/Runway **异步**（提交后轮询，不写视频任务表） |
| 耗时 | 1–5 分钟 | 10–40 秒 |
| 返回 | `{ id }` → 再查 `content.video_url` | 直接 `{ data: [{ url }] }` |
| 产物有效期 | URL 24 小时，下载上限 100 次 | URL 短期有效（多数 24h），必须立刻落盘 |
| 参考素材 | 视频/音频**必须公网 URL** | 参考图 base64/dataURL 即可（上限按厂商 3–16 张） |
| 计费 | 按 token（≈ 按秒） | 按张 |

**不要把两者揉进一套任务表。** 生图没有 task id、没有状态机，硬套轮询只会引入无意义的抽象。

Base URL：`https://ark.cn-beijing.volces.com/api/v3`，鉴权 `Authorization: Bearer <API_KEY>`。

官方原文（复核用）：

- 创建任务 https://www.volcengine.com/docs/82379/1520757
- 查询任务 https://www.volcengine.com/docs/82379/1521309
- 能力与限制 https://ark.volcengine.com/region:cn-beijing/docs/seedance-2-5
- 模型与价格：方舟控制台「开通管理」+ 官网「模型价格」页

## 2. 视频：请求体字段（只列关键）

```
model / content[] / resolution / ratio / duration / generate_audio / watermark
seed / camera_fixed / return_last_frame / callback_url / execution_expires_after
priority / safety_identifier / service_tier / omni_reference_task_type
output_format / draft / draft_task
```

`content[]` 的 `role` 只有五种：`first_frame`、`last_frame`、`reference_image`、`reference_video`、`reference_audio`（外加 `draft_task` 这种 type）。

`omni_reference_task_type` 只有四个值：`auto`、`reference`、`edit`、`extend`。

**没有任何「白模」「绿幕」专用参数**——这两者是「普通参考视频 + 特定提示词 + 特定参数搭配」，见 `presets.md`。

## 3. 视频：任务状态与时序

状态机：`queued → running → succeeded | failed | cancelled | expired`。

轮询建议：首次 3s，之后每次 ×1.25，上限 8s；总超时 20 分钟。**只对 GET 重试**（429/5xx 最多 2 次），POST 绝不重试——重试等于重复计费。

`DELETE /contents/generations/tasks/{id}` 的行为随状态变化：`queued` 可取消；`running` 不可；`succeeded/failed/expired` 是删除记录（删了就再也查不到）。

## 4. 视频：模型能力矩阵

| 模型 | Model ID | 分辨率 | 时长 | 4k | 样片 |
|---|---|---|---|---|---|
| Seedance 2.5 | `doubao-seedance-2-5-260628` | 480p/720p/1080p/4k | 4–30s | ✅ | ✅ |
| Seedance 2.5 flash | `doubao-seedance-2-5-flash-261115` | 480p/720p | 4–30s | ❌ | ❌ |
| Seedance 2.0 | `doubao-seedance-2-0-260128` | 480p/720p/1080p/4k | 4–15s | ✅ | ❌ |
| 2.0 fast | `doubao-seedance-2-0-fast-260128` | 480p/720p | 4–15s | ❌ | ❌ |
| 2.0 mini | `doubao-seedance-2-0-mini-260615` | 480p/720p | 4–15s | ❌ | ❌ |

**挂参考图/参考视频时 1080p 不可用**，只能用 480p/720p。这条没有文档明写，是实测撞出来的。

### 价格（元/秒，16:9，输入不含视频）

| 模型 | 480p | 720p | 1080p | 4k |
|---|---|---|---|---|
| 2.5 | 0.672 | 1.512 | 3.742 | 6.026 |
| 2.5 flash | 0.442 | 0.994 | — | — |
| 2.0 | 0.442 | 0.994 | 2.479 | 5.054 |
| 2.0 fast | 0.355 | 0.799 | — | — |
| 2.0 mini | 0.221 | 0.497 | — | — |

推导公式（官方只给「元/百万 token」）：`tokens/s = 宽 × 高 × 帧率 / 1024`，`元/秒 = tokens/s × 单价 / 1e6`。
2.5 四档（0.6725→0.67、1.512→1.51、3.7422→3.74、6.0264→6.03）与 2.5 flash 两档（0.4419→0.44、0.9936→0.99）均已与官方示例校验吻合。

**别拿 480p 和 1080p 的差价当「小钱」**：12 秒 480p ≈ 8 元，12 秒 1080p ≈ 45 元，差 37 元。这是最容易被用户抓到的估算错误。

## 5. 生图：请求体

```jsonc
{
  "model": "doubao-seedream-4-0-20260415",
  "prompt": "……",
  "size": "2048x2048",              // 或 "1K"/"2K"/"4K" 档位，实测传档位也能过，但自己算好像素更稳
  "response_format": "url",
  "watermark": false,
  "image": "<URL | dataURL | [多张]>",   // 有参考图 = 图生图，无需切换模式
  "sequential_image_generation": "disabled",
  "max_images": 1
}
```

返回：`{ data: [{ url | b64_json, size }], usage: { total_tokens } }`。**`data` 是数组，可能为空，必须判空**。

### 尺寸规则

档位给的是**长边**，短边按比例折算，8 的倍数取整，再夹到官方允许区间：单边 ≤ 4096、总像素 ∈ [1280×720, 4096×4096]。

所以 `1K + 9:16` 不会给 576×1024，会自动放大到 720×1280——因为 576×1024 低于最小像素数。

### 模型与价格（元/张；除 5.5 外输入图不计费）

| 模型 | Model ID | 元/张 | 档位 | 格式 | 组图 |
|---|---|---|---|---|---|
| 5.5 | `doubao-seedream-5-5-261028` | 0.13 起 + 输入图 0.05 | 1K/1.5K/2K | png/jpeg | ❌ |
| 4.0 | `doubao-seedream-4-0-20260415` | 0.20 | 1K/2K/4K | jpeg | ✅ |
| 5.0-flash | `doubao-seedream-5-0-flash-260915` | 0.12 | 1K/1.5K/2K | png/jpeg | ❌ |
| 5.0-pro | `doubao-seedream-5-0-pro-260628` | 0.30 起 | 1K/1.5K/2K | png/jpeg | ❌ |

**5.0 是独立产品线**（flash 快而便宜 / pro 画质），ID 与能力各不相同，不要当成同一模型的档位。原 4.5 与 5.0-lite 已于 2026-11-24 EOS，已从 `IMAGE_MODELS` 移除。

- `doubao-seedream-4-0-250828` 已下线（404），别再抄旧 ID。
- **5.5 计费不同**：输入图 0.05 元/张（第一张也收）；输出按像素分档 —— ≤261 万 0.13 / ≤463 万 0.23 /
  ≤830 万 0.52。`2K + 1:1` 是 2048x2048，属第二档 0.23。参考图上限 10 张。调用方式与 5.0 pro 一致。
- 5.0 三个模型都要**单独开通**，未开通就是 404。
- 4.0 / 4.5 只出 jpeg，传 `output_format: png` 直接 400。
- **组图参数是硬门槛**：5.0 pro / flash 连 `sequential_image_generation: "disabled"` 都不接受
  （`400 ... parameter is not supported by the current model`），必须整段省略这个字段；
  4.0 / 4.5 / lite 才带。实现上用 `model.group` 控制。

### 其他厂商生图模型（2026-12-18 接入，详见 `image-generation.md`）

| provider | 模型（key） | 档位 | 元/张 | 真机 |
|---|---|---|---|---|
| dashscope | `qwen-image-3.0-pro` | 1K/2K | 0.25 / 0.50 | ✓ |
| dashscope | `qwen-image-3.0` / `2.1-pro` / `2.1-turbo` | 1K/2K | 0.18 / 0.25 / 0.10 | Token Plan Key 报 404，需标准百炼 Key |
| dashscope | `wan2.7-image` / `wan2.7-image-pro` | 1K/2K | 0.20 / 0.50 | ✓ |
| minimax | `minimax-h3-image` / `minimax-h3-image-highspeed` | 1K/2K/4K | 0.14·0.15·0.45 / 0.23·0.24·0.86 | ✓（含 edits） |
| kling | `kling-image-4.0` | 2K/4K/8K | 0.45 / 0.67 / 1.12 + 参考图 0.02 | ✓ |
| kling | `kling-image-3.0-omni` / `kling-image-o1` / `kling-image-3.0` | 1K/2K/4K | 0.20·0.20·0.40 | Omni / O1 ✓，3.0 未验 |
| runway | `runway-gen4-image` / `runway-gen4-image-turbo` | 1080p | 0.58 / 0.14 | Key 有效但账户积分不足，未出图 |
| zhipu | `glm-image` / `cogview-4` / `cogview-3-flash`（免费） | 1K–2K / 1K / 1K | 0.10 / 0.06 / 0 | 同步 `/images/generations`；按文档组包，未配 Key（verified:false）；免费模型可零成本验证 Key |
| hunyuan | `hunyuan-image-3.5` / `hunyuan-image-3.0` | 1K–2K / 1K | 0.20 / 0.15 | 按文档组包，未配 Key（3.5 需 TokenHub 开视觉模型后付费） |
| vidu | `vidu-image-q2` | 1080p/2K/4K | 0.1875 / 0.25 / 0.3125 | 异步任务，未配 Key |
| siliconflow | `kolors`（免费 ✓）/ `z-image-turbo`（0.10 ✓，国内站价）/ `z-image`（0.30）/ `qwen-image`（0.30） |  Kolors 1K / Z-Image 1K-2K / Qwen-Image 1K-2K | Kolors 1:1→1024²、3:4→960x1280（固定 5 值）；Qwen-Image 1K 16:9→1664x928、2K→2048x1152；Z-Image 系 2K→2048x2048 | **CN 站无 FLUX/Kontext**；**余额<0 全部 402**；自定义 `image_size` 不校验（999x999 也 200）；代金券：旧券限相关模型清单，¥16 认证奖励券全平台通用 |
| xai | `grok-imagine-image-2.0` | 1K / 2K | ≈0.29 / 0.43 + 参考图 ¥0.07 | 需代理，未配 Key |
| bfl | `flux-3.1-image`（别名 `flux`） | 1K / 2K / 4K | 0.22 / 0.43 / 2.02 起（$0.030–0.280 按像素档） | 异步轮询 + `x-key`；最多 10 张参考图；需代理，未配 Key |
| bfl | `flux-3-image-klein`（别名 `klein`） | 1K / 2K / 4K | 0.06 / 0.10 / 0.26（$0.009/0.014/0.036） | 5.6B 开源草稿模型；未配 Key |

- 智谱同步单张、纯文生图（`size` 宽x高，32 倍数，GLM ≤2^22 像素 / CogView ≤2^21）。
- 混元 3.5 走 Chat messages 协议（`task_type` + `messages` + `size`），图在 `choices[].delta.image.url`；3.0 走 `v3-generation`（`prompt/size/images`），图在 `data[].url`；TokenHub 域名 `https://tokenhub.tencentmaas.com`。
- Vidu 提交 `POST /ent/v2/reference2image` 返回 `task_id`，查询 `GET /ent/v2/tasks/{id}/creations` 取 `creations[].url`；`Authorization: Token <key>`。
- 硅基流动 `/v1/images/generations`：请求头 `X-Enable-Watermark: 0` 关掉平台默认的「AI生成」右下角显式水印（隐式数字水印始终在；传 1 打开）。`image_size`：**只有 Kolors 强校验固定白名单**（5 个，无 4:3/16:9；非法值 400 `Invalid image_size ... Supported image_size values: ...`，代码解析自动重试）；Qwen-Image `1K` 档按官方推荐 7 值（1328x1328/1664x928/928x1664/1472x1140/1140x1472/1584x1056/1056x1584）、`1.5K/2K` 及 Z-Image / Z-Image Turbo 自定义宽高直传（CN 站不校验，官方总像素上限 2048×2048）。响应 `images[].url`。**该站模型清单与国际站文档不一致**：`/v1/models` 实际只有 Z-Image / Z-Image-Turbo / Qwen-Image(Edit) / Kolors / MOSS-Image（91 个总模型里生图向 7 个）；FLUX.2、Kontext 调了报 404 `Model does not exist`。**账户余额 < 0（欠费）时所有请求 402（含免费 Kolors），且代金券被冻结**——充值 ¥1 拉正即恢复。代金券：旧「赠金等额代金券」限"相关模型"清单（Qwen-Image 系在内，Z-Image / Kolors 不在）；2026-12 认证专享礼 ¥16 券全平台通用（以结算页为准）。
- Grok：`/v1/images/generations`（`resolution:1k/2k`、`aspect_ratio`、`n`）与 `/v1/images/edits`（`image:{url,type:'image_url'}`）。
- BFL FLUX：`POST https://api.bfl.ai/v1/{model}`（`x-key` 鉴权）→ `{id, polling_url}`；`GET polling_url` → `status`（`Pending/Reasoning/Generating/Ready/Error/Request Moderated/Content Moderated/Task not found`），图在 `result.sample`（签名 URL 1h 过期）。请求体：`prompt` + 精确 `width`/`height`（0.25–16.8MP、最小边 177，Klein 64）+ `images?`（≤10）+ `output_format?`（jpeg 默认/png）。不用 `aspect_ratio`/`resolution`。定价：3.1 quality 1MP $0.030 / 2MP $0.042 / 4MP $0.060 / 8MP $0.130 / 12MP $0.203 / 16MP $0.280（2026-12-17~31 自动 25% off）；Klein 768² $0.008 / 1K $0.009 / 1.5K $0.011 / 2K $0.014 / 4K $0.036。
- 百炼 `sk-sp-` Key 走 `token-plan.{region}.maas.aliyuncs.com`；普通 Key 必须配业务空间 ID。
- 海螺参考图走 `/v1/images/edits`，`image_url` 支持 data URI；尺寸用 `size:'auto'` + `aspect_ratio` + `area`。
- 可灵参考图 `refer_image.url` 用 dataURL 最稳；Runway Turbo **必须** 1–3 张参考图。
- 多模型对比可跨厂商，每个模型用自己的凭证与合法尺寸/比例兜底。

## 6. 错误处理约定

远端错误统一在一个 `request()` 里落地，抛出的 Error 必须带 `status` 与原始 `error.code`：

```
创建任务 HTTP 400 [InvalidParameter] duration 超出范围
```

- **同步错误**：提交时参数校验失败，立刻返回，改参数即可。
- **异步错误**：任务跑起来才发现，错误码 `InvalidParameter.TaskTypeMismatch` / `InvalidParameter.TaskTypeConstraint` —— 这是「任务类型判错了」，不是参数越界。
- **404**：模型不存在 / 未开通 / ID 已下线，三者对外表现一致，提示里要把三种可能都写出来。
- 不要吞 `error.code`。没有它，这类问题只能靠猜。

退出码语义：`0` 成功 / `1` 远端或运行失败 / `2` 参数或环境错误。

## 7. 产物下载

`content.video_url` 是带签名的临时 URL，**必须立刻下载**（24 小时后失效，且下载次数有上限）。
用流式写入（`Readable.fromWeb(res.body).pipe(fs.createWriteStream(dest))`），别 `arrayBuffer()` 一次性读进内存——1080p 视频动辄几十 MB。

文件名用「提示词 slug + 时间戳」，保留中文，去掉 `\/:*?"<>|`。

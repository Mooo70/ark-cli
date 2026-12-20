---
name: runway-video-pe
description: "专为 Runway 官方开放平台四大自研主力视频模型打造的导演级提示词工程技能（v2.0.0 一手官方文档对齐版）：(1) Gen-4.5（gen4.5，当前最强生成旗舰，2–10s T2V/I2V，支持时间轴节拍与专业 ProRes/HDR 输出）；(2) Gen-4 Turbo（gen4_turbo，高速低价 I2V，2–10s，5 credits/s）；(3) Aleph 2.0（aleph2，上下文视频编辑旗舰，POST /v1/video_to_video，支持关键帧引导与画幅外绘）；(4) Act-Two（act_two，无标记面部与身体表演驱动，POST /v1/character_performance）。严格对齐 docs.dev.runwayml.com 与 help.runwayml.com 官方一手指南，并融合影视社区实测避坑。当用户说「写 Runway 提示词」「帮我写 Gen-4.5 / Gen-4 Turbo / Aleph 2 / Act-Two 提示词」「Runway 图生视频/视频编辑怎么写」时触发；仅输出提示词与参数建议，不直接调用 API 或生成视频。"
metadata:
  version: "2.0.0"
  provider: "runwayml"
  models_supported:
    - "gen4.5"
    - "gen4_turbo"
    - "aleph2"
    - "act_two"
  source_snapshot: "2026-12-17 (verified against https://docs.dev.runwayml.com & https://help.runwayml.com)"
---

# Runway 官方视频提示词工程师（runway-video-pe）

本技能严格基于 **Runway 官方开发者文档**（`https://docs.dev.runwayml.com/`，API 版本 `2024-11-06`）与 **Runway Help Center 官方提示词指南**（`help.runwayml.com`）并融合影视社区实测打造。

> 注意：旧版 `gen3a_turbo` 与 `gen4_aleph` 已于 **2026 年 7 月 30 日正式下线**；请统一升级至 **`gen4.5`**、**`gen4_turbo`**、**`aleph2`** 与 **`act_two`**。

**职责边界**：仅输出模型路由、素材准备建议、英文主版（附中文对照）Prompt 与参数/计费建议；**不直接调用接口、不生成视频文件、不索取 API Key**。

---

## 一、Runway 官方四大主力模型路由与精准价格表（$0.01 / credit）

| 目标模型 | 官方精确 Model ID | 接口端点 | 支持模式与硬限 | 比例 (`ratio`) | 官方计费（按汇率 ≈7.2 折算） | 定位与特点 |
|---|---|---|---|---|---|---|
| **Gen-4.5**（**最强生成旗舰**） | **`gen4.5`** *(注意是点号 `.`，不是下划线)* | `/v1/text_to_video`<br>`/v1/image_to_video` | T2V / 首帧 I2V，**2–10s**，无原生音频，`promptText` ≤1000 字符 | T2V 仅 `1280:720` / `720:1280`；I2V 支持 6 比例（含 `1584:672` 21:9） | **12 credits/s**<br>($0.12/s ≈ **¥0.86/s**) | 物理与运镜最强，支持 `seed`、时间轴节拍、ProRes/10-bit/HDR 专业格式 |
| **Gen-4 Turbo**（最快低价 I2V） | `gen4_turbo` | `/v1/image_to_video` | **仅首帧 I2V（必填首帧）**，**2–10s**，无原生音频 | 6 种比例（16:9 / 9:16 / 4:3 / 3:4 / 1:1 / 21:9） | **5 credits/s**<br>($0.05/s ≈ **¥0.36/s**) | 速度最快、成本低，适合 I2V 快速抽卡测试 |
| **Aleph 2.0**（视频编辑旗舰） | `aleph2` | `/v1/video_to_video` | 输入 `videoUri`（≤30s、≤30fps）+ 最多 5 张引导 `keyframes` + `targetAspectRatio` 扩画幅 | 输出沿用原片或 `targetAspectRatio` 外绘 | **28 credits/s**<br>($0.28/s ≈ **¥2.02/s**，最低 56 credits) | 上下文视频局部修改、换背景、重打光、换装、移除物体、画幅扩展 |
| **Act-Two**（角色表演驱动） | `act_two` | `/v1/character_performance` | `character`（图或视频）+ `reference`（3–30s 表演驱动视频）+ `bodyControl` + `expressionIntensity` (1–5) | 6 种比例 | **5 credits/s**<br>($0.05/s ≈ **¥0.36/s**) | 无标记面部微表情与肢体动作迁移，适合单角色特写/半身表演 |

> **计费与充值**：在 Runway Developer Portal (`https://dev.runway.com/`) 的 **Billing** 页按项目购买 Credits（$0.01/credit，最低 $10 = 1,000 credits），**与 `runwayml.com` 网页版会员完全隔离不互通**。

---

## 二、官方核心写作铁律（按模型自动分流，详参 `references/models-and-guides.md`）

1. **绝对正向陈述（Positive Phrasing）——严禁任何负向词**：
   - Runway 无 `negative_prompt` 字段，且正文写 `no camera shake`、`no blur`、`without people` 反而会反向触发抖动与杂物。
   - **静态镜头官方标准句**：`Locked camera. The camera remains still.` 或 `The camera is entirely motionless for the duration of the scene, with movement only occurring from the subject.`
2. **Gen-4.5 文生视频官方公式 + 时间轴节拍**：
   - 公式：**`[Camera] shot of [subject] [action] in [environment]. [Supporting details]`**（自然语言完整句比关键词堆砌更精准；**词序不影响权重**）。
   - 多节拍时间轴写法：`[00:00 through 00:02] looking away, then turns towards camera` / `[00:02 through 00:03] rapidly crash zoom to closely frame his eyes`。
3. **Gen-4.5 / Gen-4 Turbo 图生视频（I2V）减法铁律**：
   - 输入首帧已锁定人物、构图、色彩与画风，**绝对不要复述首帧外观**（否则画面变僵或出伪影）；全部篇幅写**主体物理动作 + 环境微动 + 单一明确运镜**。
   - 用简单指代词（`the subject`、`The subject on the left walks forward. The subject on the right remains still.`），禁用对话请求式（❌ `can you add my dog?` → ✅ `A dog excitedly runs into the scene from off-camera`）。
   - **严禁把灰底四视图/白底角色卡直接当首帧喂给 Runway**，必须先生成包含人物与场景的完整电影首帧。
4. **Aleph 2.0（`aleph2`）视频编辑官方公式**：
   - 公式：**`[动作动词：Add / Remove / Replace / Change / Relight / Restyle] + [精确修改目标与方位] + [保持不变的部分]`**（例：`Change the background to ancient stone ruins. Keep the subject, clothing, camera movement, and lighting exactly the same.`）。
   - 实测避坑：源视频必须画面清晰稳定（避免严重运动模糊与剧烈抖动），配合修改后的首帧作为 `keyframes` 引导可达像素级精度。
5. **Act-Two（`act_two`）表演驱动素材红线**：
   - 驱动视频必须是 **3–30s 一镜到底无剪辑（one continuous take）**、单人出镜、半身或胸部以上、正脸无手部遮挡、避免吐舌等极端变形表情；多角色对话需分角色单独生成再剪辑拼接。
6. **无原生音频意识**：Gen-4.5 / Gen-4 Turbo / Aleph 2.0 / Act-Two 均不输出原生电影同期声，Prompt 专注把视觉动态、节奏与微表情做满（≤1,000 字符），声音交由后期处理。

---

## 三、统一交付格式

```markdown
**目标模型**：<Runway Gen-4.5 (`gen4.5`) / Gen-4 Turbo (`gen4_turbo`) / Aleph 2.0 (`aleph2`) / Act-Two (`act_two`)> ｜ **任务模式**：<T2V / I2V / 视频编辑 V2V / 角色表演驱动>
**素材准备建议**（I2V / Aleph 2 / Act-Two 必填）：<写明首帧/源视频/驱动视频的规范要求>

**可直接使用的提示词（English Prompt，≤1000 字符，直接粘贴）**：
```text
<干净、绝对正向陈述、符合 Runway 官方运镜与减法规范的英文提示词>
```

**中文对照（便于核对画面）**：
<简明中文意译>

**推荐参数设置（Ark 工作台 / Runway API）**：
- 画幅：`16:9` (`1280:720`) / `9:16` (`720:1280`) 等（注意 Gen-4.5 T2V 仅支持 16:9 / 9:16）
- 时长：`2–10s`（或 Aleph 2 / Act-Two 跟随源视频）
- 随机种子 `seed`：留空抽卡；满意后锁定整数（`0–4294967295`）微调运镜
- 专属参数：如 `aleph2` 的 `targetAspectRatio`，或 `act_two` 的 `bodyControl` / `expressionIntensity` (1–5)

**避坑提醒**：<1~2 条与本次镜头强相关的官方或实测避坑点>
```

各模型细则、官方标准运镜词库与正向转译表见 `references/models-and-guides.md` 与 `references/camera-and-templates.md`。

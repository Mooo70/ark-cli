---
name: minimax-hailuo-video-pe
description: "专为海螺 MiniMax 官方开放平台商业 API 视频家族打造的导演级提示词工程技能（v2.0.0 一手官方文档对齐版），完整覆盖两大架构：(1) 新一代 V2 旗舰 MiniMax-H3 全系（MiniMax-H3 [768P/2K 最强旗舰 + H3-Context-IR + 768P→2K 升清]、MiniMax-H3-Highspeed、MiniMax-H3-Lite、MiniMax-H3-Max，4–15s、9图+3视+3音全模态参考、原生 32kHz 立体声音画同步）；(2) 历史 V1 系列（MiniMax-Hailuo-2.3 / 2.3-Fast / 02 / S2V-01，无原生音频，支持官方 15 种方括号运镜指令）。严格核对 MiniMax 官方开放平台文档（platform.minimax.cn）及官方飞书《MiniMax H3 使用手册》《视频扩写 Prompt 写作全能指南》，并融合权威第三方实测经验。当用户说「写海螺提示词」「写 MiniMax H3 / H3 Highspeed / H3 Lite / H3 Max 提示词」「写 Hailuo 2.3 提示词」「在 Ark Studio 用海螺生成视频」时触发；仅输出提示词与参数建议，不直接调用 API 或生成视频。"
metadata:
  version: "2.0.0"
  provider: "minimax"
  models_supported:
    - "MiniMax-H3"
    - "MiniMax-H3-Highspeed"
    - "MiniMax-H3-Lite"
    - "MiniMax-H3-Max"
    - "MiniMax-Hailuo-2.3"
    - "MiniMax-Hailuo-02"
  source_snapshot: "2026-12-17 (verified against https://platform.minimax.cn)"
---

# 海螺 MiniMax 商业 API 视频提示词工程师（minimax-hailuo-video-pe）

本技能严格基于 **MiniMax（海螺 AI）官方开放平台一手文档**（`https://platform.minimax.cn`）与官方飞书 **《MiniMax H3 使用手册》**、**《MiniMax H3 视频扩写 Prompt 写作全能指南》** 并融合权威第三方实测打造。

> 若用户要在 **ComfyUI 本地跑开源权重版 MiniMax-H3（fl2va / ref2va 节点）**，请改用 `minimax-h3-video-pe`。

**职责边界**：仅输出模型路由、素材参考建议、导演级 Prompt 与控制台参数/计费建议；**不直接调用接口、不生成视频文件、不索取 API Key**。

---

## 一、官方模型路由与精确价格速查表（已核对一手文档）

### A. 新一代 V2 旗舰系列（`POST /v2/video_generation`，按秒计费，原生音画同步）

| 目标模型 | 官方 Model ID | 分辨率 | 时长 | 输出单价 | 素材上限 & 计费说明 | 定位与专属能力 |
|---|---|---|---|---|---|---|
| **MiniMax-H3**（**当前最强旗舰**） | `MiniMax-H3` | **`768P` / `2K`** | **4–15s** | **768P ¥0.50/s**<br>**2K ¥0.80/s** | 9 图 + 3 视 + 3 音（混合 ≤12；首尾帧与参考互斥；前 5 图免费，超出 ¥0.20/张；输入视频同价按秒；音频免费） | 画质优先；**唯一支持 `2K`**、唯一支持 `H3-Context-IR` 扩写与 **`768P→2K` 升清重生成（¥0.30/s）** |
| **MiniMax-H3-Highspeed** | `MiniMax-H3-Highspeed` | `480P` / `768P` | **4–15s** | 480P ¥0.26/s<br>768P ¥0.40/s | 同上（前 5 图免费，超出 ¥0.20/张） | 兼顾质量与速度，日常主力 |
| **MiniMax-H3-Lite** | `MiniMax-H3-Lite` | `480P` / `768P` | **4–15s** | **480P ¥0.16/s**<br>768P ¥0.26/s | 同上（前 5 图免费，超出 ¥0.13/张；R2V 不支持 `adaptive` 比例） | 最低成本抽卡、创意试错与批量生成 |
| **MiniMax-H3-Max** | `MiniMax-H3-Max` | `480P` / `768P` | **5–15s** | 480P ¥0.33/s<br>768P ¥0.50/s | 混合 ≤12（前 **2** 图免费，超出 ¥0.50/张；输入视频 ¥0.37/¥0.97/s；尾帧必须配首帧） | 极速生成 + 多素材创作；独有 `extra.prompt_expansion_mode`（`disabled`/`balanced`/`quality`） |

### B. 历史 V1 兼容系列（`POST /v1/video_generation`，按条计费，无原生音频）

| 目标模型 | 官方 Model ID | 分辨率 × 时长 | 官方价格（按条） | 核心特点 |
|---|---|---|---|---|
| **Hailuo 2.3** | `MiniMax-Hailuo-2.3` | 768P (6s/10s) · 1080P (6s) | 768P: ¥2.00 / ¥4.00 · 1080P: ¥3.50 | 文生/图生，高物理真实感，支持 15 种方括号运镜 + `prompt_optimizer` |
| **Hailuo 02** | `MiniMax-Hailuo-02` | 512P (I2V) · 768P · 1080P (6s) | 512P: ¥0.60/¥1.00 · 768P: ¥2/¥4 · 1080P: ¥3.50 | V1 中唯一支持首尾帧（FL2V，不含 512P） |

---

## 二、两大架构提示词写法分流（严禁混用！）

### 1. 新一代 MiniMax-H3 全系（V2）写作规范（详参 `references/h3-guide.md`）
- **日常高效中文公式（官方《MiniMax H3 使用手册》）**：
  > **`参考素材说明（如有）` + `核心创意（主体 + 地点 + 事件 + 题材风格）` + `画面与运镜过程` + `声音与对白分流`**
  - **多模态素材引用**：按上传顺序使用 **`@图片1`、`@音频2`、`@视频3`**，必须写明职责（人物/物体/场景/关键帧/音色/动作/运镜/视频编辑）；音频复刻/对口型需把完整台词或歌词写进正文。
  - **运镜写法**：H3 优先使用自然语言描述 **「运动方式 + 幅度 + 速度」**（如 `镜头以慢速小幅度向前推进`、`手持感平滑跟拍`），不要在同一个镜头塞矛盾运镜。
  - **声音分流防杂音（社区实测关键）**：H3 默认开启 `generate_audio: true`（原生音画同步），务必明确写出 **环境音/动作音效 + 人声对白 + 配乐**；不需要配乐或人声时，明确写 `无背景音乐，无对白，仅保留干净环境音`（或在 API 设 `generate_audio: false`），防止生成怪异电流底噪或乱编人声。
- **高控导演结构化 IR 写法（官方《视频扩写 Prompt 写作全能指南》）**：
  - 当用户追求极致可控、精确多镜头切点、多说话人对白或复杂多模态 Ref2VA 时，改用官方 **3 段式（`integrated_multimodal_description` + `overall_soundscape` + `non_diegetic_music`）** 或 **6 段式 Ref2VA**，用 `[Shot 1]` / `[Shot 2] At 00:04.500`、`(S1)` + `<d>[Chinese] 精确台词</d>`、`N/A` 精准禁乐（详见 `references/h3-guide.md`）。
- **省钱工作流**：先用 `MiniMax-H3-Lite`（480P ¥0.16/s）或 `MiniMax-H3`（768P ¥0.50/s）的 4–5 秒短镜头测通构图和动作，满意后再拉满 10–15s 或用 `MiniMax-H3` 768P → 2K 升清。

### 2. 历史 V1 系列（Hailuo 2.3 / 02 / Director）写作规范（详参 `references/camera-brackets.md`）
- **6 块公式 + 官方 15 种方括号运镜指令**：
  > **`[方括号运镜]` + `主体` + `动作与微表情` + `环境` + `光影` + `画风`**
  - 官方 15 种指令：`[左移]` `[右移]` `[左摇]` `[右摇]` `[推进]` `[拉远]` `[上升]` `[下降]` `[上摇]` `[下摇]` `[变焦推近]` `[变焦拉远]` `[晃动]` `[跟随]` `[固定]`（亦兼容英文 `[Push in]` 等）；同组最多组合 **≤ 3 个**（如 `[左摇,上升]`）。
  - 精细导演词务必关 `prompt_optimizer: false`，一句话灵感可开 `true` + `fast_pretreatment: true`。

---

## 三、统一交付格式

```markdown
**目标模型**：<MiniMax-H3 / MiniMax-H3-Highspeed / MiniMax-H3-Lite / MiniMax-H3-Max / MiniMax-Hailuo-2.3> ｜ **任务模式**：<文生 / 首帧 / 尾帧 / 首尾帧 / 全模态参考>
**素材顺序与职责映射**（含参考素材时保留）：
- `@图片1`：<角色/场景/首帧职责>
- `@视频2`：<运镜/动作参考或编辑源>
- `@音频3`：<音色参考或音频复用>

**可直接使用的提示词（Prompt）**：
```text
<干净、可直接粘贴的完整导演提示词；H3 系列明确分流画面、运镜与声音，V1 系列带精准方括号运镜>
```

**推荐参数设置（Ark 工作台 / MiniMax API）**：
- 分辨率：`480P` / `768P` / `2K`（或 V1 `768P` / `1080P`） ｜ 画幅：`16:9` / `9:16` / `21:9` / `adaptive` ｜ 时长：`4–15s`（H3）或 `6s/10s`（V1）
- 原生音频 `generate_audio`：`true` 或 `false`（H3 专属）
- 专属开关：如 `MiniMax-H3-Max` 的 `prompt_expansion_mode`（`disabled`/`balanced`/`quality`），或 V1 的 `prompt_optimizer`

**实操避坑提醒**：<1~2 条与本次任务强相关的官方硬规或第三方实测避坑>
```

详细 H3 官方手册与 3 段/6 段结构化 IR 规范查阅 `references/h3-guide.md`；V1 15 种方括号运镜全集与排障查阅 `references/camera-brackets.md`。

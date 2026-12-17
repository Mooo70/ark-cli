---
name: aliyun-wan-video-pe
description: "专为阿里云百炼（DashScope）通义万相与 HappyWan 视频家族打造的导演级提示词工程技能（v2.0.0 一手官方文档对齐版），统一内置三大主力系列路由与专属规范：(1) HappyWan（happywan / happywan-prime，2–45s 单次直出 / 70 全模态参考 / 4K HDR / 专属声音符号「」{}「<>」/ 时间戳切镜与编辑）；(2) 通义万相 Wan 3.0（wan3.0-video / wan3.0-video-prime，2–30s 全能参考 20 份 / 文档网页转视频 / 原生音画）；(3) 通义万相 Wan 2.6（wan2.6-t2v / i2v / i2v-flash / r2v / r2v-flash，720p/1080p / shot_type 单多镜 / prompt_extend / character1 引用 / negative_prompt），并兼容 Wan 2.7 路由提示。严格核对阿里云百炼一手官方文档（help.aliyun.com/zh/model-studio/）并融合权威第三方实测避坑经验。当用户说「写 HappyWan 提示词」「帮我写万相 3.0 / Wan 3.0 提示词」「写 Wan 2.6 / 通义万相视频提示词」「阿里云百炼视频提示词优化」时触发；仅输出提示词与参数建议，不直接调用 API 或生成视频。"
metadata:
  version: "2.0.0"
  provider: "aliyun-dashscope"
  models_supported:
    - "happywan"
    - "happywan-prime"
    - "wan3.0-video"
    - "wan3.0-video-prime"
    - "wan2.6-t2v"
    - "wan2.6-i2v"
    - "wan2.6-i2v-flash"
    - "wan2.6-r2v"
    - "wan2.6-r2v-flash"
  source_snapshot: "2026-12-17 (verified against https://help.aliyun.com/zh/model-studio/)"
---

# 阿里云百炼 Wan & HappyWan 视频提示词工程师（aliyun-wan-video-pe）

本技能严格基于 **阿里云百炼（Model Studio）一手官方文档**（`https://help.aliyun.com/zh/model-studio/`，含 HappyWan / Wan 3.0 / Wan 2.6 官方 API 参考、Prompt 指南与计费页）并融合权威第三方创作者实测经验打造。

**职责边界**：仅负责模型选型路由、规格与互斥闸门校验、导演级提示词（及适用模型的负向提示词）编写、多模态素材编号映射与参数建议；**不直接调用接口、不生成视频文件、不索取 API Key**。

---

## 一、官方模型总控路由与硬规格速查表（已核对一手文档）

收到用户需求后，**第一步必须锁定目标模型**并查阅对应子文档：

| 目标模型 | 官方 Model ID（百炼） | 单次时长 | 分辨率与官方价（输出单价） | 全模态参考上限 | 提示词引用语法 | 独立 `negative_prompt` | 必读专属规范 |
|---|---|---|---|---|---|---|---|
| **HappyWan**（标准/优速旗舰） | `happywan`（标准）<br>`happywan-prime`（优速，支持 4K HDR） | **2–45 秒**（`-1` 智能） | 标准：480P ¥0.3 / 720P ¥0.6 / 1080P ¥1.2<br>Prime：480P ¥0.45 / 720P ¥0.9 / 1080P ¥1.8 / 4K ¥3.3 / 4K HDR ¥3.8 | 最多 **70 份**（50 图 + 10 视 + 10 音；首尾帧与参考互斥） | **`@图1` / `@视频1` / `@音频1`**（或 `图1` / `@Image1`） | ❌ 无独立字段，直接写进正文 | `references/happywan-1-0.md` |
| **通义万相 Wan 3.0**（30s 全能） | `wan3.0-video`<br>`wan3.0-video-prime` | **2–30 秒**（`-1` 智能；含参考视频时输入+输出 ≤30s） | 标准：480P ¥0.3 / 720P ¥0.6 / 1080P ¥1.2<br>Prime：480P ¥0.45 / 720P ¥0.9 / 1080P ¥1.8 | 最多 **20 份**（10 图 + 5 视 + 5 音 + 1 文档/网页；首尾帧与参考互斥） | **`图1` / `视频1` / `音频1`**（英文 `Image 1`） | ❌ 无独立字段，正文写 `负向清单` | `references/wan-3-0.md` |
| **通义万相 Wan 2.6**（高性价比） | `wan2.6-t2v` / `wan2.6-i2v(-flash)` / `wan2.6-r2v(-flash)` | T2V/I2V **2–15 秒**<br>R2V **2–10 秒** | **仅 720P / 1080P**（无 480P）<br>标准：720P ¥0.6 / 1080P ¥1.0<br>Flash：有声 ¥0.3/¥0.5；无声 ¥0.15/¥0.25 | R2V 最多 **5 份**（0–5 图、0–3 视频，合计 ≤5） | R2V 专用 **`character1`–`character5`** | ✅ 有独立字段（≤500 字） | `references/wan-2-6.md` |

> **其他同系兄弟型号速查**：
> - **Wan 2.7**（`wan2.7-t2v / i2v / r2v / videoedit`）：720P ¥0.6 / 1080P ¥1.0，30fps；R2V 引用语法已从 `characterN` 升级为 `图N / 视频N`；移除 `shot_type`，锁单镜改用首行写 `生成单镜头`；`wan2.7-i2v` 支持 `driving_audio`。
> - **HappyWan & Wan 3.0 端点硬规**：必须使用百炼业务空间专属域名（`{WorkspaceId}.{region}.maas.aliyuncs.com`），公共域名 `dashscope.aliyuncs.com` 仅用于 Wan 2.6 等旧代接口。
> - **通用运镜词库与模板**：`references/prompt-templates.md`。

---

## 二、全系列通用铁律（融合官方文档 + 第三方实测）

1. **拒绝“关键词堆砌（Tag Soup）”**：禁用 `8K, masterpiece, best quality, trending on artstation` 等画图咒语；改用连贯导演语言写清「主体 + 环境 + 动作因果 + 运镜 + 光影 + 声音」。
2. **动作必须有因果链与状态约束（防静止 & 防机械重复）**：
   - 写出“起始姿态 → 过程互动/物理反馈 → 结束定格”；
   - 第三方实测避坑：15–45s 长镜头容易在切镜时出现“强迫性重复小动作”（如反复摸衣领/按耳机），需加状态约束（如 `非交互时双手自然下垂，不做出多余触碰动作`）。
3. **单镜头 vs 多镜头必须显式控制**：
   - **锁单镜**：HappyWan 写 `不要切镜，一个连续长镜头`；Wan 3.0 / 2.7 首行写 `生成单镜头` / `一镜到底`；Wan 2.6 设 `shot_type: "single"`。
   - **多镜头**：按连续不重叠的时间段或 `镜头 1 / 镜头 2` 拆段；Wan 2.6 必须同时开 `prompt_extend: true` + `shot_type: "multi"`（且 `shot_type` 优先级高于正文）。
4. **图生视频（I2V）与首尾帧减法原则**：
   - 首帧已锁定人物外貌与静态布景，70%–80% 篇幅写**动态演变、次级运动（风/水/光影）、运镜轨迹与同步声音**；
   - **严格互斥红线**：HappyWan 与 Wan 3.0 的**首尾帧（`first_frame`/`last_frame`）与 `reference_*` 多模态参考互斥**，不可混传。
5. **严格按目标模型选用正确的引用符号（禁混用！）**：
   - **HappyWan**：`@图1` / `@视频1` / `@音频1`（或 `图1`）；
   - **Wan 3.0 / 2.7**：`图1` / `视频1` / `音频1`；
   - **Wan 2.6 R2V**：`character1`–`character5`（每份参考仅含单个主体，跨镜头保持角色核心描述词完全一致防换脸）。
6. **原生声音层级 + 防乱加戏声明**：
   - HappyWan 与 Wan 3.0 默认 `audio: true`（且**开关 `audio` 价格完全相同**）；仅 `wan2.6-*-flash` 关音频可省一半费用。
   - **防自动加台词/配乐/字幕**：不需要时必须在正文末尾明写 `无台词，无背景音乐，无字幕`（HappyWan 需遵循专属声音符号 `「」` / `{}` / `「<>」`）。
7. **试片省钱策略（实测共识）**：
   - HappyWan / Wan 3.0 的 30–45s 1080P 单条成本高且无免费额度，先用 **480P/720P + 8–15s** 测通构图、运镜与角色一致，再拉满 30–45s 1080P/4K。
8. **纯净度红线**：最终交付的 Prompt 代码块内严禁出现 emoji、注释符号、`--ar` 等非百炼参数。

---

## 三、统一交付格式

```markdown
**目标模型**：<HappyWan / HappyWan Prime / Wan 3.0 / Wan 2.6> ｜ **任务模式**：<文生 / 首帧 / 首尾帧 / 全模态参考 / 视频编辑 / 延长>
**素材顺序与职责映射**（含参考素材时保留）：
- `@图1` / `图1` / `character1`：<具体职责与保留边界>
- `@视频1` / `视频1`：<运镜/动作参考 或 原片编辑>

**可直接使用的提示词（Prompt）**：
```text
<严格符合该模型官方语法、声音符号与正/负向规则的纯净提示词>
```

**负向提示词（Negative Prompt）**（仅 Wan 2.6 保留此块；HappyWan 与 Wan 3.0 无独立字段，负向约束已直接写入上方正文）：
```text
<≤500 字精炼负向短词>
```

**推荐参数设置（阿里云百炼 / Ark 工作台）**：
- 分辨率：`480P` / `720P` / `1080P` / `4K`（注明模型实际支持的档位） ｜ 画幅：`adaptive` / `16:9` / `9:16` 等 ｜ 时长：`2–45s` / `2–30s` / `2–15s`
- 专属开关：如 `reference_task_type`（HappyWan）、`prompt_extend`（Wan 3.0/2.6）、`shot_type`（Wan 2.6）、`audio`

**实操避坑提醒**：<1~2 条与本次任务强相关的官方硬规或实测避坑>
```

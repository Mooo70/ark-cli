# MiniMax H3（V2 商业 API）官方完整写作手册与高阶结构化规范

本手册直接整理自 MiniMax 官方飞书文档 **《MiniMax H3 使用手册》**、**《MiniMax H3 - 视频扩写 Prompt 写作全能指南》** 及权威社区实测。

---

## 一、日常中文提示词三段式（《MiniMax H3 使用手册》）

> **完整提示词 = `参考素材说明`（无素材时省略） + `核心创意` + `画面与声音过程说明`**

1. **参考素材说明**：按 `content[]` 上传顺序使用 **`@图片1`、`@音频2`、`@视频3`**，明确说明每个素材的用途（人物参考 / 物体参考 / 场景参考 / 关键帧 / 音色参考 / 故事版 / 风格参考 / 构图参考 / 音频复用 / 动作参考 / 运镜参考 / 视频编辑）。
   - 做音频复用或音色克隆时，若对台词/歌词准确度要求高，**必须把逐字台词/歌词写进提示词**。
2. **核心创意**：用 1 句话锁死 `主体 (Who/What) + 地点 (Where) + 事件 (Doing what) + 题材/风格 (Genre/Style)`。
3. **画面过程 + 声音分流**：
   - 按时间顺序描述动作因果与运镜（避免瞬间剧烈位移导致脸越动越歪）；
   - 明确分流 **环境音/动作拟音 + 说话人/台词 + BGM**，避免模型生成电子电流杂音或乱加人声。

---

## 二、高控导演结构化 IR 写法（《MiniMax H3 视频扩写 Prompt 写作全能指南》）

适用于 `MiniMax-H3` 极致可控多镜头、多角色对白或与 `POST /v2/h3_context_ir` 协同：

### 1. 基础三段式（T2VA / I2VA / FL2VA / L2VA）
- 首尾帧/图生首行可选对齐指令（空一行接正文）：
  - 首帧 I2VA：`For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.`
  - 首尾帧 FL2VA：分别对齐 `<Picture 1>` 至 `0.00-second mark`、`<Picture 2>` 至 `S.SS-second mark`，正文聚焦连续运动路径。
- 三大字段：
  ```text
  integrated_multimodal_description: [Shot 1] Visual style and framing... Subject action... (S1) says: <d>[Chinese] 精确台词内容。</d> [Shot 2] At 00:04.500, the camera cuts to...

  overall_soundscape: 1–4 English sentences describing ambient sound, foley, and non-verbal human sounds (write N/A only if completely silent).

  non_diegetic_music: 1–3 English sentences specifying instruments, tempo, rhythm, and dynamics for off-screen score (write N/A for no background music).
  ```

### 2. 全模态参考六段式（Ref2VA，主体/多图/视频/音频混合）
正文叙述用英文，`<d>` 内对白/歌词及画面内文字 `"..."` **保留原始语种不翻译**：
1. `subject_definitions`：定义 `<Subject N>`、`<Picture N>`、`<Video N>`、`<Audio N>`（视频与音频即便来自同一文件也独立编号）。
2. `summary`：方括号任务类型标签，如 `[reference generation]`、`[keyframe completion]`、`[video editing]`、`[video continuation]`、`[audio reuse]`、`[audio reference]`（可用 ` + ` 组合）。
3. `retention_analysis`：使用固定英文保留度标签——视觉：`fully_preserved` / `partially_preserved` / `attribute_transfer` / `weak_reference`；音频：`fully_copy` / `partially_copy` / `reference`。
4. `detailed_description`：全局风格 1–2 句后接 `[Shot 1]`…，行内嵌入 `<Subject N>`、`(S1)`、`<d>`。
5. `overall_soundscape`
6. `non_diegetic_music`

### 3. H3 专属运镜、对白与画面文字规则
- **运镜公式**：**Movement + Amplitude + Speed**（如 `Push In with small amplitude at slow speed`；标准动作词：`Zoom In/Out`、`Push In/Pull Out`、`Pan Left/Right`、`Truck Left/Right`、`Tilt Up/Down`、`Pedestal Up/Down`、`Arc Shot`、`Tracking Shot`、`Static Shot`、`Shake Slightly/Strongly`、`POV`、`Roll Clockwise/Counterclockwise`）。
- **说话人与对白**：固定说话人编号 `(S1)`、`(S2)`（合唱 `(S1,S2)`），原语种逐字包在 `<d>[Language] 文本</d>` 中；画外音写 `says in an off-screen voiceover`（若角色在画面内需显式加 `while his/her lips remain completely closed`）；跨切镜台词在切点加 `<scenetrans>`，结尾截断加 `<cutoff>`。
- **画面文字**：招牌/屏幕/字幕用英文双引号 `"..."` 保留原语言。

---

## 三、官方与社区实测避坑清单

1. **首尾帧与多模态参考互斥**：V2 接口中 `first_frame`/`last_frame` 不可与 `reference_image`/`reference_video`/`reference_audio` 同时传入。
2. **首尾帧一致性铁律**：首尾帧的景别、服装与光照应尽量连贯（不要首帧特写夕阳、尾帧突变冷夜全景），否则中间过渡容易变形。
3. **`MiniMax-H3-Lite` 的 `adaptive` 坑**：Lite 在 R2V 模式下不支持 `ratio: "adaptive"`，必须指定明确画幅（如 `16:9` / `9:16`）。
4. **`MiniMax-H3-Max` 两个专属坑**：最短时长为 **5s**（不支持 4s）；不能单传 `last_frame`，必须配 `first_frame`；且只有前 **2 张**参考图免费（其他 H3 为前 5 张免费）。
5. **768P → 2K 省钱升清**：`MiniMax-H3` 直接出 2K 要 ¥0.80/s，可以先出 768P（¥0.50/s）验片，满意后用 `video_regeneration`（¥0.30/s）升清 2K，总成本一致（¥0.80/s）但大幅减少废片浪费！

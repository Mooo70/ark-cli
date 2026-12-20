# Runway 四大自研模型官方一手写作细则与实战避坑（v2.0.0）

整理自 Runway 官方开发者文档（`docs.dev.runwayml.com`）、Runway Help Center（`help.runwayml.com`）与影视社区实测。

---

## 一、Gen-4.5（`gen4.5`）文生与图生写作细则

- **T2V 比例限制**：`gen4.5` 文生视频仅支持 `1280:720` (16:9) 和 `720:1280` (9:16)；需要 `1:1` / `4:3` / `3:4` / `21:9` (`1584:672`) 时必须走 **I2V（提供首帧图）**。
- **官方时间轴节拍语法**（多动作连续演进）：
  ```text
  Medium close-up shot of a young woman standing by a rain-streaked café window in warm amber tungsten light.
  [00:00 through 00:02] Looking softly out the window, then slowly turns her head toward the camera with a subtle confident blink.
  [00:02 through 00:05] Slow dolly-in toward her eyes as warm bokeh reflections gently shift across the glass behind her.
  ```
- **官方标准运镜词库（Gen-4.5）**：
  - 景别：`Macro` / `Extreme close up` / `Close up` / `Medium` / `Full` / `Wide` / `Extreme wide` / `Establishing`
  - 视角：`Aerial` / `High angle` / `Low angle` / `Bird's eye view` / `Worm's eye view` / `Over the shoulder` / `POV`
  - 构图：`Leading lines` / `Frame within frame` / `Symmetrical` / `Negative space`
  - 运动：`Pan` / `Tilt up/down` / `Dolly` / `Push in` / `Pull back` / `Truck` / `Tracking` / `Pedestal` / `Crane/Jib` / `Orbit` / `Arc` / `Zoom` / `Crash zoom` / `Whip pan` / `Handheld` / `Steadicam` / `Gimbal` / `Static`
  - 焦点：`Deep focus` / `Soft focus` / `Rack focus` / `Shallow focus`
- **社区省钱工作流**：前期测构图与动态先用 `gen4_turbo`（5 credits/s），锁定首帧和运镜后再切 `gen4.5`（12 credits/s）出最终高质感成片。

---

## 二、Aleph 2.0（`aleph2`）上下文视频编辑规范

- **端点**：`POST /v1/video_to_video`（源视频 ≤30s、≤30fps；最低计费 56 credits）。
- **核心提示词公式**：
  > **`[Edit Verb: Add / Remove / Replace / Change / Relight / Restyle]` + `[Target & Exact Location]` + `[Preservation Clause]`**
- **实战范例**：
  - 换背景：`Replace the modern office background behind the speaker with a warm sunlit wooden library. Keep the subject, facial expressions, clothing, and camera motion unchanged.`
  - 重打光：`Relight the entire scene into dramatic golden hour sunset light coming from the right, casting long warm shadows across the floor while preserving the subject's motion and camera angle.`
  - 像素级精准改衣/换道具：导出原片第一帧用生图工具改好后作为 `keyframes`（`seconds: 0`）传入，再配简短编辑指令。
- **避坑**：避免输入严重运动模糊、极暗噪点或剧烈晃动的源视频；不要要求脱离原片光流的大结构瞬移变形。

---

## 三、Act-Two（`act_two`）无标记角色表演驱动规范

- **端点**：`POST /v1/character_performance`（5 credits/s）。
- **驱动视频（`reference`）铁律**：
  1. 必须 **3–30 秒一镜到底（无任何跳切剪辑）**；
  2. 画面中**仅限单人**，构图保持**胸部以上或半身**（最远不超过腰部）；
  3. 正脸清晰、光线均匀、手部不遮挡面部、不剧烈甩头、不做吐舌等极端五官变形。
- **参数建议**：
  - `bodyControl`: 需要同步肩膀与手势动作时设 `true`，纯面部微表情特写设 `false`；
  - `expressionIntensity`: `1–5`（默认 `3`；写实细腻表演建议 `2–3`，夸张卡通角色可拉至 `4–5`）。

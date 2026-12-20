# Runway Gen-4 / 4.5 英文运镜词库与正向转译表

## 一、Runway 官方高响应度英文运镜词

| 运镜类型 | 推荐英文表达 | 视觉效果 |
|---|---|---|
| 绝对静止机位 | `Static locked-off tripod shot. The camera is entirely motionless for the duration of the scene, with movement only occurring from the subject.` | 杜绝广角漂移，适合空镜与人物进出画 |
| 缓推 | `Slow dolly-in toward the subject` | 稳定推进，带真实空间视差 |
| 缓拉 | `Smooth dolly-out revealing the full environment` | 结尾拉开交代大场景 |
| 平移横摇 | `Slow horizontal pan left / right` | 固定机位水平扫景 |
| 俯仰纵摇 | `Gentle vertical tilt upward / downward` | 交代建筑高度或人物全身 |
| 跟拍 | `Smooth tracking shot moving alongside the subject` | 行走、奔跑、车拍跟镜 |
| 弧线环绕 | `Steady sweeping horizontal arc around the subject` | 英雄出场、产品展示 |
| 焦点切换 | `Subtle rack focus from foreground to background` | 电影叙事焦点转移 |

---

## 二、正向转译速查（杜绝负向词污染）

| ❌ 错误负向写法（Runway 禁写） | ✅ 正确正向转译 |
|---|---|
| `no shaking, no jitter` | `steady, locked tripod framing` |
| `blur-free, not out of focus` | `crisp, sharp focus with clean optical clarity` |
| `no people in the background` | `empty, quiet street in the background` |
| `no distortion, no morphing` | `natural, physically consistent motion` |
| `don't move the camera` | `the camera remains completely stationary throughout` |

---

## 三、常见问题排查

| 翻车现象 | 根因 | 修复办法 |
|---|---|---|
| `gen4_turbo` 报缺少图片 | Gen-4 Turbo 仅支持 I2V | 上传一张完整场景首帧图，或改选 `gen4_5` 跑 T2V |
| 人物变成静止纸片轻微晃动 | I2V 复述了太多静态外观，没写动作推进 | 删掉外貌静态描述，明确写出动作起止与环境次级运动（风、光影、烟雾） |
| 固定机位自己慢慢飘移 | 只写了 `static shot` 不够强 | 换成完整锁机位句：`The camera is entirely motionless for the duration of the scene, with movement only occurring from the subject.` |

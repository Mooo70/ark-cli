# ark — 火山方舟 Seedance 命令行出片工具

零依赖 Node.js CLI。一条命令调 Seedance 2.5 出视频，不用订阅任何平台。

```
ark video "夜晚东京街头，霓虹倒影，镜头缓慢推进" -R 480p -d 5
```

## 安装

需要 Node.js ≥ 18。不需要 `npm install`，本项目零依赖。

```bash
cd ark-cli
npm link            # 全局注册 ark 命令（也可直接 node bin/ark.js ...）
```

## 配置 API Key

1. 打开 https://console.volcengine.com/ark/region:ark+cn-beijing/overview ，先完成**实名认证**
2. **账户充值**：视频模型开通要求**账户可用余额达到 200 元**（首页右上「账户充值」，规则见下一节）
3. 左侧 **开通管理 → 视觉模型**，逐个点开通 `Doubao-Seedance-2.5`（可勾「全选及自动开通新增模型」）
4. 左侧 **API Key 管理 → 创建 API Key**，复制
5. 存进本地：

```bash
ark config set api-key sk-你的key
# 或者：export ARK_API_KEY=sk-...
```

> Key 存在 `~/.ark/config.json`，权限 600，不进仓库。

## 200 元门槛到底是什么

**不是充值套餐，也不是「买一次全场通票」，而是视频模型的开通保证金。**

| 问题 | 官方规则 |
|---|---|
| 200 元是费用吗 | 不是。它是「可用余额需达到 200」的**开通条件**，钱还在你账上，按量后付费实时扣 |
| 覆盖哪些模型 | 只覆盖 **Seedance 视频系列**：2.5 / 2.0 / 2.0-fast / 2.0-mini |
| 其他模型要吗 | **不要**。语言（Doubao-Seed）、图像（Seedream）、语音都是开通即用，各有免费额度：文本 50 万 token/模型、Seedream 50–200 张、TTS 5000 字符 |
| 充一次能开几个 | 一个账号充 200 元，同时满足整个 Seedance 系列的开通条件；但**每个模型仍要在「开通管理」里单独点开通** |
| 能提现吗 | 模型处于开通状态时，余额中**不超过 200 元的部分锁定不可提现**；关闭模型实例后可提现 |
| 200 元能用多久 | 纯 480p 无声约 297 秒成片 ≈ 37 条 8 秒片（0.672 元/秒）；1080p 只够 53 秒 |

三种满足门槛的方式（任选其一，不必都买）：

| 方式 | 门槛 | 有效期 | 适用范围 |
|---|---|---|---|
| 账户余额（推荐） | 可用余额 ≥ 200 元 | 长期 | 可抵扣火山引擎全部产品 |
| 节省计划 | 买 ≥200 元专属递减型 | 200 元档 30 天；500/1000 元档 90 天 | 抵扣方舟**全部**模型（含语言/图像/语音） |
| 资源包 | 买 ≥200 元模型资源包且有余额 | 90 天 | **只抵单一模型** |

> 官方没有写明「余额跌破 200 会自动停用」；已开通的实例一般保留，但余额不足时请求会扣费失败。留 20–50 元余量最稳。
> 少数模型处于「邀测中」，无法自助开通，只能提工单。

### 其他模型会不会吃掉这 200 元

**会。那 200 元是账户通用余额，不是视频专用押金**——只要模型处于「已开通」状态且赠送额度用完，任何方舟模型都从同一个钱包扣。

| 模型状态 | 免费额度用完之后 | 动余额吗 |
|---|---|---|
| **未开通**（默认） | 调用被拒，提示额度已耗尽 | **不动**，停住 |
| **已开通**（你点了开通 / 勾了「自动开通新增模型」） | 自动转按量后付费 | **会扣**，扣到 0 为止 |
| 安心体验模式开启 | 接近额度即暂停服务 | 不动，但**视频模型也会一起停**，等于没法出片 |

所以防扣钱只有两招：

1. **只开通 Seedance，其他模型一律留在「未开通」**——用完白嫖额度就自然停，不会扣钱。
2. 给已开通的模型设**模型用量上限**（开通管理页），到上限自动暂停服务。

`ark account`（待实现）就是用来一眼看余额、开通状态和剩余免费额度的。

> 免费额度只抵 token/张数/字符，**抵不了联网插件、知识库**这类调用；开了这些即使有额度也会照常计费。

## 账户体检（`ark account`）

余额和开通状态**只能拿 Access Key 查**，方舟 API Key 不行——前者是云账号凭证，后者只够调模型。

```bash
# 一次性配置（AK/SK 存 ~/.ark/config.json，权限 600）
ark config set access-key <AK>
ark config set secret-key <SK>

ark account          # 余额 + 门槛 + 每个视频模型的开通状态与免费额度
ark account --json   # 同一份数据，给脚本/网页用
```

Access Key 在 https://console.volcengine.com/iam/keymanage 创建（建议建 IAM 子用户并只授予方舟权限，别用主账号 AK）。

输出长这样：

```
凭证      ~/.ark/config.json
账户      2100xxxxxx · CNY
可用余额  ¥ 213.50
明细      现金 213.50 · 冻结 0.00 · 欠费 0.00 · 信控 0.00
开通门槛  ✅ 可用余额 ≥ 200 元（余量 ¥13.50）
锁定      其中 ¥200.00 在模型开通期间不可提现
出片能力  ≈ 317 秒 480p 成片（约 39 条 8 秒片）

模型开通
  ✅ Doubao-Seedance-2.5      已开通   免费额度 —
  ⬜ Doubao-Seedance-2.0      未开通   免费额度 —
```

实现上不依赖任何 SDK：`src/sign.js` 用 `node:crypto` 实现了火山签名 v4（`Credential=<AK>/<date>/cn-beijing/<service>/request`），
分别打费用中心的 `QueryBalanceAcct`（`service=billing`）和方舟管控面的 `ListModelActivations`（`service=ark`），
两条链路任一失败都会保留另一部分结果，不会整条命令挂掉。

网页控制台左侧也有一张「账户」卡，点「查询」拉同一份数据。

## 出第一条视频

```bash
# 最省：8 秒 480p 无声，约 5.4 元
ark video "一只橘猫在草地上追蝴蝶，阳光透过滤叶，慢镜头" -R 480p -d 8 --mute

# 图生视频（首帧）
ark video "女孩睁开眼睛，温柔地看向镜头" -i ./girl.png -R 480p -d 5

# 首尾帧衔接
ark video "镜头从日出推进到日落" -i sunrise.png --last-frame sunset.png

# 视频编辑（删掉 BGM）
ark video "去掉背景音乐" --video ./clip.mp4 --task-type edit

# 先试片再出正式片：样片模式只出 480p
ark video "产品旋转展示" --draft -d 5
```

产物落在 `./output/<提示词>-<时间戳>.mp4`。

## 常用命令

| 命令 | 作用 |
|---|---|
| `ark ui` | **启动本地网页控制台**，浏览器里填提示词点按钮出片 |
| `ark video "<提示词>" [选项]` | 建任务 → 轮询 → 下载 |
| `ark tasks` | 查云端任务列表（关掉页面也还在） |
| `ark task <任务ID>` | 查询/继续等待某个任务 |
| `ark cancel <任务ID>` | 取消排队中的任务 / 删除记录 |
| `ark prompt "<粗糙描述>"` | **按 Seedance 方法论把描述重写成标准提示词**（不消耗视频额度，只花对话 token） |
| `ark models` | 列出模型、Model ID、分辨率、时长、单价 |
| `ark account` | **查真实余额、200 元门槛、各模型开通状态与免费额度**（需 Access Key） |
| `ark cost -R 480p -d 8` | 只算钱，不发请求 |
| `ark config set api-key <KEY>` | 保存 Key |
| `ark video ... --dry-run` | 打印请求体，不真发 |
| `npm run selftest` | 离线自检（45 项断言） |

### 提示词优化（`ark prompt` / 网页「✨ 优化提示词」）

方法论写在 `docs/prompt-pe.md`，是 system prompt 的唯一来源 —— 觉得改得不对就改这个文件，不用碰代码。
同一条链路两个入口：网页按钮会把当前分辨率/画幅/时长/素材一起带给模型。

```bash
ark prompt "公园里一只猫玩球，天气晴朗" -R 720p -d 10   # 先优化，再拿去出片
ark prompt --list          # 内置对话模型 + 当前生效的是哪个
ark prompt "..." --llm doubao-seed-2.0-mini            # 换模型（最省）
```

`~/.ark/config.json` 的 `promptModel` 或环境变量 `ARK_PROMPT_MODEL` 也能改默认模型。
对话模型需在方舟控制台「开通管理」里单独开通，未开通会明确提示，不会影响视频/生图。

`ark video --help` 有完整参数表（含高级选项）：

| 高级参数 | 作用 |
|---|---|
| `--seed 42` | 固定随机种子，同参数可复现 |
| `--camera-fixed` | 锁定机位 |
| `--output-format mov` | 输出 mov（H.264+yuv444p，编辑/延长推荐） |
| `--return-last-frame` | 同时返回尾帧图，拼接下一段 |
| `--callback-url <URL>` | Webhook 回调，替代轮询 |
| `--expires 7200` | 任务超时阈值（秒，3600–259200） |
| `--priority 3` | 调度优先级 0–9 |
| `--safety-id <值>` | 终端用户标识 |
| `--draft-from <任务ID>` | 用样片出正式片 |

## 样片两段式（省钱打法）

```bash
ark video "产品旋转展示" --draft -d 5              # 480p 样片，先看构图动作
ark video --draft-from cgt-xxxx -R 1080p           # 满意后用样片 ID 出正式片
```

网页上更直接：样片出片后，结果卡片会冒出「用这个样片出正式片」按钮。

**两条必须记住的规则**（官方原文见 `docs/seedance-2-5.md` §10）：

1. **`--draft` 只出 480p**。传 `-R 1080p` 不会变成 1080p，代码会直接按 480p 提交，界面上大号金额也按 480p 算。
2. **第二步必须显式给分辨率**。平台的复用清单是 `model / text / image_url / generate_audio / seed / ratio / duration / camera_fixed`，
   **没有 `resolution`**——不传就落回模型默认值（720p），两步的钱都花了却拿到 720p。

所以网页上的分辨率选项在勾了样片之后，含义变成「**正式片档位**」：本次提交仍固定 480p，
费用卡片分两行显示「样片 ¥X」与「正式片 ¥Y（另计）」。样片开关也会跟着模型能力走——只有 Seedance 2.5 能勾，换模型自动取消。

## 网页控制台

```bash
ark ui            # 默认 http://127.0.0.1:5173
ark ui --open     # 启动后自动用默认浏览器打开
```

**Windows 双击就能用**：项目根目录的 `start-ui.bat`，固定 18080 端口、自动开浏览器，关窗口即停止。任务栏/桌面的 **Ark 工作台 A 图标**（`launch-workbench.vbs`，纯 ASCII）每次点击都会：结束旧的 `ark.js ui` node 进程 → 用最新代码重启 → 等 18080 就绪后打开浏览器。启动失败会弹提示框，改用 `start-ui.bat` 看黑窗口报错。

**热重启（不用点图标）**：服务已就绪时，`POST http://127.0.0.1:18080/api/server/restart` 即可让控制台原地换上新代码——旧进程先回 200，关掉旧监听后 detached 直接派生新 node，自己留作看门狗轮询 `/api/state` 的 `pid` 确认新进程健康（约 1s，失败重试一次）才退出；日志 `.relaunch.log`。浏览器 Ctrl+F5 就生效（`--open` 被过滤，不会多开标签页）。改 `web/index.html` 连热重启都不用，刷新即生效（每次请求读盘）。

> 维护者注意：**不要用工具会话（PowerShell Start-Process / 后台 Bash）给用户起常驻服务**——这类子进程随会话结束被回收，用户刷新就会 `ERR_CONNECTION_REFUSED`。服务由用户会话里的 A 图标 / `start-ui.bat` 启动后，改 `src/` 走 `POST /api/server/restart` 热重启（新进程是旧服务在用户会话里派生的，不随工具会话回收），不要杀进程另起；只有服务没在跑时才请用户点图标。

**重复启动会复用已有实例，不再偷偷换端口**：如果目标端口上已经有一个 ark 控制台在跑，第二次启动只打印它的地址、pid 和模型数量，然后退出——
不会再起第二个进程，也不会把浏览器带到另一个端口上。

> 这条是踩过坑的：旧版本遇到端口占用会静默 `+1` 并打开浏览器，结果是"浏览器里是新前端、服务端跑的是旧代码"，
> 页面上怎么看都少一个模型，实际是连到了另一个进程。现在端口被占用只有两种结果：**复用**（占用者是 ark）或**明确提示换端口**（占用者是别的程序）。

页面左侧「运行状态」卡片里有一行 **实例**：`127.0.0.1:18080 · pid 127700 · 14:24 启动`。
看到它就能确认自己连的是哪个进程；模型没更新时先看这行，比翻代码快。

控制台是本地服务，不是网页托管：**每次用之前要先把它启动起来**，退出终端（或关掉那个黑窗口）服务就停了，再访问会显示无法连接。
想让它常驻可以建一个快捷方式把它放到启动目录，或者用 `start /min` 后台跑。

浏览器里可以做：填提示词、选分辨率/时长/画幅（每个按钮带单价，时长支持「+ 自定义」输入 4–30 之间任意秒数）、拖入首帧尾帧图、
上传参考图（≤30 张）、选本地参考视频/参考音频或填其公网 URL、选任务类型（参考生视频/视频编辑/视频延长）、
开关音频与样片模式、实时看任务状态与耗时、产物直接在页面里播放并可下载。
左下角能直接粘贴保存 API Key，不用回终端。

顶部有「视频 / 生图」两个 tab，生图那一半见下面的「生图（Seedream）」一节。

参考视频/音频区的入口在区块标题右侧（「+ 选本地视频」/「+ 选本地音频」），也可以直接把文件拖进那一块。
加进来的条目点一下就地展开播放器预览，右侧显示「本地/URL · 文件大小」，点 `×` 移除。

**提示词模板与内置预设**：下拉里分两组。「内置预设」是白模参考 / 绿幕生成 / 绿幕换实景三条，
选中会同时套用提示词骨架和参数（任务类型、画幅、时长、原生音频、输出格式），日志里会列出改了哪几项，
高级参数区会自动展开；这三条不可删除也不可覆盖，要改成自己的版本就点「+ 存为模板」另存。
「我的模板」是你自己存的，同名再存会更新内容，「删除」移除选中项。
模板存在浏览器 `localStorage`（`ark.templates.v1`），只在本机、不上传、不进仓库。

**参考视频预检**：加进来的视频会立刻调本机 `ffprobe` 读参数，右侧显示 `12s · 1080×1920 · 30fps ✓`
这样的徽标，超出官方限制会标红并列出原因。细节见下面的「白模参考与绿幕编辑」。

控制台和 CLI 走同一套 `src/` 代码，`ark ui` 只是外壳。

## 无限画布

控制台首页左侧「打开画布 →」，或直接访问 `http://127.0.0.1:18080/canvas`。同一个 `ark ui` 服务，同一份 `src/`，不用另开进程。

画布是**编排层**：生图节点调 `POST /api/image`（同步），视频节点调 `POST /api/video` 拿任务 ID 后轮询 `GET /api/task/:id`。参数校验、计费、落盘全走和 CLI 完全相同的代码，不会出现"终端能跑、页面跑不了"。

| 动作 | 操作 |
|---|---|
| 新建节点 | 顶栏按钮，或空白处右键 |
| 平移 / 缩放 | 空白处拖动 / 滚轮（以鼠标位置为锚点） |
| 建连线 | 从节点右侧圆点拖到目标节点任意位置 |
| 改连线语义 | 点连线 → 右侧面板选首帧 / 尾帧 / 参考图 |
| 框选 / 多选 | 空白处拖出选框 / Shift 点选 |
| 删除 | 选中后按 `Delete` |
| 跑节点 | 节点右上「运行」 |
| 撤销 / 重做 | 顶栏，或 `Ctrl+Z` / `Ctrl+Y` |
| 复制 / 复制分支 | 顶栏，或 `Ctrl+D` / `Ctrl+Shift+D` |
| 分组 / 解组 | 多选后点顶栏「分组」，或 `Ctrl+G`；分组可整体折叠 |
| 自动排列 | 顶栏「自动排列」，按连线方向整理并自动适应视图 |
| 保存 / 打开 | 顶栏（`Ctrl+S`）；编辑中会自动保存，刷新后可恢复 |

**节点类型**：文本（连到生成节点会拼进 prompt）、生图、视频、便签。
便签只留在画布里，不参与生成输入。新增节点会自动避让已有节点，节点也可单独折叠。

每次生图或视频运行都会新增一个**版本**，不会覆盖上一次结果；可在节点和右侧属性面板切换版本，并查看任务 ID、状态、耗时、费用和完整错误。失败版本可直接重试。生图节点出多张图时点选一张为"主图"，视频节点会自动带回尾帧——尾帧连下游节点就是续拍。

视频任务提交后会保存任务 ID。刷新页面会继续轮询；即使本地 `ark ui` 重启，首次查询也会按任务 ID 从官方接口恢复状态，且只恢复查询，**不会重复 POST 或重复扣费**。

**存档**：编辑中的快照先保存在浏览器 `localStorage`（`ark.canvas.autosave.v2`），手动保存后写入 `canvas/*.json`；按名字存、按名字读，服务端对文件名做消毒防路径穿越。
画布本身不含产物，产物仍在 `output/`。

### 参考素材的两种传法

| 素材 | 网页 | CLI | 建议 |
|---|---|---|---|
| 首帧 / 尾帧 | 拖入图片 | `-i` / `--last-frame` | 本地文件走 base64，≤30MB |
| 参考图 | 点「+ 添加」多选 | `-r` 可重复 | ≤30 张，多了用 URL |
| 参考视频 | 标题行「+ 选本地视频」（≤10MB）或拖入，也可填 URL | `--video` 可重复 | **大文件必须 URL**：请求体上限 64MB |
| 参考音频 | 标题行「+ 选本地音频」（≤10MB）或拖入，也可填 URL | `--audio` 可重复 | 同上 |

> 本地视频走 base64 会撑爆 64MB 上限，正确做法是先传到对象存储（火山 TOS / OSS / 任意图床）拿公网直链。
> Seedance 2.5 不支持含真人人脸的参考图/视频。

## 生图（多厂商：Seedream / 百炼 / 海螺 / 可灵 / Runway / 智谱 / 混元 / Vidu / 硅基流动 / Grok / Flux）

方舟、百炼、海螺、智谱、混元、硅基流动、Grok 是**同步接口**（一次请求等到图）；可灵、Runway、Vidu、Flux（Black Forest Labs）是**异步任务**（提交后轮询），但对外都走同一套 `ark image` 与 `/api/image`，产物统一落到 `output/images/`。

```bash
# 方舟 Seedream（默认）
ark image "一只绿色奶蛙玩偶，纯白背景，柔和顶光，产品摄影" --size 2K --ratio 1:1
ark image "四种配色的奶蛙" -n 4               # 连发 4 次，实打实 4 张
ark image "保持造型，把背景换成浅灰渐变" --ref ./奶蛙.png

# 其他厂商（先在网页「设置 → 多厂商 API 密钥」或 ark config set 配好 Key）
ark image "一只红苹果" -m qwen3pro --size 1K --ratio 1:1        # 阿里云百炼 Qwen-Image 3.0 Pro
ark image "手办模型" -m wan2.7-image-pro --size 2K              # 通义万相 2.7 Image Pro
ark image "把苹果换成青苹果" -m h3image -r ./apple.jpg --size 1K  # 海螺 H3-Image（图生图）
ark image "电影海报" -m kling-image-4.0 --size 2K --ratio 1:1   # 可灵 Image 4.0（2K/4K/8K）
ark image "霓虹街景" -m runway-gen4-image --size 1080p --ratio 16:9

# 新增五厂
ark image "中文标题海报" -m glm-image --size 1.5K --ratio 3:4    # 智谱 GLM-Image（纯文生图，中文排版）
ark image "透明素材" -m hyimage --size 2K                       # 腾讯混元 Hy-Image 3.5（可带 1–5 张参考图）
ark image "分镜首帧" -m viduq2 --size 2K --ratio 21:9           # 生数 Vidu Q2 Image（异步，最多 7 张参考图）
ark image "一只橘猫" -m kolors --size 1K --ratio 3:4             # 硅基流动 可图 Kolors（免费，1:1/3:4/9:16/1:2）
ark image "赛博城市" -m grok --size 2K --ratio 16:9             # xAI Grok Imagine 2.0（需代理）

# Black Forest Labs Flux（异步轮询，需代理 + bfl-key）
ark image "法式插画少女" -m flux --size 2K --ratio 3:4          # FLUX 3.1 Image（最多 10 张参考图）
ark image "分镜草稿" -m klein --size 1K --ratio 16:9            # FLUX 3 Image Klein（≈¥0.06/张，草稿）

# 多模型对比可跨厂商（每个模型各用自己的凭证与合法尺寸）
ark image "奶蛙玩偶" --compare seedream-5.5,qwen3pro,h3image --size 1K --ratio 1:1

# 只打印真实 endpoint / headers / body，不发请求也不花钱
ark image "测试" -m kling-image-4.0 --size 2K --dry-run
```

| 参数 | 说明 |
|---|---|
| `-m, --model` | `seedream-4.0`（默认）\| `5.5` \| `flash` \| `pro` \| `qwen3pro` \| `wan2.7-image-pro` \| `h3image` \| `kling-image-4.0` \| `kling-o1` \| `runway-gen4-image` \| `glm-image` \| `cogview-4` \| `cogview-3-flash` \| `hyimage` \| `hyimage30` \| `viduq2` \| `zimage` \| `zimageturbo` \| `qwenimage` \| `kolors` \| `grok` \| `flux` \| `klein` \| 完整 Model ID |
| `--size` | 按模型：`1K` / `1.5K` / `2K`（多数默认）/ `4K` / `8K` / `1080p`；也可直接写 `2048x1152` |
| `--ratio` | 按模型：`1:1`（默认）/ `3:4` / `4:3` / `9:16` / `16:9` / `3:2` / `2:3` / `21:9` / `auto`（可灵） |
| `-n, --n` | 张数；>1 时按张连发（每次请求 1 张），耗时线性增加 |
| `--compare` | 多模型对比，逗号分隔，至少 2 个，可跨厂商；失败的模型单独报错不影响其他 |
| `-r, --ref` | 参考图，可重复；上限按模型（方舟 10–14 / 百炼 3–10 / 海螺 16 / 可灵 10 / Runway 3 / 混元 3–5 / Vidu 7 / Grok 1；智谱与 Z-Image/Kolors 不支持） |
| `--format` | 按模型：`jpeg` / `png` / `webp` |
| `--watermark` | 加「AI生成」水印（方舟 / 百炼 / 智谱；硅基流动默认发 `X-Enable-Watermark: 0` 关掉平台强制角标，勾选才发 `1`） |
| `-o, --out` | 落盘目录，默认 `./output/images` |

### 模型与价格（元/张，参考）

| 厂商 | 模型 | 档位 | 价格 | 备注 |
|---|---|---|---|---|
| 方舟 | `seedream-4.0` / `5.5` / `5.0-flash` / `5.0-pro` | 1K–4K | 0.20 / 0.13 起 / 0.12 / 0.30 起 | 4.5 与 5.0-lite 已下线移除；5.5 输入图 0.05/张 |
| 百炼 | `qwen-image-3.0-pro` | 1K / 2K | 0.25 / 0.50 | ✓ 实测可用 |
| 百炼 | `qwen-image-3.0` / `2.1-pro` / `2.1-turbo` | 1K / 2K | 0.18 / 0.25 / 0.10 | 当前 Token Plan Key 报 404，需标准百炼 Key |
| 百炼 | `wan2.7-image` / `wan2.7-image-pro` | 1K / 2K | 0.20 / 0.50 | ✓ 实测可用 |
| 海螺 | `minimax-h3-image` / `-highspeed` | 1K / 2K / 4K | 0.14·0.15·0.45 / 0.23·0.24·0.86 | ✓ 文生图与 edits 均可用 |
| 可灵 | `kling-image-4.0` | 2K / 4K / 8K | 0.45 / 0.67 / 1.12 + 参考图 0.02 | ✓ 实测可用 |
| 可灵 | `kling-image-3.0-omni` / `kling-image-o1` / `kling-image-3.0` | 1K–4K | 0.20 起 | Omni / O1 实测可用；3.0 未真机验证 |
| Runway | `runway-gen4-image` / `runway-gen4-image-turbo` | 1080p | 0.58 / 0.14 | Key 有效但账户积分不足；Turbo 必须带 1–3 张参考图 |
| 智谱 | `glm-image` / `cogview-4` | 1K–2K / 1K | 0.10 / 0.06 | 纯文生图，单张；需新配 `zhipu-key` |
| 智谱 | `cogview-3-flash`（别名 `cogview3flash`） | 1K | **0（免费）** | 智谱免费文生图；配好 `zhipu-key` 后可零成本验证链路 |
| 混元 | `hunyuan-image-3.5` / `hunyuan-image-3.0` | 1K–2K / 1K | 0.20 / 0.15（估算） | TokenHub，同步单张；需新配 `hunyuan-key` 并开视觉模型后付费 |
| Vidu | `vidu-image-q2` | 1080p / 2K / 4K | 0.1875 / 0.25 / 0.3125 | 异步任务，0–7 张参考图；需新配 `vidu-key` |
| 硅基流动 | `qwenimage` | 1K / 1.5K / 2K | 0.30 | 1K 档按官方推荐 7 尺寸（最大 1664x928）；1.5K/2K 按比例自定义（≤2048）；代金券可抵（以结算为准） |
| 硅基流动 | `zimage` / `zimageturbo` | 1K / 2K | 0.30 / 0.10 | Z-Image 全容量版（支持 CFG / 负向词）/ Turbo 实测 ✓（1K 16:9→1280x720）；允许自定义 `image_size`，上限 2048² |
| 硅基流动 | `kolors` | 1K（固定 5 尺寸） | 0 | 实测 ✓ 免费（**账户余额必须 ≥0**，无 4:3/16:9） |
| xAI | `grok-imagine-image-2.0` | 1K / 2K | ≈0.29 / ≈0.43 + 参考图 ≈0.07 | 需新配 `xai-key` 且需代理 |
| Black Forest Labs | `flux-3.1-image`（别名 `flux`） | 1K / 2K / 4K | 0.22 / 0.43 / 2.02 起（按像素档，$0.030–0.280） | 异步轮询；最多 10 张参考图；需 `bfl-key` 且需代理；2026-12-31 前官方自动 25% off |
| Black Forest Labs | `flux-3-image-klein`（别名 `klein`） | 1K / 2K / 4K | 0.06 / 0.10 / 0.26（$0.009 / 0.014 / 0.036） | 5.6B 开源版，草稿 / 批量试稿首选；异步轮询 |

**尺寸怎么来的**：方舟/百炼的档位是「长边」，短边按比例折算，再夹到像素区间（1280x720 ~ 4096x4096）；海螺传 `aspect_ratio` + `area`；可灵传 `resolution`；Runway 固定 1080p 按像素比例映射；智谱按 32 对齐、混元按 16 对齐并带面积上限；Vidu 直接传 `resolution`；硅基流动按模型：Kolors 固定 5 个 1K 白名单（只有 1024x1024/960x1280/768x1024/720x1440/720x1280，**没有 4:3 / 16:9**）；Qwen-Image 的 `1K` 档用官方推荐 7 尺寸（1328x1328 / 1664x928 / 928x1664 / 1472x1140 / 1140x1472 / 1584x1056 / 1056x1584），`1.5K`/`2K` 档按比例自定义；Z-Image / Z-Image Turbo 直接按比例传宽高（CN 站不校验任意 `image_size`，官方总像素上限 2048×2048）。传错触发 400 时会自动读报错里的白名单换最近比例重试一次（400 不计费）；Grok 的 1K/2K 映射为 `resolution: 1k/2k`。**注意：硅基流动 CN 站 2026-12 已无 FLUX / Kontext 系列**（`/v1/models` 实测只有 Z-Image、Z-Image-Turbo、Qwen-Image 系、Kolors、MOSS-Image），文档站列的是国际站/旧清单，接之前先用 `/v1/models` 核一次。

**参考图**：本地文件会自动转成 base64/dataURL。百炼不能用内网/OSS 加速地址（会报 internal address）；海螺 edits 支持 data URI（总数 ≤16 张）；可灵 `refer_image` 用 dataURL 最稳；Runway 支持 HTTPS 或 ≤5MB data URI；混元 3.5 走 `messages` 的 `image_url`（≤5 张）；Vidu `images`（≤7 张）；Grok 带参考图自动改走 `/v1/images/edits`；Flux（BFL）`images` 数组（≤10 张，单张 ≤20MB）；硅基流动的 Z-Image 系 / Kolors 为纯文生图，不接受参考图。

**Seedream 实测踩到的坑**：

1. `doubao-seedream-4-0-250828` 已下线 → 404；当前主线是 `doubao-seedream-4-0-20260415`。
2. 接口**静默忽略不认识的参数**，所以「不报错」不等于「生效」：`seed` 不可复现；`max_images` 实际只回 1 张（张数靠客户端连发）；`output_format: png` 只有 5.0 系列支持。
3. **`sequential_image_generation` 对 5.0 pro / flash 是硬错误**：连 `"disabled"` 都不接受，必须整段省略；`buildImagePayload` 已按 `model.group` 控制。
4. **404 的模型会被记住**：网页下拉标「未开通」并自动切可用模型（localStorage `ark.image.unavailable.v1`）；成功一次后标记自动消失。

网页另一半：`ark ui` 顶部「生图」tab，参数与 CLI 一致，另外还有：

- **厂商 chips**：全部 / 火山 / 百炼 / 可灵 / 海螺 / Runway / 智谱 / 混元 / Vidu / 硅基流动 / Grok / Flux，按厂商过滤模型下拉（绿点=已配 Key，灰点=未配）；比例与尺寸档随后切换
- **提示词模板**：独立存一套（`ark.templates.image.v1`），和视频模板互不干扰
- **三种传图方式**：按钮选文件、`Ctrl+V` 直接贴剪贴板、把图拖进参考图格
- **产物三连**：每张图下方可「以此为参考」继续改、「用作视频首帧」、「用作视频参考图」
- **多模型对比**：勾 2–4 个模型并行出图（可跨厂商），未开通/失败会单独标注
- **历史记录**：提示词 + 模型 + 尺寸 + 张数 + 费用 + 当次成图；点一条会回填参数并把右侧图廊切回当时那批图（多模型对比按模型分组回放；改版前的旧记录只存参数，点它仍只回填）

更细的厂商路由、鉴权域名与真机验证记录见 `docs/skill/references/image-generation.md`。

**视频页代码未改动**，两套逻辑互不影响。

## 白模参考与绿幕编辑

Seedance 2.5 支持「白模参考」和「绿幕参考」，但 **API 没有专门参数**——`omni_reference_task_type` 只有 `auto / reference / edit / extend` 四个取值，`content.role` 只有 `first_frame / last_frame / reference_image / reference_video / reference_audio`。白模和绿幕都是「普通参考视频 + 特定写法的提示词」，靠模型语义识别。

所以这里做的是**预设**：把参数搭配、提示词骨架、素材要求固定下来，一键套用。

| 预设 | 用途 | 自动设置的参数 |
|---|---|---|
| `clay` 白模参考 | 3D 白模预演 → 实拍质感成片 | 参考生视频 · 画幅 adaptive · 时长跟随 · 关音频 · 输出 mov |
| `green-gen` 绿幕生成 | 出带纯绿背景的可抠像素材 | 自动判定 · 关音频 · 输出 mov（分辨率和时长自己定） |
| `green-edit` 绿幕换实景 | 绿幕素材补全环境，直接出成片 | 视频编辑 · 画幅 adaptive · 时长跟随 · 关音频 · 输出 mov |

```bash
# 白模：提示词留空，自动用骨架
ark video --preset clay --video ./白模.mp4 -R 720p

# 绿幕生成：提示词自己写主体和动作
ark video "五只奶蛙端着蛋糕直立行走" --preset green-gen -R 720p

# 绿幕换实景
ark video --preset green-edit --video ./green.mp4 -R 720p
```

显式写的 flag 永远优先于预设。也认中文别名 `白模` / `绿幕`。网页里在提示词框下方的下拉选「内置预设」，选中后提示词骨架和参数会一起套用，高级参数区会自动展开，日志里会列出改了哪几项。

预设默认关闭原生音频，要开加 `--with-audio`（网页里勾「生成原生音频」）。内置预设不能删除或覆盖，要改就「+ 存为模板」另存一份。

### 两个必须知道的坑

**1. 白模要在导出前清干净辅助元素**

轨迹线、坐标轴、相机锥体、网格会被模型当成场景物体一起渲染进成片，只留几何体本身。另外白模作为参考视频建议 5–10 秒，太长模型抓不住重点。

**2. 绿幕必须输出 mov**

`output_format: mov` 是 H.264 + **yuv444p** 色度采样；mp4 默认 yuv420 会在绿幕边缘产生色度溢出，抠出来一圈绿边。预设已自动切好 mov，不用手动改。

### 素材预检

参考视频加进网页时会调本机 `ffprobe` 读参数，按官方限制判断：

| 检查项 | 要求 |
|---|---|
| 时长 | 普通任务 2–30s，**编辑任务 4–30s** |
| 帧率 | 24–60 fps |
| 宽高比 | 0.4–2.5 |
| 像素总数 | 40.8 万 – 829.5 万 |
| 宽高边长 | 各 300–6000 px |
| 文件大小 | ≤200MB |

每条参考视频右侧会显示 `12s · 1080×1920 · 30fps ✓` 这样的徽标，不合规标红并列出原因。切换任务类型会重新判定（比如切到编辑任务，3 秒的素材就会报不合规）。

本机没有 ffprobe 时预检自动跳过，不影响提交；要指定路径可设 `FFPROBE_PATH` 环境变量。

## 成本参考（Seedance 2.5，16:9）

| 分辨率 | 每秒 | 5s | 8s | 15s |
|---|---|---|---|---|
| 480p | 0.672 元 | 3.36 | 5.38 | 10.08 |
| 720p | 1.512 元 | 7.56 | 12.10 | 22.68 |
| 1080p | 3.742 元 | 18.71 | 29.94 | 56.13 |

按 token 实际结算，`ark video` 跑完会打出真实 token 用量。省钱三招：`--draft` 先试片、`--mute` 关音频、`-R 480p` 出草稿。

## 项目结构

```
ark-cli/
├── bin/ark.js          # 入口
├── src/
│   ├── cli.js          # 参数解析 + 校验 + 命令
│   ├── ark.js          # HTTP：组 content / 建任务 / 轮询 / 下载
│   ├── models.js       # 模型 ID 与价格（唯一事实来源）
│   ├── config.js       # ~/.ark/config.json
│   ├── account.js      # 余额 / 开通状态体检（AK-SK）
│   ├── sign.js         # 火山签名 v4（HMAC-SHA256，零依赖）
│   ├── presets.js      # 白模/绿幕预设（提示词骨架 + 参数，网页与 CLI 共用）
│   ├── probe.js        # 参考视频预检（调 ffprobe，按官方限制判断）
│   └── server.js       # ark ui 的本地 HTTP 服务（零依赖）
├── web/index.html      # 网页控制台（单文件，无构建）
├── start-ui.bat        # Windows 双击启动控制台（18080 端口 + 自动开浏览器）
├── docs/
│   ├── seedance-2-5.md # 官方文档摘要（视频，给 AI 读的）
│   ├── seedream.md     # 官方文档摘要（生图，给 AI 读的）
│   └── 把文档喂给AI.md  # 怎么用 AI 继续维护这个项目
└── AGENTS.md           # AI 编码代理的约定
```

维护方式见 `AGENTS.md`；加新模型只需改 `models.js` + 加一份 `docs/<model>.md`。

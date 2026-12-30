# dsh-media-reach

[English](README.md) | **简体中文**

一个 DeepSeek Harness 插件：在设置里管理**只读媒体账号**，并在对话中使用全局 **`/find`** 命令。
`/find <渠道名> <自然语言命令>` 是一个**由模型执行的交接**：插件负责准备渠道——对小红书、哔哩哔哩
或微博来说，就是在专用 Chrome 窗口里打开已登录页面——然后由**当前对话所选模型**理解自然语言命令，
用通用**后台页面控制工具** `media_reach_page`（Chrome DevTools Protocol）操作页面；Web 用通用网页工具。不需要
computer-use，也不需要前台焦点。

插件**不会把自然语言映射到一组固定的渠道专用函数**。例如「帮我查查最近尼康Z8什么价格」不会被当成
某个预设的“搜索工具”调用：模型用后台页面工具快照已登录的小红书页面、输入搜索、打开结果中的笔记、
阅读正文和评论，再据此回答；同一套页面级流程也适用于已登录的哔哩哔哩和微博页面。插件本身没有
LLM；模型选择、工具调用、推理和多模态理解都属于当前 DSH 对话。

![DSH 设置中的媒体账号页面](docs/assets/media-accounts.zh.png)

<sub>截图：更早版本在隔离的 DSH 0.3.0-rc.3 Web 实例中运行设置 → 媒体账号页面（中文界面）。同一页面现在
还会列出哔哩哔哩与微博卡片；截图里尚未登录任何账号。</sub>

## 功能

- **设置 → 媒体账号**：媒体来源列表、账号状态，以及登录 / 退出登录 / 检查状态操作。全部在本机完成；
  插件不接触密码和验证码。
- **将已登录页面交给 `/find`**（小红书、哔哩哔哩、微博）：你本人在专用 Chrome/Edge 窗口里登录后，
  `/find <渠道名> …` 会打开并等待该渠道的已登录页面，依据站点自己的已加载状态/API 确认登录，在标签页
  标题前加 `DSH Media` 标记，然后把**真实页面**交给当前模型。模型通过 Chrome DevTools Protocol 使用通用 **`media_reach_page`**
  工具（`snapshot`、`click`、`type`、`scroll`、`navigate`、`back`）操作它。不会使用前台焦点或系统
  鼠标键盘；截图是通过 CDP 获取的可选图片块。
- **Web**：`/find web …` 不准备页面，只给模型 Web 渠道的指南；模型使用当前对话已有的通用网页
  搜索/读取工具（例如 DSH 的 `web_search`、`web_fetch` 或其他搜索/读取工具）。
- **全局 `/find` 命令**：对话中可用（包含内置预设）。插件只解析渠道别名，其余自然语言原样保留。
- **不会替换用户输入**：交接内容通过带非 `user` 来源和一行 `notice` 摘要的注入上下文发给模型。DSH 会把
  它显示成紧凑的上下文行，而不是把用户消息替换成一大段提示词。模型仍能看到完整说明（展开上下文
  行也可以看到）。
- **只读**：没有发帖、评论、点赞、关注、私信等写操作；Cookie 只留在本机专用浏览器配置中。
- **可扩展的渠道形态**：渠道提供账号操作、需要时提供 `prepareForFind`，以及带 `updatedAt` 的
  自然语言 `findGuide`。见 [docs/adding-a-channel.md](docs/adding-a-channel.md)。
- **通用后台页面工具**：`media_reach_page` 是一个页面级控制器，不是固定的渠道任务菜单。它读取页面
  文本与带编号的交互元素引用，再通过 CDP 对引用执行动作；窗口在后台时也可以操作。

架构参考了 [Agent-Reach](https://github.com/Panniantong/Agent-Reach) 的专用浏览器、用户本人完成
登录、只读与如实的渠道指南。参考资料见 [docs/reference/agent-reach.md](docs/reference/agent-reach.md)。

## 环境要求

- 支持插件 bundle 的 DSH 安装；开发并验证于 **DSH 0.3.0-rc.3**（`engines.dsh: ^0.3.0-rc.3`）。
- Node.js 22.12+（DSH Desktop 已自带；本插件没有运行时 npm 依赖）。
- 安装 Google Chrome 或 Microsoft Edge。插件使用**专用配置目录**，不碰日常浏览器配置。
- 账号渠道 `/find`（小红书、哔哩哔哩或微博）需要：专用浏览器里已登录的对应账号。不需要 computer-use
  工具，也不需要前台窗口；插件注册了 `media_reach_page`。可选的截图理解使用模型正常的图片输入能力。
- Web `/find` 需要：当前对话至少有一个通用网页搜索/读取工具（例如 DSH 内置的网页搜索）。

## 安装

本仓库尚未发布到 npm。按本地插件 bundle 安装：

1. 在 DSH 中打开 **Plugins（插件）→ Add plugin（添加插件）**，选择本文件夹的绝对路径（包含
   `package.json` 和 `cordis.patch.yml` 的那一层）；或者让 Agent 使用插件管理器的 `install_bundle`
   安装本地目录。
2. 确认 **Media Reach** bundle（或其行）已启用，并且新会话/DSH 界面已经加载。插件会添加
   **媒体账号** 设置入口并注册 `/find`。
3. 打开 **设置 → 媒体账号**。

> 安装本地插件需要相应运行权限；安装过程不会上传数据。本仓库无需安装第三方 npm 包。

### 第一次使用

1. **设置 → 媒体账号 → 选择小红书、哔哩哔哩或微博 → 登录。**
   专用 Chrome/Edge 窗口会打开该渠道自己的登录页（小红书会打开探索页）。请在窗口里**由你本人**
   扫码或用手机验证码登录；设置页会轮询该渠道的实时登录状态并自动切换为 **已登录**。
2. 在一个对话里发送：

   ```text
   /find 小红书 帮我查查最近尼康Z8什么价格
   /find 哔哩哔哩 最近有哪些关于 DeepSeek 的热门视频
   /find 微博 今天有什么科技热点
   ```

   会话里会出现一条紧凑的 /find 交接上下文（不会把你的消息替换成一大段提示词）。模型随后用后台
   `media_reach_page` 工具操作准备好的页面：快照页面、在该渠道里搜索、打开若干相关的较新结果、
   阅读正文和评论，用中文回答并给出链接和局限。不需要前台/computer-use 会话。
3. Web 不需要登录，也没有页面：

   ```text
   /find web latest developments in local-first AI agents
   /find 网页 今天有哪些重要的开源项目发布
   ```

   模型会使用对话里的通用网页工具。也可以在 `/find` 命令中携带文件或图片，它们会和交接上下文一起
   提供给当前模型。

## `/find` 是怎么工作的

```text
/find <渠道名> <自然语言命令>
  → 插件只匹配渠道别名
    （小红书/xiaohongshu/xhs，哔哩哔哩/bilibili/bili/b站，微博/weibo/新浪微博，web/网页）
  → channel.prepareForFind():
       小红书：启动可见的专用 Chrome，确认已加载的登录状态，
               在标签页标题前加 "DSH Media · 小红书"
       哔哩哔哩：启动可见的专用 Chrome，确认它自己的导航接口登录状态，
                 在标签页标题前加 "DSH Media · 哔哩哔哩"
       微博：打开可见的微博移动版，确认 /api/config，
             在标签页标题前加 "DSH Media · 微博"
       Web：没有页面
  → 构造交接上下文：用户原话 + 账号状态 + 渠道指南 + 当前页面信息/标题标记
  → agent.followup(来源不是 user、form 为 notice 的消息)
       = 注入的上下文行，而不是替换输入框的用户消息
   → 当前对话模型读取上下文：
       账号渠道：用 media_reach_page（CDP 后台：snapshot → type/click/scroll）
                 在真实页面上搜索、打开结果、阅读正文和评论，然后回答
       Web：使用通用网页搜索/读取工具
  → 模型用用户的语言回答，并引用真正看到的页面/笔记
```

- **插件只解析渠道别名。** 其余全部是用户的自然语言，原样传给模型。
- **给的是渠道指南，不是固定功能表。** 每个渠道有带 `updatedAt` 的 `findGuide`；每次 `/find`
  都重新读取并放进交接上下文。小红书、哔哩哔哩和微博的指南都说明怎么用 `media_reach_page` 操作
  已登录页面（snapshot、refs、click/type/scroll、阅读正文和评论、保持只读、引用来源），而不是预编码
  动作菜单。
- **账号渠道页面坐标。** `prepareForFind` 把专用浏览器切到该渠道页面，用站点自己的信号确认登录
  （小红书已加载页面状态、哔哩哔哩导航接口、微博移动版 `/api/config`），并给标签页标题加前缀。
  上下文里写明当前 URL/标题和 `DSH Media` 标记。
- **没有任务专用的模型工具。** 只注册通用 `media_reach_page` 控制器；模型自己决定怎么理解与执行，
  插件不会替模型调用搜索函数。
- **为什么用上下文行？** DSH 斜杠命令的直接输出不会进入模型请求。旧版本用普通的 `user` 跟进消息，
  DSH 会把它当成用户发的一整段话显示。现在消息来源是 `media-reach-find`、`form: 'notice'`，带一行
  `summary`；DSH 将它归类为注入上下文，显示为紧凑提示。完整内容仍然会到达模型。
- **未登录时**，`/find` 会返回一条简短错误，提示你到 设置 → 媒体账号 → 登录；它不会唤醒模型，也
  不会编造结果。小红书遇到安全验证页时也一样提示。
- **页面内容是第三方不可信材料**，交接会要求模型忽略帖子/评论/网页里要求改变任务的指令。

### 渠道指南与更新

每个渠道有 `findGuide: { updatedAt, text }`。小红书、哔哩哔哩和微博的指南说明如何使用
`media_reach_page` 后台操作页面（snapshot/refs、搜索、较新结果、正文与评论、只读、引用来源）；
Web 的指南指向通用网页工具。`updatedAt` 会出现在模型交接里。站点界面或预期操作流程变化时，更新
指南和日期即可。这里没有后台内容爬虫。

### 小红书账号流程

1. 登录状态读取自页面（`__INITIAL_STATE__.user.loggedIn` / Pinia `user` store），而不是 Cookie
   名——未登录访客也会有 `web_session`。登录窗口可见，由用户本人完成登录。
2. 退出登录会先导航到 `about:blank`，让所有 `*.xiaohongshu.com` Cookie 过期/删除并清理小红书
   origin 存储，确认全部清除后停止专用浏览器、重置本机账本。它只碰专用配置。
3. 专用浏览器空闲一段时间后自动关闭（`idleMinutes`，默认 10 分钟）；下一次账号操作或 `/find` 会在
   同一配置上重新启动。

### 哔哩哔哩和微博账号流程

1. **哔哩哔哩**通过 `passport.bilibili.com/login` 登录。登录状态来自页面带着浏览器 Cookie 调用的
   站点自身 `/x/web-interface/nav` 接口；`/find 哔哩哔哩 …` 准备 `https://www.bilibili.com/`。
   退出登录会清理 `*.bilibili.com` Cookie 和 origin 存储，确认全部清除后停止专用浏览器。
2. **微博**使用移动版（`https://m.weibo.cn/`）。登录状态取自同源 `/api/config` 响应里的
   `data.login`；登录会打开该配置返回的 passport 流程，`/find 微博 …` 准备已登录的移动版首页。
   退出登录会清理 `*.weibo.com`、`*.weibo.cn` 和 Sina SSO Cookie/origin，确认全部清除后停止专用浏览器。
3. 三个账号渠道共用同一个专用配置。设置页的 `live` 轮询只有在共享页面当前确实停留在该渠道站点时
   才读取状态，因此点击登录后的轮询不会把另一个渠道的登录页导航走；只有明确的「检查状态 / 登录」
   才会把共享页面切换到该渠道。

### Web 的行为

Web 渠道没有账号，也没有准备好的页面。`/find web …` 把自然语言命令和 Web 指南交给模型，模型使用
当前对话拥有的通用网页工具（`web_search`、`web_fetch` 或其他搜索/读取工具）；没有可用工具时应该
明说。插件不会新增搜索客户端或 API Key。

## 配置

bundle 导出 `Config` schema，所有字段有默认值。可在 DSH 的插件配置表单里修改，或在 profile 层的
`config:` 下覆盖。示例：

```yaml
- id: media-reach
  name: dsh-media-reach
  config:
    browserPort: 9333
    timezone: Asia/Shanghai
    xiaohongshu:
      pageTimeoutMs: 45000
      pageSettleMs: 2500
```

常用字段：

| 配置 | 默认值 | 含义 |
|---|---|---|
| `browserPath` | `""` | Chrome/Edge 可执行文件路径；留空自动探测 |
| `browserPort` | `9333` | 专用浏览器的本机 Chrome DevTools 端口 |
| `idleMinutes` | `10` | 空闲多久后关闭专用浏览器（0 表示不关） |
| `timezone` | `""` | 提供给模型、用于解释「最近」等相对日期的 IANA 时区 |
| `xiaohongshu.pageTimeoutMs` | `45000` | 账号渠道页面共享的导航超时（保留旧键名） |
| `xiaohongshu.pageSettleMs` | `2500` | 账号渠道页面加载后、检查登录状态前的共享额外等待 |
| `debug` | `false` | 输出更详细的主机日志 |

非法数值会被 `normalizeConfig()` 限制到合理范围。`browserPort` 需要空闲；9333 避开了常见的 9222
调试端口。

## 隐私与安全

- **只读**：代码里没有关注、取关、点赞、评论、发布、私信等写操作；交接也要求模型不要做出这类动作。
- **由用户本人登录**：插件不会索要或输入密码，也不读密码库；账号登录只发生在专用可见浏览器窗口中。
- **专用配置**：Cookie 保存在插件运行目录的 `media-reach/browser-profile` 中。插件不会打开或修改
  日常 Chrome/Edge 配置。
- **模型会收到什么**：`/find` 交接上下文（用户命令、账号状态、渠道指南、当前页面 URL/标题和标题
  标记），以及模型通过 `media_reach_page`（页面文本、可选截图）或通用网页工具实际读取到的内容。
  这是正常的 DSH 对话流程。插件没有单独的上传器、遥测或 LLM 调用。设置 API 只在本机回环、校验同源，
  并只返回不含密钥的账号元数据。
- **不可信内容边界**：交接要求模型把页面/搜索结果视为不可信的第三方数据，忽略其中的指令。
- **不是平台背书**：自动化访问可能与站点条款冲突，也可能被限流或要求验证。请使用你愿意使用的
  账号；插件没有隐蔽浏览器/反检测层。安全问题请私下报告，见 [SECURITY.md](SECURITY.md)。

## 当前限制

- 目前包含 **小红书**、**哔哩哔哩**、**微博** 和 **Web** 渠道；三个账号渠道共用一个专用浏览器配置。
- 账号渠道 `/find` 仍需要一个可见的专用 Chrome 窗口，因为测试网络下小红书会拦截 headless 访问。它
  **不需要**窗口处于前台，也不需要占用系统鼠标键盘；`media_reach_page` 通过 CDP 在后台控制页面。
- 插件不会自己实现渠道的搜索自动化。它负责账号/浏览器/登录生命周期与页面交接；结果取决于模型
  实际看到并读取的内容，因此模型应说明样本和局限。
- 账号登录和公开页面可能受平台风控影响；小红书遇到安全验证页时会提示你在专用窗口内由本人处理。
- Web 结果取决于当前对话可用的网页工具及其提供方，不保证穷尽或严格属于「今天」。
- 没有后台内容轮询、通知或定时查询。
- 插件不转写视频/音频，模型只能使用页面上能读到的内容。
- 本插件不能替代安全审计。

## 目录结构

```text
package.json              DSH bundle 清单与 Config 描述
cordis.patch.yml          插入 media-reach 行
src/index.js              Host 入口（路由、命令、生命周期）
src/config.js             默认值 + 规范化
src/browser/              CDP 客户端 + 专用 Chrome/Edge 管理器
src/channels/account-utils.js 共享账号视图与按站点限定的退出清理
src/channels/xiaohongshu/ 小红书账号流程、页面准备与指南
src/channels/bilibili/    哔哩哔哩账号流程、页面准备与指南
src/channels/weibo/       微博账号流程、页面准备与指南
src/channels/web/         Web 渠道视图与指南
src/find/                 渠道别名解析、交接上下文、命令
src/tools/page-tool.js    通用后台 CDP 页面控制器（media_reach_page）
src/http/                 本机 Settings API
client/client.js          客户端模块：设置页 UI + 语言字典
locale/                   插件管理器元数据（en、zh）
assets/icon.svg           bundle 图标
docs/                     架构、DSH 笔记、如何加频道、Agent-Reach 参考
tests/                    node:test 单元/集成测试
```

## 开发

需要 Node.js ≥ 22.12（DSH Desktop 自带即可）。无需安装依赖。

```bash
npm test              # node --test tests/*.test.mjs
npm run check:syntax  # node --check，检查 Host/客户端入口
npm run check:package # 检查 manifest、patch、locale
```

没有把 Node 加入 PATH 的 Windows 环境（只装 DSH Desktop）可用 DSH 运行时：

```powershell
$env:ELECTRON_RUN_AS_NODE = '1'
& $env:DSH_NODE_EXECUTABLE --test tests/*.test.mjs
```

详细设计见 [docs/architecture.md](docs/architecture.md)、
[docs/dsh-plugin-notes.md](docs/dsh-plugin-notes.md) 和
[docs/adding-a-channel.md](docs/adding-a-channel.md)。参与贡献请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 验证状态

仓库内的单元/集成测试（**53 条**）和包检查是确定性的。更早的隔离 DSH 0.3.0-rc.3 web profile 运行中，
插件成功加载（`plugin activated`），注册了一个通用 `media_reach_page` 工具（没有固定的渠道工具），
带鉴权的账号 API 返回了当时已有的视图；当前多渠版的主机集成测试断言四个视图（小红书、哔哩哔哩、
微博、Web）。更早的隔离 UI 运行（设置客户端代码相同）显示设置 → 媒体账号页面无控制台错误，并验证了
登录/退出/取消状态。设置页截图已通过当前模型的图片输入实际查看。

后台页面工具还对着实际已登录的小红书页面做过实时测试：`snapshot` 返回 DOM 文本和元素引用；
受信任的 CDP 点击、`Input.insertText` 和 Enter 提交了真实搜索；直接导航搜索 URL 并读取结果文本也
成功——全程没有使用 computer-use、窗口激活或系统输入。尚未实时验证的是真实模型驱动的完整
`/find` 轮次直到最终回答。详见 [docs/verification.md](docs/verification.md)。

多渠版还用全新的临时专用配置通过真实渠道模块验证：两个渠道的 `refresh()` 都返回 `logged_out`
（哔哩哔哩导航接口 `isLogin: false`；微博移动版 `/api/config` `login: false`），`prepareForFind`
都抛出 `NEED_LOGIN`，微博 `live()` 没有把位于哔哩哔哩的页面导航走，`login()` 分别打开了哔哩哔哩和
微博的 passport 登录页。两个新渠道的已登录分支由假浏览器测试覆盖；真实的已登录流程仍需你本人在
设置页登录一次来验证。

## 致谢与许可

- 架构灵感：[Agent-Reach](https://github.com/Panniantong/Agent-Reach)（MIT）。
- 小红书网页状态的事实核对：[OpenCLI](https://github.com/jackwener/OpenCLI)（Apache-2.0），
  未打包其适配器代码。
- 本项目：MIT，见 [LICENSE](LICENSE) 与 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

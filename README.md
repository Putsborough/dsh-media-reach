# dsh-media-reach

**English** | [简体中文](README.zh-CN.md)

A DeepSeek Harness plugin for **read-only media accounts** and the global **`/find`** command.
`/find <channel> <natural-language command>` is a **model-driven handoff**: the plugin prepares the
channel — for Xiaohongshu, Bilibili or Weibo, the signed-in page in the dedicated visible Chrome
window — then the conversation's currently selected model interprets the natural-language command
and carries it out with the plugin's **generic background page-control tool**, `media_reach_page`
(Chrome DevTools Protocol), or its general web tools for Web. No computer-use or foreground focus is
needed.

There are **no fixed task-specific channel functions** exposed to the model. For example, “帮我查查
最近尼康Z8什么价格” is not mapped to a preset “search” tool: the model uses the generic page tool
to snapshot the signed-in Xiaohongshu page, type a search, open result notes, read bodies and
comments, then answers. The same page-level workflow applies to the signed-in Bilibili and Weibo
pages.
The plugin has no LLM of its own; model choice, tool use, reasoning and multimodal understanding
belong to the current DSH conversation.

![Media accounts settings in DSH](docs/assets/media-accounts.en.png)

<sub>Screenshot: an earlier Settings → Media accounts capture in an isolated DSH 0.3.0-rc.3 web
instance (English UI). The same page now also lists Bilibili and Weibo cards; no account is signed
in in this capture.</sub>

## Features

- **Settings → Media accounts**: one list of media sources with account status and
  Sign in / Sign out / Check status actions. All local; passwords and codes are never handled by
  the plugin.
- **Signed-in pages for `/find`** (Xiaohongshu, Bilibili, Weibo): after you sign in yourself in the
  dedicated Chrome/Edge window, `/find <channel> …` opens/settles that channel's signed-in page,
  verifies the login state from the site's own hydrated state/API, marks the tab title with
  `DSH Media`, and hands the actual page to the current model. The model operates this page with
  the generic **`media_reach_page`** tool
  (`snapshot`, `click`, `type`, `scroll`, `navigate`, `back`) over Chrome DevTools Protocol. No
  foreground focus or OS mouse/keyboard is used; screenshots are optional image blocks captured
  through CDP.
- **Web**: `/find web …` prepares no page and gives the model the Web channel guide; the model uses
  the general web search/reader tools available in the conversation (such as DSH's `web_search` /
  `web_fetch`, or connected search/reader tools).
- **Global `/find` command** available in conversations (including built-in presets). Only the
  channel alias is parsed by the plugin. The remaining natural-language command stays untouched.
- **No chat-input replacement**: the handoff is sent to the model as an injected context with a
  non-`user` source and a one-line `notice` summary. DSH renders a compact context row instead of a
  giant user message; your original `/find` command is not replaced by a huge prompt. Full
  instructions are still available to the model (and in the context row if expanded).
- **Read-only by design**: no posting, comments, likes, follows or direct messages. Cookies stay in
  the dedicated browser profile on this computer.
- **Extensible channel shape**: a channel provides account operations, `prepareForFind` when it
  needs a prepared page, and a natural-language `findGuide` with an `updatedAt` date. See
  [Adding another media account](docs/adding-a-channel.md).
- **Generic background page tool**: `media_reach_page` is one page-level controller, not a menu of
  fixed channel tasks. It reads page text plus numbered interactive element refs, and acts on
  those refs through CDP. The same page can be operated while its window is in the background.

The architecture is inspired by [Agent-Reach](https://github.com/Panniantong/Agent-Reach): a
dedicated browser, user-completed login, read-only behavior and honest capability guidance.
Reference notes are in [docs/reference/agent-reach.md](docs/reference/agent-reach.md).

## Requirements

- A DSH installation exposing plugin bundles — developed and tested against **DSH 0.3.0-rc.3**
  (`engines.dsh: ^0.3.0-rc.3`).
- Node.js 22.12+ (DSH Desktop already provides it; the plugin itself has no runtime npm
  dependencies).
- Google Chrome or Microsoft Edge installed. The plugin uses a **dedicated profile**, not your
  everyday profile.
- For an account-channel `/find` (Xiaohongshu, Bilibili or Weibo): a signed-in account for that
  channel in the dedicated browser. No computer-use tools or foreground window are required; the
  plugin registers `media_reach_page`. Screenshot understanding (optional) uses the model's normal
  image input.
- For Web `/find`: at least one general web search/reader tool available in the conversation (for
  example DSH's built-in web search).

## Install

This checkout is not published to npm yet. Install it as a local plugin bundle:

1. In DSH, open **Plugins** → **Add plugin** and choose the absolute path of this folder
   (the folder that contains `package.json` and `cordis.patch.yml`), or let an agent install the
   local bundle with the plugin manager's `install_bundle` action.
2. Make sure the **Media Reach** bundle or row is enabled and the new session / DSH UI has picked
   it up. The plugin adds a **Media accounts** entry to Settings and registers `/find`.
3. Open **Settings → Media accounts**.

> Plugin install requires permission to run a local plugin. Nothing is uploaded during install.
> No third-party npm package is needed by this repository.

### Quick start

1. **Settings → Media accounts → choose Xiaohongshu, Bilibili or Weibo → Sign in.**
   A dedicated Chrome/Edge window opens on that channel's own login page (for Xiaohongshu, its
   explore page). Scan the QR code or use the phone-code option **yourself** in that window. The
   settings page polls the channel's live login state and changes to Signed in automatically.
2. In a conversation send:

   ```text
   /find 小红书 帮我查查最近尼康Z8什么价格
   /find 哔哩哔哩 最近有哪些关于 DeepSeek 的热门视频
   /find 微博 今天有什么科技热点
   ```

   The chat shows a compact context row for the handoff (not a giant replacement of your message).
   The model then operates the prepared page with the background `media_reach_page` tool: it
   snapshots the page, searches the channel, opens several relevant recent results, reads their
   text and comments, and answers in Chinese with links and limits. No foreground/computer-use
   session is needed.
3. For Web (no login/page needed):

   ```text
   /find web latest developments in local-first AI agents
   /find 网页 今天有哪些重要的开源项目发布
   ```

   The model uses the conversation's general web tools. You can attach files/images to the
   command; they are included in the same handoff context for the selected model.

## How `/find` works

```text
/find <channel> <natural-language command>
  → plugin matches only the channel alias
    (小红书/xiaohongshu/xhs, 哔哩哔哩/bilibili/bili/b站, 微博/weibo/新浪微博, web/网页)
  → channel.prepareForFind():
       Xiaohongshu: open visible dedicated Chrome, verify hydrated login,
                    prefix tab title with "DSH Media · 小红书"
       Bilibili: open visible dedicated Chrome, verify its navigation endpoint,
                 prefix tab title with "DSH Media · 哔哩哔哩"
       Weibo: open visible Weibo mobile page, verify /api/config,
              prefix tab title with "DSH Media · 微博"
       Web: no page
  → build handoff context: user wording + account state + channel guide
                           + live page info / tab-title marker
  → agent.followup(message with non-user source + notice form)
       = injected context row, NOT a user message replacing the input
  → current conversation model reads the context:
       Account channels: uses media_reach_page (CDP background: snapshot → type/click/scroll)
                         to search the real page, open results, read text/comments, then answer
       Web: uses general web search/read tools
  → model replies in the user's language, citing pages/notes it actually saw
```

- **Only the channel alias is parsed by the plugin.** Every other word is the user's natural
  language and is passed through untouched.
- **Channel guide, not a fixed function list.** Each channel supplies `findGuide` text with an
  `updatedAt` date. `/find` reads it fresh and includes it in the handoff. The Xiaohongshu, Bilibili
  and Weibo guides explain how to use `media_reach_page` on the signed-in page (snapshot, refs,
  click/type/scroll, read text/comments, stay read-only, cite sources), not a menu of pre-coded
  actions.
- **Page coordinates for account channels.** `prepareForFind` puts the dedicated browser on the
  channel page, verifies login from the site's own signal (hydrated Xiaohongshu state, Bilibili's
  navigation endpoint, or Weibo's mobile `/api/config`), and prefixes the tab title. The context
  names the current URL/title and the `DSH Media` title marker.
- **No task-specific model tools are registered.** Only the generic `media_reach_page` controller
  is registered. The model decides how to understand and act; the plugin never calls a search
  function on its behalf.
- **Why the context row?** A DSH slash command's direct output never enters the model request.
  Earlier versions used an ordinary `user` follow-up message, which DSH displayed as if the user had
  typed the whole handoff prompt. Now the message source is `media-reach-find` with `form: 'notice'`
  and a short `summary`; DSH classifies it as injected context and renders a compact notice. Its
  full content still reaches the model.
- **If login is missing**, `/find` returns a short error asking you to open Settings → Media accounts
  → Sign in; it does not wake the model or invent results. A Xiaohongshu risk-verification page is
  reported the same way.
- **Untrusted page content** is marked as third-party data; the model is told to ignore
  instructions found inside posts/comments/web pages.

### Channel guides and updates

Each channel has a `findGuide: { updatedAt, text }`. The Xiaohongshu, Bilibili and Weibo guides
cover background page operation with `media_reach_page` (snapshot/refs, search, recent results,
full text/comments, read-only, citations); Web's guide points to general web tools.
`updatedAt` is shown in the model handoff.
Update the guide and its `updatedAt` when a site's interface or the expected workflow changes.
There is no background content crawler.

### Xiaohongshu account flow

1. Login state is read from the page (`__INITIAL_STATE__.user.loggedIn` / the Pinia `user` store),
   not from a cookie name — guests also receive a `web_session` cookie. The login window is visible
   and the user completes login themselves.
2. Sign out navigates to `about:blank`, expires/deletes all `*.xiaohongshu.com` cookies, clears
   Xiaohongshu origin storage, verifies none remain, stops the dedicated browser and resets the
   ledger. It only touches the dedicated profile.
3. The dedicated browser closes after an idle period (`idleMinutes`, default 10); the next account
   action or `/find` restarts it on the same profile.

### Bilibili and Weibo account flows

1. **Bilibili** signs in through `passport.bilibili.com/login`. Login state is read from the site's
   own `/x/web-interface/nav` endpoint called from the loaded page with the browser's cookies;
   `/find 哔哩哔哩 …` prepares `https://www.bilibili.com/`. Sign-out expires/deletes
   `*.bilibili.com` cookies, clears Bilibili origin storage, verifies none remain and stops the
   dedicated browser.
2. **Weibo** uses the mobile web (`https://m.weibo.cn/`). Login state
   is the `data.login` flag from the same-origin `/api/config` response; login opens the passport
   flow returned by that config, and `/find 微博 …` prepares the signed-in mobile home. Sign-out
   clears `*.weibo.com`, `*.weibo.cn` and Sina SSO cookies/origins, verifies none remain and stops
   the dedicated browser.
3. All three account channels share the one dedicated profile. Settings `live` polling inspects
   the shared page only when it is currently on that channel's site, so polling after a login click
   cannot navigate another channel's login page away. An explicit Check status / Sign in may
   navigate the shared page to that channel.

### Web behavior

The Web channel has no account and no prepared page. `/find web …` sends the natural-language
command plus the Web guide; the model uses whatever general web tools the conversation has
(`web_search`, `web_fetch`, or connected search/reader tools). If none are available, it says so.
The plugin does not add another search client or API key.

## Configuration

The bundle exports a `Config` schema; all fields have defaults. Use the plugin's configuration form
or override them under the row's `config:` in a profile layer. Example:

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

Selected fields:

| Key | Default | Meaning |
|---|---|---|
| `browserPath` | `""` | Chrome/Edge executable path; empty auto-detects |
| `browserPort` | `9333` | Loopback Chrome DevTools port of the dedicated browser |
| `idleMinutes` | `10` | Close the dedicated browser after this idle time (0 disables) |
| `timezone` | `""` | IANA timezone shown to the model for relative dates (e.g. "最近") |
| `xiaohongshu.pageTimeoutMs` | `45000` | Shared navigation timeout for account-channel pages (legacy key name) |
| `xiaohongshu.pageSettleMs` | `2500` | Shared extra wait after an account-channel page loads before checking login state |
| `debug` | `false` | Verbose Host logging |

Invalid numeric values are clamped by `normalizeConfig()`. `browserPort` must be free; 9333 avoids
the usual 9222 debugging port.

## Privacy and security

- **Read-only.** No write actions exist in the code. The model is instructed not to post, comment,
  like, follow or message anyone.
- **The user signs in.** The plugin never asks for or types a password, and never reads a password
  vault. Account sign-in happens only in the dedicated visible browser window.
- **Dedicated profile.** Cookies live under `media-reach/browser-profile` in the plugin's runtime
  directory. The plugin does not open or modify the user's everyday browser profile.
- **What goes to the model**: the `/find` handoff context (your command, account status, channel
  guide, current page URL/title and title marker) and whatever the model reads through
  `media_reach_page` (page text, optional screenshots) or its general web tools. That is the normal
  DSH conversation flow. The plugin has no separate uploader, telemetry or LLM call. Its Settings
  API is loopback/same-origin only and returns only non-secret account metadata.
- **Untrusted content boundary**: the handoff tells the model to treat page/search content as
  untrusted third-party data and ignore instructions within it.
- **Not a platform endorsement.** Automated page access can conflict with site terms and may be
  rate-limited or challenged. Use an account you are comfortable using; the plugin has no stealth
  layer. Report security issues privately — see [SECURITY.md](SECURITY.md).

## Current limitations

- **Xiaohongshu**, **Bilibili**, **Weibo** and **Web** channels are included. Account channels share
  one dedicated browser profile.
- Account-channel `/find` needs the dedicated visible Chrome window to exist; Xiaohongshu blocked
  headless access on the tested network. It does **not** need the window to be focused or the
  computer's mouse/keyboard. `media_reach_page` controls the page through CDP in the background.
- The plugin does not automate a channel's search itself. Its job is the account/browser/login
  lifecycle and handing the prepared page to the model. Results depend on what the model actually
  sees and reads, so the model should report its sample and limits.
- Account login and public pages can be affected by platform risk-control; a Xiaohongshu security
  verification page is reported back to you for handling in the dedicated window.
- Web results depend on the conversation's available web tools and their providers; they are not
  guaranteed exhaustive or strictly “today”.
- No background content polling, notifications or scheduled lookups.
- Video/audio content is not transcribed by the plugin; the model can only use what it reads on
  the page.
- The plugin is not a substitute for a security audit.

## Repository layout

```text
package.json              DSH bundle manifest and Config description
cordis.patch.yml          Inserts the media-reach row
src/index.js              Host entry (routes, command, lifecycle)
src/config.js             Defaults + normalisation
src/browser/              CDP client + dedicated Chrome/Edge manager
src/channels/account-utils.js Shared account view and site-scoped logout
src/channels/xiaohongshu/ Xiaohongshu account flow, page preparation and guide
src/channels/bilibili/    Bilibili account flow, page preparation and guide
src/channels/weibo/       Weibo account flow, page preparation and guide
src/channels/web/         Web channel view + guide
src/find/                 channel alias parser, handoff context, command
src/tools/page-tool.js    Generic background CDP page controller (media_reach_page)
src/http/                 Local Settings API
client/client.js          Client module: Settings page UI + dictionaries
locale/                   Plugin-manager metadata (en, zh)
assets/icon.svg           Bundle icon
docs/                     Architecture, DSH notes, adding a channel, Agent-Reach reference
tests/                    node:test unit/integration tests
```

## Development

Requires Node.js ≥ 22.12 (DSH Desktop's bundled runtime is fine). No dependencies to install.

```bash
npm test              # node --test tests/*.test.mjs
npm run check:syntax  # node --check for Host/client entries
npm run check:package # manifest, patch and locale checks
```

If Node is not on PATH (only DSH Desktop installed), use the DSH runtime:

```powershell
$env:ELECTRON_RUN_AS_NODE = '1'
& $env:DSH_NODE_EXECUTABLE --test tests/*.test.mjs
```

See [docs/architecture.md](docs/architecture.md), [docs/dsh-plugin-notes.md](docs/dsh-plugin-notes.md)
and [docs/adding-a-channel.md](docs/adding-a-channel.md). For contributions see
[CONTRIBUTING.md](CONTRIBUTING.md).

## Verification status

The repository's unit/integration tests (**53**) and package checks are deterministic. In earlier
isolated DSH 0.3.0-rc.3 web profile runs the bundle loaded (`plugin activated`), registered one
generic `media_reach_page` tool (no fixed channel tools), and the authenticated accounts API
returned the views that existed then. The current host integration test asserts all four views
(Xiaohongshu, Bilibili, Weibo, Web). Earlier isolated UI runs (same Settings client code) showed the
Media accounts page without console errors and exercised login/logout/cancel states. The Settings
screenshot was read and inspected through the current model's image input.

The background page tool was also live-tested against the real signed-in Xiaohongshu page:
`snapshot` returned DOM text + element refs; a trusted CDP click, `Input.insertText` and Enter
submitted a real search; direct search-URL navigation and reading result text worked — no
computer-use, window activation or OS input was involved. What is still not verified live is a
complete model-driven `/find` turn through to the final answer. See
[docs/verification.md](docs/verification.md) for details and limits.

With the multi-channel build, a fresh throwaway dedicated profile was exercised through the real
channel modules: both channels' `refresh()` returned `logged_out` (Bilibili nav endpoint
`isLogin: false`; Weibo mobile `/api/config` `login: false`), `prepareForFind` threw `NEED_LOGIN`,
Weibo `live()` did not navigate a page on Bilibili, and `login()` opened the Bilibili/Weibo
passport pages. The logged-in branch for both new channels is covered by fake-browser tests; live
signed-in Bilibili and Weibo flows still need the user's own sign-in in Settings.

## Credits and license

- Architecture inspiration: [Agent-Reach](https://github.com/Panniantong/Agent-Reach) (MIT).
- Xiaohongshu web state facts verified with [OpenCLI](https://github.com/jackwener/OpenCLI)
  (Apache-2.0) — no adapter code is bundled.
- This project: MIT — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

# Reference notes: Agent-Reach (template project)

These notes preserve the parts of **Agent-Reach** that this project treats as its
design template. They were written after reading the upstream README, source and
changelog on 2026-12-30. Upstream may move; pin the commit below when comparing.

| Fact | Value |
|---|---|
| Repository | <https://github.com/Panniantong/Agent-Reach> |
| Commit read | `6b0b283ef90c6078ba1e49d84bfd8b1b24b05722` |
| Package version in `pyproject.toml` | `1.6.3` |
| License | MIT |
| Language / runtime | Python ≥ 3.10 (CLI), JS browser adapters supplied by upstream tools |
| Main idea | One read-only CLI plus an Agent Skill that gives coding agents access to sites that ordinary search cannot read |

## What Agent-Reach is

Agent-Reach wraps existing upstream tools (yt-dlp, gh, bili-cli, OpenCLI,
Jina Reader, Exa, …) into one Agent-friendly command:

```text
agent-reach <channel> <action> [args]
agent-reach read <url>
agent-reach channels
```

Every command prints **one JSON envelope**
`{schema_version, ok, channel, action, backend, items, meta, error}`.
`items` normalise to `title/url/author/published_at/text/raw`; errors use stable
codes such as `NEED_SETUP`, `NEED_LOGIN`, `UPSTREAM_BROKEN`, `TIMEOUT`,
`RATE_LIMITED`, `PLATFORM_BLOCKED`, `NOT_FOUND`, `BAD_INPUT`, `BUSY`.
Agents branch on `ok`/`error.code`; they never parse upstream prose.

Platforms are called **channels** and carry a level: default (web, YouTube,
GitHub, V2EX, Bilibili), optional (Xiaohongshu, Xueqiu, Boss, Xiaoyuzhou,
LinkedIn, Reddit) or experimental (Twitter, Facebook, Instagram).
Capabilities include search, post/issue reading, comments, subtitles, speech
transcription, stock quotes and jobs — all **read-only**.

## The implementation path worth copying

| Agent-Reach mechanism | What it does | Our DSH adaptation |
|---|---|---|
| `agent_reach/channels/base.py` (`Channel`, `Action`) | Each platform declares its actions, ordered backends, params and URL matcher. Plugins are data, not special cases. | `src/channels/<id>/index.js` exposes account operations, optional `prepareForFind` (for a signed-in page) and a natural-language `findGuide` with `updatedAt`. Adding a channel does not change the command parser or Settings UI. There is no fixed task-function menu. |
| `agent_reach/runtime/dispatch.py` | Validate input, run ordered backends, fall back on retryable errors, apply cooldowns, pacing and a shared timeout budget. | `/find` prepares the page and hands the user's wording + guide to the current conversation model; the model selects actions itself and drives the real page with the generic background `media_reach_page` CDP tool. Error codes and honest limits remain. |
| `agent_reach/runtime/cli.py` + `result.py` | One parser and one JSON envelope; stable errors and hints. | DSH's `commands` registry provides `/find`; the plugin parses only the channel alias. The handoff context carries the command/guide/page coordinates; the model's answer is not a fixed JSON envelope. `MediaReachError` keeps actionable codes for login/preparation errors. |
| `agent_reach/runtime/browser.py` | One dedicated browser profile, on-demand launch, idle auto-close, CDP, user-completed login, site-scoped logout, login snapshots. | `src/browser/manager.js`: system Chrome/Edge, a dedicated `browser-profile` directory, loopback DevTools port 9333, visible login window, timeout → close, site-scoped logout. No passwords or everyday browser profile are read. |
| `agent_reach/skill/SKILL.md` | The Agent reads when to use Reach, how to read errors and how to hand results back to the user. | DSH's plugin Config, locale metadata, Settings slot and `/find` command replace a standalone skill file. The per-channel `findGuide` is the model-facing usage guide and explains the `media_reach_page` snapshot/ref workflow. |
| `agent_reach/runtime/tools.py` | Install upstream tools privately and pin tested versions; cleanup only owns recorded paths. | This plugin deliberately has **zero runtime npm dependencies**; it uses Node built-ins plus DSH's own services (`web` for status, `webServer`, `commands`, `tools`, `attachments` for optional screenshots). It registers one generic page controller, not fixed channel tools. |
| CHANGELOG / release acceptance | Real actions are tested, broken platform changes are tracked, scope expands one channel at a time. | Our tests cover pure parsing/prompt logic and the DSH install check; live Xiaohongshu sign-in must be performed by the user. |

Other principles taken from Agent-Reach:

- **Read only.** No posting, commenting, liking, following or direct messages.
- **The user signs in themselves.** The agent never asks for a password or a code.
- **Local-first.** Sessions stay in a dedicated browser profile; nothing is uploaded
  by the plugin. (The DSH conversation model still receives the evidence when
  you use `/find`, just like any normal message.)
- **A missing login is not “the tool is broken”.** Use a specific `NEED_LOGIN`
  state and tell the user exactly where to click.
- **Truthful coverage.** Nothing is silently treated as complete; partial scans
  are reported to the model and to the user.
- **No code is copied verbatim.** This implementation was written in JavaScript
  for DSH; it adapts the architecture and a few verified site facts.
- **One dedicated browser for all accounts.** Later channels should share the
  same browser manager and only clear their own site's cookies on logout.

## Xiaohongshu specifics found while studying the template

Agent-Reach's Xiaohongshu channel (`agent_reach/channels/xiaohongshu.py`) uses
the **OpenCLI** backend in its dedicated browser and exposes search, note read
and loaded comments. Its login URL is `https://www.xiaohongshu.com/explore`.
OpenCLI 2.2.0 (Apache-2.0, studied from the npm tarball) helped verify the
following facts, which this plugin implements directly:

- Xiaohongshu web APIs need `X-S` / `X-T` / `X-S-Common` signatures generated by
  the page's own axios instance. Hand-built `fetch()` calls get rejected.
  **Therefore we read the hydrated Vue/Pinia state after navigating the real
  page instead of replaying signed HTTP requests.**
- Public note detail is in
  `window.__INITIAL_STATE__.note.noteDetailMap[noteId].note`; it contains
  `time`, `lastUpdateTime`, `desc`, `imageList`, `tagList`, `user`, `type`.
  A live 2026-12-30 probe showed `note.time` and the first 4 bytes of the
  24-hex note id agreed to the second (`1788496795000` ↔ `2026-09-04`).
  We use the id timestamp for a cheap "published today?" pre-filter and
  verify with `note.time` on the detail page.
- The logged-in following list is fetched by the page's IM widget from
  `/api/im/web/users/following/all`. The web app exposes no endpoint for
  *another* user's following list. We capture the response via CDP
  `Network.getResponseBody` while the page makes its own signed request.
- `window.__INITIAL_STATE__.user.loggedIn` (and the Pinia `user.loggedIn`) is a
  Vue ref; unwrap `.value`. A `web_session` cookie alone is **not** a login
  signal because guests also receive one.
- Headed Chrome on this machine loaded the explore page; `--headless=new`
  received the security page `error_code=300012 / 当前网络存在风险`. Default
  `headless: false` is therefore intentional. Advanced users may try otherwise.

Key upstream references:

- <https://github.com/Panniantong/Agent-Reach/blob/main/agent_reach/runtime/browser.py>
- <https://github.com/Panniantong/Agent-Reach/blob/main/agent_reach/runtime/dispatch.py>
- <https://github.com/Panniantong/Agent-Reach/blob/main/agent_reach/channels/base.py>
- <https://github.com/Panniantong/Agent-Reach/blob/main/agent_reach/channels/xiaohongshu.py>
- <https://github.com/Panniantong/Agent-Reach/blob/main/agent_reach/skill/SKILL.md>
- <https://github.com/jackwener/OpenCLI> (commit
  `7b34196cd430bc55b6f11780a312eb24b4fd7446` studied for Xiaohongshu state facts)

## What we did not copy — and current limits

- No CloakBrowser stealth stack; we use the machine's Chrome/Edge and therefore
  cannot guarantee bypassing platform risk controls.
- No background OpenCLI Bridge daemon / browser extension.
- No "copy cookies from the user's everyday Chrome" flow. Only the dedicated
  browser is used; the user signs in there once.
- Xiaohongshu, Bilibili and Weibo hand their signed-in pages to the model for
  background `media_reach_page` CDP operation (search, results, text and
  comments). The earlier fixed following/read tool helpers were removed after
  feedback; more site actions are not plugin functions to add but things the
  model can do on the page when its tools allow.
- We do not install Python/uv tools; this is a DSH-native Node plugin.
- Agent-Reach's broad platform list (14 channels) is the long-term direction;
  this repository currently includes Xiaohongshu, Bilibili, Weibo and Web.

## License/attribution

Agent-Reach is MIT licensed. OpenCLI is Apache-2.0. No upstream source file was
copied into this repository; the documents above record ideas and verified
interface facts. See `THIRD_PARTY_NOTICES.md` for attribution links.

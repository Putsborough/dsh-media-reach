# Architecture

`dsh-media-reach` is a DSH plugin bundle with a Host half and a Client (Web UI)
half. It manages read-only media accounts and provides `/find <channel>
<natural-language command>`.

`/find` is **not** a dispatcher over fixed channel task functions. It prepares
the channel (for account channels: the signed-in page in the dedicated browser)
and hands the user's wording to the current conversation model. The model interprets
the command and operates the actual page through one **generic background page
tool**, `media_reach_page`, implemented over Chrome DevTools Protocol (CDP).
No computer-use tools, foreground focus or OS mouse/keyboard are required for
the page operations. (A visible Chrome window may still need to exist because
Xiaohongshu blocked headless access on the tested network.)

```text
DSH Settings ──(same-origin JSON)──┐
                                   ▼
  client/client.js         Host: src/http/routes.js
  settings.section                 │
  Accounts page                    └── channel account views
                                   │
  /find <channel> <command> ──► src/find/run.js
        in a conversation          │  only alias parsing
                                   ├── channel.prepareForFind()
                                   │      Xiaohongshu / Bilibili / Weibo:
                                   │      visible dedicated Chrome, site-specific
                                   │      login check, prepared page, "DSH Media"
                                   │      title marker
                                   │      Web: no page
                                   │
                                   ├── src/find/handoff.js: command + account
                                   │   status + channel guide + page info
                                   ▼
                 agent.followup(message with non-user source,
                              form: 'notice', one-line summary)
                 → compact injected context row (not a user input message)
                                   │
                                   ▼
            current conversation model understands the natural language
                                   │
                 calls the generic media_reach_page tool:
                   snapshot → refs → type/click/scroll/navigate/back
                   (all CDP, background)
                                   │
                       answers with URLs and stated limits
```

## Host modules

| Path | Responsibility |
|---|---|
| `src/index.js` | Cordis entry point. Normalises config, constructs channels/browser, registers the HTTP route, `/find`, and the single generic `media_reach_page` tool; disposes the browser on unload. |
| `src/config.js` | Defaults and defensive numeric normalisation. |
| `src/state.js` | Tiny `state.json` ledger: logged-in flag, public user id/nickname, last check time, last error code. Never stores cookies. |
| `src/browser/manager.js` | Owns one dedicated Chrome/Edge process and profile, serializes page work, enforces idle timeout, adopts/stops only a browser it recorded. |
| `src/browser/cdp.js` | Dependency-free CDP WebSocket client (Node 22+ `WebSocket`/`fetch`). |
| `src/channels/account-utils.js` | Shared JSON-safe account view, abort check, cookie-domain matcher and site-scoped logout cleanup. |
| `src/channels/xiaohongshu/index.js` | Account login/status/logout, `prepareForFind()` and `findGuide`. XHS status/page scripts live beside it. |
| `src/channels/bilibili/index.js` | Bilibili login/status/logout, `prepareForFind()` and `findGuide`. Status uses Bilibili's own navigation endpoint from the loaded page. |
| `src/channels/weibo/index.js` | Weibo mobile login/status/logout, `prepareForFind()` and `findGuide`. Status uses `m.weibo.cn/api/config`. |
| `src/channels/web/index.js` | Web channel description and `findGuide`; no prepared page and no fixed web tool registered by the plugin. |
| `src/find/parse.js` | Splits `/find` into channel alias + untouched natural-language command. No intent classification. |
| `src/find/handoff.js` | Builds the injected context: user wording, account status, timezone, channel guide, page info / title marker, model rules. |
| `src/find/run.js` | Global command handler: prepare channel, build the notice-form context message, wake the agent via `agent.followup()`. |
| `src/tools/page-tool.js` | The one generic `media_reach_page` ToolDefinition: snapshot/click/type/scroll/navigate/back/wait/screenshot through CDP. |
| `src/http/routes.js` | Loopback-only, same-origin JSON API for the Settings page. |

## Client modules

`client/client.js` is a plain browser module using the DSH `window.__ModuleLoader__`
format (React comes from the host module table; no React dependency is
installed). It registers dictionaries through `ctx.locale` and injects one entry
into the `settings.section` slot (`id: media-reach-accounts`, order 40). The page
shows the backend-provided account list; all text is localised in English/Chinese
and all colours are `--dsw-alias-*` theme tokens. It handles loading, sign-in
pending, blocked, error, cancel and browser-closed recovery states and shows a
persistent `/find` usage hint.

## Channel interface

A channel module returns:

```js
{
  id, kind, label, aliases,
  findGuide: { updatedAt, text },     // natural-language operating guide
  prepareForFind?({ signal }),        // optional: prepare a page for the model
  describe / live / refresh / login / logout,  // according to its kind
}
```

- `findGuide` is prose, not a list of executable functions. It says how to work
  the channel safely and gives the expected workflow. `updatedAt` is shown to the
  model and should be bumped when the guide changes. `/find` reads the guide fresh
  each time; there is no background crawler or capability timer.
- `prepareForFind` is for channels that are a signed-in page. It is called before
  the handoff and may return `{ page: { url, title }, account }`.
- The only plugin-registered model tool is the generic `media_reach_page`
  controller. There are no `following_updates`, `read_note`, `search_notes` etc.

### Xiaohongshu `prepareForFind`

1. `store.load()`, then start/reuse the dedicated browser **visibly**
   (`headless: false`; headless got a security page on the tested network).
2. Navigate to `https://www.xiaohongshu.com/explore`; wait `pageSettleMs`.
3. Read hydrated state via `XHS_STATUS_SCRIPT`; persist safe metadata with
   `rememberStatus`.
4. If the security-restriction page is shown → `XHS_RISK_BLOCKED`; if no hydrated
   logged-in state → `NEED_LOGIN`. The `/find` handler returns a short user error
   and does not wake the model.
5. Prefix `document.title` with `DSH Media · 小红书` (unless already marked).
6. Return the current URL/title and account view.

The guide tells the model to derive queries, snapshot the page, use the page's
own search box (`type` with optional `submit`), open several recent notes, read
bodies and comments, extract concrete price examples, note sample limits, cite
notes actually seen, and stay read-only. `media_reach_page` works on the page in
the background; no window focus, OS mouse or keyboard is involved.

### Bilibili and Weibo `prepareForFind`

Both channels reuse the same dedicated browser and the same model-driven
handoff; only the site-specific login signal and page URL differ.

1. **Bilibili** starts/reuses the visible browser, opens
   `https://www.bilibili.com/`, and runs `BILI_STATUS_SCRIPT` in that page. The
   script calls Bilibili's `/x/web-interface/nav` endpoint with the browser's
   cookies and reads `code === 0 && data.isLogin`; it returns the public
   `mid`/`uname` metadata only. Login opens `passport.bilibili.com/login`. On
   missing login the handler throws `NEED_LOGIN` and marks the title
   `DSH Media · 哔哩哔哩` only on success.
2. **Weibo** uses the mobile web (`https://m.weibo.cn/`) because its
   same-origin `/api/config` reliably exposes `data.login`, user id and
   nickname. Login opens the passport URL from that config. The prepared title
   marker is `DSH Media · 微博`.
3. Both site checks persist only safe metadata via `store.update`, and both
   throw `STATUS_CHECK_FAILED` when the page never becomes readable. Their
   logout helpers call `clearSiteAndStop` with site-scoped domains/origins and
   stop the shared dedicated browser only after verification.

### Web channel

Web has no account or prepared page. Its guide points to the conversation's
general web tools. The plugin itself does not add a search client, API key or
model-facing web tool; `createWebChannel({ getWeb })` only reports whether the
DSH web service is configured.

## `media_reach_page` — generic background page control

One tool registered via `ctx.inject(['tools'])`. Its parameters are `action`,
`ref`, `text`, `submit`, `dy`, `url`, `wait_ms`, `max_chars`,
`with_screenshot`; actions are `snapshot`, `click`, `type`, `scroll`,
`navigate`, `back`, `wait`, `screenshot`. It is an independent host tool with a
60s-scale timeout and a JSON-safe canonical value; `output.render` emits the
model-facing text.

- **snapshot** reads `document.body.innerText` (clipped by `max_chars`) and
  enumerates visible interactive elements in the current viewport (`a[href]`,
  `button`, `input`, `textarea`, `select`, role button/link, contenteditable).
  Each gets a temporary `data-dsh-mr-ref` number plus tag/text/placeholder/value,
  href and viewport rect. Refs are valid only until the next snapshot. It also
  returns URL/title/scroll position and optional screenshot.
- **click** locates the latest ref, scrolls it into view, and sends
  `Input.dispatchMouseEvent` pressed/released events at its center (CDP input, not
  OS input). Returns after a short settle; call snapshot to inspect.
- **type** uses a CDP mouse click to give the field real focus (the site's
  controlled inputs can lose a programmatic focus after re-render), selects any
  old text, then sends `Input.insertText` — a trusted CDP input path that triggers
  the site's own input handler. With `submit: true` it enables focus emulation
  and sends a real Enter via `Input.dispatchKeyEvent` including CR text. This
  combination was live-tested on the Xiaohongshu search box; a JS setter lost
  focus before Enter and did not submit.
- **scroll** uses `window.scrollBy`; **navigate** uses the dedicated browser's
  navigation; **back** uses CDP navigation history; **wait** waits (100–5000 ms).
- **screenshot** (or snapshot `with_screenshot: true`) uses `Page.captureScreenshot`
  through CDP, saves the PNG with `ctx.attachments.saveImages` and returns an
  image block via the renderer. It is optional.
- Every action runs under `browser.exclusive()`; each touches the idle timer. It
  throws a clear `NO_PAGE` if no dedicated browser page is running (send `/find`
  again) and `STALE_REF` for an outdated ref.
- It works against the dedicated browser target independent of Chrome window
  focus. The window may be visible; that is not the same as foreground
  interaction. The OS desktop pointer/keyboard and DSH computer-use are not used.

## `/find` message delivery and the UI

A DSH slash command's direct output never enters a model request. The handler
therefore calls `invocation.agent.followup(...)` with a user-role message whose
source is **not** `user`:

```js
source: { kind: 'media-reach-find', form: 'notice', summary, channel }
```

DSH's Chat projection treats `source.kind !== 'user'` user-role messages as
injected context; with a waking followup and `form: 'notice'` it renders a
compact turn-trigger context row (one-line summary; full content available to
the model and if expanded). This fixed the previous bug where DSH showed the
entire handoff prompt as if the user had typed it. The original `/find` command
remains the user's input; it is not replaced with a giant prompt.

Provider-visible content is still the full handoff context, including the
natural-language command, account status, channel guide, timezone, current page
URL/title and the `DSH Media` title marker. The guide now instructs the model to
use `media_reach_page` (not computer-use) for the page.

## Settings/account flows

- Sign in: `POST /accounts/<id>/login` starts the dedicated Chrome/Edge
  **visibly** on its dedicated profile and opens that channel's own login page.
  For Xiaohongshu the user reaches the explore page and signs in there; Bilibili
  opens its passport login page; Weibo opens the passport flow returned by its
  mobile config. While the browser is open, the page polls
  `GET /accounts?live=1`. Each account channel reads its own site-specific
  login signal and stores only safe metadata in `state.json`.
- **Live polling is site-scoped.** The one shared page is inspected by an account
  channel only when its host belongs to that channel; otherwise the channel
  returns its cached view without navigating. This prevents polling after a
  Bilibili or Weibo login click from navigating another channel's login page
  away. Explicit Sign in / Check status / `/find` may navigate the shared page.
- Logout: navigates to `about:blank`, expires/deletes only that site's cookie
  domains, clears relevant origin storage, retries (to beat a cookie race),
  verifies none remain, stops the browser and resets state. Xiaohongshu:
  `*.xiaohongshu.com`; Bilibili: `*.bilibili.com`; Weibo: `*.weibo.com`,
  `*.weibo.cn` and Sina SSO cookies.
- The browser closes after 10 idle minutes (`idleMinutes`); the next account
  action, `/find`, or page tool action touches it.
- Settings API routes (all loopback, same-origin guarded):

| Method | Path | Effect |
|---|---|---|
| GET | `/accounts` | Cached account list + browser running flag |
| GET | `/accounts?live=1` | Live status when the dedicated browser is already running (never starts one) |
| POST | `/accounts/<id>/login` | Open the login page in the dedicated browser |
| POST | `/accounts/<id>/logout` | Clear that site's cookies and stop the browser |
| POST | `/accounts/<id>/refresh` | Explicit status check (may open the browser) |

## Storage layout

Under `$DSH_PROFILE_DIR/media-reach/` when that variable is present; otherwise
under `~/.dsh/media-reach/` (in DSH Desktop the plugin currently falls back to
the latter):

```text
state.json          # safe account metadata, never cookies
browser.json        # pid/port/profile marker for adopting our own browser
browser-profile/    # dedicated Chrome/Edge profile (cookies here)
```

On unload the plugin closes only a browser whose marker matches its profile
directory; an unrelated process on the port is never killed.

## Deliberate limits

- The plugin does not script a channel's search/read itself. What the model
  sees and concludes depends on the live page, the platform's risk controls and
  its own reasoning. The guide asks it to state sample size and uncertainty.
- Account channels intentionally use the same visible dedicated browser;
  Xiaohongshu blocked headless Chrome on the tested network. The generic CDP
  tool does not bring it to the foreground and does not use OS input; a
  screenshot is optional.
- No keyword-search automation functions, comments API, or write actions exist
  in plugin code. No background polling, notifications or scheduled content
  lookups.
- Live account logins (all three channels) depend on the user and platform
  anti-automation behaviour; page/API shapes are inherently fragile and need
  re-verification when the sites change.

# Verification record — 2026-12-30

This is what was actually run during development. Nothing here claims that a complete live
model-driven `/find` answer was produced or that a test completed the user's login.

## Automated checks

```text
node --test 'tests/*.test.mjs'     → 53 tests, 53 pass, 0 fail
node scripts/check-package.mjs    → package check passed
node --check <active js files>    → syntax OK
```

Coverage includes:

- config defaults/clamping (browser, timezone, page timing);
- `/find` channel-alias parsing and usage errors;
- handoff prompt: user's natural-language command, channel guide with `updatedAt`, account status,
  prepared page URL/title, `DSH Media` marker, page-tool instruction, read-only/untrusted-content
  rules; no fixed per-task channel tool names;
- Xiaohongshu `prepareForFind` with a fake browser: visible start, explore-page navigation, hydrated
  login check, tab-title marker, `NEED_LOGIN` / `XHS_RISK_BLOCKED` paths;
- Bilibili and Weibo `prepareForFind` with a fake browser: visible start, channel-page navigation,
  site-specific login signal (`/x/web-interface/nav`; mobile `/api/config`), tab-title markers and
  `NEED_LOGIN`; live polling leaves a page on another channel alone for the shared browser;
- `media_reach_page` with a fake browser/page: snapshot text and numbered refs; click via CDP mouse
  events; type via click + `Input.insertText` + Enter key events; scroll/navigate; screenshot
  capture + DSH attachment image block; `STALE_REF`/`NO_PAGE` errors;
- host integration: `/find` and one generic `tools` registration; the message source is
  `media-reach-find` (not `user`) with `form: 'notice'` and a short summary; `/find web` does not
  call web services itself; a prepared page handoff includes live page info; `NEED_LOGIN` does not
  wake the model;
- old pure helpers kept for reference: Xiaohongshu ObjectId timestamp, payload parsing/URL
  building, date resolution, state ledger, browser arguments, HTTP request guard.

## Live background page test on the real signed-in Xiaohongshu profile

Using the actual dedicated Chrome profile (logged-in state from the user), with a one-shot script
calling the plugin's real `BrowserManager`, `createXiaohongshuChannel().prepareForFind()` and
`media_reach_page` code (no CUA / computer-use calls, no `app.activate`, no OS mouse or keyboard):

1. `prepareForFind` started the visible dedicated Chrome, navigated to
   `https://www.xiaohongshu.com/explore`, verified `logged_in: true`, and returned
   `DSH Media · 小红书 · 小红书 - 你的生活兴趣社区`.
2. `media_reach_page {action:'snapshot'}` returned the page text, scroll dimensions, and numbered
   interactive elements (including the search `textarea`, placeholder `搜索小红书`, ref 15).
3. A programmatic JS value setter + synthetic events did **not** submit: after re-render the
   active element became BODY and the URL stayed on explore. Two different button clicks opened
   upload/AI surfaces and were not the search submit — evidence that candidate refs must be used
   for the intended element.
4. Switching type to: CDP mouse click at the field, `Input.insertText("尼康Z8 价格")`, focus
   emulation, Enter keyDown/Up with CR text **did work**: the URL became
   `https://www.xiaohongshu.com/search_result_ai?keyword=...`, title `尼康Z8 价格 - 小红书搜索`.
   This is the code shipped in `src/tools/page-tool.js`.
5. Direct `action:'navigate'` to
   `https://www.xiaohongshu.com/search_result?keyword=%E5%B0%BC%E5%BA%B7Z8%20%E4%BB%B7%E6%A0%BC`
   also rendered a normal search results page with post titles, authors, dates (e.g. `10-13`,
   `12-19`, `2天前`, `9小时前`), and `Z8` links. A fresh snapshot read the page text/links.
6. `Page.captureScreenshot` path and DSH attachment block are covered by unit tests; no screenshot
   was needed for this live text run. Every action ran under the browser lock and touched the idle
   timer; the browser process was closed after the temporary tests.

These checks show the page can be read and operated through CDP in the background — no foreground
computer-use is inherent to the design.

## Isolated DSH 0.3.0-rc.3 web profile (page-tool build)

A clean temporary `web`-template profile with a throwaway `DSH_HOME` linked the local checkout and
was booted with a debug config patch on a loopback port. Its stdout was:

```text
[dsh-media-reach] plugin activated (0.1.0)
[dsh-media-reach] registered generic media_reach_page tool
dsh web: http://127.0.0.1:63507/?...
```

No plugin errors in stderr. In earlier isolated runs (before Bilibili/Weibo were added) the
authenticated `GET /api/dsh-media-reach/accounts` returned both then-existing views (`xiaohongshu`
logged_out, `web` ready) and `browser.running: false` when no browser was open. The host integration
test now asserts all four views: `xiaohongshu` / `bilibili` / `weibo` logged_out and `web` ready.

## User-observed login in the desktop host

After a restart and the user signing in themselves, the actual desktop host's `/find` handoff
reported `status: logged_in` / `loggedIn: true` for Xiaohongshu. This confirms the dedicated
visible-browser login flow can be completed by the user. The page-tool version then needs another
DSH restart to load.

## Earlier isolated UI / browser checks (same client code)

- A clean isolated profile loaded an earlier bundle; the Settings page showed
  **Media accounts / 媒体账号**, status badges, Sign in / Check status buttons, the persistent
  `/find` hint and privacy footer. There were no `Runtime.exceptionThrown`/console errors during
  Settings interactions.
- Locale switching from Chinese to English updated the sidebar label and page strings.
- `check status` / `login` launched a visible dedicated Chrome on the dedicated profile and loaded
  Xiaohongshu's explore page; hydrated state read back as logged out, not the security page.
- `logout` cleared Xiaohongshu cookies, verified none remained, stopped the browser and removed the
  marker after navigating to `about:blank` and retrying an expiry pass.
- Closing the dedicated browser while sign-in was pending showed the browser-closed notice and
  restored normal buttons; **Cancel sign-in** removed the browser marker.
- The Settings screenshot (`docs/assets/media-accounts.en.png`) was read and visually inspected
  through the now-enabled image input: title, account cards, badges and buttons render legibly in
  the dark theme.

## Not verified yet

- A real model-driven `/find` turn from the plugin context through `media_reach_page` snapshot,
  search, opening several notes, reading text/comments and answering end to end. The page tool
  itself was live-tested as above; the integration test uses a fake agent/browser for the full
  command path.
- The actual UI rendering of the new non-user `notice` context row in a live session
  (classification was verified from DSH's Chat projection source and message-source tests; the
  earlier giant `source.kind:'user'` message was the reported bug).
- A live signed-in login on Bilibili or Weibo. Using the actual channel modules, a fresh throwaway
  dedicated profile returned `logged_out` from Bilibili's `/x/web-interface/nav` (`code: -101,
  isLogin: false`) and Weibo's mobile `/api/config` (`login: false`). Calling Weibo `live()` while
  the shared page was on Bilibili did not navigate; both `prepareForFind` paths threw `NEED_LOGIN`;
  `login()` opened `passport.bilibili.com/login` and `passport.weibo.com/sso/signin`. The channel
  tests use fixtures for the logged-in branch; the user still needs to sign in from Settings on
  the real dedicated profile to verify the logged-in state end to end.
- Light theme, narrow viewport, screen-reader output and full keyboard-only traversal.

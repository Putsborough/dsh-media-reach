# Changelog

All notable changes to this project are documented here. This project follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses semantic versioning.

## [Unreleased]

### Added — Bilibili and Weibo account channels

- Added `bilibili` (`bilibili`, `bili`, `哔哩哔哩`, `哔哩`, `b站`) and `weibo` (`weibo`, `微博`,
  `新浪微博`) account channels with visible sign-in, safe account metadata, site-scoped logout,
  `prepareForFind`, and model-facing `findGuide` text. Both feed the existing generic
  `media_reach_page` tool; there are no channel-specific task tools.
- Bilibili login state is read from the site's own `/x/web-interface/nav` endpoint called from the
  loaded page; `/find 哔哩哔哩 …` prepares `https://www.bilibili.com/`.
- Weibo uses its mobile web (`https://m.weibo.cn/`) and `/api/config` login flag; `/find 微博 …`
  prepares the signed-in mobile home. Logout clears only Weibo/Sina SSO cookies and origins.
- Settings `live` polling is now site-scoped for every account channel, so the shared dedicated page
  cannot be navigated away by polling after a different channel's login click.
- Added shared account utilities (JSON-safe account view, cookie-domain matching, site-scoped logout
  cleanup) and channel tests; the deterministic suite is now **53** tests.

### Changed — model-driven page handoff (replaces the fixed-tool attempt)

- `/find <channel> <natural-language command>` resolves only the channel alias. The current
  conversation model interprets the rest and carries it out with its own general tools; it is not
  restricted to a pre-defined list of fixed task functions.
- For Xiaohongshu, `prepareForFind` opens the signed-in explore page in the visible dedicated
  Chrome/Edge window, verifies hydrated login state, prefixes the tab title with `DSH Media`, and
  hands the page coordinates to the model. The model is guided to use one generic background
  `media_reach_page` tool (CDP snapshot/click/type/scroll/navigate) to search, open recent notes,
  read note bodies and comments, then answer with citations. It needs no computer-use,
  foreground focus or OS mouse/keyboard. This is what the requested “尼康Z8 价格” example needs.
- The model's `/find` context is delivered as a non-`user` message source with `form: 'notice'`
  and a short summary, so DSH shows a compact injected-context row instead of replacing the user's
  message with the whole handoff prompt.
- Removed the fixed per-task `media_reach_*` capability tools and manifest tool, the capability
  registry/tool builder, and their automatic tool registration. Channels now supply a
  natural-language `findGuide` with `updatedAt`; `/find` reads it fresh. The one plugin-registered
  model tool is the generic `media_reach_page` controller (background CDP page text/refs,
  click/type/scroll/navigate/back, optional screenshot via DSH attachment blocks). Web's guide
  points to the conversation's general web tools (no plugin-registered search tool, no prepared
  page).
- Config was reduced to what the new design uses: browser settings, `timezone` (shown to the
  model), `xiaohongshu.pageTimeoutMs` / `pageSettleMs`, and `debug`. Removed capability refresh,
  collector and image-attachment limits.
- Tests: 53 passing — page preparation (fake browser), `NEED_LOGIN`, non-user notice context
  source, guide content, one generic page tool registration, and background snapshot/click/type/
  screenshot behavior with a fake browser.

## [0.1.0] — 2026-12-30

### Added

- DSH plugin bundle `dsh-media-reach` with a Host/Client split and `engines.dsh: ^0.3.0-rc.3`.
- Settings → Media accounts: a `settings.section` page with a media-account list, status badges,
  Sign in / Sign out / Check status actions, localized English + Chinese UI and theme tokens.
- Xiaohongshu account channel: visible dedicated Chrome/Edge login, page-state login detection,
  site-scoped logout, and a following-updates collector that captures the page's own following
  list, filters notes by the ObjectId timestamp (verified on the detail page), and returns text +
  image evidence.
- Web channel: uses DSH's configured `ctx.web` search and page fetch, with no extra API key.
- Global `/find` slash command: `/find <小红书|web> <request>`. It collects evidence with a time
  budget and appends one ordinary user follow-up message for the current conversation model,
  including up to six evidence images via DSH's attachment service when available.
- Partial-coverage reporting (`coverage.reasons`), prompt-injection boundary in the evidence
  prompt, loopback/same-origin Settings API guard, idle browser close, browser adoption marker and
  plugin-unload cleanup.
- Documentation: English/Chinese README, architecture, DSH plugin notes, adding-a-channel guide,
  Agent-Reach template reference and research probe scripts.
- Unit tests for config normalization, `/find` parsing, Xiaohongshu pure helpers, evidence prompt
  and HTML-to-text conversion; package-check script.

### Known limits

- Only Xiaohongshu following updates and Web search are implemented.
- Live Xiaohongshu sign-in requires the user's real action; login and following-reading must be
  re-verified on the target machine and may be affected by platform risk controls.
- Video evidence is text-only; videos are not downloaded.
- Ordinary headless Chrome receives Xiaohongshu's security-restriction page on the tested network;
  the default is a visible dedicated browser.

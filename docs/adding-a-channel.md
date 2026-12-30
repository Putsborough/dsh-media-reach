# Adding another media channel

`/find <channel> <natural-language command>` is model-driven. A channel does
**not** declare a fixed list of task-specific model functions. It supplies:

- account status / login / logout operations;
- optional `prepareForFind()` that puts a channel into a state the model can act
  on (for an account channel: a signed-in page in the dedicated visible browser);
- a natural-language `findGuide` with `updatedAt`, explaining how the model
  should work the channel (`media_reach_page` background CDP for a signed-in
  page, general web tools for Web, etc.).

The model reads the guide and operates the page/tools itself. Adding a channel
does not change the `/find` parser; the Settings page renders accounts from the
account-view shape, with channel labels added to the dictionaries.

## 1. Create the channel module

Create `src/channels/<id>/index.js` exporting
`create<Name>Channel({ browser, store, config, log })` (channels without account
state can ignore `browser/store`). Return:

```js
{
  id: 'your-channel',              // stable id used in API paths and /find aliases
  kind: 'account',                 // 'account' has login/logout; 'builtin' has none
  label: { en: 'Your channel', zh: '你的渠道' },
  aliases: ['your-channel', '中文别名'],

  findGuide: {
    updatedAt: '2026-12-30',
    text: `Explain how the model should understand the request and operate
this channel. For a signed-in page say: use media_reach_page (snapshot, then
type/click/scroll by ref; background CDP, no foreground focus needed);
search/open/read what the user needs; stay read-only; cite what you actually
saw; state limits.`,
  },

  // Optional. Called before the handoff; return the page coordinates for the
  // handoff and/or a view. Throw MediaReachError for actionable states such as
  // NEED_LOGIN or CHANNEL_RISK_BLOCKED.
  async prepareForFind({ signal }) {
    return {
      page: { url: 'https://example.com/home', title: 'DSH Media · Your channel · …' },
      account: await describe(),
    }
  },

  describe,                        // async () => account view (no browser start)
  live,                            // async () => live view while browser already runs
  refresh,                         // async () => explicit status check
  login,                           // async () => view after opening/checking login
  logout,                          // async () => view after clearing only your site's session
}
```

Account views returned by `describe/login/logout/refresh` must be JSON-safe:

```js
{
  id, kind: 'account', status: 'logged_in' | 'logged_out' | 'blocked' | 'error',
  loggedIn: boolean, userId, nickname, checkedAt: number | null,
  error: { code, message } | null,
  loginSupported: true, logoutSupported: true
}
```

## 2. Write the guide for the model

- Explain the workflow in plain natural language, not a menu of preset function
  names. Example for Xiaohongshu: use `media_reach_page` on the signed-in page to
  snapshot, search with the page's own search box (type with optional submit),
  open several recent notes, read note text and comments, compare concrete
  prices, report sample/date limits, cite notes actually viewed, and do not
  post/comment/like/follow/message. Say that refs die after each snapshot.
- Mention that the model should rely on what it actually observes and say so
  when a tool/permission is missing.
- Keep `updatedAt` current; `/find` reads the guide fresh and shows the date to
  the model.
- If the channel needs a signed-in page, a detectable tab-title marker
  (Xiaohongshu uses `DSH Media`) can help you/debugging identify the page. The
  page tool is bound to the dedicated browser page by the plugin, so focus or
  OS window listing is not required.
- Set the starting page in `prepareForFind` to a known state the guide assumes.

## 3. Account/browser requirements

- The channel needs to be added to the `channels` array in `src/index.js`.
- Only the Host `/find` handler calls `prepareForFind`; do not start browsers
  from `describe()` (the Settings page polls it).
- Use `browser.exclusive(async () => { ... })` for every page operation so the
  idle timer cannot close the page mid-operation.
- Use `browser.startIfNeeded({ headless: false })` for a page the model must
  operate with the page tool (all account channels share the visible dedicated
  browser), `browser.navigate(url, { timeoutMs })`,
  `browser.evaluate(script)`, `browser.cookies()`, `browser.touch()`.
- Account channels share **one** browser page. `live()` is polled for every
  account channel while the browser is open, so it must only inspect the
  current page when its host belongs to your channel and must not navigate
  away otherwise. Explicit `login` / `refresh` / `prepareForFind` may navigate.
- Check abort signal (`signal.aborted`) before expensive steps.
- `logout()` must clear **only your site's** cookies/origins and verify they are
  gone; `clearSiteAndStop` in `src/channels/account-utils.js` is the shared
  implementation. Never open or modify the user's everyday browser profile.
- Keep secrets out of `state.json`; store only non-secret public metadata via
  `store.update(id, patch)`.

## 4. Register the channel and client labels

In `src/index.js`:

```js
channels.push(createYourChannel({ browser, store, config, log }))
```

The `/find` parser uses `channel.aliases`, the handoff reads `channel.findGuide`
and calls `channel.prepareForFind`. The Settings page already renders account
status and actions from the view shape. Add `account.<id>.name` and
`account.<id>.description` to EN/ZH dictionaries in `client/client.js`. A
`kind: 'builtin'` channel is rendered without login actions.

Add any channel-specific configuration defaults in `src/config.js` and matching
fields in the `Config` schema (`src/index.js`).

## 5. Tests, docs, changelog

- Unit-test the guide shape/`updatedAt` and `prepareForFind` with a fake browser
  (visibility, navigation, login check, title marker, NEED_LOGIN path).
- Test that `/find` handoff includes the user command, guide, page URL/marker
  and account state, and that the follow-up message uses a non-`user` source
  with `form: 'notice'` (so it does not replace the user's input).
- Do not assert a task-specific channel tool: there is none.
- Test `media_reach_page` actions with a fake browser/page when you touch page
  control; the shared tool lives in `src/tools/page-tool.js`.
- Update both READMEs, CHANGELOG, `docs/architecture.md` and `docs/verification.md`.
- Record what was verified live (fake browser vs. real page); never claim a
  user login or a live model-driven page run was completed by a test.

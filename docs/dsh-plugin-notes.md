# DSH plugin notes (version 0.3.0-rc.3)

This file records the live APIs and constraints this bundle was built against.
The running installation is the authority; re-check `cordis_inspect`/package
docs after a DSH upgrade.

- Running DSH: `0.3.0-rc.3` (host `Runtime.getVersion`).
  `engines.dsh` is therefore `^0.3.0-rc.3`.
- Host bundle contract: `package.json` `dsh.bundle.patch` → `cordis.patch.yml`
  inserts `- id: media-reach, name: dsh-media-reach`.
- Client contract: `./client` module calls
  `window.__ModuleLoader__.load({ id: 'dsh-media-reach', factory(require) { ... } })`.
  React is obtained with `require('react')`; do not bundle/require a host UI
  package. `dsh.client.platform = 'web'`, `immediately: true`, inject order
  includes `@deepseek-ai/dsh-client-locale` and
  `@deepseek-ai/dsh-client-ui-settings`.
- Settings page: register in the `settings.section` list slot:

```js
ctx.slots.inject('settings.section', () => ctx.slots.register(
  { name: 'settings.section', id: 'media-reach-accounts', order: 40,
    label: () => t('nav.label') },
  PageComponent,
))
```

  The factory `settings.section.view` passes only shell owner props such as
  `close`; the component reads its data with `fetch` from our own localhost API.
  Slot label thunks are re-read after locale changes. The component also uses
  `useSyncExternalStore` on `ctx.locale` to re-render on language changes.
- Locale: `ctx.locale.register(namespace, locale, flatDictionary)` for `en`,
  `zh`, `zh-CN` (and `zh-Hans`); visible strings go through
  `ctx.locale.bind(namespace)`. Plugin-manager metadata is `locale/en.json` and
  `locale/zh.json` with `meta.title` and `meta.description`, with an `./icon`
  SVG export (max 256 KiB, self-contained; no `<text>`/scripts).
- Commands: `ctx.commands.register({ definitionId, name, description,
  input: { hint, attachments: true }, handler })`. `handler(invocation)` receives
  `{ agent, rawInput, attachments, signal }` and returns
  `{kind:'success', text?}` or `{kind:'error', text}`. **Command output never
  enters the model request**. To hand a `/find <channel> <command>` request to
  the selected model, call `invocation.agent.followup(createUserMessage({ content,
  source }))` (`@deepseek-ai/dsh-llm`). The message must use a **non-`user`
  source**: DSH Chat classifies user/message with `source.kind !== 'user'` as
  injected context. Our source is `{ kind:'media-reach-find', form:'notice',
  summary, channel }`; `summary` is a one-line account shown without expanding
  the row (`ContextFormed` requires it for `form:'notice'` in the type system).
  With a waking `followup`, DSH renders it as a compact turn-trigger context
  row; its full `content` still reaches the model. This is the fix for the
  earlier bug where a `source.kind:'user'` followup showed the entire handoff as
  if the user had typed it. `followup` wakes the agent; `agent.inject` does
  not. A plain `agent.inject` followed by nothing would sit in the inbox.
- One **generic** model tool, `media_reach_page`, is registered via
  `ctx.inject(['tools'], sub => sub.tools.register(definition))` in
  `src/index.js`. It is a raw `ToolDefinition` with a standard JSON Schema
  `parameters` object and `output: { schema, render }`. It exposes page-level
  actions only: snapshot (page text, visible textarea/input/link/button refs and
  rects), click, type, scroll, navigate, back, wait, screenshot. There is no
  `following_updates`, `read_note`, `search_notes` or fixed channel menu;
  removing those was deliberate after feedback.
- The tool runs inside `browser.exclusive()` against the dedicated page:
  snapshot is a DOM `evaluate`; click is CDP `Input.dispatchMouseEvent`
  pressed/released at the element center; type is a trusted CDP click plus
  `Input.insertText` after selecting the old text (a JS setter lost focus after
  the site re-rendered and did not submit). Submit sends a CDP Enter with
  `text:'\r'` after `Emulation.setFocusEmulationEnabled`. `scroll` changes
  `window.scrollY`; `navigate` uses the browser manager; `back` uses CDP
  navigation history. These need no OS mouse/keyboard and no foreground window.
- Screenshot (optional) comes from `Page.captureScreenshot` over CDP and is saved
  with `ctx.attachments.saveImages`; `output.render` returns the text block plus
  `{type:'image', attachment}` blocks. DSH's own computer-use provider is not
  used by this plugin and need not be enabled. General web tools come from the
  DSH profile.
- Web access: optional service `ctx.web` with
  `search({query,maxResults}, signal)` → `{sources:[{url,title,snippet,summary,
  publishedAt}], content?, truncated}` and `fetch({url}, signal)` →
  `{url,statusCode,body:{kind:'html'|'text',content},truncated}`. It uses the
  user's configured provider. No new provider was added by this plugin.
- HTTP routes: `ctx.webServer.register({ kind: 'prefix', path, handler(req,res) })`
  on a loopback webserver. Our handler validates method, loopback socket/Host,
  Origin/same origin, `sec-fetch-site`, and JSON content type. `req`/`res` are
  Node `IncomingMessage`/`ServerResponse`.
- Cleanup: `ctx.inject([...], (sub) => { ...; return disposer })` handles the
  registration lifetime. `ctx.effect(() => () => browser.dispose())` closes our
  dedicated browser when the plugin unloads.
- Config: export `Config = z.object({...})` from
  `@deepseek-ai/schemastery`; nested defaults work. `apply(ctx, config)` still
  runs `normalizeConfig()` because tests/embedders may pass partial objects.
- The plugin declares no runtime npm dependencies. Node 22+ provides `fetch`
  and `WebSocket`, both used by our CDP client. `@deepseek-ai/schemastery`
  resolves from the DSH installation (same pattern as other installed bundles).
- **Linked local checkouts and official-package resolution.** DSH installs a
  local directory bundle as a symlink (`link:E:/...`). Node then resolves bare
  imports from the checkout's real path, which is outside the profile's
  `node_modules`. Our `src/dsh-packages.js` therefore tries the normal import
  first, then `createRequire` anchored at `$DSH_PROFILE_DIR/package.json` and
  `$DSH_INSTALL_DIR/package.json`. This is how `@deepseek-ai/schemastery`
  (Config schema) and the preferred `@deepseek-ai/dsh-llm` message factory are
  loaded while the project remains a linked checkout with zero dependencies.
  The `Config` export is omitted when neither anchor is available (the plugin
  still works with `normalizeConfig()` defaults); `/find` has a local
  `createUserMessage` fallback if the official package cannot be imported.

Runtime storage for this plugin is under `$DSH_PROFILE_DIR/media-reach/`; the
dedicated profile is not the user's everyday Chrome profile. Web GUI
verification should use the authenticated DSH window; do not launch a separate
browser to fake the rendered page.

## Verification notes (2026-12-30)

- Unit/integration tests: 53 passing (`node --test 'tests/*.test.mjs'`), plus
  `scripts/check-package.mjs`.
- A clean temporary profile with a debug config patch logged
  `plugin activated (0.1.0)` with no stderr.
  In an earlier run the authenticated accounts API returned the then-existing
  views; the host integration test now asserts all four views (Xiaohongshu,
  Bilibili, Weibo, Web) with browser.running false.
- Earlier isolated UI runs (same client code) showed the settings nav + page
  and no console errors; `check status` / `login` started a visible dedicated
  Chrome on XHS's explore page and `logout` cleared cookies and stopped it.
- The current model's image input was enabled; the Settings screenshot was read
  and visually inspected successfully.
- The new `/find` handoff uses a non-user `notice` source; this is covered by
  the integration test (custom context message, page coordinates, guide).
  Integration also checks that exactly one generic tool, `media_reach_page`,
  is registered.
- Live page-tool test on the actual logged-in Xiaohongshu profile: snapshot read
  the explore DOM; CDP click + `Input.insertText` + Enter submitted "尼康Z8 价格"
  and reached the search result page; direct search URL navigation and another
  snapshot also worked. Scripts were temporary and the browser was closed.
- Not verified: completing the real QR/phone login by a test, and a complete
  live model-driven `/find` turn through to the final answer in an isolated
  profile.

/**
 * Bilibili account channel.
 *
 * Sign-in happens in the dedicated visible browser. `/find 哔哩哔哩 …` opens the
 * signed-in Bilibili home page and hands it to the current conversation model:
 * the model uses the generic `media_reach_page` tool (background CDP) to
 * search, open results, read titles/descriptions/comments and answer. There
 * are no fixed Bilibili task functions and no computer-use/foreground input.
 *
 * Login state comes from Bilibili's own navigation endpoint called from the
 * loaded page with the browser's cookies. No password is read or stored.
 */
import { MediaReachError } from '../../errors.js'
import { makeAccountView, throwIfAborted, clearSiteAndStop, sleep } from '../account-utils.js'

const BILI_HOME = 'https://www.bilibili.com/'
const BILI_LOGIN = 'https://passport.bilibili.com/login'
/** Update this date when the Bilibili page-operation guide changes. */
export const BILI_FIND_GUIDE_UPDATED_AT = '2026-12-30'

const BILI_STATUS_SCRIPT = `(async () => {
  const out = {
    url: location.href,
    title: document.title,
    hydrated: false,
    loggedIn: false,
    userId: '',
    nickname: '',
    onLoginPage: /passport\\.bilibili\\.com\\/login/i.test(location.href),
    onSite: /(^|\\.)bilibili\\.com$/i.test(location.hostname),
    error: null,
  };
  if (!out.onSite) return out;
  try {
    const response = await fetch('https://api.bilibili.com/x/web-interface/nav', {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    const payload = await response.json();
    const data = payload && payload.data || {};
    out.hydrated = true;
    out.loggedIn = payload && payload.code === 0 && data.isLogin === true;
    out.userId = data.mid == null ? '' : String(data.mid);
    out.nickname = data.uname == null ? '' : String(data.uname);
    out.navCode = payload && payload.code != null ? payload.code : null;
  } catch (error) {
    out.error = String(error);
  }
  return out;
})()`

function isBilibiliPageHost(host) {
  return /(^|\.)bilibili\.com$/i.test(String(host || '')) && !/^passport\.bilibili\.com$/i.test(String(host || ''))
}

function makeView(entry) {
  return makeAccountView({ id: 'bilibili', entry })
}

export function createBilibiliChannel({ browser, store, config, log }) {
  const cfg = config.bilibili || config.xiaohongshu

  async function pageLocation() {
    try {
      const value = await browser.evaluate('({ host: location.hostname, url: location.href })')
      return value && typeof value === 'object' ? value : { host: '', url: '' }
    } catch {
      return { host: '', url: '' }
    }
  }

  /** Read status from a Bilibili page, optionally navigating to the home page first. */
  async function readStatusInPage({ navigateIfNeeded = false } = {}) {
    let location = await pageLocation()
    if (navigateIfNeeded && !isBilibiliPageHost(location.host)) {
      await browser.navigate(BILI_HOME, { timeoutMs: cfg.pageTimeoutMs })
      await sleep(cfg.pageSettleMs)
      location = await pageLocation()
    }
    if (!isBilibiliPageHost(location.host)) {
      return { ...location, hydrated: false, loggedIn: false, userId: '', nickname: '', error: null }
    }
    let status = await browser.evaluate(BILI_STATUS_SCRIPT)
    for (let i = 0; i < 4 && !status?.hydrated && !status?.error; i++) {
      await sleep(700)
      status = await browser.evaluate(BILI_STATUS_SCRIPT)
    }
    return status
  }

  /** Persist only safe account metadata, never cookies. */
  async function rememberStatus(status) {
    if (!status?.hydrated) return
    await store.update('bilibili', {
      loggedIn: status.loggedIn === true,
      userId: status.userId || '',
      nickname: status.nickname || '',
      checkedAt: Date.now(),
      errorCode: null,
      errorMessage: null,
    })
  }

  async function view() {
    await store.load()
    return makeView(store.get('bilibili'))
  }

  /** Live settings polling: only inspect when the shared page is currently on Bilibili. */
  async function live() {
    return browser.exclusive(async () => {
      if (!(await browser.isRunning())) return view()
      try {
        const location = await pageLocation()
        if (!isBilibiliPageHost(location.host)) return view()
        const status = await readStatusInPage({ navigateIfNeeded: false })
        await rememberStatus(status)
        browser.touch()
        return view()
      } catch (error) {
        log.warn('live Bilibili status check failed:', error instanceof Error ? error.message : String(error))
        return view()
      }
    })
  }

  /** User-initiated login: open Bilibili's own QR/login page in the dedicated window. */
  async function login() {
    return browser.exclusive(async () => {
      await store.load()
      await browser.startIfNeeded({ headless: false })
      let location = await pageLocation()
      if (isBilibiliPageHost(location.host)) {
        const status = await readStatusInPage({ navigateIfNeeded: false })
        await rememberStatus(status)
        if (status.loggedIn) {
          browser.touch()
          return view()
        }
      }
      await browser.navigate(BILI_LOGIN, { timeoutMs: cfg.pageTimeoutMs })
      await sleep(cfg.pageSettleMs)
      browser.touch()
      return view()
    })
  }

  /** Explicit status check from Settings; may open/navigate the dedicated browser. */
  async function refresh() {
    return browser.exclusive(async () => {
      await store.load()
      await browser.startIfNeeded({ headless: false })
      const status = await readStatusInPage({ navigateIfNeeded: true })
      await rememberStatus(status)
      browser.touch()
      return view()
    })
  }

  /** Prepare the visible signed-in home page for a model-driven `/find`. */
  async function prepareForFind(options = {}) {
    const signal = options.signal
    return browser.exclusive(async () => {
      await store.load()
      throwIfAborted(signal)
      await browser.startIfNeeded({ headless: false })
      await browser.navigate(BILI_HOME, { timeoutMs: cfg.pageTimeoutMs })
      await sleep(cfg.pageSettleMs)
      const status = await readStatusInPage({ navigateIfNeeded: false })
      await rememberStatus(status)
      browser.touch()
      if (!status?.hydrated) {
        throw new MediaReachError('STATUS_CHECK_FAILED', 'Bilibili did not finish loading in the dedicated browser', {
          hint: 'Try again; the dedicated browser window is still open.',
        })
      }
      if (!status.loggedIn) {
        throw new MediaReachError('NEED_LOGIN', '哔哩哔哩尚未登录。请打开 DSH 设置 → 媒体账号 → 登录，完成登录后再试。', {
          hint: 'The user signs in themselves in the dedicated browser window; the plugin never handles passwords.',
        })
      }
      const marker = 'DSH Media · 哔哩哔哩'
      const page = await browser.evaluate(`(() => {
        try {
          if (!document.title.includes('DSH Media')) document.title = ${JSON.stringify(marker)} + ' · ' + (document.title || '哔哩哔哩')
        } catch {}
        return { url: location.href, title: document.title }
      })()`)
      return {
        page: { url: String(page?.url || BILI_HOME), title: String(page?.title || '') },
        account: await view(),
      }
    })
  }

  /** Clear only Bilibili cookies/origins, then stop the dedicated browser. */
  async function logout() {
    return browser.exclusive(async () => {
      await store.load()
      if (!(await browser.isRunning())) await browser.startIfNeeded({ headless: true })
      await clearSiteAndStop(browser, {
        domains: ['bilibili.com'],
        origins: [
          'https://www.bilibili.com',
          'https://passport.bilibili.com',
          'https://api.bilibili.com',
          'https://search.bilibili.com',
          'https://space.bilibili.com',
          'https://account.bilibili.com',
        ],
        label: 'Bilibili',
      })
      await store.update('bilibili', {
        loggedIn: false, userId: '', nickname: '', checkedAt: Date.now(), errorCode: null, errorMessage: null,
      })
      return view()
    })
  }

  const findGuide = {
    updatedAt: BILI_FIND_GUIDE_UPDATED_AT,
    text: `This is a read-only research task on a signed-in Bilibili page. Use the generic \`media_reach_page\` tool — not computer-use and not a fixed channel task function — to read and operate this page. Its actions run through Chrome DevTools in the background and need no foreground window focus, OS mouse or keyboard.

1. Interpret the user's command yourself and derive one to three concise search queries.
2. Call media_reach_page with {"action":"snapshot"} to read the page text and numbered interactive element refs. Use Bilibili's own search box (or a search URL you navigate to): {"action":"type","ref":<search box ref>,"text":"<query>","submit":true}. After every action call snapshot again — refs from a previous snapshot are stale. Use scroll, click on a result, and back to open and read pages.
3. Open several relevant recent videos or posts. Read titles, descriptions, tags, visible on-screen text and comments; expand "more" where available. The page tool cannot watch a video or hear audio: rely only on text actually present on the page and say when the available text is insufficient.
4. Extract concrete facts/figures from what the pages actually say, compare them and state the sample size, dates and uncertainty. Judge recency from the dates shown.
5. Answer in the user's language. Cite each page you actually read with its URL or title and date. Say what you could not access or verify.
6. Stay read-only: do not log out, follow, like, comment, post, message or change account settings.

Do not use computer-use tools or bring the browser window to the foreground for this task. If media_reach_page reports NO_PAGE or a stale ref, call snapshot again or ask the user to rerun /find. If the page tool is unavailable, say so plainly instead of pretending you searched.`,
  }

  return {
    id: 'bilibili',
    kind: 'account',
    label: { en: 'Bilibili', zh: '哔哩哔哩' },
    aliases: ['bilibili', 'bili', '哔哩哔哩', '哔哩', 'b站'],
    findGuide,
    prepareForFind,
    describe: view,
    live,
    refresh,
    login,
    logout,
  }
}

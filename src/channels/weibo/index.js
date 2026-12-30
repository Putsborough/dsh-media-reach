/**
 * Weibo account channel.
 *
 * The channel uses Weibo's mobile web page (m.weibo.cn) because its
 * same-origin `/api/config` endpoint reliably reports the browser session's
 * login state. `/find 微博 …` opens the signed-in mobile web home and hands it
 * to the current conversation model, which drives it with the generic
 * background `media_reach_page` tool (CDP snapshot/click/type/scroll). No fixed
 * task functions and no computer-use or foreground focus are required.
 *
 * Logout clears only Weibo/Sina-SSO cookies for this sign-in. Passwords and
 * verification codes stay in the website's own login flow.
 */
import { MediaReachError } from '../../errors.js'
import { makeAccountView, throwIfAborted, clearSiteAndStop, sleep } from '../account-utils.js'

const WEIBO_HOME = 'https://m.weibo.cn/'
const WEIBO_LOGIN_FALLBACK = 'https://passport.weibo.com/sso/signin?entry=wapsso&source=wapssowb&url=https%3A%2F%2Fm.weibo.cn%2F'
/** Update this date when the Weibo page-operation guide changes. */
export const WEIBO_FIND_GUIDE_UPDATED_AT = '2026-12-30'

const WEIBO_STATUS_SCRIPT = `(async () => {
  const out = {
    url: location.href,
    title: document.title,
    hydrated: false,
    loggedIn: false,
    userId: '',
    nickname: '',
    onWeiboMobile: /(^|\\.)weibo\\.cn$/i.test(location.hostname),
    onLoginPage: /passport\\.weibo\\.com|login\\.sina\\.com\\.cn/i.test(location.hostname),
    loginUrl: '',
    error: null,
  };
  if (!out.onWeiboMobile) return out;
  try {
    const response = await fetch('/api/config', {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    const payload = await response.json();
    const data = payload && payload.data || {};
    const user = data.user || data.userInfo || {};
    out.hydrated = true;
    out.loggedIn = data.login === true || data.login === 1;
    const id = data.uid != null ? data.uid : (user.id != null ? user.id : (user.uid != null ? user.uid : ''));
    out.userId = id === '' ? '' : String(id);
    out.nickname = data.screen_name || data.nick || data.name || user.screen_name || user.name || '';
    out.loginUrl = typeof data.loginUrl === 'string' ? data.loginUrl : '';
  } catch (error) {
    out.error = String(error);
  }
  return out;
})()`

function makeView(entry) {
  return makeAccountView({ id: 'weibo', entry })
}

export function createWeiboChannel({ browser, store, config, log }) {
  const cfg = config.xiaohongshu // shared account-channel page timings

  async function pageLocation() {
    try {
      const value = await browser.evaluate('({ host: location.hostname, url: location.href })')
      return value && typeof value === 'object' ? value : { host: '', url: '' }
    } catch {
      return { host: '', url: '' }
    }
  }

  /** Read status from m.weibo.cn, optionally navigating to its home page first. */
  async function readStatusInPage({ navigateIfNeeded = false } = {}) {
    let location = await pageLocation()
    if (navigateIfNeeded && !location.host.endsWith('weibo.cn')) {
      await browser.navigate(WEIBO_HOME, { timeoutMs: cfg.pageTimeoutMs })
      await sleep(cfg.pageSettleMs)
      location = await pageLocation()
    }
    if (!location.host.endsWith('weibo.cn')) {
      return { ...location, hydrated: false, loggedIn: false, userId: '', nickname: '', error: null }
    }
    let status = await browser.evaluate(WEIBO_STATUS_SCRIPT)
    for (let i = 0; i < 4 && !status?.hydrated && !status?.error; i++) {
      await sleep(700)
      status = await browser.evaluate(WEIBO_STATUS_SCRIPT)
    }
    return status
  }

  async function rememberStatus(status) {
    if (!status?.hydrated) return
    await store.update('weibo', {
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
    return makeView(store.get('weibo'))
  }

  /** Live settings polling: only inspect when the shared page is on m.weibo.cn. */
  async function live() {
    return browser.exclusive(async () => {
      if (!(await browser.isRunning())) return view()
      try {
        const location = await pageLocation()
        if (!location.host.endsWith('weibo.cn')) return view()
        const status = await readStatusInPage({ navigateIfNeeded: false })
        await rememberStatus(status)
        browser.touch()
        return view()
      } catch (error) {
        log.warn('live Weibo status check failed:', error instanceof Error ? error.message : String(error))
        return view()
      }
    })
  }

  /** User-initiated login: open the mobile Weibo login flow in the dedicated window. */
  async function login() {
    return browser.exclusive(async () => {
      await store.load()
      await browser.startIfNeeded({ headless: false })
      await browser.navigate(WEIBO_HOME, { timeoutMs: cfg.pageTimeoutMs })
      await sleep(cfg.pageSettleMs)
      const status = await readStatusInPage({ navigateIfNeeded: false })
      await rememberStatus(status)
      if (status.loggedIn) {
        browser.touch()
        return view()
      }
      await browser.navigate(status.loginUrl || WEIBO_LOGIN_FALLBACK, { timeoutMs: cfg.pageTimeoutMs })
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

  /** Prepare the visible signed-in mobile page for a model-driven `/find`. */
  async function prepareForFind(options = {}) {
    const signal = options.signal
    return browser.exclusive(async () => {
      await store.load()
      throwIfAborted(signal)
      await browser.startIfNeeded({ headless: false })
      await browser.navigate(WEIBO_HOME, { timeoutMs: cfg.pageTimeoutMs })
      await sleep(cfg.pageSettleMs)
      const status = await readStatusInPage({ navigateIfNeeded: false })
      await rememberStatus(status)
      browser.touch()
      if (!status?.hydrated) {
        throw new MediaReachError('STATUS_CHECK_FAILED', 'Weibo did not finish loading in the dedicated browser', {
          hint: 'Try again; the dedicated browser window is still open.',
        })
      }
      if (!status.loggedIn) {
        throw new MediaReachError('NEED_LOGIN', '微博尚未登录。请打开 DSH 设置 → 媒体账号 → 登录，完成登录后再试。', {
          hint: 'The user signs in themselves in the dedicated browser window; the plugin never handles passwords.',
        })
      }
      const marker = 'DSH Media · 微博'
      const page = await browser.evaluate(`(() => {
        try {
          if (!document.title.includes('DSH Media')) document.title = ${JSON.stringify(marker)} + ' · ' + (document.title || '微博')
        } catch {}
        return { url: location.href, title: document.title }
      })()`)
      return {
        page: { url: String(page?.url || WEIBO_HOME), title: String(page?.title || '') },
        account: await view(),
      }
    })
  }

  /** Clear Weibo/Sina-SSO cookies and origin storage, then stop the dedicated browser. */
  async function logout() {
    return browser.exclusive(async () => {
      await store.load()
      if (!(await browser.isRunning())) await browser.startIfNeeded({ headless: true })
      await clearSiteAndStop(browser, {
        domains: ['weibo.com', 'weibo.cn', 'sina.com.cn', 'sina.com'],
        origins: [
          'https://weibo.com',
          'https://m.weibo.cn',
          'https://passport.weibo.com',
          'https://login.sina.com.cn',
          'https://passport.sina.com.cn',
        ],
        label: 'Weibo',
      })
      await store.update('weibo', {
        loggedIn: false, userId: '', nickname: '', checkedAt: Date.now(), errorCode: null, errorMessage: null,
      })
      return view()
    })
  }

  const findGuide = {
    updatedAt: WEIBO_FIND_GUIDE_UPDATED_AT,
    text: `This is a read-only research task on a signed-in Weibo page. Use the generic \`media_reach_page\` tool — not computer-use and not a fixed channel task function — to read and operate this page. The prepared page is Weibo's mobile web (m.weibo.cn); its actions run through Chrome DevTools in the background and need no foreground window focus, OS mouse or keyboard.

1. Interpret the user's command yourself and derive one to three concise search queries.
2. Call media_reach_page with {"action":"snapshot"} to read the page text and numbered interactive element refs. Use Weibo's own search control: {"action":"type","ref":<search box ref>,"text":"<query>","submit":true}. After every action call snapshot again — refs from a previous snapshot are stale. Use scroll, click on a post, and back to open and read pages.
3. Open several relevant recent posts. Read the full post text (click "全文" where shown), its date/author and comments. Expand comment threads where useful. Judge recency from the dates shown; note whether a post is a repost or contains an advertisement.
4. Extract concrete facts/figures from what the posts and comments actually say, compare them and state the sample size, dates and uncertainty.
5. Answer in the user's language. Cite each post you actually read with its URL or title and date. Say what you could not access or verify.
6. Stay read-only: do not log out, follow, repost, like, comment, send messages or change account settings.

Do not use computer-use tools or bring the browser window to the foreground for this task. If media_reach_page reports NO_PAGE or a stale ref, call snapshot again or ask the user to rerun /find. If the page tool is unavailable, say so plainly instead of pretending you searched.`,
  }

  return {
    id: 'weibo',
    kind: 'account',
    label: { en: 'Weibo', zh: '微博' },
    aliases: ['weibo', '微博', '新浪微博'],
    findGuide,
    prepareForFind,
    describe: view,
    live,
    refresh,
    login,
    logout,
  }
}

/**
 * Xiaohongshu channel (first media account adapter).
 *
 * `/find 小红书 <natural-language command>` does not map the command to a
 * fixed list of task-specific functions. Instead the host opens the signed-in
 * page in the dedicated visible browser and hands the actual page to the
 * current conversation model, which drives it with the generic background
 * `media_reach_page` tool
 * (screenshots, clicks, typing, scrolling): search, open notes, read bodies and
 * comments, then answer. This module's job is the account, login/logout and
 * page preparation (`prepareForFind`), plus the channel guide below.
 *
 * Login flow:
 *   1. Sign in with a visible, Reach-owned Chrome window. The user scans the QR
 *      code; we only inspect the page's hydrated login state, never passwords.
 *   2. On `/find`, open the explore page, verify the login state, mark the tab
 *      title and hand the page coordinates to the current model.
 *   3. The model searches and reads notes/comments on the page with the
 *      generic background page tool; no fixed task-specific channel function is exposed.
 *
 * A future account channel can copy this shape: describe/login/logout plus
 * prepareForFind + a natural-language findGuide.
 */
import { MediaReachError } from '../../errors.js'
import { sleep } from '../../browser/cdp.js'
import { XHS_STATUS_SCRIPT } from './scripts.js'

const XHS_ORIGIN = 'https://www.xiaohongshu.com'
const EXPLORE_URL = `${XHS_ORIGIN}/explore`
/** Update this date when the Xiaohongshu page-operation guide changes. */
export const XHS_FIND_GUIDE_UPDATED_AT = '2026-12-30'

/** Stop promptly when the caller aborted a `/find` invocation. */
function throwIfAborted(signal) {
  if (!signal?.aborted) return
  const reason = signal.reason
  if (reason instanceof Error) throw reason
  const error = new Error('The media lookup was cancelled')
  error.name = 'AbortError'
  throw error
}

/** Build the JSON view consumed by the settings page. */
function makeAccountView(entry) {
  const errorCode = entry?.errorCode || null
  const loggedIn = entry?.loggedIn === true
  let status = loggedIn ? 'logged_in' : 'logged_out'
  if (errorCode === 'XHS_RISK_BLOCKED') status = 'blocked'
  else if (errorCode) status = 'error'
  return {
    id: 'xiaohongshu',
    kind: 'account',
    status,
    loggedIn,
    userId: entry?.userId || '',
    nickname: entry?.nickname || '',
    checkedAt: entry?.checkedAt || null,
    error: errorCode ? { code: errorCode, message: entry?.errorMessage || '' } : null,
    loginSupported: true,
    logoutSupported: true,
  }
}

/**
 * Create the Xiaohongshu channel.
 * The browser manager's `exclusive()` lock must wrap every operation that
 * touches the page; methods below do that themselves.
 */
export function createXiaohongshuChannel({ browser, store, config, log }) {
  const cfg = config.xiaohongshu

  async function readStatusInPage({ navigateIfNeeded = false } = {}) {
    let status = await browser.evaluate(XHS_STATUS_SCRIPT)
    const onXhs = typeof status?.url === 'string' && status.url.includes('xiaohongshu.com')
    if (navigateIfNeeded && (!onXhs || status.onLoginPage)) {
      await browser.navigate(EXPLORE_URL, { timeoutMs: cfg.pageTimeoutMs })
      await sleep(cfg.pageSettleMs)
      status = await browser.evaluate(XHS_STATUS_SCRIPT)
    }
    // Vue hydration can lag behind document.readyState. Retry briefly rather
    // than treating an unhydrated page as logged out.
    for (let i = 0; i < 4 && !status?.riskBlocked && !status?.hydrated; i++) {
      await sleep(700)
      status = await browser.evaluate(XHS_STATUS_SCRIPT)
    }
    return status
  }

  /** Persist only what is safe to store outside Chrome (state, never cookies). */
  async function rememberStatus(status) {
    if (!status) return
    if (status.riskBlocked) {
      const previous = store.get('xiaohongshu')
      await store.update('xiaohongshu', {
        loggedIn: previous?.loggedIn === true,
        checkedAt: Date.now(),
        errorCode: 'XHS_RISK_BLOCKED',
        errorMessage: 'Xiaohongshu returned a security restriction page',
      })
      return
    }
    if (!status.hydrated) return
    if (status.loggedIn) {
      await store.update('xiaohongshu', {
        loggedIn: true,
        userId: status.userId || '',
        nickname: status.nickname || '',
        checkedAt: Date.now(),
        errorCode: null,
        errorMessage: null,
      })
    } else if (!status.onLoginPage) {
      await store.update('xiaohongshu', {
        loggedIn: false,
        userId: '',
        nickname: '',
        checkedAt: Date.now(),
        errorCode: null,
        errorMessage: null,
      })
    }
  }

  async function view() {
    await store.load()
    return makeAccountView(store.get('xiaohongshu'))
  }

  /**
   * Live status check used while the settings page is polling. It never starts
   * a browser by itself; if the dedicated browser is closed the cached state is
   * returned (page refresh has a separate explicit action).
   */
  async function live() {
    return browser.exclusive(async () => {
      if (!(await browser.isRunning())) return view()
      try {
        // The dedicated browser page is shared by all account channels. Only
        // inspect it while it is actually on Xiaohongshu, so polling after a
        // Bilibili/Weibo login click cannot navigate that login page away.
        const here = await browser.evaluate('location.href').catch(() => '')
        if (!String(here || '').includes('xiaohongshu.com')) return view()
        const status = await readStatusInPage({ navigateIfNeeded: false })
        await rememberStatus(status)
        browser.touch()
        return view()
      } catch (error) {
        log.warn('live Xiaohongshu status check failed:', error instanceof Error ? error.message : String(error))
        const current = await view()
        return {
          ...current,
          status: current.loggedIn ? current.status : 'error',
          error: { code: error?.code || 'STATUS_CHECK_FAILED', message: error instanceof Error ? error.message : String(error) },
        }
      }
    })
  }

  /** Start the login window (or reuse an already open Xiaohongshu tab). */
  async function login() {
    return browser.exclusive(async () => {
      await store.load()
      await browser.startIfNeeded({ headless: false })
      const status = await readStatusInPage({ navigateIfNeeded: true })
      await rememberStatus(status)
      browser.touch()
      if (status.riskBlocked) {
        throw new MediaReachError('XHS_RISK_BLOCKED', 'Xiaohongshu showed its security restriction page instead of the login screen', {
          hint: 'Try a different network, or wait and retry. The dedicated browser window is still open.',
        })
      }
      return view()
    })
  }

  /** Explicit status refresh from the settings page. May open the browser. */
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

  /**
   * Logout clears only the Xiaohongshu cookies/site data in the dedicated
   * profile, then closes that browser. It never touches the user's browser.
   */
  async function logout() {
    return browser.exclusive(async () => {
      await store.load()
      if (!(await browser.isRunning())) await browser.startIfNeeded({ headless: true })
      const page = await browser.getPage()
      const isXhsCookie = cookie => /(^|\.)xiaohongshu\.com$/i.test(String(cookie.domain || '').replace(/^\./, ''))
      // Leave the site before clearing: an in-flight page request can set a
      // fresh cookie after our first expiry pass, which made logout flaky when
      // it raced with a still-loading explore page.
      try {
        await browser.navigate('about:blank', { timeoutMs: 5000 })
      } catch {
        // Clearing still works on the current tab.
      }
      try {
        await page.send('Network.enable')
      } catch {
        // Network domain is only needed for the deleteCookies fallback.
      }
      const expire = async cookies => {
        if (!cookies.length) return
        const expired = cookies.map(cookie => ({
          name: cookie.name,
          value: '',
          domain: cookie.domain,
          path: cookie.path || '/',
          secure: Boolean(cookie.secure),
          httpOnly: Boolean(cookie.httpOnly),
          sameSite: cookie.sameSite || 'Lax',
          expires: 1,
        }))
        await page.send('Storage.setCookies', { cookies: expired })
        for (const cookie of cookies) {
          try {
            await page.send('Network.deleteCookies', { name: cookie.name, domain: cookie.domain, path: cookie.path || '/' })
          } catch {
            // Storage.setCookies above is the primary mechanism.
          }
        }
      }
      await expire((await browser.cookies()).filter(isXhsCookie))
      for (const origin of [XHS_ORIGIN, 'https://xiaohongshu.com', 'https://edith.xiaohongshu.com']) {
        try {
          await page.send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' })
        } catch {
          // Some origins may not exist; expiry remains the source of truth.
        }
      }
      let remaining = (await browser.cookies()).filter(isXhsCookie)
      if (remaining.length) {
        // A late Set-Cookie from a subresource may have raced the first pass.
        await sleep(300)
        await expire(remaining)
        await sleep(200)
        remaining = (await browser.cookies()).filter(isXhsCookie)
      }
      if (remaining.length) {
        throw new MediaReachError('LOGOUT_INCOMPLETE', `Could not clear ${remaining.length} Xiaohongshu cookie(s)`, {
          hint: 'Close the dedicated browser and try again.',
        })
      }
      await browser.stopNow('logout')
      await store.update('xiaohongshu', {
        loggedIn: false,
        userId: '',
        nickname: '',
        checkedAt: Date.now(),
        errorCode: null,
        errorMessage: null,
      })
      return view()
    })
  }

  /**
   * Get the visible, signed-in page ready for a model-driven `/find` task:
   * start/reuse the dedicated browser, open the explore page, verify login
   * state from hydrated page state, and prefix the tab title with a marker so
   * the conversation model can identify this window among other Chrome windows.
   */
  async function prepareForFind(options = {}) {
    const signal = options.signal
    return browser.exclusive(async () => {
      await store.load()
      throwIfAborted(signal)
      await browser.startIfNeeded({ headless: false })
      await browser.navigate(EXPLORE_URL, { timeoutMs: cfg.pageTimeoutMs })
      await sleep(cfg.pageSettleMs)
      const status = await readStatusInPage({ navigateIfNeeded: false })
      await rememberStatus(status)
      if (status?.riskBlocked) {
        throw new MediaReachError('XHS_RISK_BLOCKED', 'Xiaohongshu showed its security verification page instead of the signed-in page', {
          hint: 'Handle the verification in the dedicated browser window yourself, then retry /find.',
        })
      }
      if (!status?.hydrated) {
        throw new MediaReachError('STATUS_CHECK_FAILED', 'Xiaohongshu did not finish loading in the dedicated browser', {
          hint: 'Try again; the dedicated browser window is still open.',
        })
      }
      if (!status.loggedIn) {
        throw new MediaReachError('NEED_LOGIN', '小红书尚未登录。请打开 DSH 设置 → 媒体账号 → 登录，完成扫码后再试。', {
          hint: 'The user must sign in themselves in the dedicated browser window.',
        })
      }
      const marker = 'DSH Media · 小红书'
      const page = await browser.evaluate(`(() => {
        try {
          if (!document.title.includes('DSH Media')) {
            document.title = ${JSON.stringify(marker)} + ' · ' + (document.title || '小红书')
          }
        } catch {}
        return { url: location.href, title: document.title }
      })()`)
      browser.touch()
      return {
        page: { url: String(page?.url || EXPLORE_URL), title: String(page?.title || '') },
        account: await view(),
      }
    })
  }

  const findGuide = {
    updatedAt: XHS_FIND_GUIDE_UPDATED_AT,
    text: `This is a read-only research task on a signed-in Xiaohongshu page. Use the generic \`media_reach_page\` tool — not computer-use and not a fixed channel task function — to read and operate this page. Its actions run through Chrome DevTools in the background: they need no foreground window focus, OS mouse or keyboard.

1. Interpret the user's command yourself and derive one to three concise search queries.
2. Call media_reach_page with {"action":"snapshot"} to read the current page text and numbered interactive element refs. Use Xiaohongshu's own search box: {"action":"type","ref":<search box ref>,"text":"<query>","submit":true}. After every action call snapshot again — refs from a previous snapshot are stale. Use {"action":"scroll","dy":600} to bring more results/comments into view, and {"action":"click","ref":<element ref>} to open a note; use {"action":"back"} to return.
3. Open several relevant recent notes. Read full body text and comments by scrolling; expand more comments where needed. If the text is not enough, use {"action":"snapshot","with_screenshot":true} (or action screenshot) for an image; screenshots are optional. Use snapshot max_chars up to 30000 if a long post is truncated. Judge recency from the dates shown on the notes.
4. Extract concrete price figures from what the notes and comments actually say. Compare them and state the sample size, dates, service scope and uncertainty; do not generalise from one post.
5. Answer in the user's language. Cite each note you actually read with its URL or title and date. Say what you could not access or verify.
6. Stay read-only: do not post, comment, like, follow or message anyone.

Do not use computer-use tools or bring the browser window to the foreground for this task. If media_reach_page reports NO_PAGE or a stale ref, call snapshot again or ask the user to rerun /find. If the page tool is unavailable, say so plainly instead of pretending you searched.`,
  }

  return {
    id: 'xiaohongshu',
    kind: 'account',
    label: { en: 'Xiaohongshu', zh: '小红书' },
    aliases: ['xiaohongshu', 'xhs', '小红书', '小紅書'],
    findGuide,
    prepareForFind,
    describe: view,
    live,
    refresh,
    login,
    logout,
  }
}

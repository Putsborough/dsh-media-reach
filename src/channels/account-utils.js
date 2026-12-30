/**
 * Small shared pieces for account-backed media channels.
 *
 * Every account channel needs the same JSON-safe account view and a safe,
 * site-scoped logout that never clears another channel's cookies. The site
 * specific status/login/page-prep logic stays in each channel module.
 */
import { MediaReachError } from '../errors.js'
import { sleep } from '../browser/cdp.js'

/** Stop promptly when the caller aborted a `/find` invocation. */
export function throwIfAborted(signal) {
  if (!signal?.aborted) return
  const reason = signal.reason
  if (reason instanceof Error) throw reason
  const error = new Error('The media lookup was cancelled')
  error.name = 'AbortError'
  throw error
}

/** Build the JSON view consumed by the settings page. */
export function makeAccountView({ id, entry, blockedCode = '' }) {
  const errorCode = entry?.errorCode || null
  const loggedIn = entry?.loggedIn === true
  let status = loggedIn ? 'logged_in' : 'logged_out'
  if (errorCode && errorCode === blockedCode) status = 'blocked'
  else if (errorCode) status = 'error'
  return {
    id,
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

/** Whether a cookie belongs to one of `domains` (subdomains included). */
export function cookieBelongsTo(cookie, domains) {
  const domain = String(cookie?.domain || '').replace(/^\./, '').toLowerCase()
  return domains.some(entry => {
    const wanted = String(entry).replace(/^\./, '').toLowerCase()
    return domain === wanted || domain.endsWith('.' + wanted)
  })
}

/**
 * Clear only the given site's cookies/origins, verify they are gone, then close
 * the dedicated browser. Must be called inside `browser.exclusive()` and after
 * a browser exists. Uses the same race-safe expiry/retry pattern as Xiaohongshu.
 */
export async function clearSiteAndStop(browser, { domains, origins = [], label = 'This site' }) {
  const page = await browser.getPage()
  // Leave the site first: an in-flight page request can set a fresh cookie
  // after our first expiry pass.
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
  const isSiteCookie = cookie => cookieBelongsTo(cookie, domains)
  await expire((await browser.cookies()).filter(isSiteCookie))
  for (const origin of origins) {
    try {
      await page.send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' })
    } catch {
      // Some origins may not exist; expiry remains the source of truth.
    }
  }
  let remaining = (await browser.cookies()).filter(isSiteCookie)
  if (remaining.length) {
    // A late Set-Cookie from a subresource may have raced the first pass.
    await sleep(300)
    await expire(remaining)
    await sleep(200)
    remaining = (await browser.cookies()).filter(isSiteCookie)
  }
  if (remaining.length) {
    throw new MediaReachError('LOGOUT_INCOMPLETE', `Could not clear ${remaining.length} ${label} cookie(s)`, {
      hint: 'Close the dedicated browser and try again.',
    })
  }
  await browser.stopNow('logout')
}

export { sleep }

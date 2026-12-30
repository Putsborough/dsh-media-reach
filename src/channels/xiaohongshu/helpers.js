/**
 * Pure Xiaohongshu helpers. Keeping parsing/URL logic free of browser code
 * makes it testable with node:test without a network or Chrome.
 */

/**
 * Xiaohongshu note ids are 24-character Mongo ObjectIds. Their first four bytes
 * are a Unix timestamp in seconds. We use it as a cheap "was this published
 * today?" pre-filter before opening any detail page. Verified on a live note:
 * id time and `note.time` agreed to the second.
 *
 * @param {string} id
 * @param {number} [nowMs]
 * @returns {number | null} epoch milliseconds, or null when implausible
 */
export function noteIdTimestamp(id, nowMs = Date.now()) {
  const text = String(id || '').trim()
  if (!/^[0-9a-fA-F]{24}$/.test(text)) return null
  const seconds = parseInt(text.slice(0, 8), 16)
  const ms = seconds * 1000
  // XHS was founded in 2013; anything before 2014 or far in the future is not
  // a trustworthy timestamp and should fall back to the detail page.
  if (seconds < 1_388_534_400 || ms > nowMs + 86_400_000) return null
  return ms
}

/**
 * Build a drill-down URL for a note. `xsec_token` is required by the web app
 * for notes discovered through search/profile pages; we keep the source value
 * the page itself uses (`pc_user`) when available.
 */
export function buildNoteUrl({ noteId, xsecToken = '', source = 'pc_user', userId = '' }) {
  const id = String(noteId || '').trim()
  if (!/^[0-9a-zA-Z]+$/.test(id)) return ''
  const base = userId
    ? `https://www.xiaohongshu.com/user/profile/${encodeURIComponent(userId)}/${encodeURIComponent(id)}`
    : `https://www.xiaohongshu.com/explore/${encodeURIComponent(id)}`
  const url = new URL(base)
  if (xsecToken) {
    url.searchParams.set('xsec_token', String(xsecToken))
    url.searchParams.set('xsec_source', source)
  }
  return url.toString()
}

/** Normalise one IM following row from either snake_case or camelCase. */
export function mapFollowingRow(raw) {
  if (!raw || typeof raw !== 'object') return null
  const userId = String(raw.user_id ?? raw.userId ?? raw.userid ?? '').trim()
  if (!userId) return null
  return {
    userId,
    nickname: String(raw.nick_name ?? raw.nickname ?? raw.nickName ?? raw.name ?? '').trim(),
    avatar: String(raw.avatar ?? raw.image ?? raw.images ?? '').trim(),
  }
}

/**
 * Extract the followed-account list from a captured
 * `/api/im/web/users/following/all` response.
 * @returns {{ rows: Array<{userId:string,nickname:string,avatar:string}>, complete: boolean, authError: boolean }}
 */
export function parseFollowingPayload(payload) {
  const result = { rows: [], complete: false, authError: false }
  if (!payload || typeof payload !== 'object') return result
  const code = Number(payload.code)
  if ([ -100, 401 ].includes(code) || payload.success === false && /auth|login/i.test(String(payload.msg || payload.message || ''))) {
    result.authError = true
    return result
  }
  if (payload.success === false) return result
  const list = payload?.data?.follow_user_d_t_o_list
  if (!Array.isArray(list)) return result
  for (const raw of list) {
    const row = mapFollowingRow(raw)
    if (row) result.rows.push(row)
  }
  result.complete = list.length === 0
  return result
}

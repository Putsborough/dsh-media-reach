/**
 * Date helpers for "today" filtering across local time zones.
 * The plugin never uses the host's UTC day: a note published at 00:30 in
 * Shanghai must count as today for a Shanghai user.
 */

const formatterCache = new Map()

function formatterFor(timeZone) {
  const key = timeZone || ''
  let formatter = formatterCache.get(key)
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: timeZone || undefined,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
    } catch {
      // Invalid IANA names should not crash the plugin; fall back to system time.
      formatter = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' })
    }
    formatterCache.set(key, formatter)
  }
  return formatter
}

/** Return YYYY-MM-DD for an epoch timestamp in the configured zone. */
export function localDateKey(ms, timeZone = '') {
  if (!Number.isFinite(Number(ms))) return ''
  const parts = formatterFor(timeZone).formatToParts(new Date(Number(ms)))
  const get = type => parts.find(part => part.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** True when two epoch milliseconds fall on the same calendar day in `timeZone`. */
export function isSameLocalDay(a, b, timeZone = '') {
  return localDateKey(a, timeZone) === localDateKey(b, timeZone)
}

/**
 * Turn the model-parsed `date` argument of a channel function into a calendar
 * day key (YYYY-MM-DD). Accepts today/yesterday (English or Chinese) or an
 * explicit ISO date. The model does the natural-language parsing; this helper
 * only validates the structured argument.
 *
 * @param {string | undefined} value
 * @param {number} [nowMs]
 * @param {string} [timeZone]
 * @returns {string}
 */
export function resolveDateKey(value, nowMs = Date.now(), timeZone = '') {
  const raw = String(value ?? '').trim().toLowerCase()
  if (!raw || ['today', '今天', '今日'].includes(raw)) return localDateKey(nowMs, timeZone)
  if (['yesterday', '昨天', '昨日'].includes(raw)) return localDateKey(nowMs - 86_400_000, timeZone)
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
  if (match) {
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const date = new Date(Date.UTC(year, month - 1, day))
    if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) return raw
  }
  throw new RangeError("date must be 'today', 'yesterday', or an ISO date (YYYY-MM-DD)")
}

/** Format a timestamp for evidence text; empty string when unknown. */
export function isoOrEmpty(ms) {
  if (!Number.isFinite(Number(ms)) || Number(ms) <= 0) return ''
  try {
    return new Date(Number(ms)).toISOString()
  } catch {
    return ''
  }
}

/** Accept a numeric string, epoch seconds, or epoch milliseconds. */
export function coerceEpochMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value < 10_000_000_000 ? value * 1000 : value
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value)
    if (Number.isFinite(numeric)) return numeric < 10_000_000_000 ? numeric * 1000 : numeric
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

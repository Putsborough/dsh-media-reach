/**
 * Defaults and defensive normalisation for plugin configuration.
 *
 * `/find` hands the prepared signed-in page to the current conversation model
 * and the model operates it with the generic background page tool; there are
 * no fixed task-specific collector settings here. The `xiaohongshu.*` timing
 * keys are the shared, backwards-compatible page timings for all account
 * channels (Xiaohongshu, Bilibili and Weibo).
 */
export const DEFAULT_CONFIG = Object.freeze({
  browserPath: '',
  browserPort: 9333,
  idleMinutes: 10,
  /** Optional IANA zone shown to the model when interpreting relative dates. */
  timezone: '',
  xiaohongshu: {
    pageTimeoutMs: 45_000,
    pageSettleMs: 2_500,
  },
  debug: false,
})

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function clone(value) {
  if (Array.isArray(value)) return value.map(clone)
  if (isRecord(value)) {
    const out = {}
    for (const [key, item] of Object.entries(value)) out[key] = clone(item)
    return out
  }
  return value
}

function merge(base, override) {
  if (!isRecord(override)) return clone(base)
  const out = clone(base)
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue
    if (isRecord(out[key]) && isRecord(value)) out[key] = merge(out[key], value)
    else out[key] = clone(value)
  }
  return out
}

function intInRange(value, fallback, min, max) {
  const number = Math.trunc(Number(value))
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

/** Deep-merge a partial user config over defaults and sanitise dangerous numbers. */
export function normalizeConfig(input = {}) {
  const cfg = merge(DEFAULT_CONFIG, isRecord(input) ? input : {})
  cfg.browserPath = String(cfg.browserPath || '').trim()
  cfg.browserPort = intInRange(cfg.browserPort, DEFAULT_CONFIG.browserPort, 1024, 65535)
  cfg.idleMinutes = intInRange(cfg.idleMinutes, DEFAULT_CONFIG.idleMinutes, 0, 24 * 60)
  cfg.timezone = String(cfg.timezone || '').trim()
  cfg.debug = cfg.debug === true
  cfg.xiaohongshu.pageTimeoutMs = intInRange(cfg.xiaohongshu.pageTimeoutMs, DEFAULT_CONFIG.xiaohongshu.pageTimeoutMs, 5_000, 180_000)
  cfg.xiaohongshu.pageSettleMs = intInRange(cfg.xiaohongshu.pageSettleMs, DEFAULT_CONFIG.xiaohongshu.pageSettleMs, 500, 30_000)
  return cfg
}

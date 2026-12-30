/**
 * Tiny structured logger.
 *
 * The host half runs inside DSH. Never log cookies, tokens, page HTML, or full
 * request bodies: account data is intentionally absent from the logs.
 */
const PREFIX = '[dsh-media-reach]'

/** Create a scoped logger that honours the plugin's debug switch. */
export function createLogger({ debug = false } = {}) {
  /**
   * @param {'debug'|'info'|'warn'|'error'} level
   * @param {string} message
   * @param {...unknown} args
   */
  const write = (level, message, ...args) => {
    if (level === 'debug' && !debug) return
    const logger = level === 'error' ? console.error : level === 'warn' ? console.warn : console.info
    logger(PREFIX, message, ...args)
  }
  return {
    debug: (message, ...args) => write('debug', message, ...args),
    info: (message, ...args) => write('info', message, ...args),
    warn: (message, ...args) => write('warn', message, ...args),
    error: (message, ...args) => write('error', message, ...args),
  }
}

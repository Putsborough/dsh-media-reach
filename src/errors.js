/**
 * Stable, user-actionable error codes shared by the host routes and `/find`.
 * The client localises these codes; the message is an English fallback.
 */
export class MediaReachError extends Error {
  /**
   * @param {string} code machine-readable reason
   * @param {string} message concise operator-facing explanation
   * @param {{ hint?: string, cause?: unknown }} [options]
   */
  constructor(code, message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined)
    this.name = 'MediaReachError'
    this.code = code
    this.hint = options.hint
  }
}

/**
 * Convert any thrown value into the JSON-safe error shape used by our HTTP API.
 * Unexpected errors keep a generic code so internal details never become UI copy.
 */
export function errorPayload(error) {
  if (error instanceof MediaReachError) {
    return { code: error.code, message: error.message, ...(error.hint ? { hint: error.hint } : {}) }
  }
  const message = error instanceof Error ? error.message : String(error)
  return { code: 'UNEXPECTED', message: message.slice(0, 500) }
}

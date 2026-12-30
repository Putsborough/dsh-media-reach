/**
 * Minimal Chrome DevTools Protocol client.
 *
 * The plugin deliberately has no runtime npm dependencies. Node 22+ ships a
 * WHATWG `WebSocket` and `fetch`, which is all we need to talk to a local
 * Chrome/Edge instance started with `--remote-debugging-port`.
 *
 * This module only knows about a single WebSocket target (normally one page).
 * Process lifecycle, dedicated profiles and channel logic live elsewhere.
 */

/** Error thrown when Chrome answers a CDP command with an error. */
export class CdpError extends Error {
  /**
   * @param {string} message
   * @param {string} [method]
   * @param {unknown} [details]
   */
  constructor(message, method, details) {
    super(message)
    this.name = 'CdpError'
    this.method = method
    this.details = details
  }
}

/** Sleep helper shared by CDP callers. */
export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Poll an async predicate until it is truthy or the timeout expires.
 * @template T
 * @param {() => T | Promise<T>} fn
 * @param {number} timeoutMs
 * @param {number} [intervalMs]
 * @returns {Promise<T>}
 */
export async function waitFor(fn, timeoutMs, intervalMs = 250) {
  const deadline = Date.now() + timeoutMs
  let lastError
  while (true) {
    try {
      const value = await fn()
      if (value) return value
    } catch (error) {
      lastError = error
    }
    if (Date.now() >= deadline) {
      if (lastError) throw lastError
      throw new Error(`waitFor timed out after ${timeoutMs}ms`)
    }
    await sleep(intervalMs)
  }
}

/**
 * Fetch JSON from the local Chrome DevTools HTTP endpoint.
 * @param {number} port
 * @param {string} path e.g. `/json/version`
 * @param {number} [timeoutMs]
 */
export async function fetchDevtoolsJson(port, path, timeoutMs = 2000) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`DevTools HTTP ${response.status} for ${path}`)
  return response.json()
}

/** One CDP WebSocket connection. Calls are serialized by id; events are fanned out. */
export class CdpSession {
  /**
   * @param {string} websocketUrl
   * @param {{ timeoutMs?: number }} [options]
   */
  constructor(websocketUrl, options = {}) {
    this.websocketUrl = websocketUrl
    this.timeoutMs = options.timeoutMs ?? 20_000
    /** @type {Map<number, {resolve: Function, reject: Function, method: string, timer: NodeJS.Timeout}>} */
    this.pending = new Map()
    /** @type {Map<string, Set<(params: any) => void>>} */
    this.listeners = new Map()
    /** @type {Set<(event: {method: string, params: any}) => void>} */
    this.anyListeners = new Set()
    this.nextId = 1
    this.closed = false
    this.socket = null
  }

  /** Open the WebSocket. Resolves once the connection is usable. */
  async open() {
    if (this.socket) return this
    if (typeof WebSocket !== 'function') {
      throw new CdpError('This Node.js runtime has no global WebSocket; Node 22+ is required')
    }
    this.socket = new WebSocket(this.websocketUrl)
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new CdpError('Timed out opening the DevTools WebSocket')), this.timeoutMs)
      this.socket.addEventListener('open', () => {
        clearTimeout(timer)
        resolve()
      })
      this.socket.addEventListener('error', event => {
        clearTimeout(timer)
        reject(new CdpError(`DevTools WebSocket error: ${event?.message ?? 'unknown'}`))
      })
    })
    this.socket.addEventListener('message', event => {
      let message
      try {
        message = JSON.parse(String(event.data))
      } catch {
        return
      }
      if (message.id !== undefined) {
        const entry = this.pending.get(message.id)
        if (!entry) return
        this.pending.delete(message.id)
        clearTimeout(entry.timer)
        if (message.error) {
          entry.reject(new CdpError(`${entry.method}: ${message.error.message ?? 'CDP error'}`, entry.method, message.error))
        } else {
          entry.resolve(message.result ?? {})
        }
        return
      }
      if (message.method) {
        for (const listener of this.listeners.get(message.method) ?? []) listener(message.params)
        for (const listener of this.anyListeners) listener({ method: message.method, params: message.params })
      }
    })
    this.socket.addEventListener('close', () => {
      this.closed = true
      for (const entry of this.pending.values()) {
        clearTimeout(entry.timer)
        entry.reject(new CdpError(`DevTools socket closed while waiting for ${entry.method}`, entry.method))
      }
      this.pending.clear()
    })
    return this
  }

  /**
   * Send one CDP command.
   * @param {string} method
   * @param {Record<string, unknown>} [params]
   * @returns {Promise<any>}
   */
  send(method, params = {}) {
    if (!this.socket || this.closed) return Promise.reject(new CdpError('DevTools session is closed', method))
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new CdpError(`${method} timed out after ${this.timeoutMs}ms`, method))
      }, this.timeoutMs)
      timer.unref?.()
      this.pending.set(id, { resolve, reject, method, timer })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }

  /**
   * Subscribe to one CDP event.
   * @param {string} method
   * @param {(params: any) => void} listener
   * @returns {() => void}
   */
  on(method, listener) {
    let set = this.listeners.get(method)
    if (!set) {
      set = new Set()
      this.listeners.set(method, set)
    }
    set.add(listener)
    return () => set.delete(listener)
  }

  /** Subscribe to every event (used by the research probe, not the hot path). */
  onAny(listener) {
    this.anyListeners.add(listener)
    return () => this.anyListeners.delete(listener)
  }

  /** Close the session and reject outstanding calls. */
  close() {
    if (this.closed) return
    this.closed = true
    try {
      this.socket?.close()
    } catch {
      // The socket may already be gone; closing is best effort.
    }
  }
}

/**
 * Open a CDP session to one page target. Creates a new tab when `opts.create`
 * is set and the browser has no page target yet.
 *
 * @param {number} port
 * @param {{ create?: boolean, url?: string, match?: (target: any) => boolean }} [options]
 * @returns {Promise<{ session: CdpSession, target: any }>}
 */
export async function connectToPage(port, options = {}) {
  const findTarget = async () => {
    const targets = await fetchDevtoolsJson(port, '/json/list')
    return targets.find(target => target.type === 'page' && (options.match ? options.match(target) : true))
  }
  let target = await findTarget()
  if (!target && options.create) {
    const url = options.url ?? 'about:blank'
    const response = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })
    if (!response.ok) throw new CdpError(`Could not create a DevTools target (HTTP ${response.status})`)
    target = await response.json()
  }
  if (!target) throw new CdpError('No page target is available on the dedicated browser')
  const session = await new CdpSession(target.webSocketDebuggerUrl).open()
  return { session, target }
}

/**
 * Evaluate JavaScript in a page session and return the value directly.
 * @param {CdpSession} session
 * @param {string} expression
 * @param {{ awaitPromise?: boolean, timeoutMs?: number }} [options]
 */
export async function evaluate(session, expression, options = {}) {
  const result = await session.send('Runtime.evaluate', {
    expression,
    awaitPromise: options.awaitPromise ?? true,
    returnByValue: true,
    userGesture: true,
    timeout: options.timeoutMs,
  })
  if (result.exceptionDetails) {
    const text = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? 'page evaluation failed'
    throw new CdpError(`Page evaluation failed: ${text}`)
  }
  return result.result?.value
}

/**
 * Navigate to a URL and wait until the document reports `complete`.
 * Some SPAs keep firing events, so this deliberately polls the readyState
 * instead of waiting for a network-idle event that may never arrive.
 */
export async function navigate(session, url, options = {}) {
  const timeoutMs = options.timeoutMs ?? 30_000
  await session.send('Page.enable')
  await session.send('Page.navigate', { url })
  await waitFor(async () => {
    const state = await evaluate(session, 'document.readyState', { awaitPromise: false })
    return state === 'complete'
  }, timeoutMs, 300)
  if (options.settleMs) await sleep(options.settleMs)
}

/**
 * Return all cookies known to the browser as a flat array.
 * Uses Storage.getCookies so HttpOnly cookies (including XHS web_session) are included.
 * @param {CdpSession} session
 */
export async function getCookies(session) {
  const result = await session.send('Storage.getCookies')
  return result.cookies ?? []
}

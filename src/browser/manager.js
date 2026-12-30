/**
 * Dedicated Chrome/Edge process for media sessions.
 *
 * The design follows Agent-Reach's "owned browser" model:
 *   - one profile per DSH profile, never the user's everyday browser profile;
 *   - the browser is started on demand in a visible window (Xiaohongshu's web
 *     app refuses headless Chrome with a security challenge from this network);
 *   - the user logs in themselves, cookies stay in that profile;
 *   - the browser is closed after a period of inactivity and reopened lazily.
 *
 * Only one CDP page is used at a time. All page work goes through
 * `exclusive()`, which also protects against the idle timer closing the browser
 * halfway through a collection.
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import { connectToPage, fetchDevtoolsJson, evaluate as evaluateInPage, navigate as navigatePage, getCookies, sleep, waitFor } from './cdp.js'
import { MediaReachError } from '../errors.js'

const START_TIMEOUT_MS = 25_000
const STOP_TIMEOUT_MS = 4_000
const IDLE_CHECK_INTERVAL_MS = 60_000

/**
 * Locate a Chromium-family browser. The plugin never downloads a browser;
 * Chrome first, then Edge, then common POSIX names.
 * @param {string} [configured]
 * @returns {string | null}
 */
export function resolveBrowserPath(configured = '') {
  const candidates = []
  if (configured) candidates.push(configured)
  if (process.env.MEDIA_REACH_BROWSER) candidates.push(process.env.MEDIA_REACH_BROWSER)
  if (process.platform === 'win32') {
    const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
    for (const root of roots) {
      candidates.push(path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'))
      candidates.push(path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
    }
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    candidates.push('/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge')
    candidates.push('/Applications/Chromium.app/Contents/MacOS/Chromium')
  } else {
    candidates.push('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge')
    candidates.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser')
  }
  for (const candidate of candidates) {
    if (!candidate) continue
    if (candidate.includes(path.sep) || /^[A-Za-z]:[\\/]/.test(candidate)) {
      if (fsSync.existsSync(candidate)) return candidate
    } else {
      const found = findOnPath(candidate)
      if (found) return found
    }
  }
  return null
}

/** Find an executable on PATH without requiring the `which` command. */
function findOnPath(name) {
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean)
  const exts = process.platform === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : ['']
  for (const dir of dirs) {
    for (const ext of exts) {
      const full = path.join(dir, name + ext.toLowerCase())
      if (fsSync.existsSync(full)) return full
      const original = path.join(dir, name + ext)
      if (fsSync.existsSync(original)) return original
    }
  }
  return null
}

/**
 * Build Chrome flags. Keep the list conservative: a normal Chrome with a
 * dedicated profile is enough for the visible login flow. The automation flag
 * is the one non-default hint we need to avoid trivially being fingerprinted.
 */
export function browserArgs({ port, profileDir, headless, url = 'about:blank' }) {
  const args = [
    `--remote-debugging-port=${port}`,
    '--remote-debugging-address=127.0.0.1',
    '--remote-allow-origins=*',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-blink-features=AutomationControlled',
    '--window-size=1280,900',
    url,
  ]
  if (headless) args.splice(args.length - 1, 0, '--headless=new')
  return args
}

async function devtoolsAlive(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(800) })
    return response.ok
  } catch {
    return false
  }
}

/** Kill only the process tree whose pid we recorded in our own marker file. */
function killTree(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return
  if (process.platform === 'win32') {
    // Use the absolute System32 path: DSH's bundled runtime can have a PATH
    // without Windows system folders, where bare `taskkill` is not found.
    const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe')
    const result = spawnSync(taskkill, ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    if (result.error) {
      try { process.kill(pid, 'SIGTERM') } catch { /* already gone */ }
    }
  } else {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      // The process may already be gone.
    }
  }
}

export class BrowserManager {
  constructor({ config, paths, log }) {
    this.config = config
    this.paths = paths
    this.log = log
    this.port = config.browserPort
    this.defaultHeadless = config.headless === true
    this.headless = this.defaultHeadless
    this.proc = null
    this.page = null
    this.targetId = null
    this.marker = null
    this.lastUsedAt = 0
    this.idleTimer = null
    this.lock = Promise.resolve()
    this.active = 0
    this.disposed = false
  }

  /** Run a callback with exclusive access to the dedicated browser. */
  async exclusive(fn) {
    const previous = this.lock
    let release
    this.lock = new Promise(resolve => (release = resolve))
    await previous
    this.active += 1
    try {
      return await fn()
    } finally {
      this.active -= 1
      release()
    }
  }

  /** Record use and (re)arm the idle timer. */
  touch() {
    this.lastUsedAt = Date.now()
    if (this.idleTimer) clearTimeout(this.idleTimer)
    const minutes = Number(this.config.idleMinutes)
    if (!Number.isFinite(minutes) || minutes <= 0) return
    this.idleTimer = setTimeout(() => {
      const idleFor = Date.now() - this.lastUsedAt
      if (this.active > 0 || idleFor < minutes * 60_000) {
        // An operation is still using the browser; check again shortly.
        this.touch()
        return
      }
      this.exclusive(() => this.stopNow('idle')).catch(() => {})
    }, minutes * 60_000)
    this.idleTimer.unref?.()
  }

  async #readMarker() {
    try {
      return JSON.parse(await fs.readFile(this.paths.browserMarker, 'utf8'))
    } catch {
      return null
    }
  }

  async #writeMarker(marker) {
    await fs.writeFile(this.paths.browserMarker, JSON.stringify(marker), 'utf8')
    this.marker = marker
  }

  async #deleteMarker() {
    try {
      await fs.unlink(this.paths.browserMarker)
    } catch {
      // Already gone.
    }
    this.marker = null
  }

  /** True when the browser's DevTools endpoint is reachable. */
  async isRunning() {
    return devtoolsAlive(this.port)
  }

  /**
   * Start or adopt the browser. Must be called while holding `exclusive()`.
   * @param {{ headless?: boolean, url?: string }} [options]
   */
  async startIfNeeded(options = {}) {
    const headless = options.headless ?? this.defaultHeadless
    const url = options.url ?? 'about:blank'

    if (this.page && !this.page.closed && (await devtoolsAlive(this.port))) {
      if (this.headless !== headless) {
        // The login flow must be visible; a previously headless query browser
        // has to be replaced rather than silently reused.
        await this.stopNow('mode-change')
      } else {
        this.touch()
        return this.page
      }
    }

    const alive = await devtoolsAlive(this.port)
    if (alive) {
      const marker = await this.#readMarker()
      if (!marker || marker.port !== this.port || marker.profileDir !== this.paths.browserProfile) {
        throw new MediaReachError('PORT_IN_USE', `Port ${this.port} is already used by another Chromium instance`, {
          hint: 'Close that debugging browser, or change browserPort in the plugin config.',
        })
      }
      this.marker = marker
      this.headless = marker.headless === true
      if (this.headless !== headless) {
        await this.stopNow('mode-change')
      } else {
        this.log.info(`adopted existing dedicated browser on port ${this.port}`)
        this.touch()
        return this.getPage()
      }
    }

    const executable = resolveBrowserPath(this.config.browserPath)
    if (!executable) {
      throw new MediaReachError('BROWSER_NOT_FOUND', 'No Chrome or Edge executable was found', {
        hint: 'Install Google Chrome or Microsoft Edge, or set browserPath in the plugin config.',
      })
    }
    await fs.mkdir(this.paths.browserProfile, { recursive: true })
    const args = browserArgs({ port: this.port, profileDir: this.paths.browserProfile, headless, url })
    this.log.info(`starting dedicated browser on port ${this.port} (${headless ? 'headless' : 'visible'})`)
    const child = spawn(executable, args, { stdio: 'ignore', windowsHide: false })
    child.once('exit', () => {
      if (this.proc === child) {
        this.proc = null
        this.page?.close()
        this.page = null
        this.targetId = null
      }
    })
    this.proc = child
    try {
      await waitFor(async () => {
        if (child.exitCode !== null) throw new MediaReachError('BROWSER_START_FAILED', 'The dedicated browser exited before its DevTools port opened')
        return devtoolsAlive(this.port)
      }, START_TIMEOUT_MS, 250)
    } catch (error) {
      child.kill()
      throw error instanceof MediaReachError
        ? error
        : new MediaReachError('BROWSER_START_FAILED', `The dedicated browser did not start: ${error instanceof Error ? error.message : String(error)}`)
    }
    this.headless = headless
    await this.#writeMarker({ pid: child.pid, port: this.port, profileDir: this.paths.browserProfile, headless, startedAt: Date.now() })
    this.touch()
    return this.getPage()
  }

  /**
   * Connect to (or reconnect to) the one page target we use. Must hold the lock.
   * @returns {Promise<import('./cdp.js').CdpSession>}
   */
  async getPage() {
    if (this.page && !this.page.closed) return this.page
    const { session, target } = await connectToPage(this.port, { create: true })
    this.page = session
    this.targetId = target.id
    session.on('Inspector.detached', () => { this.page = null })
    await session.send('Page.enable')
    await session.send('Runtime.enable')
    return session
  }

  /** Evaluate JS in the dedicated page (lock must be held). */
  async evaluate(expression, options) {
    const page = await this.getPage()
    return evaluateInPage(page, expression, options)
  }

  /** Navigate the dedicated page and wait for document complete (lock held). */
  async navigate(url, options) {
    const page = await this.getPage()
    await navigatePage(page, url, options)
    this.touch()
  }

  /** All cookies (including HttpOnly) seen by the browser. */
  async cookies() {
    const page = await this.getPage()
    return getCookies(page)
  }

  /**
   * Stop the browser. Must be called while holding the lock. Safe to call when
   * nothing is running. Returns true when the DevTools port is closed.
   */
  async stopNow(reason = 'stop') {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
    const page = this.page
    if (page && !page.closed) {
      try {
        // Browser.close is a clean shutdown that lets Chrome flush its cookie DB.
        await Promise.race([page.send('Browser.close'), sleep(1000)])
      } catch {
        // Continue with the pid fallback below.
      }
    }
    try {
      page?.close()
    } catch {
      // ignore
    }
    this.page = null
    this.targetId = null
    if (await devtoolsAlive(this.port)) {
      const marker = this.marker ?? (await this.#readMarker())
      const pid = marker?.pid ?? this.proc?.pid
      if (pid && marker?.profileDir === this.paths.browserProfile) killTree(pid)
      await waitFor(async () => !(await devtoolsAlive(this.port)), STOP_TIMEOUT_MS, 200).catch(() => {})
    }
    this.proc = null
    this.headless = this.defaultHeadless
    await this.#deleteMarker()
    this.log.debug(`dedicated browser stopped (${reason})`)
    return !(await devtoolsAlive(this.port))
  }

  /** Called when the plugin unloads. Clears timers and closes our browser. */
  async dispose() {
    this.disposed = true
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
    await this.exclusive(async () => {
      // Only close a browser we started/adopted; never touch an unrelated port owner.
      if (await devtoolsAlive(this.port)) {
        const marker = this.marker ?? (await this.#readMarker())
        if (marker?.profileDir === this.paths.browserProfile) await this.stopNow('plugin-unload')
      }
    }).catch(() => {})
  }
}

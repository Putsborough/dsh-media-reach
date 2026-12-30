/**
 * Authenticated-by-origin localhost HTTP API for the settings section.
 *
 * The DSH Web UI is served from the same loopback origin, so a small named
 * route plus strict Origin/Host checks is enough for the settings panel to list
 * accounts and trigger login/logout. Account cookies never cross this API: only
 * login booleans, public ids/nicknames and timestamps are returned.
 */
import { MediaReachError, errorPayload } from '../errors.js'

export const HTTP_PREFIX = '/api/dsh-media-reach'
const MAX_BODY_BYTES = 64 * 1024

function isLoopbackAddress(address) {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

/** Refuse cross-site requests, remote callers and non-JSON mutations. */
export function isTrustedRequest(req, expectedMethod) {
  if (!req || req.method !== expectedMethod) return false
  if (!isLoopbackAddress(req.socket?.remoteAddress)) return false
  const host = req.headers?.host
  if (typeof host !== 'string') return false
  let hostUrl
  try {
    hostUrl = new URL(`http://${host}`)
  } catch {
    return false
  }
  const hostname = hostUrl.hostname
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(hostname)) return false
  if (req.headers['sec-fetch-site'] === 'cross-site') return false
  const origin = req.headers.origin
  if (origin !== undefined && origin !== 'dsh-app://app') {
    try {
      if (new URL(origin).host !== hostUrl.host) return false
    } catch {
      return false
    }
  }
  if (expectedMethod === 'POST') {
    const contentType = req.headers['content-type']
    if (typeof contentType !== 'string' || !/^application\/json\b/i.test(contentType)) return false
  }
  return true
}

function writeJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  })
  res.end(body)
}

/** Read and parse a small JSON body; empty body is treated as {}. */
async function readJsonBody(req) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > MAX_BODY_BYTES) {
      const error = new Error('request body too large')
      error.statusCode = 413
      throw error
    }
    chunks.push(chunk)
  }
  if (!chunks.length) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    const error = new Error('request body is not valid JSON')
    error.statusCode = 400
    throw error
  }
}

/**
 * @param {{ channels: Array<any>, browser: any, config: any, log: any, version: string }} deps
 * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<void>}
 */
export function createHttpHandler({ channels, browser, config, log, version }) {
  const channelById = new Map(channels.map(channel => [channel.id, channel]))

  return async function handle(req, res) {
    try {
      const parsedUrl = new URL(req.url || '/', 'http://127.0.0.1')
      const pathname = parsedUrl.pathname
      if (!pathname.startsWith(HTTP_PREFIX)) {
        writeJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'Unknown route' } })
        return
      }
      if (pathname === `${HTTP_PREFIX}/accounts`) {
        if (!isTrustedRequest(req, 'GET')) {
          writeJson(res, 403, { ok: false, error: { code: 'FORBIDDEN', message: 'forbidden' } })
          return
        }
        const live = parsedUrl.searchParams.get('live') === '1'
        const accounts = await Promise.all(channels.map(async channel => {
          if (!live) return channel.describe()
          if (channel.id === 'web') return channel.describe()
          return channel.live ? channel.live() : channel.describe()
        }))
        writeJson(res, 200, {
          ok: true,
          accounts,
          browser: { running: await browser.isRunning() },
          plugin: { name: 'dsh-media-reach', version },
        })
        return
      }

      const match = pathname.match(new RegExp(`^${HTTP_PREFIX}/accounts/([^/]+)/(login|logout|refresh)$`))
      if (match) {
        if (!isTrustedRequest(req, 'POST')) {
          writeJson(res, 403, { ok: false, error: { code: 'FORBIDDEN', message: 'forbidden' } })
          return
        }
        await readJsonBody(req)
        const accountId = decodeURIComponent(match[1])
        const action = match[2]
        const channel = channelById.get(accountId)
        if (!channel) {
          writeJson(res, 404, { ok: false, error: { code: 'ACCOUNT_NOT_FOUND', message: 'Unknown media account' } })
          return
        }
        if (action === 'login' && (channel.kind !== 'account' || typeof channel.login !== 'function')) {
          writeJson(res, 400, { ok: false, error: { code: 'NOT_SUPPORTED', message: 'This account has no login flow' } })
          return
        }
        if (action === 'logout' && (channel.kind !== 'account' || typeof channel.logout !== 'function')) {
          writeJson(res, 400, { ok: false, error: { code: 'NOT_SUPPORTED', message: 'This account has no logout flow' } })
          return
        }
        try {
          let account
          if (action === 'login') account = await channel.login()
          else if (action === 'logout') account = await channel.logout()
          else account = await channel.refresh()
          writeJson(res, 200, { ok: true, account })
        } catch (error) {
          if (error instanceof MediaReachError) {
            writeJson(res, 400, { ok: false, error: errorPayload(error) })
          } else {
            log.error('account action failed:', error instanceof Error ? error.stack || error.message : String(error))
            writeJson(res, 500, { ok: false, error: { code: 'UNEXPECTED', message: error instanceof Error ? error.message : String(error) } })
          }
        }
        return
      }

      writeJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'Unknown route' } })
    } catch (error) {
      const status = Number(error?.statusCode) || 500
      if (status >= 500) log.error('HTTP route failure:', error instanceof Error ? error.stack || error.message : String(error))
      if (!res.headersSent) writeJson(res, status, { ok: false, error: errorPayload(error) })
      else res.end()
    }
  }
}

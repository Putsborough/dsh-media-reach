import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../src/index.js'
import { createFindCommand } from '../src/find/run.js'
import { normalizeConfig } from '../src/config.js'
import { MediaReachError } from '../src/errors.js'

async function freePort() {
  const server = net.createServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  await new Promise(resolve => server.close(resolve))
  return port
}

const log = { info() {}, warn() {}, error() {}, debug() {} }

/**
 * End-to-end host smoke test with a fake DSH Cordis context and a fake
 * ctx.web. It does not start Chrome and never touches a real DSH profile
 * (DSH_PROFILE_DIR is redirected to a temporary directory for this test).
 */
test('plugin apply registers API, /find handoff and one generic background page tool', async () => {
  const previousProfile = process.env.DSH_PROFILE_DIR
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-media-reach-integration-'))
  process.env.DSH_PROFILE_DIR = temp
  let server
  const cleanups = []
  try {
    const routes = []
    const commandDefs = []
    const tools = new Map()
    const injected = []
    let webSearchCalls = 0
    const fakeWeb = {
      async search() { webSearchCalls++; throw new Error('the /find handler must not search') },
      async fetch() { webSearchCalls++; throw new Error('the /find handler must not fetch') },
    }
    const ctx = {
      get(name) {
        if (name === 'web') return fakeWeb
        return undefined
      },
      inject(names, callback) {
        injected.push(names.join('+'))
        if (names.includes('webServer')) {
          const child = { webServer: { register(route) { routes.push(route); return () => {} } } }
          const dispose = callback(child)
          if (typeof dispose === 'function') cleanups.push(dispose)
        }
        if (names.includes('commands')) {
          const child = { commands: { register(def) { commandDefs.push(def); return () => {} } } }
          const dispose = callback(child)
          if (typeof dispose === 'function') cleanups.push(dispose)
        }
        if (names.includes('tools')) {
          const child = { tools: { register(def) { tools.set(def.name, def); return () => tools.delete(def.name) } } }
          const dispose = callback(child)
          if (typeof dispose === 'function') cleanups.push(dispose)
        }
      },
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') cleanups.push(dispose)
      },
    }
    apply(ctx, { timezone: 'UTC', browserPort: await freePort(), xiaohongshu: { pageSettleMs: 500 } })
    assert.equal(routes.length, 1)
    assert.equal(routes[0].kind, 'prefix')
    assert.equal(commandDefs.length, 1)
    assert.equal(commandDefs[0].name, 'find')
    assert.equal(commandDefs[0].definitionId, 'dsh-media-reach:find')
    assert.deepEqual(injected.sort(), ['commands', 'tools', 'webServer'])
    assert.deepEqual([...tools.keys()], ['media_reach_page'])
    assert.match(tools.get('media_reach_page').description, /background Chrome DevTools Protocol/)
    assert.doesNotMatch(tools.get('media_reach_page').description, /following_updates|read_note/)

    server = http.createServer((req, res) => {
      if (req.url.startsWith('/api/dsh-media-reach/')) {
        Promise.resolve(routes[0].handler(req, res)).catch(error => {
          res.statusCode = 500
          res.end(String(error))
        })
      } else {
        res.statusCode = 404
        res.end('not found')
      }
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const port = server.address().port
    const response = await fetch(`http://127.0.0.1:${port}/api/dsh-media-reach/accounts`)
    assert.equal(response.status, 200)
    const payload = await response.json()
    assert.equal(payload.ok, true)
    assert.deepEqual(payload.accounts.map(account => [account.id, account.status]), [
      ['xiaohongshu', 'logged_out'],
      ['bilibili', 'logged_out'],
      ['weibo', 'logged_out'],
      ['web', 'ready'],
    ])
    assert.equal(payload.browser.running, false)

    const liveResponse = await fetch(`http://127.0.0.1:${port}/api/dsh-media-reach/accounts?live=1`)
    const live = await liveResponse.json()
    assert.equal(live.accounts[0].status, 'logged_out')

    const followups = []
    const invocation = {
      rawInput: 'web local-first AI agents',
      attachments: [],
      signal: new AbortController().signal,
      agent: { followup(message) { followups.push(message) } },
    }
    const result = await commandDefs[0].handler(invocation)
    assert.equal(result.kind, 'success')
    assert.match(result.text, /handed to the current model/)
    assert.equal(webSearchCalls, 0, '/find must not call web search or fixed channel tools itself')
    assert.equal(followups.length, 1)
    assert.equal(followups[0].role, 'user')
    assert.equal(followups[0].source.kind, 'media-reach-find')
    assert.equal(followups[0].source.form, 'notice')
    assert.match(followups[0].source.summary, /\/find Web/)
    assert.ok(followups[0].source.summary.length <= 120)
    const textBlock = followups[0].content.find(block => block.type === 'text')
    assert.ok(textBlock)
    assert.match(textBlock.text, /Channel: web \(Web\)/)
    assert.match(textBlock.text, /User command \(natural language\):\nlocal-first AI agents/)
    assert.match(textBlock.text, /No dedicated page was prepared/)
    assert.match(textBlock.text, /web_search and web_fetch/)
    assert.match(textBlock.text, /Do not post, comment, like, follow or message/)
    assert.doesNotMatch(textBlock.text, /media_reach_web_search/)
    assert.doesNotMatch(textBlock.text, /Tool to call:/)
    assert.doesNotMatch(textBlock.text, /<evidence>/)

    const bad = await commandDefs[0].handler({ ...invocation, rawInput: 'web' })
    assert.equal(bad.kind, 'error')
    assert.equal(followups.length, 1)

    // The POST without JSON content type is rejected before any account action.
    const post = await fetch(`http://127.0.0.1:${port}/api/dsh-media-reach/accounts/web/login`, {
      method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}',
    })
    assert.equal(post.status, 403)
  } finally {
    for (const cleanup of cleanups.reverse()) {
      try { await cleanup() } catch { /* best effort in test teardown */ }
    }
    if (server) await new Promise(resolve => server.close(resolve))
    if (previousProfile === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = previousProfile
    await fs.rm(temp, { recursive: true, force: true })
  }
})

test('/find hands a prepared signed-in page to the model as injectable context', async () => {
  const followups = []
  const fakeXhs = {
    id: 'xiaohongshu',
    label: { en: 'Xiaohongshu', zh: '小红书' },
    aliases: ['xiaohongshu', '小红书'],
    findGuide: { updatedAt: '2026-12-30', text: 'Use the generic media_reach_page tool to search the page and read notes and comments.' },
    async prepareForFind() {
      return {
        page: { url: 'https://www.xiaohongshu.com/explore', title: 'DSH Media · 小红书 · 小红书' },
        account: { status: 'logged_in', loggedIn: true, nickname: 'Putsborough' },
      }
    },
    async describe() { return { status: 'logged_in', loggedIn: true } },
  }
  const ctx = { get: () => undefined }
  const command = createFindCommand({ ctx, channels: [fakeXhs], config: normalizeConfig({ timezone: 'Asia/Shanghai' }), log })
  const invocation = {
    rawInput: '小红书 帮我看看最近北京大兴上门喂猫都是什么价格',
    attachments: [],
    signal: new AbortController().signal,
    agent: { followup(message) { followups.push(message) } },
  }
  const result = await command.handler(invocation)
  assert.equal(result.kind, 'success')
  assert.match(result.text, /专用浏览器页面/)
  assert.equal(followups.length, 1)
  assert.equal(followups[0].role, 'user')
  assert.equal(followups[0].source.kind, 'media-reach-find')
  assert.equal(followups[0].source.form, 'notice')
  assert.ok(followups[0].source.summary.length <= 120)
  const text = followups[0].content.find(block => block.type === 'text').text
  assert.match(text, /Channel: xiaohongshu \(小红书\)/)
  assert.match(text, /帮我看看最近北京大兴上门喂猫都是什么价格/)
  assert.match(text, /Channel guide \(updated 2026-12-30\):/)
  assert.match(text, /Use the generic media_reach_page tool to search the page/)
  assert.match(text, /Current URL: https:\/\/www\.xiaohongshu\.com\/explore/)
  assert.match(text, /DSH Media/)
  assert.match(text, /"status":"logged_in"/)
  assert.doesNotMatch(text, /media_reach_xiaohongshu_following_updates/)
  assert.doesNotMatch(text, /media_reach_xiaohongshu_read_note/)
})

test('/find returns an actionable login error and does not wake the model when not signed in', async () => {
  const followups = []
  const fakeXhs = {
    id: 'xiaohongshu',
    label: { en: 'Xiaohongshu', zh: '小红书' },
    aliases: ['xiaohongshu', '小红书'],
    findGuide: { updatedAt: '2026-12-30', text: 'guide' },
    async prepareForFind() {
      throw new MediaReachError('NEED_LOGIN', 'not signed in')
    },
    async describe() { return { status: 'logged_out', loggedIn: false } },
  }
  const command = createFindCommand({ ctx: { get: () => undefined }, channels: [fakeXhs], config: normalizeConfig({}), log })
  const result = await command.handler({
    rawInput: '小红书 帮我查一下', attachments: [], signal: new AbortController().signal,
    agent: { followup(message) { followups.push(message) } },
  })
  assert.equal(result.kind, 'error')
  assert.match(result.text, /尚未登录/)
  assert.equal(followups.length, 0)
})

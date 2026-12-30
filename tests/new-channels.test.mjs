import test from 'node:test'
import assert from 'node:assert/strict'
import { createBilibiliChannel } from '../src/channels/bilibili/index.js'
import { createWeiboChannel } from '../src/channels/weibo/index.js'
import { createXiaohongshuChannel } from '../src/channels/xiaohongshu/index.js'
import { cookieBelongsTo } from '../src/channels/account-utils.js'
import { normalizeConfig } from '../src/config.js'

const log = { info() {}, warn() {}, error() {}, debug() {} }

function fakeStore(initial = {}) {
  let value = { ...initial }
  return {
    async load() {},
    get() { return value },
    async update(_id, patch) { value = { ...value, ...patch } },
  }
}

function harness({ initialUrl = 'https://example.com/', status, isRunning = true } = {}) {
  const current = { url: initialUrl }
  const calls = { start: [], navigate: [], evaluate: [], touch: 0 }
  const browser = {
    calls,
    async exclusive(fn) { return fn() },
    async startIfNeeded(options) { calls.start.push(options) },
    async isRunning() { return isRunning },
    async navigate(url) {
      calls.navigate.push(url)
      current.url = url
    },
    async evaluate(expression) {
      calls.evaluate.push(expression)
      if (expression.includes('api.bilibili.com') || expression.includes('/api/config')) return status
      if (expression === 'location.href') return current.url
      if (expression.includes('location.hostname') && expression.includes('location.href')) {
        return { host: new URL(current.url).hostname, url: current.url }
      }
      if (expression.includes('DSH Media')) {
        if (expression.includes('哔哩哔哩')) return { url: current.url, title: 'DSH Media · 哔哩哔哩 · title' }
        if (expression.includes('微博')) return { url: current.url, title: 'DSH Media · 微博 · title' }
        return { url: current.url, title: 'DSH Media · test · title' }
      }
      throw new Error('unexpected evaluate: ' + expression.slice(0, 80))
    },
    touch() { calls.touch += 1 },
  }
  return { browser, calls, current }
}

const biliLoggedIn = {
  hydrated: true, loggedIn: true, userId: '12345', nickname: 'Tester',
  onLoginPage: false, onSite: true, error: null,
}
const biliLoggedOut = { ...biliLoggedIn, loggedIn: false, userId: '', nickname: '', navCode: -101 }
const weiboLoggedIn = {
  hydrated: true, loggedIn: true, userId: '67890', nickname: 'Weibo Tester',
  onWeiboMobile: true, onLoginPage: false, error: null, loginUrl: '',
}
const weiboLoggedOut = { ...weiboLoggedIn, loggedIn: false, userId: '', nickname: '', loginUrl: 'https://passport.weibo.com/sso/signin?x=1' }

test('Bilibili channel exposes aliases, a generic page guide and logged-in page prep', async () => {
  const h = harness({ status: biliLoggedIn })
  const store = fakeStore({ loggedIn: true, userId: '12345', nickname: 'Tester' })
  const channel = createBilibiliChannel({ browser: h.browser, store, config: normalizeConfig({ xiaohongshu: { pageSettleMs: 500 } }), log })
  assert.equal(channel.id, 'bilibili')
  assert.equal(channel.kind, 'account')
  assert.ok(channel.aliases.includes('哔哩哔哩'))
  assert.ok(channel.aliases.includes('b站'))
  assert.match(channel.findGuide.text, /media_reach_page/)
  assert.match(channel.findGuide.text, /no foreground window focus/i)
  assert.equal(typeof channel.prepareForFind, 'function')
  assert.equal(typeof channel.login, 'function')
  assert.equal(typeof channel.logout, 'function')

  const prepared = await channel.prepareForFind({ signal: new AbortController().signal })
  assert.equal(h.calls.navigate[0], 'https://www.bilibili.com/')
  assert.equal(h.calls.evaluate.some(expression => expression.includes('api.bilibili.com')), true)
  assert.equal(prepared.account.id, 'bilibili')
  assert.equal(prepared.account.loggedIn, true)
  assert.equal(prepared.account.nickname, 'Tester')
  assert.match(prepared.page.title, /^DSH Media · 哔哩哔哩/)
})

test('Bilibili prepareForFind reports NEED_LOGIN and does not wake the model', async () => {
  const h = harness({ status: biliLoggedOut })
  const channel = createBilibiliChannel({
    browser: h.browser, store: fakeStore({ loggedIn: false }),
    config: normalizeConfig({ xiaohongshu: { pageSettleMs: 500 } }), log,
  })
  await assert.rejects(
    () => channel.prepareForFind({ signal: new AbortController().signal }),
    error => error.code === 'NEED_LOGIN',
  )
})

test('Weibo channel uses the mobile Weibo page and prepares its logged-in home', async () => {
  const h = harness({ status: weiboLoggedIn })
  const channel = createWeiboChannel({
    browser: h.browser, store: fakeStore({ loggedIn: true, userId: '67890', nickname: 'Weibo Tester' }),
    config: normalizeConfig({ xiaohongshu: { pageSettleMs: 500 } }), log,
  })
  assert.equal(channel.id, 'weibo')
  assert.equal(channel.kind, 'account')
  assert.ok(channel.aliases.includes('微博'))
  assert.match(channel.findGuide.text, /m\.weibo\.cn/)
  assert.match(channel.findGuide.text, /media_reach_page/)
  const prepared = await channel.prepareForFind({ signal: new AbortController().signal })
  assert.equal(h.calls.navigate[0], 'https://m.weibo.cn/')
  assert.equal(h.calls.evaluate.some(expression => expression.includes('/api/config')), true)
  assert.equal(prepared.account.loggedIn, true)
  assert.equal(prepared.account.nickname, 'Weibo Tester')
  assert.match(prepared.page.title, /^DSH Media · 微博/)
})

test('Weibo prepareForFind reports NEED_LOGIN when the mobile config says logged out', async () => {
  const h = harness({ status: weiboLoggedOut })
  const channel = createWeiboChannel({
    browser: h.browser, store: fakeStore({ loggedIn: false }),
    config: normalizeConfig({ xiaohongshu: { pageSettleMs: 500 } }), log,
  })
  await assert.rejects(
    () => channel.prepareForFind({ signal: new AbortController().signal }),
    error => error.code === 'NEED_LOGIN',
  )
})

test('live polling never navigates away from another channel login page', async () => {
  const other = harness({ initialUrl: 'https://passport.bilibili.com/login', status: biliLoggedOut })
  const channel = createBilibiliChannel({
    browser: other.browser, store: fakeStore({ loggedIn: false }),
    config: normalizeConfig({}), log,
  })
  await channel.live()
  assert.equal(other.calls.navigate.length, 0)
  assert.equal(other.calls.evaluate.some(expression => expression.includes('api.bilibili.com')), false)

  const xhs = harness({ initialUrl: 'https://www.bilibili.com/', status: biliLoggedOut })
  const xhsChannel = createXiaohongshuChannel({
    browser: xhs.browser, store: fakeStore({ loggedIn: true }),
    config: normalizeConfig({}), log,
  })
  await xhsChannel.live()
  assert.equal(xhs.calls.navigate.length, 0)
  assert.equal(xhs.calls.evaluate.filter(expression => expression === 'location.href').length, 1)
  assert.equal(xhs.calls.evaluate.some(expression => expression.includes('__INITIAL_STATE__')), false)
})

test('cookieBelongsTo matches a site and its subdomains only', () => {
  assert.equal(cookieBelongsTo({ domain: '.bilibili.com' }, ['bilibili.com']), true)
  assert.equal(cookieBelongsTo({ domain: 'passport.bilibili.com' }, ['bilibili.com']), true)
  assert.equal(cookieBelongsTo({ domain: '.weibo.cn' }, ['weibo.com', 'weibo.cn']), true)
  assert.equal(cookieBelongsTo({ domain: '.xiaohongshu.com' }, ['bilibili.com', 'weibo.cn']), false)
})

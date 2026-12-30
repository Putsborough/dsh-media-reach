import test from 'node:test'
import assert from 'node:assert/strict'
import { createXiaohongshuChannel } from '../src/channels/xiaohongshu/index.js'
import { XHS_STATUS_SCRIPT } from '../src/channels/xiaohongshu/scripts.js'
import { normalizeConfig } from '../src/config.js'

const log = { info() {}, warn() {}, error() {}, debug() {} }

function fakeStore(initial) {
  let value = { ...initial }
  return {
    async load() {},
    get() { return value },
    async update(_id, patch) { value = { ...value, ...patch } },
  }
}

function fakeBrowser(status) {
  const calls = { start: [], navigate: [], evaluate: [] }
  return {
    calls,
    async exclusive(fn) { return fn() },
    async startIfNeeded(options) { calls.start.push(options) },
    async navigate(url, options) { calls.navigate.push({ url, options }) },
    async evaluate(expression) {
      calls.evaluate.push(expression)
      if (expression === XHS_STATUS_SCRIPT) return status
      if (expression.includes('DSH Media')) {
        return { url: 'https://www.xiaohongshu.com/explore', title: 'DSH Media · 小红书 · 小红书' }
      }
      throw new Error('unexpected evaluate')
    },
    touch() {},
  }
}

test('prepareForFind opens the signed-in page visibly, verifies login and marks the tab title', async () => {
  const browser = fakeBrowser({
    url: 'https://www.xiaohongshu.com/explore', title: '小红书', hydrated: true,
    loggedIn: true, userId: 'u1', nickname: 'Putsborough', riskBlocked: false, onLoginPage: false,
  })
  const channel = createXiaohongshuChannel({
    browser, store: fakeStore({ loggedIn: true, userId: 'u1', nickname: 'Putsborough' }),
    config: normalizeConfig({ xiaohongshu: { pageSettleMs: 500 } }), log,
  })
  assert.equal(typeof channel.prepareForFind, 'function')
  assert.equal(typeof channel.findGuide, 'object')
  assert.match(channel.findGuide.text, /media_reach_page/)
  assert.match(channel.findGuide.text, /no foreground window focus/i)
  assert.equal(channel.findGuide.updatedAt, '2026-12-30')
  assert.equal(channel.capabilities, undefined)

  const result = await channel.prepareForFind({ signal: new AbortController().signal })
  assert.deepEqual(browser.calls.start, [{ headless: false }])
  assert.equal(browser.calls.navigate[0].url, 'https://www.xiaohongshu.com/explore')
  assert.equal(result.account.loggedIn, true)
  assert.equal(result.account.nickname, 'Putsborough')
  assert.equal(result.page.url, 'https://www.xiaohongshu.com/explore')
  assert.match(result.page.title, /^DSH Media · 小红书/)
  assert.ok(browser.calls.evaluate.some(expression => expression.includes('document.title')))
})

test('prepareForFind fails with NEED_LOGIN when the signed-in state is gone', async () => {
  const browser = fakeBrowser({
    url: 'https://www.xiaohongshu.com/explore', title: '小红书', hydrated: true,
    loggedIn: false, riskBlocked: false, onLoginPage: false,
  })
  const channel = createXiaohongshuChannel({
    browser, store: fakeStore({ loggedIn: false }),
    config: normalizeConfig({ xiaohongshu: { pageSettleMs: 500 } }), log,
  })
  await assert.rejects(
    () => channel.prepareForFind({ signal: new AbortController().signal }),
    error => error.code === 'NEED_LOGIN',
  )
  assert.equal(browser.calls.evaluate.length, 1)
})

test('prepareForFind fails with XHS_RISK_BLOCKED on the security page', async () => {
  const browser = fakeBrowser({
    url: 'https://www.xiaohongshu.com/explore', title: '安全验证', hydrated: true,
    loggedIn: false, riskBlocked: true, onLoginPage: false,
  })
  const channel = createXiaohongshuChannel({
    browser, store: fakeStore({ loggedIn: true }),
    config: normalizeConfig({ xiaohongshu: { pageSettleMs: 500 } }), log,
  })
  await assert.rejects(
    () => channel.prepareForFind({ signal: new AbortController().signal }),
    error => error.code === 'XHS_RISK_BLOCKED',
  )
})

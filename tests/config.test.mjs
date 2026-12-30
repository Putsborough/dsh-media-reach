import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_CONFIG, normalizeConfig } from '../src/config.js'

test('normalizeConfig fills every default', () => {
  const cfg = normalizeConfig({})
  assert.equal(cfg.browserPort, 9333)
  assert.equal(cfg.timezone, '')
  assert.equal(cfg.xiaohongshu.pageTimeoutMs, 45000)
  assert.equal(cfg.xiaohongshu.pageSettleMs, 2500)
  assert.equal(cfg.debug, false)
  assert.deepEqual(Object.keys(cfg.xiaohongshu).sort(), Object.keys(DEFAULT_CONFIG.xiaohongshu).sort())
  assert.deepEqual(Object.keys(cfg).sort(), Object.keys(DEFAULT_CONFIG).sort())
})

test('normalizeConfig deep-merges a partial nested override', () => {
  const cfg = normalizeConfig({ xiaohongshu: { pageTimeoutMs: 20000 }, timezone: 'Asia/Shanghai' })
  assert.equal(cfg.xiaohongshu.pageTimeoutMs, 20000)
  assert.equal(cfg.xiaohongshu.pageSettleMs, 2500)
  assert.equal(cfg.timezone, 'Asia/Shanghai')
})

test('normalizeConfig clamps unsafe or nonsensical numbers', () => {
  const cfg = normalizeConfig({
    browserPort: 80,
    idleMinutes: 99999,
    xiaohongshu: { pageTimeoutMs: 1, pageSettleMs: 999999 },
  })
  assert.equal(cfg.browserPort, 1024)
  assert.equal(cfg.idleMinutes, 1440)
  assert.equal(cfg.xiaohongshu.pageTimeoutMs, 5000)
  assert.equal(cfg.xiaohongshu.pageSettleMs, 30000)
})

test('debug is strict, not truthy', () => {
  const cfg = normalizeConfig({ debug: 1 })
  assert.equal(cfg.debug, false)
})

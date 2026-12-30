import test from 'node:test'
import assert from 'node:assert/strict'
import { createWebChannel } from '../src/channels/web/index.js'
import { normalizeConfig } from '../src/config.js'

const log = { info() {}, warn() {}, error() {}, debug() {} }

test('web channel reports provider availability and publishes a page-free guide', () => {
  const config = normalizeConfig({})
  const unavailable = createWebChannel({ getWeb: () => undefined, config, log })
  assert.equal(unavailable.id, 'web')
  assert.equal(unavailable.kind, 'builtin')
  assert.equal(unavailable.describe().status, 'unavailable')
  assert.equal(unavailable.capabilities, undefined)
  assert.match(unavailable.findGuide.text, /web_search/)
  assert.match(unavailable.findGuide.text, /no signed-in page/i)
  assert.equal(unavailable.prepareForFind, undefined)

  const ready = createWebChannel({ getWeb: () => ({ search() {}, fetch() {} }), config, log })
  assert.equal(ready.describe().status, 'ready')
  assert.equal(ready.findGuide.updatedAt, '2026-12-30')
})

test('web aliases include Chinese and English names', () => {
  const channel = createWebChannel({ getWeb: () => undefined, config: normalizeConfig({}), log })
  assert.ok(channel.aliases.includes('web'))
  assert.ok(channel.aliases.includes('网页'))
})

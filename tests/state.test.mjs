import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { AccountStore } from '../src/state.js'

const log = { info() {}, warn() {}, error() {}, debug() {} }

test('account state survives reload and never stores cookie-like values itself', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-media-reach-state-'))
  try {
    const file = path.join(dir, 'state.json')
    const store = new AccountStore(file, log)
    await store.load()
    assert.equal(store.get('xiaohongshu'), undefined)
    await store.update('xiaohongshu', { loggedIn: true, nickname: 'Alice', checkedAt: 123 })
    assert.deepEqual(store.get('xiaohongshu'), { loggedIn: true, nickname: 'Alice', checkedAt: 123 })

    const second = new AccountStore(file, log)
    await second.load()
    assert.deepEqual(second.get('xiaohongshu'), { loggedIn: true, nickname: 'Alice', checkedAt: 123 })

    await second.update('xiaohongshu', { loggedIn: false, errorCode: null })
    assert.equal(second.get('xiaohongshu').nickname, 'Alice')
    const text = await fs.readFile(file, 'utf8')
    assert.match(text, /"loggedIn": false/)
    assert.doesNotMatch(text, /cookie|web_session/i)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

test('unreadable state is kept as a corrupt backup and replaced by an empty ledger', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-media-reach-state-'))
  try {
    const file = path.join(dir, 'state.json')
    await fs.writeFile(file, '{ not json', 'utf8')
    const warnings = []
    const store = new AccountStore(file, { ...log, warn: (...args) => warnings.push(args) })
    await store.load()
    assert.deepEqual(store.all(), {})
    assert.equal(warnings.length, 1)
    const files = await fs.readdir(dir)
    assert.ok(files.some(name => name.startsWith('state.json.corrupt-')))
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

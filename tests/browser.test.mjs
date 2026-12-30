import test from 'node:test'
import assert from 'node:assert/strict'
import { browserArgs, resolveBrowserPath } from '../src/browser/manager.js'

test('browserArgs uses a dedicated profile and loopback debugging port', () => {
  const args = browserArgs({ port: 9333, profileDir: 'C:\\tmp\\reach-profile', headless: false, url: 'about:blank' })
  assert.ok(args.includes('--remote-debugging-port=9333'))
  assert.ok(args.includes('--remote-debugging-address=127.0.0.1'))
  assert.ok(args.includes('--user-data-dir=C:\\tmp\\reach-profile'))
  assert.ok(args.includes('--no-first-run'))
  assert.equal(args.includes('--headless=new'), false)
  assert.equal(args.at(-1), 'about:blank')
})

test('browserArgs adds headless mode before the URL', () => {
  const args = browserArgs({ port: 9334, profileDir: '/tmp/reach', headless: true, url: 'https://example.com' })
  assert.ok(args.includes('--headless=new'))
  assert.equal(args.at(-1), 'https://example.com')
  assert.ok(args.indexOf('--headless=new') < args.indexOf('https://example.com'))
})

test('resolveBrowserPath prefers an existing configured file and never returns a missing path', () => {
  const existing = process.execPath
  assert.equal(resolveBrowserPath(existing), existing)
  const missing = 'C:\\definitely-not-a-real-chrome-path-xyz\\chrome.exe'
  const resolved = resolveBrowserPath(missing)
  assert.notEqual(resolved, missing)
  assert.ok(resolved === null || typeof resolved === 'string')
})

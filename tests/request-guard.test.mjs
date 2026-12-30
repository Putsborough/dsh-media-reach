import test from 'node:test'
import assert from 'node:assert/strict'
import { isTrustedRequest } from '../src/http/routes.js'

function makeRequest({ method = 'GET', remote = '127.0.0.1', host = '127.0.0.1:57970', origin, contentType, site } = {}) {
  const headers = { host }
  if (origin !== undefined) headers.origin = origin
  if (contentType !== undefined) headers['content-type'] = contentType
  if (site !== undefined) headers['sec-fetch-site'] = site
  return { method, socket: { remoteAddress: remote }, headers }
}

test('loopback same-origin GET is trusted', () => {
  assert.equal(isTrustedRequest(makeRequest({ origin: 'http://127.0.0.1:57970' }), 'GET'), true)
  assert.equal(isTrustedRequest(makeRequest({ host: 'localhost:57970', origin: 'http://localhost:57970' }), 'GET'), true)
  assert.equal(isTrustedRequest(makeRequest({ origin: 'dsh-app://app' }), 'GET'), true)
})

test('remote, foreign origin, cross-site and mismatched host are refused', () => {
  assert.equal(isTrustedRequest(makeRequest({ remote: '10.0.0.5' }), 'GET'), false)
  assert.equal(isTrustedRequest(makeRequest({ origin: 'https://evil.example' }), 'GET'), false)
  assert.equal(isTrustedRequest(makeRequest({ site: 'cross-site' }), 'GET'), false)
  assert.equal(isTrustedRequest(makeRequest({ host: 'evil.example:57970' }), 'GET'), false)
  assert.equal(isTrustedRequest(makeRequest({}), 'POST'), false)
})

test('POST requires application/json and the expected method', () => {
  const json = makeRequest({ method: 'POST', contentType: 'application/json' })
  assert.equal(isTrustedRequest(json, 'POST'), true)
  assert.equal(isTrustedRequest(json, 'GET'), false)
  const text = makeRequest({ method: 'POST', contentType: 'text/plain' })
  assert.equal(isTrustedRequest(text, 'POST'), false)
})

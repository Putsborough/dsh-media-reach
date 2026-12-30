import test from 'node:test'
import assert from 'node:assert/strict'
import { noteIdTimestamp, buildNoteUrl, parseFollowingPayload, mapFollowingRow } from '../src/channels/xiaohongshu/helpers.js'

test('note id timestamp matches the live probe value', () => {
  const id = '6a9a4b9a0000000026014405'
  const now = Date.parse('2026-12-30T10:00:00Z')
  const ms = noteIdTimestamp(id, now)
  assert.equal(ms, Date.parse('2026-09-04T04:39:54.000Z'))
  assert.equal(new Date(ms).toISOString(), '2026-09-04T04:39:54.000Z')
})

test('note id timestamp rejects invalid or implausible ids', () => {
  const now = Date.parse('2026-12-30T10:00:00Z')
  assert.equal(noteIdTimestamp('not-an-id', now), null)
  assert.equal(noteIdTimestamp('000000000000000000000000', now), null)
  assert.equal(noteIdTimestamp('ffffffff0000000000000000', now), null)
  assert.equal(noteIdTimestamp('', now), null)
})

test('buildNoteUrl keeps the signed token and source', () => {
  const url = new URL(buildNoteUrl({
    noteId: '6a9a4b9a0000000026014405',
    xsecToken: 'abc+/=',
    userId: '64a8d11d0000000011003549',
  }))
  assert.equal(url.origin, 'https://www.xiaohongshu.com')
  assert.equal(url.pathname, '/user/profile/64a8d11d0000000011003549/6a9a4b9a0000000026014405')
  assert.equal(url.searchParams.get('xsec_token'), 'abc+/=')
  assert.equal(url.searchParams.get('xsec_source'), 'pc_user')
  assert.equal(decodeURIComponent(url.searchParams.get('xsec_token')), 'abc+/=')
})

test('buildNoteUrl without user id uses the explore route', () => {
  const url = new URL(buildNoteUrl({ noteId: '6a9a4b9a0000000026014405' }))
  assert.equal(url.pathname, '/explore/6a9a4b9a0000000026014405')
  assert.equal(url.search, '')
  assert.equal(buildNoteUrl({ noteId: 'bad id!' }), '')
})

test('parseFollowingPayload maps snake_case rows and empty-list completion', () => {
  const payload = {
    success: true,
    code: 0,
    data: { follow_user_d_t_o_list: [
      { user_id: '5ce2616e0000000011029e03', nick_name: 'Mila', avatar: 'https://example/avatar' },
      { userId: 'abc', nickname: 'Camel' },
      { nick_name: 'no id' },
    ] },
  }
  const parsed = parseFollowingPayload(payload)
  assert.equal(parsed.authError, false)
  assert.equal(parsed.complete, false)
  assert.deepEqual(parsed.rows, [
    { userId: '5ce2616e0000000011029e03', nickname: 'Mila', avatar: 'https://example/avatar' },
    { userId: 'abc', nickname: 'Camel', avatar: '' },
  ])

  const empty = parseFollowingPayload({ success: true, data: { follow_user_d_t_o_list: [] } })
  assert.equal(empty.complete, true)
  assert.equal(empty.rows.length, 0)
})

test('parseFollowingPayload exposes authentication errors', () => {
  assert.equal(parseFollowingPayload({ code: -100, success: false, msg: '登录' }).authError, true)
  assert.equal(parseFollowingPayload({ code: 401 }).authError, true)
  assert.equal(parseFollowingPayload({ success: false, msg: 'temporary error' }).authError, false)
  assert.equal(mapFollowingRow(null), null)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFindInput, looksChinese } from '../src/find/parse.js'

const channels = [
  { id: 'xiaohongshu', aliases: ['xiaohongshu', 'xhs', '小红书', '小紅書'] },
  { id: 'web', aliases: ['web', '网页', '網頁'] },
]

test('Chinese media alias keeps the natural-language request intact', () => {
  const parsed = parseFindInput('小红书 帮我看看我关注的人今天都更新了什么内容。', channels)
  assert.equal(parsed.ok, true)
  assert.equal(parsed.channel.id, 'xiaohongshu')
  assert.equal(parsed.intent, '帮我看看我关注的人今天都更新了什么内容。')
})

test('Latin aliases are case-insensitive and support punctuation separators', () => {
  assert.deepEqual(
    pick(parseFindInput('XHS: what is new today?', channels)),
    { id: 'xiaohongshu', intent: 'what is new today?' },
  )
  assert.deepEqual(
    pick(parseFindInput('web，今天有什么开源项目', channels)),
    { id: 'web', intent: '今天有什么开源项目' },
  )
})

test('an ASCII alias must end at a word boundary', () => {
  const parsed = parseFindInput('website design trends', channels)
  assert.equal(parsed.ok, false)
  assert.equal(parsed.code, 'UNKNOWN_MEDIA')
})

test('a media alias without a request is a usage error', () => {
  const parsed = parseFindInput('小红书', channels)
  assert.equal(parsed.ok, false)
  assert.equal(parsed.code, 'USAGE')
  assert.match(parsed.message, /Missing natural-language command/)
})

test('empty input and unknown media are errors', () => {
  assert.equal(parseFindInput('   ', channels).ok, false)
  assert.equal(parseFindInput('', channels).code, 'USAGE')
  assert.equal(parseFindInput('抖音 搜一下', channels).code, 'UNKNOWN_MEDIA')
})

test('looksChinese detects Chinese requests but not English ones', () => {
  assert.equal(looksChinese('帮我看看关注的人'), true)
  assert.equal(looksChinese('what did the people I follow post today?'), false)
})

function pick(result) {
  return result.ok ? { id: result.channel.id, intent: result.intent } : result
}

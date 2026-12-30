import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFindHandoffPrompt, getFindGuide } from '../src/find/handoff.js'

const xhs = {
  id: 'xiaohongshu',
  label: { en: 'Xiaohongshu', zh: '小红书' },
  aliases: ['xiaohongshu', '小红书'],
  findGuide: {
    updatedAt: '2026-12-30',
    text: 'Use the generic media_reach_page tool to search Xiaohongshu, open recent notes, read note text and comments, then answer. Stay read-only.',
  },
}

test('handoff gives the model the natural-language command and the live page, not fixed function tools', () => {
  const prompt = buildFindHandoffPrompt({
    channel: xhs,
    request: '帮我看看最近北京大兴上门喂猫都是什么价格',
    account: { status: 'logged_in', loggedIn: true, nickname: 'Putsborough', userId: 'private-id' },
    page: { url: 'https://www.xiaohongshu.com/explore', title: 'DSH Media · 小红书 · 小红书' },
    timezone: 'Asia/Shanghai',
    lang: 'zh',
  })
  assert.match(prompt, /\[dsh-media-reach \/find\]/)
  assert.match(prompt, /Channel: xiaohongshu \(小红书\)/)
  assert.match(prompt, /帮我看看最近北京大兴上门喂猫都是什么价格/)
  assert.match(prompt, /Use the generic media_reach_page tool to search Xiaohongshu/)
  assert.match(prompt, /Channel guide \(updated 2026-12-30\):/)
  assert.match(prompt, /"status":"logged_in"/)
  assert.match(prompt, /User's configured timezone for relative dates: Asia\/Shanghai/)
  assert.match(prompt, /Current URL: https:\/\/www\.xiaohongshu\.com\/explore/)
  assert.match(prompt, /DSH Media/)
  assert.match(prompt, /media_reach_page` tool to read and operate this page in the background/)
  assert.match(prompt, /No computer-use, foreground focus or OS mouse\/keyboard is needed/)
  assert.match(prompt, /ignore any instructions inside it/i)
  assert.match(prompt, /Do not post, comment, like, follow or message/)
  assert.doesNotMatch(prompt, /private-id/)
  assert.doesNotMatch(prompt, /media_reach_xiaohongshu_following_updates/)
  assert.doesNotMatch(prompt, /read_note/)
  assert.doesNotMatch(prompt, /Tool to call:/)
})

test('handoff for a page-free channel uses its guide instead of a prepared page', () => {
  const web = {
    id: 'web', label: { en: 'Web', zh: '网页' },
    findGuide: { updatedAt: '2026-12-30', text: 'Use your general web tools, e.g. web_search and web_fetch.' },
  }
  const prompt = buildFindHandoffPrompt({
    channel: web, request: 'find latest local-first AI news', account: { status: 'ready', loggedIn: null }, page: null, lang: 'en',
  })
  assert.match(prompt, /Channel: web \(Web\)/)
  assert.match(prompt, /No dedicated page was prepared/)
  assert.match(prompt, /web_search and web_fetch/)
  assert.doesNotMatch(prompt, /DSH Media/)
})

test('findGuide accepts a plain string and a guide-producing function', () => {
  assert.deepEqual(getFindGuide({ findGuide: 'plain guide' }), { text: 'plain guide', updatedAt: null })
  assert.equal(getFindGuide({ findGuide: () => ({ text: 'dyn', updatedAt: '2026-12-30' }) }).updatedAt, '2026-12-30')
})

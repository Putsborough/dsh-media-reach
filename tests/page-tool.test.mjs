import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPageTool } from '../src/tools/page-tool.js'
import { normalizeConfig } from '../src/config.js'

const log = { info() {}, warn() {}, error() {}, debug() {} }
const snapshot = {
  url: 'https://www.xiaohongshu.com/search_result_ai?keyword=x',
  title: '尼康Z8 价格 - 小红书搜索',
  readyState: 'complete',
  scroll: { x: 0, y: 0, height: 2600, width: 1264, viewportHeight: 749 },
  text: '尼康Z8 价格 ... 12000元 ...',
  textLength: 12000,
  textTruncated: true,
  elements: [
    { ref: 1, tag: 'input', type: 'text', placeholder: '搜索', value: '尼康Z8 价格' },
    { ref: 2, tag: 'a', text: '尼康Z8 国补价', href: 'https://www.xiaohongshu.com/explore/note-1' },
  ],
  elementsTruncated: false,
}

function makeHarness({ running = true } = {}) {
  const calls = { evaluate: [], send: [], navigate: [], touch: 0 }
  const page = {
    async send(method, params) {
      calls.send.push({ method, params })
      if (method === 'Page.captureScreenshot') return { data: Buffer.from([137, 80, 78, 71]).toString('base64') }
      if (method === 'Page.getNavigationHistory') return { currentIndex: 1, entries: [{ id: 1 }, { id: 2 }] }
      return {}
    },
  }
  const browser = {
    async exclusive(fn) { return fn() },
    async isRunning() { return running },
    async getPage() { return page },
    async evaluate(expression) {
      calls.evaluate.push(expression)
      if (expression.includes('textTruncated')) return snapshot
      if (expression.includes('valueBefore')) return { focused: true, tag: 'textarea', placeholder: '搜索小红书', valueBefore: '' }
      if (expression.includes('document.activeElement') && expression.includes('el.value || el.textContent')) return '尼康Z8 价格'
      if (expression.includes('scrollIntoView') && !expression.includes('isContentEditable')) {
        return { found: true, x: 100, y: 200, width: 120, height: 30, tag: 'a', text: '尼康Z8 国补价' }
      }
      if (expression === 'window.scrollY') return 0
      if (expression.includes('window.scrollBy')) return null
      if (expression.includes('location.href')) {
        return { url: 'https://www.xiaohongshu.com/search_result_ai?keyword=x', title: '尼康Z8 价格', readyState: 'complete' }
      }
      return null
    },
    touch() { calls.touch += 1 },
    async navigate(url, options) { calls.navigate.push({ url, options }) },
  }
  return { browser, page, calls }
}

function makeTool(harness, attachments) {
  const ctx = { get(name) { return name === 'attachments' ? attachments : undefined } }
  return buildPageTool({ browser: harness.browser, config: normalizeConfig({ xiaohongshu: { pageTimeoutMs: 45000 } }), log, ctx })
}

test('media_reach_page is a generic background page tool and renders snapshot refs', async () => {
  const h = makeHarness()
  const tool = makeTool(h)
  assert.equal(tool.name, 'media_reach_page')
  assert.match(tool.description, /background Chrome DevTools Protocol/)
  assert.match(tool.description, /no foreground focus needed/)
  assert.deepEqual(tool.parameters.properties.action.enum, ['snapshot', 'click', 'type', 'scroll', 'navigate', 'back', 'wait', 'screenshot'])
  assert.equal(tool.host, 'independent')

  const value = await tool.execute({ action: 'snapshot', max_chars: 6000 }, { signal: new AbortController().signal })
  assert.equal(value.action, 'snapshot')
  assert.equal(value.text, snapshot.text)
  assert.equal(value.elements.length, 2)
  const blocks = tool.output.render({ action: 'snapshot' }, value)
  assert.equal(blocks[0].type, 'text')
  assert.match(blocks[0].text, /\[media-reach page · snapshot\]/)
  assert.match(blocks[0].text, /Refs are valid only until the next snapshot/)
  assert.match(blocks[0].text, /\[1\] input\[text\] "搜索"/)
  assert.match(blocks[0].text, /\[2\] a "尼康Z8 国补价" -> https:\/\/www\.xiaohongshu\.com\/explore\/note-1/)
  assert.match(blocks[0].text, /no foreground focus or OS mouse\/keyboard was used/)
  assert.equal(blocks.length, 1)
  assert.ok(h.calls.touch > 0)
})

test('media_reach_page type uses a trusted CDP click, Input.insertText and Enter without OS input', async () => {
  const h = makeHarness()
  const tool = makeTool(h)
  const value = await tool.execute({ action: 'type', ref: 1, text: '尼康Z8 价格', submit: true }, { signal: new AbortController().signal })
  assert.equal(value.typed, true)
  assert.equal(value.submitted, true)
  assert.ok(h.calls.evaluate.some(expression => expression.includes('valueBefore')))
  assert.equal(h.calls.send.find(call => call.method === 'Input.insertText').params.text, '尼康Z8 价格')
  const keys = h.calls.send.filter(call => call.method === 'Input.dispatchKeyEvent')
  assert.deepEqual(keys.map(call => call.params.type), ['keyDown', 'keyUp'])
  assert.equal(keys[0].params.key, 'Enter')
  assert.ok(h.calls.send.some(call => call.method === 'Input.dispatchMouseEvent' && call.params.type === 'mousePressed'))
})

test('media_reach_page click uses CDP mouse events and navigation stays background', async () => {
  const h = makeHarness()
  const tool = makeTool(h)
  const clicked = await tool.execute({ action: 'click', ref: 2 }, { signal: new AbortController().signal })
  assert.equal(clicked.clicked, true)
  const mouse = h.calls.send.filter(call => call.method === 'Input.dispatchMouseEvent')
  assert.deepEqual(mouse.map(call => call.params.type), ['mouseMoved', 'mousePressed', 'mouseReleased'])
  await tool.execute({ action: 'navigate', url: 'https://www.xiaohongshu.com/explore' }, { signal: new AbortController().signal })
  assert.equal(h.calls.navigate[0].url, 'https://www.xiaohongshu.com/explore')
  await tool.execute({ action: 'scroll', dy: 700 }, { signal: new AbortController().signal })
  assert.ok(h.calls.evaluate.some(expression => expression.includes('window.scrollBy')))
})

test('media_reach_page screenshot uses CDP capture and DSH attachment image blocks', async () => {
  const h = makeHarness()
  const saved = []
  const attachments = { async saveImages(inputs) { saved.push(...inputs); return [{ attachmentId: 'shot-1' }] } }
  const tool = makeTool(h, attachments)
  const value = await tool.execute({ action: 'screenshot' }, { signal: new AbortController().signal })
  assert.equal(value.attachedImages.length, 1)
  assert.ok(h.calls.send.some(call => call.method === 'Page.captureScreenshot'))
  assert.equal(saved.length, 1)
  assert.equal(saved[0].mediaType, 'image/png')
  const blocks = tool.output.render({}, value)
  assert.equal(blocks.length, 2)
  assert.deepEqual(blocks[1], { type: 'image', attachment: { attachmentId: 'shot-1' } })
})

test('media_reach_page validates refs and reports no prepared page', async () => {
  const h = makeHarness()
  const tool = makeTool(h)
  await assert.rejects(() => tool.execute({ action: 'click' }, { signal: new AbortController().signal }), /requires an integer ref/)
  await assert.rejects(() => tool.execute({ action: 'not-an-action' }, { signal: new AbortController().signal }), /must be one of/)
  const idle = makeHarness({ running: false })
  const idleTool = makeTool(idle)
  await assert.rejects(() => idleTool.execute({ action: 'snapshot' }, { signal: new AbortController().signal }), /NO_PAGE/)
})

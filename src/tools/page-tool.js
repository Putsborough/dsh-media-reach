/**
 * `media_reach_page` — one generic, background browser-page control tool.
 *
 * This is deliberately NOT a set of fixed channel task functions. It is the
 * generic "hands" the conversation model can use on the signed-in page that
 * `/find` prepared: snapshot the current DOM, click an indexed element, type
 * into an indexed field, scroll, navigate or go back. All actions run through
 * Chrome DevTools Protocol inside the dedicated browser. They do not use the
 * OS mouse/keyboard, do not require the window to be focused, and do not need
 * DSH computer-use / screenshots to be in the foreground.
 *
 * Screenshots are available on request through CDP and are attached as normal
 * DSH image content blocks; they are optional, not the primary interface.
 */
import { MediaReachError } from '../errors.js'
import { sleep } from '../browser/cdp.js'

const ACTIONS = new Set(['snapshot', 'click', 'type', 'scroll', 'navigate', 'back', 'wait', 'screenshot'])

function clampInt(value, fallback, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(number)))
}

function validateArgs(args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    throw new MediaReachError('BAD_INPUT', 'media_reach_page expects an arguments object')
  }
  const action = args.action
  if (!ACTIONS.has(action)) {
    throw new MediaReachError('BAD_INPUT', `media_reach_page.action must be one of: ${[...ACTIONS].join(', ')}`)
  }
  if ((action === 'click' || action === 'type') && !Number.isInteger(args.ref)) {
    throw new MediaReachError('BAD_INPUT', `media_reach_page: action "${action}" requires an integer ref from the latest snapshot`)
  }
  if (action === 'type' && typeof args.text !== 'string') {
    throw new MediaReachError('BAD_INPUT', 'media_reach_page: action "type" requires text')
  }
  if (action === 'navigate' && typeof args.url !== 'string') {
    throw new MediaReachError('BAD_INPUT', 'media_reach_page: action "navigate" requires url')
  }
  for (const key of ['with_screenshot', 'submit']) {
    if (args[key] !== undefined && typeof args[key] !== 'boolean') throw new MediaReachError('BAD_INPUT', `media_reach_page.${key} must be a boolean`)
  }
  return action
}

function snapshotScript(maxChars) {
  return `(() => {
    document.querySelectorAll('[data-dsh-mr-ref]').forEach(el => el.removeAttribute('data-dsh-mr-ref'))
    const clean = value => String(value == null ? '' : value).replace(/\\s+/g, ' ').trim()
    const visible = el => {
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return false
      const style = getComputedStyle(el)
      return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0'
    }
    const selector = 'a[href],button,input,textarea,select,[role="button"],[role="link"],[contenteditable="true"]'
    const elements = []
    let elementsTruncated = false
    for (const el of document.querySelectorAll(selector)) {
      if (elements.length >= 180) { elementsTruncated = true; break }
      if (!visible(el)) continue
      const rect = el.getBoundingClientRect()
      if (rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) continue
      const ref = elements.length + 1
      el.setAttribute('data-dsh-mr-ref', String(ref))
      const tag = el.tagName.toLowerCase()
      const placeholder = el.getAttribute('placeholder') || ''
      const aria = el.getAttribute('aria-label') || ''
      const title = el.getAttribute('title') || ''
      let text = clean(aria || (tag === 'input' || tag === 'textarea' ? '' : el.innerText) || el.value || placeholder || title || '')
      if (tag === 'input' || tag === 'textarea') text = clean(aria || placeholder || el.value || '')
      const item = {
        ref, tag, text: text.slice(0, 220),
        rect: [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width), Math.round(rect.height)],
      }
      const type = el.getAttribute('type') || ''
      const role = el.getAttribute('role') || ''
      if (type) item.type = type
      if (role) item.role = role
      if (placeholder) item.placeholder = placeholder.slice(0, 140)
      if (tag === 'input' || tag === 'textarea') item.value = clean(el.value || '').slice(0, 220)
      if (tag === 'a' && el.href) item.href = String(el.href).slice(0, 800)
      elements.push(item)
    }
    const bodyText = String(document.body ? document.body.innerText : '').replace(/\\r/g, '').trim()
    const limit = ${maxChars}
    return {
      url: location.href,
      title: document.title,
      readyState: document.readyState,
      scroll: {
        x: Math.round(scrollX),
        y: Math.round(scrollY),
        height: document.documentElement.scrollHeight,
        width: document.documentElement.scrollWidth,
        viewportHeight: innerHeight,
        viewportWidth: innerWidth,
      },
      text: bodyText.slice(0, limit),
      textLength: bodyText.length,
      textTruncated: bodyText.length > limit,
      elements,
      elementsTruncated,
    }
  })()`
}

function locateElementScript(ref, classHint = '') {
  return `(() => {
    const el = document.querySelector('[data-dsh-mr-ref="${ref}"]')
    if (!el) return { found: false }
    el.scrollIntoView({ block: 'center', inline: 'center' })
    const rect = el.getBoundingClientRect()
    return {
      found: true,
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      width: rect.width,
      height: rect.height,
      tag: el.tagName.toLowerCase(),
      text: String(el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 160),
    }
  })()`
}

function selectFocusedTextScript() {
  return `(() => {
    const el = document.activeElement
    if (!el) return { focused: false }
    try {
      if (typeof el.select === 'function') el.select()
      else if (el.isContentEditable) {
        const range = document.createRange()
        range.selectNodeContents(el)
        const selection = getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
      }
    } catch {}
    return {
      focused: true,
      tag: el.tagName.toLowerCase(),
      placeholder: el.getAttribute('placeholder') || '',
      valueBefore: String(el.value || el.textContent || '').slice(0, 180),
    }
  })()`
}

function activeValueExpression() {
  return `(() => {
    const el = document.activeElement
    return el ? String(el.value || el.textContent || '').slice(0, 220) : ''
  })()`
}

async function pageInfo(browser) {
  try {
    const value = await browser.evaluate('({ url: location.href, title: document.title, readyState: document.readyState })')
    return { url: value?.url || '', title: value?.title || '', readyState: value?.readyState || '' }
  } catch {
    return { url: '', title: '', readyState: '' }
  }
}

async function takeScreenshot(browser, ctx, log) {
  try {
    const attachments = ctx?.get ? ctx.get('attachments') : undefined
    if (!attachments || typeof attachments.saveImages !== 'function') {
      return { error: 'DSH attachment service is not available, so no screenshot can be attached for the model.' }
    }
    const page = await browser.getPage()
    const result = await page.send('Page.captureScreenshot', { format: 'png', fromSurface: true })
    if (!result?.data) return { error: 'Chrome did not return a screenshot.' }
    const data = new Uint8Array(Buffer.from(result.data, 'base64'))
    const refs = await attachments.saveImages([{ data, mediaType: 'image/png', name: 'media-reach-page.png' }])
    const ref = refs?.[0]
    if (!ref) return { error: 'DSH did not return an attachment reference for the screenshot.' }
    return { attachment: ref }
  } catch (error) {
    log?.debug?.('page screenshot failed:', error instanceof Error ? error.message : String(error))
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

function renderPageValue(value) {
  const action = value?.action || 'result'
  const lines = [`[media-reach page · ${action}]`]
  if (value?.action === 'snapshot') {
    lines.push(`URL: ${value.url || ''}`)
    lines.push(`Title: ${value.title || ''}`)
    const scroll = value.scroll || {}
    lines.push(`Scroll: y=${scroll.y ?? '?'} / ${scroll.height ?? '?'} (viewport height ${scroll.viewportHeight ?? '?'}, x=${scroll.x ?? 0} / ${scroll.width ?? '?'})`)
    lines.push(`Text: ${value.textLength ?? value.text?.length ?? 0} chars${value.textTruncated ? ` (truncated to ${value.text?.length ?? 0}; call snapshot with max_chars to see more)` : ''}`)
    lines.push('--- visible page text ---')
    lines.push(value.text || '(no text)')
    lines.push('--- interactive elements in the current viewport ---')
    const elements = Array.isArray(value.elements) ? value.elements : []
    if (!elements.length) lines.push('(none found)')
    for (const element of elements) {
      let kind = element.tag
      if (element.type) kind += `[${element.type}]`
      if (element.role) kind += `[role=${element.role}]`
      const label = element.text || element.placeholder || element.value || ''
      lines.push(`[${element.ref}] ${kind} ${JSON.stringify(label)}${element.rect ? ` at ${element.rect[0]},${element.rect[1]} (${element.rect[2]}x${element.rect[3]})` : ''}${element.placeholder && element.placeholder !== label ? ` placeholder=${JSON.stringify(element.placeholder)}` : ''}${element.value !== undefined && element.value !== label ? ` value=${JSON.stringify(element.value)}` : ''}${element.href ? ` -> ${element.href}` : ''}`)
    }
    if (value.elementsTruncated) lines.push('(interactive element list truncated; scroll to see different elements and call snapshot again)')
    lines.push('Refs are valid only until the next snapshot. Use action click/type with a ref from the latest snapshot; call snapshot again after every action to inspect the result.')
    lines.push('This snapshot was read via Chrome DevTools in the background; no foreground focus or OS mouse/keyboard was used.')
  } else if (value?.error) {
    lines.push(value.error)
  } else if (action === 'screenshot') {
    lines.push(`URL: ${value.url || ''}`)
    lines.push(`Title: ${value.title || ''}`)
    lines.push('Screenshot attached as an image block.')
  } else if (action === 'snapshot' || value?.snapshot) {
    lines.push(value.snapshot)
  } else {
    lines.push(`Result: ${JSON.stringify({ ...value, attachedImages: undefined })}`)
    lines.push('Call snapshot to see the current page text and fresh element refs.')
  }
  const attached = Array.isArray(value?.attachedImages) ? value.attachedImages : []
  if (attached.length) lines.push(`\nAttached: ${attached.length} page screenshot image(s). Image blocks follow this text.`)
  const blocks = [{ type: 'text', text: lines.join('\n') }]
  for (const image of attached) {
    if (image?.type === 'image' && image.attachment) blocks.push({ type: 'image', attachment: image.attachment })
  }
  return blocks
}

/**
 * Build the one generic page-control ToolDefinition.
 * @param {{ browser: any, config: any, log: any, ctx: any }} deps
 */
export function buildPageTool({ browser, config, log, ctx }) {
  const timeoutMs = Math.max(15_000, Math.min(180_000, Number(config?.xiaohongshu?.pageTimeoutMs) || 45_000))

  async function snapshot(maxChars) {
    const value = await browser.evaluate(snapshotScript(maxChars))
    return { action: 'snapshot', ...value }
  }

  async function attachScreenshots(value) {
    const attachment = await takeScreenshot(browser, ctx, log)
    if (attachment.attachment) value.attachedImages = [{ type: 'image', attachment: attachment.attachment }]
    else value.screenshotError = attachment.error || 'Screenshot unavailable.'
    return value
  }

  const tool = {
    name: 'media_reach_page',
    description: 'Read and operate the dedicated browser page that /find prepared, using background Chrome DevTools Protocol (not the OS mouse/keyboard, no foreground focus needed). This is a generic browser controller, not a fixed channel task. Actions: snapshot (current page text + numbered interactive element refs in the viewport; use max_chars and optional with_screenshot), click (ref), type (ref, text, optional submit), scroll (dy), navigate (url), back, wait (wait_ms), screenshot. Start with snapshot, then act using refs from the latest snapshot and snapshot again to check the result.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['snapshot', 'click', 'type', 'scroll', 'navigate', 'back', 'wait', 'screenshot'], description: 'Generic page action to perform.' },
        ref: { type: 'integer', description: 'Element ref from the latest snapshot. Required for click and type.' },
        text: { type: 'string', description: 'Text to put into the ref element. Required for type.' },
        submit: { type: 'boolean', description: 'For type: send Enter after setting the value (default false).' },
        dy: { type: 'integer', description: 'For scroll: pixels to scroll vertically (positive down, negative up). Default 700.' },
        url: { type: 'string', description: 'For navigate: destination URL.' },
        wait_ms: { type: 'integer', description: 'For wait: milliseconds to wait (100-5000).' },
        max_chars: { type: 'integer', description: 'For snapshot: maximum body text characters (1000-30000, default 6000).' },
        with_screenshot: { type: 'boolean', description: 'For snapshot: also attach a PNG screenshot image block. Usually unnecessary; use if text is insufficient.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    host: 'independent',
    timeoutMs,
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => renderPageValue(value),
    },
    async execute(args, exec) {
      const action = validateArgs(args)
      try {
        return await browser.exclusive(async () => {
          if (!(await browser.isRunning())) {
            throw new MediaReachError('NO_PAGE', 'No prepared browser page is running. Send /find again to prepare the channel page, then use media_reach_page.', {
              hint: 'The dedicated browser is started by /find or Settings login/check.',
            })
          }
          const page = await browser.getPage()
          browser.touch()
          let value
          if (action === 'snapshot') {
            const maxChars = clampInt(args.max_chars, 6000, 1000, 30000)
            value = await snapshot(maxChars)
            if (args.with_screenshot === true) await attachScreenshots(value)
          } else if (action === 'screenshot') {
            const info = await pageInfo(browser)
            value = { action: 'screenshot', ...info }
            await attachScreenshots(value)
          } else if (action === 'click') {
            const located = await browser.evaluate(locateElementScript(args.ref))
            if (!located?.found) throw new MediaReachError('STALE_REF', `No element with ref ${args.ref}. Call snapshot to get fresh refs.`)
            if (exec?.signal?.aborted) throw new Error('The page action was cancelled')
            const x = located.x, y = located.y
            await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
            await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 })
            await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 })
            await sleep(1800)
            const info = await pageInfo(browser)
            value = { action: 'click', clicked: true, ref: args.ref, clickedText: located.text || '', ...info }
          } else if (action === 'type') {
            const located = await browser.evaluate(locateElementScript(args.ref))
            if (!located?.found) throw new MediaReachError('STALE_REF', `No element with ref ${args.ref}. Call snapshot to get fresh refs.`)
            // A trusted CDP click gives the textarea real focus (the site's
            // controlled inputs can lose a programmatic focus after re-render).
            const x = located.x, y = located.y
            await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
            await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 })
            await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 })
            await sleep(150)
            const focused = await browser.evaluate(selectFocusedTextScript())
            if (!focused?.focused) throw new MediaReachError('TYPE_FAILED', `Could not focus element ${args.ref}; call snapshot again or use click first.`)
            // Input.insertText is a trusted CDP input path. It triggers the
            // site's own input handler and worked for the Xiaohongshu search box
            // where a programmatic value setter lost focus before Enter.
            await page.send('Input.insertText', { text: args.text })
            await sleep(150)
            if (args.submit === true) {
              // The page may be in the background. Enable focus emulation for
              // this target so key events reach it the way they do when focused,
              // and include the CR text so Enter triggers the page's submit path.
              try { await page.send('Emulation.setFocusEmulationEnabled', { enabled: true }) } catch { /* optional support */ }
              const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r' }
              await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...enter })
              await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter })
            }
            await sleep(args.submit === true ? 1800 : 500)
            const info = await pageInfo(browser)
            let valueAfter = ''
            if (args.submit !== true) {
              try { valueAfter = await browser.evaluate(activeValueExpression()) } catch { /* the page may have changed */ }
            }
            value = {
              action: 'type', typed: true, ref: args.ref, submitted: args.submit === true,
              focusedTag: focused.tag || '', value: valueAfter, ...info,
            }
          } else if (action === 'scroll') {
            const dy = clampInt(args.dy, 700, -20000, 20000)
            const before = await browser.evaluate('window.scrollY')
            await browser.evaluate(`window.scrollBy(0, ${dy})`)
            await sleep(500)
            const after = await browser.evaluate('window.scrollY')
            const info = await pageInfo(browser)
            value = { action: 'scroll', dy, before, after, ...info }
          } else if (action === 'navigate') {
            let parsed
            try { parsed = new URL(args.url) } catch { throw new MediaReachError('BAD_INPUT', 'media_reach_page.navigate requires a valid http(s) URL') }
            if (!['http:', 'https:'].includes(parsed.protocol)) throw new MediaReachError('BAD_INPUT', 'Only http(s) URLs can be opened by media_reach_page')
            await browser.navigate(parsed.href, { timeoutMs })
            await sleep(800)
            const info = await pageInfo(browser)
            value = { action: 'navigate', url: parsed.href, ...info }
          } else if (action === 'back') {
            const history = await page.send('Page.getNavigationHistory')
            if (!history || history.currentIndex <= 0) throw new MediaReachError('NO_HISTORY', 'There is no previous page to go back to.')
            const entry = history.entries[history.currentIndex - 1]
            await page.send('Page.navigateToHistoryEntry', { entryId: entry.id })
            await sleep(1200)
            const info = await pageInfo(browser)
            value = { action: 'back', ...info }
          } else if (action === 'wait') {
            const ms = clampInt(args.wait_ms, 1000, 100, 5000)
            await sleep(ms)
            const info = await pageInfo(browser)
            value = { action: 'wait', waitedMs: ms, ...info }
          } else {
            throw new MediaReachError('BAD_INPUT', `Unsupported page action: ${action}`)
          }
          browser.touch()
          return JSON.parse(JSON.stringify(value))
        })
      } catch (error) {
        if (error instanceof MediaReachError) {
          const suffix = error.hint ? ` (${error.hint})` : ''
          throw new Error(`${error.code}: ${error.message}${suffix}`)
        }
        throw error
      }
    },
  }
  return tool
}

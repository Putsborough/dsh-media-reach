/**
 * `/find` runtime.
 *
 * `/find <channel> <natural-language command>` does not dispatch to fixed
 * task-specific channel functions. The plugin prepares the channel session
 * (for Xiaohongshu: the signed-in page in the dedicated visible browser), then
 * sends the current conversation model a compact injected context containing
 * the user's wording, account state, the live page coordinates and the
 * channel's natural-language guide. The model interprets the request and uses
 * its general capabilities (computer use for the page, general web tools for
 * Web, etc.) to carry it out.
 *
 * The context message intentionally uses a non-`user` source and the `notice`
 * context form. DSH then renders it as a compact injected-context/turn-trigger
 * row instead of a huge user message in the chat; it never replaces the input.
 */
import { randomUUID } from 'node:crypto'
import { errorPayload } from '../errors.js'
import { importDshPackage } from '../dsh-packages.js'
import { parseFindInput, looksChinese } from './parse.js'
import { buildFindHandoffPrompt } from './handoff.js'

const FIND_SOURCE_KIND = 'media-reach-find'

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const key of Object.keys(value)) deepFreeze(value[key])
  }
  return value
}

/**
 * Prefer DSH's own message factory (stable ids, deep freezing). The local
 * fallback keeps the command usable in tests where the DSH package is absent.
 */
async function createUserMessageCompat(input, log) {
  try {
    const mod = await importDshPackage('@deepseek-ai/dsh-llm')
    if (typeof mod.createUserMessage === 'function') return mod.createUserMessage(input)
  } catch (error) {
    log?.debug?.('falling back to local createUserMessage:', error instanceof Error ? error.message : String(error))
  }
  return deepFreeze(structuredClone({ ...input, role: 'user', id: randomUUID() }))
}

function channelLabel(channel, lang) {
  if (channel.label && typeof channel.label === 'object') {
    return channel.label[lang] || channel.label.en || channel.id
  }
  return channel.id
}

function errorText(payload, lang) {
  if (payload.code === 'UNKNOWN_MEDIA' || payload.code === 'USAGE') return payload.message
  return (lang === 'zh' ? '操作失败：' : 'Operation failed: ') + payload.message
}

function loginErrorText(lang) {
  return lang === 'zh'
    ? '小红书尚未登录。请打开 DSH 设置 → 媒体账号 → 登录，在专用浏览器窗口中由你本人扫码登录后，再重新发送 /find。'
    : 'Xiaohongshu is not signed in. Open DSH Settings → Media accounts → Sign in, complete the sign-in yourself in the dedicated browser window, then send /find again.'
}

function blockedErrorText(lang) {
  return lang === 'zh'
    ? '小红书页面要求安全验证。请先在专用浏览器窗口中由你本人处理验证，然后重新发送 /find。'
    : 'Xiaohongshu is showing a security verification page. Complete the verification yourself in the dedicated browser window, then send /find again.'
}

function handoffSummary(label, request, lang, hasPage) {
  const snippet = request.replace(/\s+/g, ' ').trim().slice(0, 48)
  const text = hasPage
    ? (lang === 'zh'
        ? `已把 /find ${label} 请求交给当前模型，在已登录的专用页面里执行：「${snippet}」`
        : `/find ${label} handed to the current model to carry out on the signed-in page: "${snippet}"`)
    : (lang === 'zh'
        ? `已把 /find ${label} 请求交给当前模型：「${snippet}」`
        : `/find ${label} handed to the current model: "${snippet}"`)
  return text.slice(0, 120)
}

function channelResultError(error, lang) {
  const payload = errorPayload(error)
  if (payload.code === 'NEED_LOGIN') return loginErrorText(lang)
  if (payload.code === 'XHS_RISK_BLOCKED') return blockedErrorText(lang)
  return errorText(payload, lang)
}

/**
 * Create the global `/find` CommandDefinition.
 * @param {{ ctx: any, channels: Array<any>, config: any, log: any }} deps
 */
export function createFindCommand({ ctx, channels, config, log }) {
  return {
    definitionId: 'dsh-media-reach:find',
    name: 'find',
    description: 'Hand a natural-language command for a media channel to the current model, which interprets and carries it out using the prepared page or general tools',
    input: { hint: '<渠道名> <自然语言命令>', attachments: true },
    async handler(invocation) {
      const raw = String(invocation.rawInput || '')
      const lang = looksChinese(raw) ? 'zh' : 'en'
      const parsed = parseFindInput(raw, channels)
      if (!parsed.ok) return { kind: 'error', text: parsed.message }
      const channel = parsed.channel
      const label = channelLabel(channel, lang)

      // Account channels prepare a live, signed-in page for the model to operate
      // (computer use). Channels without a page simply use their guide.
      let prepared = null
      if (typeof channel.prepareForFind === 'function') {
        try {
          prepared = await channel.prepareForFind({ signal: invocation.signal })
        } catch (error) {
          log.warn('find preparation failed:', error instanceof Error ? error.message : String(error))
          return { kind: 'error', text: channelResultError(error, lang) }
        }
      }

      let account = prepared?.account || null
      if (!account) {
        try {
          account = typeof channel.describe === 'function' ? await channel.describe() : null
        } catch (error) {
          log.debug('could not read channel account view for handoff:', error instanceof Error ? error.message : String(error))
        }
      }

      const page = prepared?.page || null
      try {
        const prompt = buildFindHandoffPrompt({
          channel,
          request: parsed.intent,
          account,
          page,
          timezone: config.timezone,
          lang,
        })
        const content = [
          ...(Array.isArray(invocation.attachments) ? invocation.attachments : []),
          { type: 'text', text: prompt },
        ]
        if (!invocation.agent || typeof invocation.agent.followup !== 'function') {
          return {
            kind: 'error',
            text: lang === 'zh' ? '当前会话无法接收模型消息（没有 Agent）。' : 'This session cannot receive a model message (no Agent).',
          }
        }
        // Non-user source + notice form: DSH shows a compact context row and
        // uses this as model context when the followup wakes the agent. It must
        // not look like the user typed the whole prompt.
        const summary = handoffSummary(label, parsed.intent, lang, Boolean(page))
        const message = await createUserMessageCompat({
          content,
          source: { kind: FIND_SOURCE_KIND, form: 'notice', summary, channel: channel.id },
        }, log)
        invocation.agent.followup(message)
        return {
          kind: 'success',
          text: lang === 'zh'
            ? (page
                ? `已把 /find ${label} 请求交给当前模型。它会在已登录的专用浏览器页面里搜索、阅读正文和评论后回答；请查看随后的回复。`
                : `已把 /find ${label} 请求交给当前模型；请查看随后的回复。`)
            : (page
                ? `/find ${label} handed to the current model. It will search and read the signed-in page in the dedicated browser, including note text and comments, then answer; see the reply below.`
                : `/find ${label} handed to the current model; see the reply below.`),
        }
      } catch (error) {
        log.warn('find handoff failed:', error instanceof Error ? error.message : String(error))
        return { kind: 'error', text: errorText(errorPayload(error), lang) }
      }
    },
  }
}

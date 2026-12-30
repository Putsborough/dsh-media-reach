/**
 * Parse `/find <channel> <natural-language command>`.
 *
 * The plugin only resolves the channel alias. The remainder stays untouched:
 * it is natural language for the conversation model to interpret into calls
 * to that channel's functions.
 */

/**
 * @param {string} rawInput
 * @param {Array<{id:string, aliases:string[]}>} channels
 * @returns {{ ok: true, channel: object, intent: string } | { ok: false, code: string, message: string }}
 */
export function parseFindInput(rawInput, channels) {
  const text = String(rawInput ?? '').trim()
  const available = channels.map(channel => channel.id).join(' | ')
  if (!text) {
    return {
      ok: false,
      code: 'USAGE',
      message: `用法 / Usage：/find <渠道名> <自然语言命令>（/${available}）`,
    }
  }
  const pairs = []
  for (const channel of channels) {
    for (const alias of channel.aliases || []) pairs.push({ alias, channel })
  }
  pairs.sort((a, b) => b.alias.length - a.alias.length)
  for (const { alias, channel } of pairs) {
    if (!text.toLowerCase().startsWith(alias.toLowerCase())) continue
    const rest = text.slice(alias.length)
    // Latin aliases must end at a word boundary ("web" must not eat "website").
    if (/^[a-z0-9]+$/i.test(alias) && rest && /^[a-z0-9]/i.test(rest)) continue
    const intent = rest.replace(/^[\s:：,，、;；\-–—]+/, '').trim()
    if (!intent) {
      return {
        ok: false,
        code: 'USAGE',
        message: `缺少自然语言命令 / Missing natural-language command after ${alias}.\n/find ${alias} <自然语言命令>`,
      }
    }
    return { ok: true, channel, intent }
  }
  return {
    ok: false,
    code: 'UNKNOWN_MEDIA',
    message: `未识别渠道名 / Unknown channel. 用法：/find <渠道名> <自然语言命令>（/${available}）`,
  }
}

/** Return true when text looks predominantly Chinese (used for command UI text). */
export function looksChinese(text) {
  return /[\u3400-\u9fff]/.test(String(text || ''))
}

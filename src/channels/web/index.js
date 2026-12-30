/**
 * Web channel — the login-free source.
 *
 * `/find web <natural-language command>` does not call a fixed Web function in
 * this plugin. The current conversation model uses the general web tools
 * available to it (for example DSH's built-in web search and page reader, or
 * connected search/reader tools) to search, read and answer. The plugin only
 * reports whether DSH's web service is configured and provides the channel
 * guide for `/find`.
 */
export const WEB_FIND_GUIDE_UPDATED_AT = '2026-12-30'

export function createWebChannel({ getWeb, config, log }) {
  function describe() {
    const web = getWeb()
    return {
      id: 'web',
      kind: 'builtin',
      status: web ? 'ready' : 'unavailable',
      loggedIn: null,
      userId: '',
      nickname: '',
      checkedAt: null,
      error: web ? null : { code: 'WEB_UNAVAILABLE', message: 'DSH web service is not available in this composition' },
      loginSupported: false,
      logoutSupported: false,
    }
  }

  const findGuide = {
    updatedAt: WEB_FIND_GUIDE_UPDATED_AT,
    text: `There is no signed-in page or account for the Web channel. Use whatever general web research tools this conversation already has — for example DSH's built-in web_search and web_fetch, or connected search/reader tools — to search several queries, open promising sources and compare them. Read the pages before relying on snippets; cite the URLs you actually used, include dates where relevant, and say when results are limited or could not be verified. If no web tool is available, tell the user plainly rather than pretending you searched.`,
  }

  return {
    id: 'web',
    kind: 'builtin',
    label: { en: 'Web', zh: '网页' },
    aliases: ['web', '网页', '網頁', '互联网', '互聯網', 'internet'],
    findGuide,
    describe,
    live: async () => describe(),
    refresh: async () => describe(),
    // A built-in source has no login/logout operations.
    login: undefined,
    logout: undefined,
  }
}

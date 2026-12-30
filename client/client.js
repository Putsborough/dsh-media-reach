window.__ModuleLoader__.load({
  id: 'dsh-media-reach',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState, useSyncExternalStore } = React

    const NS = 'media-reach'
    const API = '/api/dsh-media-reach'

    // Text is registered through the host's locale service; this is the same
    // dictionary the settings navigation label reads. `zh` is an alias kept
    // for hosts whose active locale is `zh` instead of `zh-CN`.
    const EN = {
      'nav.label': 'Media accounts',
      'page.title': 'Media accounts',
      'page.subtitle': 'Sign in on this computer, then use /find to hand a channel task to the current conversation model.',
      'page.usageHint': 'Use in a conversation: /find <channel> <natural-language request> — for example /find xiaohongshu 帮我查查最近尼康Z8的价格. Channels: xiaohongshu / bilibili / weibo / web.',
      'page.loading': 'Loading accounts…',
      'page.loadFailed': 'Could not load accounts.',
      'page.noAccounts': 'No media accounts are registered.',
      'page.retry': 'Retry',
      'account.xiaohongshu.name': 'Xiaohongshu',
      'account.xiaohongshu.description': 'A signed-in Xiaohongshu page that /find hands to the current model. The model operates it through the generic background page tool.',
      'account.bilibili.name': 'Bilibili',
      'account.bilibili.description': 'A signed-in Bilibili page that /find hands to the current model. The model operates it through the generic background page tool.',
      'account.weibo.name': 'Weibo',
      'account.weibo.description': 'A signed-in Weibo page that /find hands to the current model. The model operates it through the generic background page tool.',
      'account.web.name': 'Web',
      'account.web.description': 'No account required. /find gives the model the Web guide; it uses the conversation’s general web tools.',
      'status.loggedIn': 'Signed in',
      'status.loggedOut': 'Not signed in',
      'status.blocked': 'Verification required',
      'status.error': 'Status check failed',
      'status.ready': 'Available',
      'status.unavailable': 'Unavailable',
      'button.login': 'Sign in',
      'button.logout': 'Sign out',
      'button.check': 'Check status',
      'button.checking': 'Checking…',
      'button.opening': 'Opening browser…',
      'button.pleaseWait': 'Please wait…',
      'button.waiting': 'Waiting for sign-in…',
      'button.cancelLogin': 'Cancel sign-in',
      'badge.builtin': 'Built in',
      'badge.nickname': 'Account',
      'meta.lastChecked': 'Last checked: ',
      'notice.loginOpening': 'Opening the dedicated browser…',
      'notice.loginPending': 'Finish signing in yourself in the browser window that just opened. This page will update automatically.',
      'notice.loginSuccess': 'Signed in. You can now try /find xiaohongshu … in a conversation.',
      'notice.loginTimedOut': 'Sign-in was not completed in time. Click Sign in to reopen the browser, or Check status if you already finished.',
      'notice.browserClosed': 'The dedicated browser was closed before sign-in finished. Click Sign in to reopen it.',
      'notice.cancellingLogin': 'Cancelling sign-in and closing the browser…',
      'notice.loginCancelled': 'Sign-in cancelled. The dedicated browser was closed.',
      'notice.logoutSuccess': 'Signed out. The dedicated browser was closed.',
      'notice.statusUpdated': 'Account status checked.',
      'notice.blocked': 'Xiaohongshu showed a security-verification page. Complete it yourself in the dedicated browser, then click Check status.',
      'notice.logoutBusy': 'Signing out…',
      'notice.refreshing': 'Checking the account in the dedicated browser…',
      'notice.webSuccess': 'Web research uses the conversation’s general web tools.',
      'footnote.storage': 'Login cookies stay in a dedicated browser profile on this computer and are never uploaded.',
      'footnote.readonly': 'Read only: this plugin never posts, comments, likes, follows or messages anyone.',
      'footnote.privacy': 'The /find handoff context, page text and optional screenshots are sent to the model selected for this conversation.',
      'help.webUnavailable': 'For Web /find, the conversation needs a general web search/reader tool (for example DSH’s web tools).',
      'error.generic': 'Operation failed.',
      'error.needLogin': 'Xiaohongshu is not signed in. Use “Sign in” first.',
      'error.xhsRiskBlocked': 'Xiaohongshu returned a security-verification page instead of the login screen. Try again later or from another network; after resolving it in the browser, click Check status.',
      'error.browserNotFound': 'No Chrome or Edge was found. Install one, or set browserPath in the plugin configuration.',
      'error.portInUse': 'The dedicated browser debugging port is already in use. Close the other program or change browserPort.',
      'error.browserStartFailed': 'The dedicated browser failed to start.',
      'error.logoutIncomplete': 'Some Xiaohongshu cookies could not be cleared. Close the dedicated browser and try again.',
      'error.webUnavailable': 'DSH web service is not available. The model can use another general web tool if the conversation has one.',
      'error.webSearchFailed': 'Web search failed.',
      'error.notSupported': 'This account has no interactive sign-in.',
      'error.accountNotFound': 'This media account is not registered.',
      'error.statusCheckFailed': 'Could not check the account status.',
    }
    const ZH = {
      'nav.label': '媒体账号',
      'page.title': '媒体账号管理',
      'page.subtitle': '在本机登录媒体账号，然后在对话中用 /find 把渠道任务交给当前模型。',
      'page.usageHint': '在对话里使用：/find <渠道名> <自然语言请求>——例如 /find 小红书 帮我查查最近尼康Z8的价格。渠道：小红书 / 哔哩哔哩 / 微博 / web',
      'page.loading': '正在加载账号…',
      'page.loadFailed': '媒体账号加载失败。',
      'page.noAccounts': '当前没有注册的媒体账号。',
      'page.retry': '重试',
      'account.xiaohongshu.name': '小红书',
      'account.xiaohongshu.description': '由 /find 交给当前模型操作的已登录小红书页面。模型通过通用后台页面工具操作。',
      'account.bilibili.name': '哔哩哔哩',
      'account.bilibili.description': '由 /find 交给当前模型操作的已登录哔哩哔哩页面。模型通过通用后台页面工具操作。',
      'account.weibo.name': '微博',
      'account.weibo.description': '由 /find 交给当前模型操作的已登录微博页面。模型通过通用后台页面工具操作。',
      'account.web.name': '网页',
      'account.web.description': '无需账号。/find 把 Web 指南交给模型，模型使用当前对话的通用网页工具。',
      'status.loggedIn': '已登录',
      'status.loggedOut': '未登录',
      'status.blocked': '需要安全验证',
      'status.error': '状态检查失败',
      'status.ready': '可用',
      'status.unavailable': '不可用',
      'button.login': '登录',
      'button.logout': '退出登录',
      'button.check': '检查状态',
      'button.checking': '检查中…',
      'button.opening': '正在打开浏览器…',
      'button.pleaseWait': '请稍候…',
      'button.waiting': '等待你完成登录…',
      'button.cancelLogin': '取消登录',
      'badge.builtin': '内置',
      'badge.nickname': '账号',
      'meta.lastChecked': '上次检查：',
      'notice.loginOpening': '正在打开专用浏览器…',
      'notice.loginPending': '请在你本人看到的浏览器窗口中完成扫码或验证码登录。本页会自动更新。',
      'notice.loginSuccess': '登录成功。现在可以在对话里试试 /find 小红书 …。',
      'notice.loginTimedOut': '登录未在预期时间内完成。可以点击“登录”重新打开浏览器；如果你已经完成登录，请点击“检查状态”。',
      'notice.browserClosed': '专用浏览器在登录完成前被关闭。点击“登录”可重新打开。',
      'notice.cancellingLogin': '正在取消登录并关闭浏览器…',
      'notice.loginCancelled': '已取消登录，专用浏览器已关闭。',
      'notice.logoutSuccess': '已退出登录，专用浏览器已关闭。',
      'notice.statusUpdated': '账号状态已检查。',
      'notice.blocked': '小红书返回了安全验证页。请在专用浏览器里由你本人完成验证，然后点击“检查状态”。',
      'notice.logoutBusy': '正在退出登录…',
      'notice.refreshing': '正在专用浏览器中检查账号状态…',
      'notice.webSuccess': '网页研究使用当前对话的通用网页工具。',
      'footnote.storage': '登录 Cookie 只保存在本机专用浏览器配置中，不会上传。',
      'footnote.readonly': '只读：本插件不会发帖、评论、点赞、关注或私信任何人。',
      'footnote.privacy': '/find 交接上下文、页面文本和可选截图会发送给当前对话所选模型。',
      'help.webUnavailable': 'Web 的 /find 需要当前对话有通用网页搜索/读取工具（例如 DSH 的网页工具）。',
      'error.generic': '操作失败。',
      'error.needLogin': '小红书尚未登录，请先点击“登录”。',
      'error.xhsRiskBlocked': '小红书返回了安全验证页，没有出现登录界面。可以稍后或换网络后重试；在浏览器里处理完成后点击“检查状态”。',
      'error.browserNotFound': '未找到 Chrome 或 Edge。请安装浏览器，或在插件配置里设置 browserPath。',
      'error.portInUse': '专用浏览器调试端口已被占用。请关闭占用端口的程序，或修改 browserPort。',
      'error.browserStartFailed': '专用浏览器启动失败。',
      'error.logoutIncomplete': '有部分小红书 Cookie 未能清除。请关闭专用浏览器后重试。',
      'error.webUnavailable': 'DSH 网页服务不可用；如果当前对话有其它通用网页工具，模型可以使用它们。',
      'error.webSearchFailed': '网页搜索失败。',
      'error.notSupported': '该账号不支持交互式登录。',
      'error.accountNotFound': '没有找到这个媒体账号。',
      'error.statusCheckFailed': '无法检查账号状态。',
    }
    const ERROR_KEYS = {
      NEED_LOGIN: 'error.needLogin',
      XHS_RISK_BLOCKED: 'error.xhsRiskBlocked',
      BROWSER_NOT_FOUND: 'error.browserNotFound',
      PORT_IN_USE: 'error.portInUse',
      BROWSER_START_FAILED: 'error.browserStartFailed',
      LOGOUT_INCOMPLETE: 'error.logoutIncomplete',
      WEB_UNAVAILABLE: 'error.webUnavailable',
      WEB_SEARCH_FAILED: 'error.webSearchFailed',
      NOT_SUPPORTED: 'error.notSupported',
      ACCOUNT_NOT_FOUND: 'error.accountNotFound',
      STATUS_CHECK_FAILED: 'error.statusCheckFailed',
    }

    // Theme-token-only styling. No host UI package import and no literal colours.
    const CSS = `
.dsh-mr-page { display:flex; flex-direction:column; gap:16px; padding:4px 2px 28px; color:var(--dsw-alias-label-primary); font-size:13px; line-height:1.55; max-width:760px; }
.dsh-mr-head { display:flex; flex-direction:column; gap:4px; }
.dsh-mr-title { margin:0; font-size:16px; line-height:1.4; font-weight:600; letter-spacing:-.01em; }
.dsh-mr-sub { margin:0; color:var(--dsw-alias-label-secondary); font-size:12.5px; }
.dsh-mr-usage { margin:2px 0 0; color:var(--dsw-alias-label-secondary); font-size:11.5px; line-height:1.5; overflow-wrap:anywhere; }
.dsh-mr-list { display:flex; flex-direction:column; gap:10px; }
.dsh-mr-card { display:flex; align-items:center; gap:14px; padding:14px 16px; border:1px solid var(--dsw-alias-border-l1); border-radius:12px; background:var(--dsw-alias-bg-layer-1); }
.dsh-mr-glyph { flex:0 0 auto; width:40px; height:40px; border-radius:10px; display:grid; place-items:center; color:var(--dsw-alias-brand-primary); background:var(--dsw-alias-bg-layer-2); }
.dsh-mr-body { flex:1 1 auto; min-width:0; display:flex; flex-direction:column; gap:3px; }
.dsh-mr-name-row { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
.dsh-mr-name { margin:0; font-size:13.5px; line-height:1.4; font-weight:600; }
.dsh-mr-desc { margin:0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:1.5; }
.dsh-mr-meta { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin-top:2px; color:var(--dsw-alias-label-secondary); font-size:11.5px; line-height:1.4; word-break:break-word; }
.dsh-mr-badge { display:inline-flex; align-items:center; gap:5px; border:1px solid currentColor; border-radius:999px; padding:0 7px; font-size:11px; line-height:1.65; font-weight:500; white-space:nowrap; }
.dsh-mr-badge::before { content:''; width:5px; height:5px; border-radius:50%; background:currentColor; }
.dsh-mr-badge.is-success { color:var(--dsw-alias-state-success-primary); }
.dsh-mr-badge.is-warn { color:var(--dsw-alias-state-warn-primary); }
.dsh-mr-badge.is-error { color:var(--dsw-alias-state-error-primary); }
.dsh-mr-badge.is-ready { color:var(--dsw-alias-brand-primary); }
.dsh-mr-badge.is-muted { color:var(--dsw-alias-label-secondary); }
.dsh-mr-actions { flex:0 0 auto; display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:8px; max-width:260px; }
.dsh-mr-btn { display:inline-flex; align-items:center; justify-content:center; min-height:30px; padding:4px 11px; border:1px solid var(--dsw-alias-border-l2); border-radius:8px; background:transparent; color:var(--dsw-alias-label-primary); font:inherit; font-size:12px; line-height:1.4; cursor:pointer; white-space:nowrap; }
.dsh-mr-btn:hover:not(:disabled) { background:var(--dsw-alias-bg-layer-2); }
.dsh-mr-btn:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
.dsh-mr-btn:disabled { opacity:.55; cursor:default; }
.dsh-mr-btn--primary { background:var(--dsw-alias-brand-primary); border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-bg-base); font-weight:500; }
.dsh-mr-btn--primary:hover:not(:disabled) { background:var(--dsw-alias-brand-primary); }
.dsh-mr-notice { display:flex; gap:8px; padding:9px 12px; border:1px solid var(--dsw-alias-border-l1); border-radius:9px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-secondary); font-size:12px; line-height:1.55; }
.dsh-mr-notice.is-info, .dsh-mr-notice.is-success { border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-label-primary); }
.dsh-mr-notice.is-error { border-color:var(--dsw-alias-state-error-primary); color:var(--dsw-alias-state-error-primary); }
.dsh-mr-empty { padding:20px 16px; border:1px dashed var(--dsw-alias-border-l2); border-radius:12px; color:var(--dsw-alias-label-secondary); text-align:center; }
.dsh-mr-foot { display:flex; flex-direction:column; gap:4px; margin-top:2px; color:var(--dsw-alias-label-secondary); font-size:11.5px; line-height:1.55; }
.dsh-mr-foot p { margin:0; }
.dsh-mr-inline-error { display:flex; align-items:center; flex-wrap:wrap; gap:8px; color:var(--dsw-alias-state-error-primary); font-size:12px; }
@media (max-width:560px) {
  .dsh-mr-card { align-items:flex-start; flex-wrap:wrap; }
  .dsh-mr-actions { flex:1 1 100%; justify-content:flex-start; max-width:none; padding-left:54px; }
}
`

    /** Small, dependency-free fetch helper. Errors keep the server's code. */
    async function api(path, options = {}) {
      const hasBody = options.body !== undefined
      const response = await fetch(API + path, {
        method: options.method || 'GET',
        headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
        body: hasBody ? JSON.stringify(options.body) : undefined,
        signal: AbortSignal.timeout(options.timeoutMs || 20000),
        cache: 'no-store',
      })
      let payload = null
      try { payload = await response.json() } catch { /* handled below */ }
      if (!response.ok || payload?.ok === false) {
        const err = new Error(payload?.error?.message || `HTTP ${response.status}`)
        err.code = payload?.error?.code || 'HTTP_ERROR'
        throw err
      }
      return payload
    }

    function errorText(error, t) {
      const code = error?.code || ''
      const key = ERROR_KEYS[code]
      if (key) {
        if (code === 'WEB_SEARCH_FAILED' && error?.message) return t(key) + ' ' + error.message
        return t(key)
      }
      return t('error.generic') + (error?.message ? ' ' + error.message : '')
    }

    function XhsGlyph() {
      return h('svg', { viewBox: '0 0 24 24', width: 22, height: 22, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M6 4.5h9.5A2.5 2.5 0 0 1 18 7v7.2a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 2.8v-2.8A2.5 2.5 0 0 1 3.5 14V7A2.5 2.5 0 0 1 6 4.5Z' }),
        h('path', { d: 'M7.5 8.5h7M7.5 11.5h4.5' }))
    }

    function WebGlyph() {
      return h('svg', { viewBox: '0 0 24 24', width: 22, height: 22, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('circle', { cx: 12, cy: 12, r: 8.3 }),
        h('path', { d: 'M3.8 12h16.4M12 3.7c2.4 2.3 3.6 5.1 3.6 8.3s-1.2 6-3.6 8.3c-2.4-2.3-3.6-5.1-3.6-8.3S9.6 6 12 3.7Z' }))
    }

    function BilibiliGlyph() {
      return h('svg', { viewBox: '0 0 24 24', width: 22, height: 22, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('rect', { x: 4, y: 7.5, width: 16, height: 10.5, rx: 2.2 }),
        h('path', { d: 'M7.5 4.5 10 7.5M16.5 4.5 14 7.5M9 14.5h6M8 18v1.6M16 18v1.6' }))
    }

    function WeiboGlyph() {
      return h('svg', { viewBox: '0 0 24 24', width: 22, height: 22, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M4 11.4c0-3.3 3.6-5.9 8-5.9s8 2.6 8 5.9c0 2.8-2.5 5-6.2 5.7L12 20l-1.8-2.4C6.4 17 4 14.9 4 11.4Z' }),
        h('circle', { cx: 11.5, cy: 11.4, r: 2.1 }),
        h('path', { d: 'M16.3 5.1c2.1.4 3.8 1.7 4.6 3.5M16.6 7.7c1 .2 1.8.8 2.2 1.7' }))
    }

    function AccountGlyph(account) {
      if (account.id === 'xiaohongshu') return h(XhsGlyph)
      if (account.id === 'bilibili') return h(BilibiliGlyph)
      if (account.id === 'weibo') return h(WeiboGlyph)
      return h(WebGlyph)
    }

    function describeStatus(account, t) {
      if (account.kind === 'builtin') {
        return account.status === 'ready'
          ? { tone: 'is-ready', label: t('status.ready') }
          : { tone: 'is-muted', label: t('status.unavailable') }
      }
      if (account.status === 'logged_in') return { tone: 'is-success', label: t('status.loggedIn') }
      if (account.status === 'blocked') return { tone: 'is-warn', label: t('status.blocked') }
      if (account.status === 'error') return { tone: 'is-error', label: t('status.error') }
      return { tone: 'is-muted', label: t('status.loggedOut') }
    }

    function accountName(account, t) {
      const key = `account.${account.id}.name`
      const value = t(key)
      return value === key ? account.id : value
    }

    function accountDescription(account, t) {
      const key = `account.${account.id}.description`
      const value = t(key)
      return value === key ? '' : value
    }

    function mergeAccount(accounts, next) {
      if (!next) return accounts
      let found = false
      const out = accounts.map(account => {
        if (account.id !== next.id) return account
        found = true
        return { ...account, ...next }
      })
      if (!found) out.push(next)
      return out
    }

    /**
     * Build the settings page as a closure over the locale helpers. The module
     * loader calls this factory once; React elements are created below with
     * `h` so no JSX build step is required.
     */
    function makePage(ctx, t) {
      return function MediaAccountsPage() {
        // Re-render when the user switches language while this page is open.
        useSyncExternalStore(
          useCallback(callback => ctx.locale.subscribe(callback), [ctx]),
          useCallback(() => ctx.locale.getSnapshot(), [ctx]),
        )
        const [state, setState] = useState({ loading: true, accounts: [], browserRunning: false, error: null })
        const [busy, setBusy] = useState(null) // { id, action }
        const [loginPending, setLoginPending] = useState(null)
        const [notice, setNotice] = useState(null)
        const mounted = useRef(true)

        useEffect(() => {
          mounted.current = true
          return () => { mounted.current = false }
        }, [])

        const refresh = useCallback(async (live = false) => {
          try {
            const data = await api(`/accounts${live ? '?live=1' : ''}`)
            if (!mounted.current) return data
            setState({ loading: false, accounts: data.accounts || [], browserRunning: Boolean(data.browser?.running), error: null })
            return data
          } catch (error) {
            if (mounted.current) {
              setState(prev => ({ ...prev, loading: false, error: error?.message || String(error) }))
            }
            throw error
          }
        }, [])

        useEffect(() => {
          refresh(false).catch(() => {})
        }, [refresh])

        // While a login window is open, ask the host for a live page-state
        // check until the account is logged in or reports a block.
        useEffect(() => {
          if (!loginPending) return undefined
          let cancelled = false
          let timer = null
          const startedAt = Date.now()
          const LOGIN_TIMEOUT_MS = 5 * 60 * 1000
          const settleError = text => {
            if (cancelled) return
            setLoginPending(null)
            setBusy(null)
            setNotice({ kind: 'error', text })
          }
          const poll = async () => {
            if (Date.now() - startedAt > LOGIN_TIMEOUT_MS) {
              settleError(t('notice.loginTimedOut'))
              return
            }
            try {
              const data = await api('/accounts?live=1')
              if (cancelled || !mounted.current) return
              setState({ loading: false, accounts: data.accounts || [], browserRunning: Boolean(data.browser?.running), error: null })
              const account = (data.accounts || []).find(item => item.id === loginPending)
              if (account?.loggedIn) {
                setLoginPending(null)
                setBusy(null)
                setNotice({ kind: 'success', text: t('notice.loginSuccess') })
                return
              }
              if (account?.status === 'blocked') {
                settleError(t('notice.blocked'))
                return
              }
              if (account?.status === 'error') {
                settleError(errorText(account.error, t))
                return
              }
              if (!data.browser?.running) {
                // Closing or crashing the dedicated browser used to leave a
                // permanently disabled "Waiting for sign-in…" button.
                settleError(t('notice.browserClosed'))
                return
              }
            } catch {
              // A transient poll failure should not end the user's login attempt.
            }
            if (!cancelled) timer = window.setTimeout(poll, 1600)
          }
          timer = window.setTimeout(poll, 1200)
          return () => {
            cancelled = true
            if (timer !== null) window.clearTimeout(timer)
          }
        }, [loginPending])

        const cancelLogin = useCallback(async account => {
          // Stop polling first, then clear any partial site session and close
          // the dedicated browser through the same logout endpoint.
          setLoginPending(null)
          setBusy({ id: account.id, action: 'cancel' })
          setNotice({ kind: 'info', text: t('notice.cancellingLogin') })
          try {
            const data = await api(`/accounts/${account.id}/logout`, { method: 'POST', body: {}, timeoutMs: 60000 })
            if (!mounted.current) return
            setState(prev => ({ ...prev, accounts: mergeAccount(prev.accounts, data.account), loading: false, error: null }))
            setNotice({ kind: 'success', text: t('notice.loginCancelled') })
          } catch (error) {
            if (!mounted.current) return
            setNotice({ kind: 'error', text: errorText(error, t) })
            try { await refresh(false) } catch { /* keep the message above */ }
          } finally {
            if (mounted.current) setBusy(null)
          }
        }, [refresh])

        const startLogin = useCallback(async account => {
          setBusy({ id: account.id, action: 'login' })
          setNotice({ kind: 'info', text: t('notice.loginOpening') })
          try {
            const data = await api(`/accounts/${account.id}/login`, { method: 'POST', body: {}, timeoutMs: 60000 })
            if (!mounted.current) return
            setState(prev => ({ ...prev, accounts: mergeAccount(prev.accounts, data.account), loading: false, error: null }))
            if (data.account?.loggedIn) {
              setBusy(null)
              setNotice({ kind: 'success', text: t('notice.loginSuccess') })
            } else {
              setLoginPending(account.id)
              setNotice({ kind: 'info', text: t('notice.loginPending') })
            }
          } catch (error) {
            if (!mounted.current) return
            setBusy(null)
            setNotice({ kind: 'error', text: errorText(error, t) })
            try { await refresh(false) } catch { /* keep the message above */ }
          }
        }, [refresh])

        const logout = useCallback(async account => {
          setBusy({ id: account.id, action: 'logout' })
          setNotice({ kind: 'info', text: t('notice.logoutBusy') })
          try {
            const data = await api(`/accounts/${account.id}/logout`, { method: 'POST', body: {}, timeoutMs: 60000 })
            if (!mounted.current) return
            setState(prev => ({ ...prev, accounts: mergeAccount(prev.accounts, data.account), loading: false, error: null }))
            setLoginPending(null)
            setNotice({ kind: 'success', text: t('notice.logoutSuccess') })
          } catch (error) {
            if (!mounted.current) return
            setNotice({ kind: 'error', text: errorText(error, t) })
            try { await refresh(false) } catch { /* keep the message above */ }
          } finally {
            if (mounted.current) setBusy(null)
          }
        }, [refresh])

        const check = useCallback(async account => {
          setBusy({ id: account.id, action: 'refresh' })
          setNotice({ kind: 'info', text: t('notice.refreshing') })
          try {
            const data = await api(`/accounts/${account.id}/refresh`, { method: 'POST', body: {}, timeoutMs: 60000 })
            if (!mounted.current) return
            setState(prev => ({ ...prev, accounts: mergeAccount(prev.accounts, data.account), loading: false, error: null }))
            if (data.account?.status === 'blocked') {
              setNotice({ kind: 'error', text: t('notice.blocked') })
            } else if (data.account?.status === 'error') {
              setNotice({ kind: 'error', text: errorText(data.account.error, t) })
            } else {
              setNotice({ kind: 'success', text: t('notice.statusUpdated') })
            }
          } catch (error) {
            if (!mounted.current) return
            setNotice({ kind: 'error', text: errorText(error, t) })
            try { await refresh(false) } catch { /* keep the message above */ }
          } finally {
            if (mounted.current) setBusy(null)
          }
        }, [refresh])

        const renderAccount = account => {
          const status = describeStatus(account, t)
          const isBusy = busy?.id === account.id
          const pending = loginPending === account.id
          const name = accountName(account, t)
          const description = accountDescription(account, t)
          const isBuiltin = account.kind === 'builtin'
          const actions = []

          if (isBuiltin) {
            actions.push(h('span', { key: 'builtin', className: 'dsh-mr-meta', style: { marginTop: 0 } }, t('badge.builtin')))
          } else if (pending) {
            actions.push(h('button', { key: 'cancel', type: 'button', className: 'dsh-mr-btn', onClick: () => cancelLogin(account) }, t('button.cancelLogin')))
          } else if (isBusy) {
            const label = busy.action === 'login'
              ? t('button.opening')
              : (busy.action === 'logout' || busy.action === 'cancel') ? t('button.pleaseWait') : t('button.checking')
            actions.push(h('button', { key: 'busy', type: 'button', className: 'dsh-mr-btn', disabled: true }, label))
          } else if (account.loggedIn) {
            actions.push(h('button', { key: 'check', type: 'button', className: 'dsh-mr-btn', onClick: () => check(account) }, t('button.check')))
            actions.push(h('button', { key: 'logout', type: 'button', className: 'dsh-mr-btn', onClick: () => logout(account) }, t('button.logout')))
          } else {
            actions.push(h('button', { key: 'check', type: 'button', className: 'dsh-mr-btn', onClick: () => check(account) }, t('button.check')))
            actions.push(h('button', { key: 'login', type: 'button', className: 'dsh-mr-btn dsh-mr-btn--primary', onClick: () => startLogin(account) }, t('button.login')))
          }

          const metaBits = []
          if (account.nickname) metaBits.push(h('span', { key: 'nick' }, t('badge.nickname') + ' ' + account.nickname))
          if (account.checkedAt) metaBits.push(h('span', { key: 'checked' }, t('meta.lastChecked') + new Date(account.checkedAt).toLocaleString()))
          if (account.error?.message && account.status === 'error') metaBits.push(h('span', { key: 'err' }, account.error.message))
          if (account.id === 'web' && account.status === 'unavailable') metaBits.push(h('span', { key: 'web-help' }, t('help.webUnavailable')))

          return h('article', { key: account.id, className: 'dsh-mr-card', role: 'listitem' },
            h('div', { className: 'dsh-mr-glyph' }, h(AccountGlyph, { account })),
            h('div', { className: 'dsh-mr-body' },
              h('div', { className: 'dsh-mr-name-row' },
                h('h3', { className: 'dsh-mr-name' }, name),
                h('span', { className: `dsh-mr-badge ${status.tone}` }, status.label)),
              description ? h('p', { className: 'dsh-mr-desc' }, description) : null,
              metaBits.length ? h('div', { className: 'dsh-mr-meta' }, metaBits) : null),
            actions.length ? h('div', { className: 'dsh-mr-actions' }, actions) : null)
        }

        return h('section', { className: 'dsh-mr-page', 'aria-label': t('nav.label') },
          h('style', null, CSS),
          h('header', { className: 'dsh-mr-head' },
            h('h2', { className: 'dsh-mr-title' }, t('page.title')),
            h('p', { className: 'dsh-mr-sub' }, t('page.subtitle')),
            h('p', { className: 'dsh-mr-usage' }, t('page.usageHint'))),
          notice ? h('div', {
            className: `dsh-mr-notice is-${notice.kind}`,
            role: notice.kind === 'error' ? 'alert' : 'status',
            'aria-live': notice.kind === 'error' ? 'assertive' : 'polite',
          }, notice.text) : null,
          state.error ? h('div', { className: 'dsh-mr-inline-error', role: 'alert' },
            t('page.loadFailed') + ' ' + state.error,
            h('button', { type: 'button', className: 'dsh-mr-btn', onClick: () => { setState(prev => ({ ...prev, loading: true, error: null })); refresh(false).catch(() => {}) } }, t('page.retry'))) : null,
          state.loading
            ? h('div', { className: 'dsh-mr-empty' }, t('page.loading'))
            : state.accounts.length
              ? h('div', { className: 'dsh-mr-list', role: 'list' }, state.accounts.map(renderAccount))
              : state.error
                ? null
                : h('div', { className: 'dsh-mr-empty' }, t('page.noAccounts')),
          h('footer', { className: 'dsh-mr-foot' },
            h('p', null, t('footnote.storage')),
            h('p', null, t('footnote.readonly')),
            h('p', null, t('footnote.privacy'))))
      }
    }

    /** Client plugin module. */
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const dicts = { en: EN, zh: ZH, 'zh-CN': ZH, 'zh-Hans': ZH }
        const disposers = []
        for (const [locale, dict] of Object.entries(dicts)) {
          disposers.push(ctx.locale.register(NS, locale, dict))
        }
        const t = ctx.locale.bind(NS)
        const Page = makePage(ctx, t)
        const slotDispose = ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'media-reach-accounts',
          order: 40,
          label: () => t('nav.label'),
        }, Page))
        disposers.push(slotDispose)
        ctx.effect(() => () => {
          for (const dispose of disposers.reverse()) {
            try { dispose?.() } catch { /* best-effort cleanup */ }
          }
        })
      },
    }
  },
})

/**
 * JavaScript snippets evaluated inside the dedicated Xiaohongshu tab.
 *
 * Xiaohongshu's web API needs X-S / X-T / X-S-Common request signing that only
 * the page's own axios instance can produce. Following Agent-Reach/OpenCLI,
 * we therefore read the hydrated Vue/Pinia state instead of replaying signed
 * HTTP requests. The snippets only return plain string/number/boolean data.
 */

/** Read login state and simple safe information from the current Xiaohongshu page. */
export const XHS_STATUS_SCRIPT = `
(() => {
  const unwrap = (v) => (v && typeof v === 'object' && 'value' in v) ? v.value : v;
  const state = window.__INITIAL_STATE__ || {};
  const stateUser = state.user || {};
  const app = document.querySelector('#app');
  const pinia = app && app.__vue_app__ && app.__vue_app__.config
    && app.__vue_app__.config.globalProperties
    && app.__vue_app__.config.globalProperties.$pinia;
  const store = pinia && pinia._s && typeof pinia._s.get === 'function' ? pinia._s.get('user') : null;
  const storeLogged = unwrap(store && store.loggedIn);
  const stateLogged = unwrap(stateUser.loggedIn);
  const info = unwrap(store && store.userInfo) || unwrap(stateUser.userInfo) || {};
  const body = document.body ? document.body.innerText : '';
  const href = String(location.href);
  const pathname = String(location.pathname || '');
  return {
    url: href,
    title: String(document.title || ''),
    loggedIn: storeLogged === true || stateLogged === true,
    guest: info.guest === true,
    userId: String(info.userId || info.user_id || ''),
    nickname: String(info.nickname || info.nickName || info.name || ''),
    onLoginPage: pathname.indexOf('/login') === 0 || pathname.indexOf('/website-login') === 0,
    riskBlocked: /安全限制|当前网络存在风险|访问链接异常/.test(body) || /error_code=300(012|017|031)/.test(href),
    hydrated: Boolean(store) || Object.keys(stateUser).length > 0,
  };
})()
`

/**
 * Project the hydrated `user.notes` Pinia store into lightweight rows.
 * The page changes its card shape occasionally, so every property is read
 * defensively. `limit` is interpolated as an integer (never user-controlled).
 */
export function xhsUserNotesScript(limit) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 5))
  return `
(() => {
  const unwrap = (v) => (v && typeof v === 'object' && 'value' in v) ? v.value : v;
  const state = window.__INITIAL_STATE__ || {};
  const stateUser = state.user || {};
  const app = document.querySelector('#app');
  const pinia = app && app.__vue_app__ && app.__vue_app__.config
    && app.__vue_app__.config.globalProperties
    && app.__vue_app__.config.globalProperties.$pinia;
  const store = pinia && pinia._s && typeof pinia._s.get === 'function' ? pinia._s.get('user') : null;
  const rawNotes = unwrap(store && store.notes) || unwrap(stateUser.notes) || [];
  const groups = Array.isArray(rawNotes) ? rawNotes : [];
  const flat = [];
  for (const group of groups) {
    if (Array.isArray(group)) flat.push(...group);
    else if (group) flat.push(group);
  }
  const text = (value) => value === null || value === undefined ? '' : String(value);
  const notes = [];
  for (const entry of flat.slice(0, ${safeLimit})) {
    if (!entry || typeof entry !== 'object') continue;
    const card = entry.noteCard || entry.note_card || entry;
    const user = card.user || {};
    const cover = card.cover || {};
    const coverUrl = typeof cover === 'string'
      ? cover
      : text(cover.urlDefault || cover.url_default || cover.urlPre || cover.url_pre || cover.url || '');
    const rawTime = card.time ?? card.publishTime ?? card.publish_time ?? card.lastUpdateTime ?? entry.time ?? null;
    const numericTime = rawTime !== null && Number.isFinite(Number(rawTime)) ? Number(rawTime) : null;
    notes.push({
      id: text(card.noteId || card.note_id || entry.noteId || entry.note_id || entry.id || ''),
      title: text(card.displayTitle || card.display_title || card.title || ''),
      type: text(card.type || ''),
      author: text(user.nickname || user.nickName || user.name || ''),
      authorId: text(user.userId || user.user_id || ''),
      likes: text(card.interactInfo && (card.interactInfo.likedCount ?? card.interactInfo.liked_count) || ''),
      xsecToken: text(entry.xsecToken || entry.xsec_token || card.xsecToken || card.xsec_token || ''),
      coverUrl,
      timeMs: numericTime,
    });
  }
  const body = document.body ? document.body.innerText : '';
  const pathname = String(location.pathname || '');
  return {
    url: String(location.href),
    loginWall: unwrap(stateUser.loggedIn) === false || pathname.indexOf('/login') === 0
      || pathname.indexOf('/website-login') === 0 || /登录后查看|请登录/.test(body),
    riskBlocked: /安全限制|当前网络存在风险|访问链接异常/.test(body) || /error_code=300(012|017|031)/.test(String(location.href)),
    total: flat.length,
    notes,
  };
})()
`
}

/**
 * Read a note detail page. The note object lives in
 * `__INITIAL_STATE__.note.noteDetailMap[<id>].note`; the rendered DOM is only a
 * fallback for the title/date because most fields are hydrated from state.
 */
export function xhsNoteDetailScript() {
  return `
(() => {
  const state = window.__INITIAL_STATE__ || {};
  const noteState = state.note || {};
  const map = noteState.noteDetailMap || {};
  const pathMatch = String(location.pathname).match(/\\/(?:explore|user\\/profile\\/[^/]+)\\/([0-9a-zA-Z]+)/);
  const pathId = pathMatch ? pathMatch[1] : '';
  const ids = Object.keys(map || {});
  const detail = (pathId && map[pathId]) || (ids.length ? map[ids[0]] : null) || noteState.note || {};
  const note = detail.note || detail || {};
  const user = note.user || {};
  const clean = (el) => (el && el.textContent ? el.textContent.replace(/\\s+/g, ' ').trim() : '');
  const scope = document.querySelector('#noteContainer');
  const domTitle = scope ? clean(scope.querySelector('#detail-title, .title')) : '';
  const docTitle = String(document.title || '').replace(/\\s*-\\s*小红书\\s*$/, '');
  const title = String(note.title || domTitle || docTitle || '').trim();
  const desc = String(note.desc || (scope ? clean(scope.querySelector('#detail-desc, .desc, .note-text')) : '') || '');
  const dateEl = scope ? scope.querySelector(':scope > .date, :scope > time[datetime], .bottom-container .date, .note-content time[datetime]') : null;
  const dateText = dateEl ? (dateEl.getAttribute('datetime') || clean(dateEl)) : '';
  const timeMs = Number(note.time || note.lastUpdateTime || 0) || null;
  const tags = Array.isArray(note.tagList)
    ? note.tagList.map((tag) => tag && (tag.name || tag.title) ? String(tag.name || tag.title) : '').filter(Boolean)
    : [];
  const text = (value) => value === null || value === undefined ? '' : String(value);
  const allowedHost = (hostname) => /(^|\\.)(xhscdn\\.com|xiaohongshu\\.com|rednote\\.com)$/i.test(hostname);
  const cleanUrl = (raw) => {
    if (typeof raw !== 'string' || !raw.trim()) return '';
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol === 'http:') parsed.protocol = 'https:';
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return '';
      return allowedHost(parsed.hostname) ? parsed.href : '';
    } catch {
      return '';
    }
  };
  const images = [];
  for (const image of Array.isArray(note.imageList) ? note.imageList : []) {
    if (!image || typeof image !== 'object') continue;
    const infoItems = Array.isArray(image.infoList) ? image.infoList : [];
    const candidates = [image.urlDefault, image.url_default, image.urlPre, image.url_pre, image.url,
      ...infoItems.map((item) => item && item.url)];
    let picked = '';
    for (const candidate of candidates) {
      const url = cleanUrl(candidate);
      if (url) { picked = url; break; }
    }
    if (picked && !images.includes(picked)) images.push(picked);
  }
  if (!images.length && scope) {
    for (const image of scope.querySelectorAll('.swiper-slide img, .carousel-image img, .note-slider img, .note-image img, .image-wrapper img, .media-container img')) {
      const url = cleanUrl(image.currentSrc) || cleanUrl(image.src) || cleanUrl(image.dataset && image.dataset.src);
      if (url && !images.includes(url)) images.push(url);
    }
  }
  const body = document.body ? document.body.innerText : '';
  const href = String(location.href);
  return {
    ok: Boolean(note && (note.noteId || note.title || note.desc || images.length)),
    noteId: text(note.noteId || pathId),
    title,
    desc,
    author: text(user.nickname || user.nickName || user.name || ''),
    authorId: text(user.userId || user.user_id || ''),
    likes: text(note.interactInfo && (note.interactInfo.likedCount ?? note.interactInfo.liked_count) || ''),
    collects: text(note.interactInfo && (note.interactInfo.collectedCount ?? note.interactInfo.collected_count) || ''),
    comments: text(note.interactInfo && (note.interactInfo.commentCount ?? note.interactInfo.comment_count) || ''),
    timeMs,
    dateText,
    tags,
    images: images.slice(0, 12),
    hasVideo: Boolean(note.video || note.videoUrl),
    ipLocation: text(note.ipLocation || note.ip_location || ''),
    pageUrl: location.origin + location.pathname,
    securityBlock: /安全限制|访问链接异常|当前网络存在风险/.test(body) || /error_code=300(012|017|031)/.test(href),
    loginWall: /登录后查看|请登录/.test(body) || String(location.pathname).indexOf('/login') === 0,
    notFound: /页面不见了|笔记不存在|无法浏览/.test(body),
  };
})()
`
}

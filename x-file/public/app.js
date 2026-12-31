// X-FILE — 画面側
const VERSION = '0.99.79';
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const store = {
  get(k, d = null) { try { const v = localStorage.getItem('vd.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('vd.' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('vd.' + k); } catch {} },
};

const state = {
  token: store.get('token'),
  name: store.get('name', ''),
  role: null,
  config: { directUpload: false },
  parent: null,
  path: [],
  items: [],
  query: '',
  filter: 'all',
  view: store.get('view', 'grid'),
  sort: store.get('sort', 'new'),
  pendingShare: null,
  pending: [],
  pinned: [],
  offline: false,
  avatars: store.get('avatars', {}),
  bms: new Set(store.get('bms', [])),
};

// ---------- アイコン ----------
const ICON = {
  project: '<svg viewBox="0 0 24 24" class="type-ic folder proj"><path fill-rule="evenodd" d="M3 6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 9.2h18v1.7H3z"/></svg>',
  folder: '<svg viewBox="0 0 24 24" class="type-ic folder"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/></svg>',
  video: '<svg viewBox="0 0 24 24" class="type-ic video"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.2v5.6l4.6-2.8z" fill="currentColor"/></svg>',
  image: '<svg viewBox="0 0 24 24" class="type-ic image"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9.5" r="1.8"/><path d="M21 16l-5.5-5.5L5 20"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/></svg>',
  grid: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>',
  rows: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  move: '<svg viewBox="0 0 24 24"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/><path d="M10 13.5h6M13.5 11l2.5 2.5-2.5 2.5"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  logout: '<svg viewBox="0 0 24 24"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.5-5.5 8-5.5s6.5 1.5 8 5.5"/></svg>',
  pin: '<svg viewBox="0 0 24 24" class="pin-ic"><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 14v7"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  yt: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9.3v5.4l4.5-2.7z" fill="currentColor"/></svg>',
  file: '<svg viewBox="0 0 24 24" class="type-ic file"><path d="M6 3h8l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 18v1a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1"/></svg>',
  notify: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/><circle cx="18" cy="6" r="3" fill="currentColor" stroke="none"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  lock: '<svg viewBox="0 0 24 24" class="lock-ic"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>',
  comment: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  bookmark: '<svg viewBox="0 0 24 24" class="bm-ic"><path d="M6 3.5h12v17l-6-4.2-6 4.2z"/></svg>',
  album: '<svg viewBox="0 0 24 24" class="type-ic album"><rect x="3" y="6" width="15" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v12"/><path d="M3 17l4-4 3 3 3-3 5 5"/><circle cx="12.5" cy="10.5" r="1.4"/></svg>',
  drive: '<svg viewBox="0 0 24 24"><path d="M8.5 4h7l5.5 9.5-3.5 6h-11L3 13.5z"/><path d="M8.5 4l6.5 11.5M15.5 4L9 15.5M3 13.5h18"/></svg>',
  key: '<svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2.5 2.5M14 9l2 2"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z"/></svg>',
  users: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20c1-3.6 3.5-5 6.5-5s5.5 1.4 6.5 5"/><circle cx="17" cy="9.5" r="2.7"/><path d="M16.5 14.6c2.4.1 4.2 1.4 5 4.4"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="10" cy="8" r="3.6"/><path d="M3 20c1-3.8 3.8-5.4 7-5.4 1.5 0 2.9.3 4 1"/><path d="M15 18l2 2 4-4.5"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.1"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M6 3h8l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M8.5 12.5h7M8.5 16h7"/></svg>',
  restore: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  audio: '<svg viewBox="0 0 24 24"><path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 15V3.5M7.5 8L12 3.5 16.5 8"/><path d="M5 11.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7.5"/></svg>',
  line: '<svg viewBox="0 0 24 24"><path d="M12 4C7 4 3 7.2 3 11.1c0 3.5 3.1 6.4 7.4 7l-.6 2.6c-.1.4.3.6.6.4l3.6-2.6C18.4 18 21 15 21 11.1 21 7.2 17 4 12 4z"/><path d="M8 9.5v3.2h1.8M11.2 9.5v3.2M13.4 12.7V9.5l2.2 3.2V9.5"/></svg>',
  eye: '<svg viewBox="0 0 24 24" class="eye-ic"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8l1.6 2.4 2.8-.7.7 2.8 2.4 1.6-1.2 2.6 1.2 2.6-2.4 1.6-.7 2.8-2.8-.7L12 21.2l-1.6-2.4-2.8.7-.7-2.8-2.4-1.6L5.7 12 4.5 9.4l2.4-1.6.7-2.8 2.8.7z"/></svg>',
  palette: '<svg viewBox="0 0 24 24"><path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.6-1-2.6 0-.9.7-1.5 1.6-1.5h2.2a3.9 3.9 0 0 0 3.9-3.9c0-4.2-3.8-7.3-8.5-7.3z"/><circle cx="7.6" cy="11" r="1.2"/><circle cx="10.5" cy="7.4" r="1.2"/><circle cx="15" cy="7.6" r="1.2"/></svg>',
};

// ---------- アイコン画像（表示名ごと） ----------
function avatarHtml(name, cls = '') {
  const src = state.avatars[name];
  if (src) return `<span class="av ${cls}"><img src="${src}" alt=""></span>`;
  return `<span class="av ${cls} letter">${esc((name || '?').slice(0, 1).toUpperCase())}</span>`;
}
function paintMyAvatar() {
  const src = state.avatars[state.name];
  for (const el of [$('#menuBtn'), $('#sideAvatar')]) {
    if (!el) continue;
    el.classList.toggle('has-img', !!src);
    el.innerHTML = src ? `<img src="${src}" alt="">` : esc((state.name || '?').slice(0, 1).toUpperCase());
  }
}
async function loadPeople() {
  try { const r = await api('/api/people'); state.avatars = r.avatars || {}; store.set('avatars', state.avatars); paintMyAvatar(); } catch {}
}
const isLink = (it) => it.type === 'file' && it.host === 'link';
const LINK_KIND = { 'icloud/pages': ['pages', 'Pages'], 'icloud/numbers': ['numbers', 'Numbers'], 'icloud/keynote': ['keynote', 'Keynote'] };
const linkInfo = (it) => LINK_KIND[String(it.mime || '').split(';')[0]] || ['link', 'LINK'];
// リンクで追加した画像（画像のアドレス・Gyazoのページ）は、画像と同じ表示にして拡大できるように
const linkImgSrc = (it) => {
  if (!isLink(it) || !it.page_url) return null;
  try { const u = new URL(it.page_url); if (/\.(jpe?g|png|gif|webp|avif|bmp)$/i.test(u.pathname)) return it.page_url; if (/(^|\.)gyazo\.com$/.test(u.hostname) && it.thumb_url) return it.thumb_url.replace(/\/thumb\/\d+/, ''); } catch {}
  return null;
};
const APP_LAUNCH = /(^|\.)(spotify\.com|spotify\.link|music\.apple\.com|apps\.apple\.com)$/i;
const linkEmbeds = (it) => { if (!/;embed/.test(it.mime || '')) return false; try { return !APP_LAUNCH.test(new URL(it.page_url).hostname); } catch { return true; } };
const GAPPS = { 'application/vnd.google-apps.document': ['document', 'DOCS', 'ドキュメント'], 'application/vnd.google-apps.spreadsheet': ['spreadsheets', 'SHEET', 'スプレッドシート'], 'application/vnd.google-apps.presentation': ['presentation', 'SLIDE', 'スライド'] };
const gapp = (it) => it.type === 'file' && GAPPS[it.mime || ''];
const fileExt = (it) => it.host === 'cosense' ? 'DOC' : gapp(it) ? gapp(it)[1] : isLink(it) ? linkInfo(it)[1] : ((String(it.name).match(/\.([A-Za-z0-9]{1,6})$/) || [])[1] || (it.mime || '').split('/').pop().replace(/^vnd\..*/, '') || 'FILE').toUpperCase().slice(0, 5);
// 絞り込み用の種類（音源は「ファイル」とは別に数える）
const isAudio = (it) => it.type === 'file' && (it.host === 'audiocom' || (!isLink(it) && fileKind(it) === 'audio'));
const kindOf = (it) => (isAudio(it) ? 'audio' : it.type);
// ファイルの種類（色分け用）
function fileKind(it) {
  if (it.host === 'cosense') return 'cosense';
  if (isLink(it)) return linkInfo(it)[0];
  const e = fileExt(it).toLowerCase(), m = it.mime || '';
  if (e === 'pdf' || /pdf/.test(m)) return 'pdf';
  if (/^(doc|docx|odt|rtf|pages)$/.test(e) || /word|document/.test(m)) return 'doc';
  if (/^(xls|xlsx|csv|ods|numbers)$/.test(e) || /sheet|excel|csv/.test(m)) return 'xls';
  if (/^(ppt|pptx|odp|key)$/.test(e) || /presentation|powerpoint/.test(m)) return 'ppt';
  if (/^(zip|rar|7z|gz|tar)$/.test(e) || /zip|compress/.test(m)) return 'zip';
  if (/^(mp3|wav|m4a|aac|flac)$/.test(e) || /^audio\//.test(m)) return 'audio';
  return 'other';
}
const fmtSize = (n) => !n ? '' : n >= 1073741824 ? (n / 1073741824).toFixed(1) + 'GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB';

// ---------- API ----------
const offlineError = () => Object.assign(new Error('オフラインです'), { offline: true });
// 読み込み中のお知らせ（押すとキャンセル）
function busyToast(text) {
  const ac = new AbortController();
  toast(text, 60000, () => { ac.abort(); toast('キャンセルしました'); });
  return ac;
}
// 押した瞬間に「受け付けた」が分かるように、押したものを光らせ、画面の上に線を流す
let tapAt = -1e9, tapEl = null, busyN = 0, busyT = 0;
document.addEventListener('click', (e) => { tapAt = performance.now(); tapEl = e.target.closest?.('button, a, .card, label, [role="button"]') || null; }, true);
const QUIET_API = /^\/api\/(feed|version|calls|views?|me\/seen|config|log|cosense\/questions)\b/;
function busyOn() {
  const el = tapEl; el?.classList.add('tap-busy'); busyN++;
  if (busyN === 1) { clearTimeout(busyT); busyT = setTimeout(() => { let b = $('#busyBar'); if (!b) { b = document.createElement('div'); b.id = 'busyBar'; b.innerHTML = '<i></i>'; document.body.appendChild(b); } b.classList.add('on'); }, 90); }
  let off = false;
  return () => { if (off) return; off = true; el?.classList.remove('tap-busy'); if (--busyN <= 0) { busyN = 0; clearTimeout(busyT); $('#busyBar')?.classList.remove('on'); } };
}
// よく開く画面の中身は先に受け取っておき、押したらすぐ出す（変更があったら取り直す）
const WARM = new Map(), WARM_RE = /^\/api\/(people\/names|groups|activity\?limit=300|admin\/members|tasks)$/;
let warmT = 0;
const warmPut = (path) => { const p = api0(path); WARM.set(path, { at: Date.now(), p }); p.catch(() => { if (WARM.get(path)?.p === p) WARM.delete(path); }); return p; };
function warmReset() { const ks = [...WARM.keys()]; WARM.clear(); if (!ks.length) return; clearTimeout(warmT); warmT = setTimeout(() => { if (state.token && navigator.onLine) ks.forEach((k) => { if (!WARM.has(k)) warmPut(k).catch(() => {}); }); }, 1200); }
function warmStart() {
  if (!state.token || state.limited || state.role === 'reviewer') return;
  for (const k of ['/api/people/names', '/api/groups', '/api/activity?limit=300', '/api/tasks', ...(state.role === 'admin' ? ['/api/admin/members'] : [])]) if (!WARM.has(k)) warmPut(k).catch(() => {});
}
async function api(path, opts = {}) {
  const get = !opts.method || opts.method === 'GET', quiet = opts.quiet || QUIET_API.test(path);
  if (get && WARM_RE.test(path) && !opts.fresh) { const c = WARM.get(path); if (c && Date.now() - c.at < 600e3) { const done = !quiet && performance.now() - tapAt < 600 ? busyOn() : null; try { return structuredClone(await c.p); } finally { done?.(); } } }
  const done = !quiet && performance.now() - tapAt < 600 ? busyOn() : null;
  try {
    if (get && WARM_RE.test(path)) return structuredClone(await warmPut(path));
    const r = await api0(path, opts);
    if (!get && !quiet && !/^\/api\/(push|login|guest)/.test(path)) warmReset();
    return r;
  } finally { done?.(); }
}
async function api0(path, opts = {}) {
  if (!navigator.onLine) throw offlineError();
  const headers = { ...(opts.headers || {}) };
  if (state.token) headers.authorization = 'Bearer ' + state.token;
  if (state.name) headers['x-user-name'] = encodeURIComponent(state.name);
  if (opts.json !== undefined) { headers['content-type'] = 'application/json'; opts.body = JSON.stringify(opts.json); }
  let res;
  try { res = await fetch(path, { ...opts, headers }); } catch (e) { if (opts.signal?.aborted) throw Object.assign(new Error('キャンセルしました'), { canceled: true }); throw offlineError(); }
  if (res.status === 503 || res.status === 504) throw offlineError();
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/api/login') { logout(true); throw new Error('ログインしてください'); }
  if (!res.ok) throw new Error(data.error || `エラー（${res.status}）`);
  return data;
}

// ---------- 小さな部品 ----------
let toastTimer, toastAction = null;
// onTap を渡すと、通知を押したときにその場所へ飛べる
function toastMid(msg, ms = 1600) {
  const el = document.createElement('div'); el.className = 'toast-mid'; el.textContent = msg; document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('on'));
  setTimeout(() => { el.classList.remove('on'); setTimeout(() => el.remove(), 220); }, ms);
}
function toast(msg, ms = 2600, onTap = null) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  toastAction = onTap;
  t.classList.toggle('tappable', !!onTap);
  if (onTap) t.insertAdjacentHTML('beforeend', '<span class="toast-go">表示 ›</span>');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; toastAction = null; }, onTap ? Math.max(ms, 5000) : ms);
}
$('#toast').addEventListener('click', () => {
  const fn = toastAction; if (!fn) return;
  $('#toast').hidden = true; toastAction = null; clearTimeout(toastTimer);
  fn();
});

function dialog({ title, message = '', input = null, ok = 'OK', cancel = 'キャンセル', danger = false, max = 120 }) {
  return new Promise((resolve) => {
    const wrap = $('#dialogWrap'), form = $('#dialog');
    form.innerHTML = `
      ${title ? `<h2>${esc(title)}</h2>` : ''}
      ${message ? `<p>${esc(message)}</p>` : ''}
      ${input !== null ? `<input type="text" id="dlgInput" value="${esc(input)}" maxlength="${max}" required>` : ''}
      <div class="actions">
        ${cancel ? `<button type="button" class="btn ghost" data-v="cancel">${esc(cancel)}</button>` : ''}
        <button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${esc(ok)}</button>
      </div>`;
    wrap.classList.toggle('has-input', input !== null);   // 入力があるときは上に寄せる（キーボードで隠れないように）
    wrap.hidden = false;
    const inp = $('#dlgInput', form);
    if (inp) { inp.focus(); inp.select(); }
    const done = (v) => { wrap.hidden = true; form.onsubmit = null; resolve(v); };
    form.onsubmit = (e) => { e.preventDefault(); done(inp ? inp.value.trim() || null : true); };
    $('[data-v=cancel]', form)?.addEventListener('click', () => done(input !== null ? null : false));
    wrap.onclick = (e) => { if (e.target === wrap) done(input !== null ? null : false); };
  });
}

// ---------- スマホの「戻る」で、開いている画面（シート・ビューア）を閉じる ----------
let ignorePop = 0;
function pushOverlay(kind) { try { history.pushState({ ov: kind }, '', location.href); } catch {} }
function popOverlay(kind, silent) {
  if (history.state?.ov !== kind) return;
  if (silent) { try { history.replaceState(null, '', location.href); } catch {} return; }
  ignorePop++; history.back();
}
window.addEventListener('popstate', () => {
  if (ignorePop) { ignorePop--; return; }
  if (!$('#sheetWrap').hidden) closeSheet({ fromPop: true });
  else if (!$('#viewer').hidden) closeViewer({ fromPop: true });
  else if ($('#side').classList.contains('open')) closeDrawer({ fromPop: true });
  else if ($('#docPanel') && !$('#docPanel').hidden) closeDoc({ fromPop: true });
});

function openSheet(html, onMount) {
  const wrap = $('#sheetWrap');
  // 毎回新しい入れ物にする（前に開いた画面の操作が残って、1回押すと何回も動くのを防ぐ）
  const prev = $('#sheet'), sheet = prev.cloneNode(false); prev.replaceWith(sheet);
  wrap.classList.remove('see-through');
  if (wrap.hidden) pushOverlay('sheet');
  sheet.innerHTML = `<div class="grab"></div><button class="sheet-x" type="button" data-close aria-label="閉じる"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>${html}`;
  wrap.hidden = false;
  onMount?.(sheet);
  return sheet;
}
const closeSheetReal = () => closeSheet();
function closeSheet(o = {}) {
  const wasOpen = !$('#sheetWrap').hidden; if ($('#sheet').contains(document.activeElement)) document.activeElement.blur();
  $('#sheetWrap').hidden = true; $('#sheetWrap').classList.remove('see-through'); $('#sheet').innerHTML = ''; sheetOnVisible = null;
  if (wasOpen && !o.fromPop) popOverlay('sheet', o.silent);
}
$('#sheetWrap').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });

const fmtDate = (ms) => {
  const d = new Date(ms), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('ja-JP', d.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' });
};
const ROOT_NAME = { me: 'マイドライブ', shared: '共有アイテム' };
const folderName = () => (state.mode === 'album' ? (state.album?.name || 'アルバム') : state.path.length ? state.path[state.path.length - 1].name : ROOT_NAME[state.space] || 'ハイパードライブ');
// マイドライブ：いちばん上は 'me'。ほかの人から共有されたものは「共有アイテム」('shared')
const sharedToMe = (it) => { try { return JSON.parse(it?.shared || '[]').includes(state.name); } catch { return false; } };
const rootOf = (it) => (it?.owner ? (it.owner === state.name ? 'me' : 'shared') : null);
const pidOf = (it) => (sharedToMe(it) && (state.limited || (it.owner && it.owner !== state.name)) ? (state.limited ? null : 'me') : it?.parent_id || rootOf(it));
// 追加先：アルバムを開いているときはそのアルバムに直接入れる
// 次に追加するものの公開範囲（鍵）。追加画面で選べる
state.nextVis = store.get('nextVis', null);
const visPayload = () => (state.nextVis ? { vis: state.nextVis.vis, vis_group: state.nextVis.vis_group || null, vis_names: state.nextVis.vis_names || null } : {});
let destOverride = null;   // フォルダごとドロップしたとき、中身を入れる先
const destNow = () => (destOverride ? { parent_id: destOverride, album_id: null } : { ...(state.mode === 'album' ? { parent_id: null, album_id: state.albumId } : { parent_id: state.parent, album_id: null }), ...visPayload() });
const visFields = (q) => ({ vis: q.vis || null, vis_group: q.vis_group || null, vis_names: q.vis_names || null });

// ---------- ログイン ----------
function showLogin() {
  $('#app').hidden = true; $('#login').hidden = false;
  // 共有リンクから来た人は、名前だけで見られる
  $('#loginGuest').hidden = !/^#\/go\/[\w-]+/.test(location.hash);
  setGuestMode(false);
  $('#loginName').value = state.name || '';
  setTimeout(() => (state.name ? $('#loginPass') : $('#loginName')).focus(), 50);
}
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#loginError'); err.hidden = true; err.classList.remove('sim');
  const btn = e.submitter || $('#loginForm button[type=submit]'); btn.disabled = true;
  try {
    const name = $('#loginName').value.normalize('NFKC').trim();
    const gid = (location.hash.match(/^#\/go\/([\w-]+)/) || [])[1];
    let data = guestMode ? await api('/api/guest', { method: 'POST', json: { id: gid, name } }) : await api('/api/login', { method: 'POST', json: { passcode: $('#loginPass').value.normalize('NFKC'), name, newName: loginNewOk === name } });
    if (data.similar) {
      // はじめての名前：今いる人の一覧から選べるようにする（同じ人が別の名前で増えないように）
      const ns = data.names?.length ? data.names : [data.similar];
      err.innerHTML = `<b class="ls-h">名前の確認</b><span class="login-sim ls-list">${ns.map((n) => `<button type="button" class="chip" data-sim="${esc(n)}">${esc(n)}</button>`).join('')}</span><button type="button" class="chip ls-new" data-sim-new="${esc(name)}">「${esc(name)}」で新規登録</button>`;
      err.classList.add('sim'); err.hidden = false; return;
    }
    state.token = data.token; state.name = data.name || name;
    state.freshLogin = !!(data.needPassword || guestMode);
    state.firstLogin = !!data.limited;
    store.set('token', state.token); store.set('name', state.name);
    $('#loginPass').value = '';
    await start();
    if (data.needPassword) setTimeout(() => passwordSheet(true), 600);
  } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  finally { btn.disabled = false; }
});
let guestMode = false, loginNewOk = null;
$('#loginError').addEventListener('click', (e) => {
  const a = e.target.closest('[data-sim]'), b = e.target.closest('[data-sim-new]');
  if (a) { $('#loginName').value = a.dataset.sim; $('#loginForm').requestSubmit(); }
  if (b) { loginNewOk = b.dataset.simNew; $('#loginForm').requestSubmit(); }
});
function setGuestMode(on) {
  guestMode = on;
  $('#loginPass').closest('label').hidden = on; $('#loginPass').required = !on;
  $('#loginForm button[type=submit]').textContent = on ? '見る' : 'ログイン';
  $('#loginGuest').hidden = on || !/^#\/go\/[\w-]+/.test(location.hash); $('#loginBack').hidden = !on;
  $('#loginError').hidden = true;
}
$('#loginGuest').addEventListener('click', (e) => { e.currentTarget.blur(); setGuestMode(true); $('#loginName').focus(); });
$('#loginBack').addEventListener('click', (e) => { e.currentTarget.blur(); setGuestMode(false); });
function logout(silent) {
  try { caches.delete('xf-pdf'); } catch {}
  WARM.clear();
  state.token = null; store.del('token');
  closeSheet(); closeViewer();
  showLogin();
  if (silent) toast('ログインしてください');
}

// ---------- 起動 ----------
async function start() {
  $('#login').hidden = true; $('#app').hidden = false;
  paintMyAvatar();
  // 設定は、前に受け取ったものですぐ画面を出し、サーバーからの最新は裏で受け取る（待たない）
  const applyCfg = () => { state.role = state.config.role; paintBn(); state.limited = !!state.config.limited; document.body.classList.toggle('limited', state.limited); };
  const cfgP = api('/api/config').then((c) => {
    state.config = c; store.set('config', c);
    if (c.name && c.name !== state.name) { state.name = c.name; store.set('name', state.name); }
  }).catch((e) => {
    if (!state.token) return;
    state.config = store.get('config', state.config);
    if (!e.offline) toast(e.message);
  });
  const cc = store.get('config', null);
  if (cc && cc.role) { state.config = cc; cfgP.then(() => { const r = state.role, l = state.limited; applyCfg(); if (r !== state.role || l !== state.limited) render(); }); }
  else await cfgP;
  applyCfg();
  applyView();
  loadTheme(); pullSeen();
  loadPeople();
  loadBms();
  syncPush();
  nudgePassword();
  await refreshPending();
  await route();
  processQueue();
  pollFeed(true);
  if (state.pendingShare) { const s = state.pendingShare; state.pendingShare = null; handleSharedLink(s); }
  setTimeout(maybeGuide, 1500); setTimeout(warmStart, 1800); cfgP.then(() => setTimeout(newsOnce, 1600));
  if (state.role === 'admin') api('/api/wishes', { quiet: true }).then((r) => wishCount(r.wishes)).catch(() => {});
  if (!state.limited && state.role !== 'reviewer') api('/api/access-requests').then((r) => { state.reqCount = r.requests.length; renderSideMore(); }).catch(() => {});
}
// はじめてログインした人には、キャラクターが機能を案内する（ほかの画面が開いているあいだは待つ）
// 案内は試運転中：管理者（ゆいとさん）の端末だけで出す
const guideOn = () => state.role === 'admin';
// 案内の中から使うアプリ側の後片付け
window.__gx = { closePopover: () => closePopover(), blurSearch: () => { $('#searchInput').value = ''; $('#searchInput').blur(); if (state.query) { state.query = ''; load(); } } };
function maybeGuide(force = false) {
  if (!window.startGuide || state.role === 'reviewer' || !state.token) return;
  if (!guideOn()) return;
  const key = 'guided:' + (state.name || '');
  if (!force && (store.get(key) || !(state.freshLogin || state.role === 'admin'))) return;
  if (!$('#sheetWrap').hidden || !$('#viewer').hidden || !$('#login').hidden) { if (!force) setTimeout(maybeGuide, 1200); return; }
  const kind = force === 'limited' ? 'limited' : state.limited ? 'limited' : 'member';
  // セリフの書き換え（管理者は案内の吹き出しの ✎ から直せる）
  api('/api/guide-text').catch(() => ({ texts: {} })).then((r) => window.startGuide(kind, () => store.set(key, 1), {
    texts: r.texts || {},
    edit: state.role === 'admin',
    save: async (k, text) => (await api('/api/guide-text', { method: 'PUT', json: { key: k, text } })).texts,
  }));
}

// URL の #/f/<id> で今いるフォルダを表す（戻るボタンで前のフォルダに戻れる）
function folderFromHash() { if (/^#\/me/.test(location.hash)) return 'me'; if (/^#\/shared/.test(location.hash)) return 'shared'; const m = location.hash.match(/^#\/f\/([\w-]+)/); return m ? m[1] : null; }
// アルバム：#/albums（一覧）・#/a/<id>（中身）
function albumFromHash() {
  if (/^#\/albums/.test(location.hash)) return 'list';
  const m = location.hash.match(/^#\/a\/([\w-]+)/); return m ? m[1] : null;
}
const inAlbums = () => state.mode === 'albums' || state.mode === 'album';
const inBms = () => state.mode === 'bookmarks';
const folderHash = (id) => (id === 'me' ? '#/me' : id === 'shared' ? '#/shared' : id ? `#/f/${id}` : '#/');
function goFolder(id) {
  const h = folderHash(id);
  if (location.hash !== h) location.hash = h; else route();
}
window.addEventListener('hashchange', () => { if (state.token) route(); });

// 通知から開いたとき：#/go/<id>/<動き>
function goFromHash(h) {
  const m = String(h || '').match(/#\/go\/([\w-]+)(?:\/(\w+))?/);
  if (!m) return false;
  // 共有されたものだけ見られる人が別のリンクを開いたら、その分も見られるようにする
  // 劇団員以外の人：見られないものは、見る権限をリクエストする
  if (state.limited) { history.replaceState(null, '', '#/'); openByLink(m[1], m[2] || null); return true; }
  const last = store.get('lastFolder', null);
  history.replaceState(null, '', last ? '#/f/' + last : '#/');
  setTimeout(() => goToItem(m[1], m[2] || null), 50);
  return true;
}
async function route() {
  if (goFromHash(location.hash)) return route();
  // 通知から：管理者のリクエスト一覧・メンバー
  if (/^#\/tasks/.test(location.hash) && state.token) { const id = (location.hash.match(/^#\/tasks\/([\w-]+)/) || [])[1]; history.replaceState(null, '', '#/'); setTimeout(() => tasksSheet('open', id ? [id] : null), 400); }
  if (/^#\/wish/.test(location.hash) && state.token) { history.replaceState(null, '', '#/'); setTimeout(wishSheet, 400); }
  if (/^#\/(requests|members)/.test(location.hash)) { const k = location.hash.slice(2); history.replaceState(null, '', '#/'); setTimeout(() => (k.startsWith('requests') ? requestsSheet() : membersSheet()), 300); }
  setTimeout(pingPlace, 0);
  const al = albumFromHash();
  state.mode = /^#\/recent/.test(location.hash) ? 'recent' : /^#\/trash/.test(location.hash) ? 'trash' : /^#\/bookmarks/.test(location.hash) ? 'bookmarks' : al === 'list' ? 'albums' : al ? 'album' : 'folder';
  state.albumId = state.mode === 'album' ? al : null;
  state.parent = state.mode === 'folder' ? folderFromHash() : null;
  markFolderVisit(state.parent);
  state.query = ''; $('#searchInput').value = '';
  if (state.mode === 'folder') store.set('lastFolder', state.parent);
  await load();
}

let loadSeq = 0;
async function load(quiet = false) {
  const seq = ++loadSeq, stale = () => seq !== loadSeq;   // 遅れて届いた前の画面の答えで、今の画面を上書きしない
  const list = $('#list');
  const key = state.query ? null : state.mode === 'albums' ? 'albums' : state.mode === 'album' ? 'album:' + state.albumId : 'items:' + (state.parent || 'root');
  // 前に見たフォルダは、まず覚えている中身をすぐ出して、そのあと最新に入れ替える（読み込みを待たせない）
  let shown = false;
  if (!quiet && key && key.startsWith('items:') && state.mode === 'folder') { const c = store.get(key); if (c && Array.isArray(c.items)) { state.items = c.items; state.path = c.path || []; state.space = c.space || null; state.project = c.project || null; render(); paintDiary(); shown = true; } }
  if (!quiet && !shown) { list._keep = false; list.innerHTML = Array.from({ length: 6 }, () => '<div class="skeleton"></div>').join(''); }
  try {
    if (state.mode === 'bookmarks' && !state.query) {
      const d = await api('/api/bookmarks'); if (stale()) return;
      state.items = d.items; state.path = []; state.bms = new Set(d.items.map((i) => i.id)); store.set('bms', [...state.bms]);
      store.set('bookmarks', d.items);
      render(); return;
    }
    if (state.mode === 'recent' && !state.query) {
      const d = await api('/api/recent'); if (stale()) return;
      state.items = d.items; state.path = []; store.set('recent', d.items);
      render(); return;
    }
    if (state.mode === 'trash' && !state.query) {
      const d = await api('/api/trash'); if (stale()) return;
      state.items = d.items; state.path = []; state.trashDays = d.days;
      render(); return;
    }
    if (state.mode === 'albums' && !state.query) {
      const al = (await api('/api/albums')).albums; store.set(key, al); if (stale()) return; state.albums = al;
      renderAlbums(); return;
    }
    if (state.mode === 'album' && !state.query) {
      const d = await api('/api/albums/' + state.albumId); if (stale()) return;
      state.album = d.album; state.items = d.items; state.path = [];
      store.set(key, { album: d.album, items: d.items });
      render(); return;
    }
    if (state.query) {
      const data = await api('/api/search?q=' + encodeURIComponent(state.query)); if (stale()) return;
      state.items = data.items;
    } else {
      const data = await api('/api/items?parent=' + (state.parent || 'root')); if (stale()) { store.set(key, { items: data.items, path: data.path, space: data.space || null, project: data.project || null }); return; }
      state.items = data.items; state.path = data.path; state.space = data.space || null; state.project = data.project || null;
      store.set(key, { items: data.items, path: data.path, space: state.space, project: state.project });
    }
    render(); paintFolderNotes(); paintDiary();
  } catch (e) {
    if (stale()) return;
    if (e.offline) {
      // オフライン：前に見た内容をそのまま出す
      const c = key && store.get(key);
      if (state.mode === 'bookmarks') { state.items = store.get('bookmarks', []); if (!quiet) render(); return; }
      if (state.mode === 'recent') { state.items = store.get('recent', []); if (!quiet) render(); return; }
      if (state.mode === 'albums') { state.albums = c || []; if (!quiet) renderAlbums(); return; }
      if (state.mode === 'album') { state.album = c?.album || { name: 'アルバム' }; state.items = c?.items || []; if (!quiet) render(); return; }
      state.items = c ? c.items : []; if (c) { state.path = c.path; state.space = c.space || (state.parent === 'me' || state.parent === 'shared' ? state.parent : null); }
      if (quiet) return;
      render();
      if (!c && !pendingHere().length) list.innerHTML = `<div class="empty"><h2>オフラインです</h2></div>`;
      return;
    }
    if (e.message.startsWith('🔒')) { toast(e.message, 3500); goFolder(null); return; }
    if (e.message.includes('アルバムが見つかりません')) { toast('そのアルバムは削除されたようです'); location.hash = '#/albums'; return; }
    if (e.message.includes('見つかりません')) { toast('そのフォルダは削除されたようです'); goFolder(null); return; }
    if (quiet) return;
    list.innerHTML = `<div class="empty"><h2>読み込めませんでした</h2><p>${esc(e.message)}</p></div>`;
  }
}

// ---------- 描画 ----------
function sorted(items) {
  const arr = [...items];
  if (state.sort === 'name') arr.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  else if (state.sort === 'old') arr.sort((a, b) => a.created_at - b.created_at);
  else arr.sort((a, b) => b.created_at - a.created_at);
  return arr;
}
function visibleItems() {
  const items = (state.mode === 'recent' && !state.query ? [...state.items] : sorted(state.items)).filter((i) => state.filter === 'all' || ((state.mode === 'album' || state.mode === 'recent') && !state.query) || kindOf(i) === state.filter);
  return [...items.filter((i) => i.type === 'folder').sort(byPos), ...items.filter((i) => i.type !== 'folder')];
}
// フォルダは並べ替えた順で固定（新しいフォルダは最後に入る）
const byPos = (a, b) => (a.pos ?? 1e9) - (b.pos ?? 1e9) || a.created_at - b.created_at;

function renderSide() {
  $('#sideHome').classList.toggle('on', !state.query && state.mode === 'folder' && !state.space);
  $('#sideMe').classList.toggle('on', !state.query && state.mode === 'folder' && state.space === 'me');
  $('#sideAlbums').classList.toggle('on', inAlbums());
  $('#sideBms').classList.toggle('on', inBms());
  for (const b of document.querySelectorAll('[data-bn]')) b.classList.toggle('on', b.dataset.bn === 'home' ? (!state.query && state.mode === 'folder' && !state.space) : b.dataset.bn === 'me' ? (!state.query && state.mode === 'folder' && state.space === 'me') : b.dataset.bn === 'bms' ? inBms() : b.dataset.bn === 'albums' ? inAlbums() : b.dataset.bn === 'recent' ? state.mode === 'recent' : false);
  $('#sideRecent')?.classList.toggle('on', state.mode === 'recent');
  $('#sideName').textContent = state.name;
  paintMyAvatar();
  $('#sideVer').textContent = 'v' + VERSION;
  if (!$('#sideMore').childElementCount) renderSideMore();
}

let penWritten = null, albumsSig = '';   // アルバムの一覧を出たら忘れる（開くたびに書く）
const PENCIL = '<svg viewBox="0 0 24 24"><path d="M3 21l1.2-4.6L16.6 4a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L7.6 19.8z" fill="#f4c542" stroke="#3a2a10" stroke-width="1.2" stroke-linejoin="round"/><path d="M3 21l1.2-4.6 3.4 3.4z" fill="#e9d3a8" stroke="#3a2a10" stroke-width="1.2" stroke-linejoin="round"/><path d="M3 21l.5-1.9 1.4 1.4z" fill="#333"/><path d="M15.2 5.4l3.4 3.4" stroke="#3a2a10" stroke-width="1.2"/></svg>';
// 一覧の描き直し：中身が同じカードはそのまま残す（サムネが一瞬消えて、チカチカするのを防ぐ）
function setListHtml(list, html) {
  const old = new Map();
  if (list._keep) for (const n of list.children) if (n.dataset && n.dataset.id && n._h) old.set(n.dataset.id, n);
  const t = document.createElement('template'); t.innerHTML = html;
  const out = [];
  for (const n of [...t.content.children]) {
    const id = n.dataset && n.dataset.id, h = n.outerHTML, o = id && old.get(id);
    if (o && o._h === h) { out.push(o); continue; }
    n._h = h; out.push(n);
  }
  list._keep = true;
  list.replaceChildren(...out);
}
function render() {
  { const fb = $('#fNotes'); if (fb && (!state.parent || state.mode !== 'folder' || state.query || fb.dataset.id !== state.parent)) fb.remove(); }
  if (state.mode !== 'albums' || state.query) { penWritten = null; albumsSig = ''; }
  // アルバムの一覧を開いているときは、アルバムの一覧を描き直す（ほかの画面に変わらないように）
  if (state.mode === 'albums' && !state.query) { renderAlbums(); return; }
  if (!(state.mode === 'album' && !state.query)) $('#list').classList.remove('lal');
  renderSide();
  $('#filters').classList.toggle('albums-mode', (state.mode === 'album' || state.mode === 'recent') && !state.query);   // アルバムの中と最近は、絞り込みの欄を出さない
  document.body.classList.toggle('albums-page', state.mode === 'album' && !state.query);
  // パンくず
  const crumbs = $('#crumbs');
  if (state.query) {
    crumbs.innerHTML = `<button>「${esc(state.query)}」の検索結果</button>`;
  } else if (state.mode === 'bookmarks') {
    crumbs.innerHTML = '<button>ブックマーク</button>';
  } else if (state.mode === 'trash') {
    crumbs.innerHTML = '<button>ゴミ箱</button>';
  } else if (state.mode === 'recent') {
    crumbs.innerHTML = '<button>最近使った項目</button>';
  } else if (state.mode === 'album') {
    crumbs.innerHTML = `<button data-albums>アルバム</button><span class="sep">›</span><button data-album-menu>${esc(state.album?.name || '')}</button>`;
    crumbs.scrollLeft = crumbs.scrollWidth;
  } else {
    const parts = [ROOT_NAME[state.space] ? { id: state.space, name: ROOT_NAME[state.space] } : { id: null, name: 'ハイパードライブ' }, ...state.path];
    crumbs.innerHTML = parts.map((p, i) => `${i ? '<span class="sep">›</span>' : ''}<button data-id="${p.id || ''}">${esc(p.name)}</button>`).join('');
    crumbs.scrollLeft = crumbs.scrollWidth;
  }
  $('#backBtn').hidden = (!state.parent || state.parent === 'me' || state.parent === 'shared') && !state.query && state.mode !== 'album' && state.mode !== 'bookmarks' && state.mode !== 'trash';
  $('#fab').hidden = state.mode === 'trash' || state.parent === 'shared' || (state.limited && state.mode === 'folder' && !state.parent);
  $('#sideNew').style.visibility = state.limited && state.mode === 'folder' && !state.parent ? 'hidden' : '';
  document.body.classList.toggle('in-trash', state.mode === 'trash');
  $('#albumChip')?.classList.toggle('on', inAlbums());
  $('#bmChip')?.classList.toggle('on', inBms());

  for (const q of state.pending) if (q.kind === 'rename') { const t = state.items.find((i) => i.id === q.itemId); if (t) t.name = q.newName; }
  const items = visibleItems();
  const pend = state.query || state.mode === 'albums' ? [] : pendingHere().filter((q) => state.filter === 'all' || q.type === state.filter);
  const list = $('#list');
  if (state.mode === 'bookmarks' && !state.query && !items.length) {
    list.innerHTML = `<div class="empty">${ICON.bookmark.replace('bm-ic', '')}<h2>${state.filter === 'all' ? 'ブックマークはまだありません' : 'ここにはありません'}</h2></div>`;
    return;
  }
  if (state.mode === 'trash' && !state.query) { renderTrash(items); return; }
  if (state.mode === 'recent' && !state.query && !items.length) { list.innerHTML = `<div class="empty">${ICON.clock}<h2>まだありません</h2></div>`; return; }
  if (state.mode === 'album' && !state.query && !items.length) {
    list.innerHTML = `<div class="empty">${ICON.album.replace('type-ic album', '')}<h2>${state.filter === 'all' ? 'まだ何も入っていません' : 'ここにはありません'}</h2></div>`;
    return;
  }
  if (!items.length && !pend.length) {
    list.innerHTML = state.query
      ? `<div class="empty">${ICON.image.replace('type-ic image', '')}<h2>見つかりませんでした</h2></div>`
      : `<div class="empty"><svg viewBox="0 0 24 24"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/></svg><h2>${state.filter === 'all' ? 'まだ何もありません' : 'ここにはありません'}</h2></div>`;
    return;
  }
  // ピン留めしたものは、そのフォルダ（ドライブ）の中でいちばん上に来る
  const pinFirst = (a, b) => (state.mode === 'folder' && !state.query ? (b.pinned_at ? 1 : 0) - (a.pinned_at ? 1 : 0) : 0);
  const pinSec = state.mode === 'folder' && !state.query;
  const pins = pinSec ? [...items.filter((i) => i.pinned_at && i.type === 'folder').sort(byPos), ...items.filter((i) => i.pinned_at && i.type !== 'folder')] : [];
  const folders = items.filter((i) => i.type === 'folder' && !(pinSec && i.pinned_at)).sort(pinFirst);
  const files = items.filter((i) => i.type !== 'folder' && !(pinSec && i.pinned_at)).sort(pinFirst);
  let html = pins.length ? `<div class="section-label">${ICON.pin}ピン留め</div>` + pins.map(cardHtml).join('') : '';
  if (folders.length) html += `<div class="section-label">フォルダ</div>` + folders.map(cardHtml).join('');
  if (files.length || pend.length) html += `<div class="section-label">${state.mode === 'album' ? esc(state.album?.name || '') + `（${files.length}）` : state.mode === 'bookmarks' ? `ブックマーク（${files.length}）` : state.mode === 'recent' ? '最近使った項目' : 'ファイル'}</div>` + pend.map(pendingCardHtml).join('') + files.map(cardHtml).join('');
  // アルバムの中：LINE のアルバムのように、正方形の写真をすき間なく並べる
  if (state.mode === 'album' && !state.query) {
    const al = state.album || {};
    list.classList.add('lal');
    list.innerHTML = `<div class="lal-head"><div class="lal-title">${esc(al.name || '')}</div><div class="lal-meta">${files.length}件${al.created_by ? `・${esc(al.created_by)}` : ''}</div></div>
      <div class="lal-grid">${pend.map(pendingCardHtml).join('')}${files.map(tileHtml).join('')}</div>`;
    paintHere(); paintSelect();
    return;
  }
  list.classList.remove('lal');
  setListHtml(list, html);
  paintHere();
  paintSelect();
  fitNames();
}
function tileHtml(it) {
  if (it.locked) return lockedCardHtml(it);
  const u = it.type === 'image' || it.type === 'video' ? cardThumb(it) : null;
  return `<div class="card tile${it.type === 'video' ? ' is-video' : ''}" data-id="${it.id}" role="button" tabindex="0"><div class="thumb${u && !THUMBS_OK.has(u) ? ' ufo-load' : ' ld'}">${u ? `${UFO_SCAN}<img src="${esc(u)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="__thumbOk(this)" onerror="this.style.visibility='hidden';this.parentNode.classList.add('ld')">` : `<div class="file-thumb ft-${fileKind(it)}"><span class="ft-name">${esc(String(it.name).replace(/\.[A-Za-z0-9]{1,6}$/, ''))}</span></div>`}${it.type === 'video' ? `<span class="tile-play">${PI.play}</span>` : ''}</div></div>`;
}
// 名前がなるべく1行に収まるように、カードごとに文字の大きさを調整する
function fitNames(root = $('#list')) {
  cancelAnimationFrame(fitNames.raf);
  fitNames.raf = requestAnimationFrame(() => {
    const els = [...root.querySelectorAll('.card .name')];
    for (const el of els) { el.style.fontSize = ''; el.classList.add('fit1'); el.classList.remove('wrap2'); }
    const meas = els.map((el) => { const t = el.querySelector('.nm') || el; return [el, t.scrollWidth, t.clientWidth, parseFloat(getComputedStyle(el).fontSize)]; });
    for (const [el, sw, cw, base] of meas) {
      if (!cw || sw <= cw + 1) continue;
      const isF = !!el.closest('.card.folder');
      const want = base * (cw / sw) * 0.97, min = base * 0.7;
      if (want >= min) el.style.fontSize = want.toFixed(1) + 'px';
      else {
        el.classList.remove('fit1');
        if (isF) {
          // フォルダは2段にして全文を出す。2段に入らない長い名前は、入るまで字を小さくする
          el.classList.add('wrap2');
          const t = el.querySelector('.nm') || el; let fs = base;
          el.style.fontSize = fs + 'px';
          while (fs > 9 && t.scrollHeight > fs * 1.25 * 2 + 2) { fs -= 0.5; el.style.fontSize = fs + 'px'; }
        }
      }
    }
  });
}
window.addEventListener('resize', () => fitNames());
document.fonts?.ready?.then(() => fitNames());

// ---------- 通知（プッシュ通知） ----------
const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64uToU8 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try { const reg = await navigator.serviceWorker.ready; return (await reg.pushManager.getSubscription()) ? 'on' : 'off'; } catch { return 'off'; }
}
async function enablePush() {
  if (!pushSupported()) {
    if (isIOS() && !isStandalone()) await dialog({ title: '通知を受け取るには', message: 'iPhone では、ホーム画面に追加した X-FILE からだけ通知を受け取れます。Safari の共有ボタン →「ホーム画面に追加」→ ホーム画面の X-FILE を開いて「通知をオンにする」を押してください。', ok: 'OK', cancel: '' });
    else toast('この端末・ブラウザは通知に対応していません', 4000);
    return false;
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast(perm === 'denied' ? '通知が許可されていません。端末の設定 → 通知 → X-FILE で許可してください' : '通知はオフのままです', 4500); return false; }
    const reg = await navigator.serviceWorker.ready;
    const { key } = await api('/api/push/key');
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToU8(key) });
    await api('/api/push/subscribe', { method: 'POST', json: sub.toJSON() });
    store.set('pushOn', 1);
    toast('通知をオンにしました。だれかが追加・コメントすると届きます', 3500);
    return true;
  } catch (e) { toast('通知をオンにできませんでした：' + (e.message || e), 4500); logError('push-enable', String(e && e.message || e)); return false; }
}
async function disablePush() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await api('/api/push/unsubscribe', { method: 'POST', json: { endpoint: sub.endpoint } }).catch(() => {}); await sub.unsubscribe(); }
    store.del('pushOn'); toast('通知をオフにしました');
  } catch (e) { toast(e.message); }
}
// 起動時：通知がオンなら名前を最新にしておく。まだなら一度だけ「オンにしますか？」を出す
async function syncPush() {
  const st = await pushState();
  if (st === 'on') {
    try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) api('/api/push/subscribe', { method: 'POST', json: sub.toJSON() }).catch(() => {}); } catch {}
    return;
  }
  if (st === 'off' && !store.get('pushAsked') && (!isIOS() || isStandalone())) {
    store.set('pushAsked', 1);
    setTimeout(() => toast('通知をオンにすると、追加やコメントがスマホに届きます', 8000, () => enablePush()), 2500);
  }
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.type === 'go') goFromHash(new URL(e.data.url, location.origin).hash); });

// ---------- パスワード ----------
// 自分のパスワードを決める（はじめて入った直後にも出す）
function passwordSheet(first) {
  const has = !!state.config.hasPassword;
  openSheet(`
    <h2>${has ? 'パスワードの変更' : 'パスワードの設定'}</h2>
    <form id="pwForm" class="stack" style="gap:10px">
      ${has ? '<label class="small muted">現在のパスワード<input id="pwCur" type="password" autocomplete="current-password" required></label>' : ''}
      <label class="small muted">新しいパスワード<input id="pwNew" type="password" autocomplete="new-password" minlength="4" required></label>
      <label class="small muted">確認用<input id="pwNew2" type="password" autocomplete="new-password" minlength="4" required></label>
      <div class="row" style="justify-content:flex-end">${first ? '<button type="button" class="btn ghost" data-close>あとで</button>' : ''}<button class="btn primary" type="submit">決定</button></div>
    </form>`,
  (sheet) => $('#pwForm', sheet).addEventListener('submit', async (e) => {
    e.preventDefault(); e.submitter?.blur();
    const pw = $('#pwNew', sheet).value.normalize('NFKC'), pw2 = $('#pwNew2', sheet).value.normalize('NFKC');
    if (pw !== pw2) { toast('2回入れたパスワードが違います'); return; }
    try {
      await api('/api/me/password', { method: 'POST', json: { password: pw, current: $('#pwCur', sheet)?.value.normalize('NFKC') || '' } });
      state.config.hasPassword = true; store.set('config', state.config);
      closeSheet(); toast('パスワードを決めました。次からは名前とこのパスワードで入ります', 4000);
    } catch (ex) { toast(ex.offline ? 'オフラインのため、電波があるときにしてください' : ex.message, 3500); }
  }));
}
function adminPasswordSheet() {
  openSheet(`
    <h2>パスワードの管理</h2>
    <form id="apForm" class="stack" style="gap:10px">
      <label class="small muted">変えるもの
        <select id="apKind"><option value="invite">招待のパスワード</option><option value="admin">管理者のパスワード</option></select></label>
      <label class="small muted">新しいパスワード<input id="apNew" type="password" autocomplete="new-password" minlength="4" required></label>
      <label class="small muted">確認用<input id="apNew2" type="password" autocomplete="new-password" minlength="4" required></label>
      <div class="row" style="justify-content:flex-end"><button class="btn primary" type="submit">変更</button></div>
    </form>`,
  (sheet) => $('#apForm', sheet).addEventListener('submit', async (e) => {
    e.preventDefault(); e.submitter?.blur();
    const pw = $('#apNew', sheet).value.normalize('NFKC'), pw2 = $('#apNew2', sheet).value.normalize('NFKC'), kind = $('#apKind', sheet).value;
    if (pw !== pw2) { toast('2回入れたパスワードが違います'); return; }
    try {
      const r = await api('/api/admin/passwords', { method: 'POST', json: { kind, password: pw } });
      if (r.token) { state.token = r.token; store.set('token', r.token); }
      closeSheet(); toast(kind === 'invite' ? '招待のパスワードを変えました' : '管理者のパスワードを変えました', 3500);
    } catch (ex) { toast(ex.message, 3500); }
  }));
}
// まだ自分のパスワードを決めていない人に、一度だけお知らせ
function nudgePassword() {
  if (state.role !== 'member' || state.config.hasPassword !== false || store.get('pwNudged')) return;
  store.set('pwNudged', 1);
  setTimeout(() => toast('自分のパスワードを決めましょう', 8000, () => passwordSheet(false)), 4000);
}

// ---------- 鍵（公開範囲）を選ぶ ----------
async function visSheet({ title, current, onSave, okLabel = '決定', top = false }) {
  let groups = [], names = [];
  try { [groups, names] = await Promise.all([api('/api/groups').then((r) => r.groups), api('/api/people/names').then((r) => r.names)]); }
  catch (e) { toast(e.offline ? 'オフラインのため、電波があるときにしてください' : e.message); return; }
  let sel = current?.vis ? (current.vis === 'group' ? 'g:' + current.vis_group : current.vis) : 'all';
  let picked = new Set(Array.isArray(current?.vis_names) ? current.vis_names : (() => { try { return JSON.parse(current?.vis_names || '[]'); } catch { return []; } })());
  // プロジェクトの中では「全員」はプロジェクトのメンバー全員。選べる人もメンバーの中から
  const pm = !top && state.project?.members ? state.project : null;
  if (pm) groups = groups.filter((g) => g.members.every((m) => pm.members.includes(m)));
  const others = names.filter((n) => n !== state.name && (!pm || pm.members.includes(n)));
  const opt = (v, ic, ttl, sub) => `<button type="button" class="vis-opt${sel === v ? ' on' : ''}" data-v="${esc(v)}"><span class="vo-ic">${ic}</span><span class="vo-t">${ttl}${sub ? `<span class="sub">${sub}</span>` : ''}</span><span class="vo-r"></span></button>`;
  const draw = (sheet) => {
    sheet.querySelector('.vis-body').innerHTML = `
      ${opt('all', ICON.globe, '全員', pm ? `${esc(pm.name)}のメンバー ${pm.members.length}人` : '')}
      ${opt('me', ICON.lock, '自分', '')}
      ${groups.map((g) => `<div class="vis-g">${opt('g:' + g.id, ICON.users, `${esc(g.name)}のみ`, `${g.members.length}人：${esc(g.members.slice(0, 6).join('・'))}${g.members.length > 6 ? ' ほか' : ''}`)}${g.created_by === state.name || state.role === 'admin' ? `<button type="button" class="vis-ge" data-ge="${esc(g.id)}" aria-label="グループの編集">${ICON.edit}</button>` : ''}</div>`).join('')}
      <button type="button" class="vis-opt add" data-newgroup>＋ グループの作成</button>
      ${opt('people', ICON.people, top ? 'メンバーを選ぶ' : '選んだ人', picked.size ? esc([...picked].join('・')) : '')}
      ${sel === 'people' ? `<div class="pick-people">${others.map((n) => `<button type="button" class="pp${picked.has(n) ? ' on' : ''}" data-pp="${esc(n)}">${avatarHtml(n, 'xs')}${esc(n)}</button>`).join('') || '<p class="muted small">まだほかの人がいません</p>'}</div>` : ''}`;
  };
  const labelOf = () => sel === 'all' ? '全員' : sel === 'me' ? `${state.name}のみ` : sel === 'people' ? ([state.name, ...picked].length <= 3 ? `${[state.name, ...picked].join('・')}のみ` : `${picked.size + 1}人のみ`) : `${groups.find((g) => 'g:' + g.id === sel)?.name || 'グループ'}のみ`;
  openSheet(`
    <h2>${esc(title)}</h2>
    <div class="vis-body"></div>
    <button class="btn primary wide" id="visOk" style="margin-top:12px">${okLabel}</button>`,
  (sheet) => {
    draw(sheet);
    sheet.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      b.blur();
      if (b.dataset.v) { sel = b.dataset.v; draw(sheet); return; }
      if (b.dataset.pp) { const n = b.dataset.pp; picked.has(n) ? picked.delete(n) : picked.add(n); draw(sheet); return; }
      if (b.dataset.ge) {
        const keep = sel === 'people' ? { vis: 'people', vis_names: [...picked] } : sel.startsWith('g:') ? { vis: 'group', vis_group: sel.slice(2) } : sel === 'me' ? { vis: 'me' } : null;
        await groupEditor(groups.find((g) => g.id === b.dataset.ge), names);
        visSheet({ title, current: keep, onSave, okLabel, top });
        return;
      }
      if (b.dataset.newgroup !== undefined) {
        // グループを作ったら、この画面に戻って新しいグループを選んだ状態にする
        const keep = sel === 'people' ? { vis: 'people', vis_names: [...picked] } : sel.startsWith('g:') ? { vis: 'group', vis_group: sel.slice(2) } : sel === 'me' ? { vis: 'me' } : null;
        const g = await groupEditor(null, names);
        visSheet({ title, current: g ? { vis: 'group', vis_group: g.id } : keep, onSave, okLabel, top });
        return;
      }
      if (b.id === 'visOk') {
        if (sel === 'people' && !picked.size) { toast('見られる人を選んでください'); return; }
        const v = sel === 'all' ? null : sel === 'me' ? { vis: 'me' } : sel === 'people' ? { vis: 'people', vis_names: [...picked] } : { vis: 'group', vis_group: sel.slice(2) };
        const label = labelOf();
        closeSheet();
        onSave(v, label);
      }
    });
  });
}
// 共有メンバー：選んだ人は、このフォルダ（もの）から下だけを見られる
// リンクから開いたとき（劇団員以外の人）：見られればそのまま開く。見られなければリクエスト
async function openByLink(id, action) {
  let r;
  try { r = await api('/api/access/' + encodeURIComponent(id)); }
  catch (e) { toast(/見つかりません/.test(e.message) ? 'もう削除されています' : e.message); return; }
  if (r.can) { goToItem(id, action); return; }
  const ttl = r.name ? `「${esc(r.name)}」` : 'このフォルダ';
  openSheet(`
    <h2>${ttl}</h2>
    <button class="btn primary wide" id="reqGo" ${r.pending ? 'disabled' : ''}>${r.pending ? 'リクエスト中' : '閲覧リクエスト'}</button>`,
  (sheet) => sheet.querySelector('#reqGo').addEventListener('click', async (e) => {
    const b = e.currentTarget; b.blur(); b.disabled = true;
    try { await api('/api/access/' + encodeURIComponent(id), { method: 'POST' }); b.textContent = 'リクエスト中'; toast('リクエストしました。承認されると見られるようになります', 3500); }
    catch (ex) { b.disabled = false; toast(ex.offline ? 'オフラインのため、電波があるときにしてください' : ex.message); }
  }));
}
// 鍵がかかっていて見られないものを開いたとき：見たい、と劇団員にリクエストする
async function lockedSheet(it) {
  let r;
  try { r = await api('/api/access/' + encodeURIComponent(it.id)); }
  catch (e) { toast(/見つかりません/.test(e.message) ? 'もう削除されています' : e.offline ? 'オフラインのため、電波があるときにしてください' : e.message); return; }
  if (r.can) { load(true); return; }   // 見られるようになっていたら、開き直す
  openSheet(`
    <h2>${esc(it.name)}</h2>
    <p class="lock-line">${ICON.lock}<span>${esc(it.vis_label || '鍵つき')}</span></p>
    <button class="btn primary wide" id="reqGo" ${r.pending ? 'disabled' : ''}>${r.pending ? 'リクエスト中' : '閲覧リクエスト'}</button>`,
  (sheet) => sheet.querySelector('#reqGo').addEventListener('click', async (e) => {
    const b = e.currentTarget; b.blur(); b.disabled = true;
    try { await api('/api/access/' + encodeURIComponent(it.id), { method: 'POST' }); b.textContent = 'リクエスト中'; toast('リクエストしました。承認されると見られるようになります', 3500); }
    catch (ex) { b.disabled = false; toast(ex.offline ? 'オフラインのため、電波があるときにしてください' : ex.message); }
  }));
}
// 劇団員：見る権限のリクエストを承認する
async function requestsSheet() {
  let list;
  try { list = (await api('/api/access-requests')).requests; }
  catch (e) { toast(e.message); return; }
  state.reqCount = list.length;
  openSheet(`
    <h2>閲覧リクエスト</h2>
    <div class="acc-list">${list.map((r) => `
      <div class="mem">${avatarHtml(r.name, 'xs')}<strong>${esc(r.name)}</strong><span class="small">${TYPE_TEXT[r.item_type] || ''}「${esc(r.item_name || '')}」</span><span class="mem-scope"><button class="chip" data-rq="${r.id}" data-ok="0">却下</button><button class="chip on" data-rq="${r.id}" data-ok="1">承認</button></span></div>`).join('') || '<p class="muted small">リクエストはありません</p>'}</div>`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-rq]'); if (!b) return;
    b.blur();
    try { await api('/api/access-requests/' + b.dataset.rq, { method: 'POST', json: { ok: b.dataset.ok === '1' } }); toast(b.dataset.ok === '1' ? '承認しました' : '却下しました'); requestsSheet(); }
    catch (ex) { toast(ex.message); }
  }));
}
// グループを作る・直す（名前と、入る人を選ぶ）
function groupEditor(g, names) {
  return new Promise((resolve) => {
    const members = new Set(g ? g.members : [state.name]);
    const draw = (sheet) => { sheet.querySelector('.ge-people').innerHTML = names.map((n) => `<button type="button" class="pp${members.has(n) ? ' on' : ''}" data-pp="${esc(n)}">${avatarHtml(n, 'xs')}${esc(n)}</button>`).join(''); };
    let done = false;
    openSheet(`
      <h2>${g ? 'グループの編集' : '新しいグループ'}</h2>
      <input id="geName" type="text" maxlength="30" placeholder="グループ名" value="${esc(g?.name || '')}">
      <p class="small muted" style="margin:10px 0 6px">入る人</p>
      <div class="pick-people ge-people"></div>
      <div class="row" style="margin-top:14px;justify-content:flex-end">${g ? '<button class="btn ghost danger-text" id="geDel" style="margin-right:auto">グループを削除</button>' : ''}<button class="btn ghost" data-close>キャンセル</button><button class="btn primary" id="geOk">保存</button></div>`,
    (sheet) => {
      draw(sheet);
      sheet.addEventListener('click', async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        b.blur();
        if (b.dataset.pp) { const n = b.dataset.pp; members.has(n) ? members.delete(n) : members.add(n); draw(sheet); return; }
        if (b.id === 'geDel') {
          if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = '削除する'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = 'グループを削除'; } }, 3000); return; }
          try { await api('/api/groups/' + g.id, { method: 'DELETE' }); done = true; closeSheet(); toast('削除しました', 4000); resolve(null); } catch (ex) { toast(ex.message); }
          return;
        }
        if (b.id === 'geOk') {
          const name = $('#geName', sheet).value.normalize('NFKC').trim();
          if (!name) { toast('グループ名を入力してください'); return; }
          try {
            const r = g ? await api('/api/groups/' + g.id, { method: 'PATCH', json: { name, members: [...members] } }) : await api('/api/groups', { method: 'POST', json: { name, members: [...members] } });
            done = true; closeSheet(); toast(g ? 'グループを直しました' : `グループ「${name}」を作りました`); resolve(r.group);
          } catch (ex) { toast(ex.message); }
        }
      });
    });
    const iv = setInterval(() => { if ($('#sheetWrap').hidden) { clearInterval(iv); if (!done) resolve(null); } }, 300);
  });
}
// ---------- ブックマーク（自分） ----------
async function loadBms() {
  try { const r = await api('/api/bookmarks/ids'); state.bms = new Set(r.ids); store.set('bms', r.ids); } catch {}
}
async function toggleBookmark(it) {
  const on = !state.bms.has(it.id);
  try {
    await api('/api/bookmarks/' + it.id, { method: on ? 'PUT' : 'DELETE' });
    if (on) state.bms.add(it.id); else state.bms.delete(it.id);
    store.set('bms', [...state.bms]);
    paintVBm();
    if (state.mode === 'bookmarks' && !on) load(true); else render();
    toast(on ? 'ブックマークしました' : 'ブックマークを解除しました', 2600, on ? () => { location.hash = '#/bookmarks'; } : null);
  } catch (e) { toast(e.offline ? 'オフラインのため、電波があるときにしてください' : e.message); }
}
function paintVBm() {
  const b = $('#vBm'); const it = viewerList[viewerIdx]; if (!b || !it) return;
  const on = state.bms.has(it.id);
  b.classList.toggle('on', on); b.setAttribute('aria-label', on ? 'ブックマークを解除' : 'ブックマーク');
}

// ---------- アルバム一覧 ----------
// アルバムの表紙：中の写真がじわじわ切り替わる（カードごとに少しずつずらす）
let chekiTimer = 0;
function chekiTick() {
  clearInterval(chekiTimer);
  chekiTimer = setInterval(() => {
    if (document.hidden || state.mode !== 'albums') return;
    const packs = [...document.querySelectorAll('.cheki-pics')].filter((p) => p.children.length > 1);
    packs.forEach((p, k) => {
      p._t = (p._t || 0) + 1;
      if ((p._t + k) % 3) return;
      const imgs = [...p.children], i = imgs.findIndex((x) => x.classList.contains('on'));
      imgs[i]?.classList.remove('on'); imgs[(i + 1) % imgs.length].classList.add('on');
    });
  }, 1600);
}
function renderAlbums() {
  const pen = penWritten !== 'albums' && (state.albums || []).length > 0; if (pen) penWritten = 'albums';   // 一覧が届いてから1回だけ書く
  // 中身が同じなら描き直さない（書いている途中の字が消えたり、カクついたりしないように）
  const sig = JSON.stringify((state.albums || []).map((a) => [a.id, a.name, a.n, a.cover, a.covers, a.adders])) + state.sort + state.view;
  if (!pen && sig === albumsSig && $('#list .card.cheki, #list .empty')) return;
  albumsSig = sig;
  $('#list').classList.remove('lal');   // アルバムの中の並べ方を残さない（表示の大きさが変わらないように）
  setTimeout(chekiTick, 0);
  renderSide();
  $('#filters').classList.add('albums-mode');
  document.body.classList.add('albums-page');
  $('#crumbs').innerHTML = '<button>アルバム</button>';
  $('#backBtn').hidden = true;   // 下のタブで移動できるので、戻るは出さない
  $('#albumChip')?.classList.add('on');
  const list = $('#list');
  const as = state.albums || [];
  list.innerHTML = `<div class="section-label">アルバム（${as.length}）</div>` + as.map((a) => `
    <div class="card album cheki" data-album="${a.id}" role="button" tabindex="0">
      <div class="thumb">${a.cover ? `<span class="cheki-pics">${(a.covers ? a.covers.split('\n') : [a.cover]).filter(Boolean).map((u, k) => `<img class="${k ? '' : 'on'}" src="${esc(cardThumb({ type: /ytimg/.test(u) ? 'video' : 'image', thumb_url: u }))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">`).join('')}</span>` : `<div class="album-empty">${ICON.album.replace('type-ic album', '')}</div>`}<span class="badge">${a.n} 件</span><span class="cheki-cap" data-arename="${a.id}"><span class="cc-t">${esc(a.name)}</span></span></div>
      <div class="cheki-info"><div class="cheki-who">${(a.adders || a.created_by || '').split('\n').filter(Boolean).map((n) => `<span class="cw">${avatarHtml(n, 'xs')}<span>${esc(n)}</span></span>`).join('')}</div><button class="icon-btn more" data-amore="${a.id}" aria-label="${esc(a.name)} のメニュー">${ICON.more}</button></div>
    </div>`).join('');
  paintHere();
  fitCaps(pen);
}
// アルバムの名前は、枠の中に必ず全部入るように字の大きさを合わせる（2段・3段にもなる）
// チェキの名前を、1文字ずつ線をなぞって書いていくように出す（字の輪郭を線で描いてから、中を塗る）
function writeCap(cap, t, fs) {
  const name = t.textContent, chars = [...name];
  t.innerHTML = chars.map((c) => `<span>${esc(c)}</span>`).join('');
  // 位置は傾きの影響を受けない offset で測る（チェキは少し傾いているため）
  const cr = { width: cap.clientWidth, height: cap.clientHeight };
  const spans = [...t.children].map((sp) => ({ c: sp.textContent, r: { left: sp.offsetLeft, top: sp.offsetTop, height: sp.offsetHeight } }));
  t.textContent = name;
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'cc-draw'); svg.setAttribute('width', cr.width); svg.setAttribute('height', cr.height);
  // 何文字でも1.5秒以内に書き終わるように、字と字の間隔を決める
  const n = spans.filter((x) => x.c.trim()).length, step = Math.min(0.12, 0.65 / Math.max(1, n - 1));
  let i = 0;
  for (const { c, r } of spans) {
    if (!c.trim()) continue;
    const tx = document.createElementNS(NS, 'text');
    tx.textContent = c;
    tx.setAttribute('x', r.left); tx.setAttribute('y', r.top + r.height * 0.8);
    tx.style.fontSize = fs + 'px'; tx.style.setProperty('--d', (i * step + 0.15).toFixed(3) + 's');
    svg.appendChild(tx); i++;
  }
  // 書き終わっても入れ替えない（入れ替えると字がわずかに動いてカクつくため）。描いた字をそのまま残す
  t.classList.add('drawing'); cap.appendChild(svg);
}
function fitCaps(pen = false) {
  // 書く演出は、字の形（フォント）が届いてから始める。途中で字の形が変わってカクつかないように
  if (pen && document.fonts?.load) {
    const names = [...document.querySelectorAll('.cheki-cap .cc-t')].map((t) => t.textContent).join('');
    Promise.race([document.fonts.load("20px 'Stick'", names || 'あ'), new Promise((r) => setTimeout(r, 600))]).then(() => fitCapsNow(true), () => fitCapsNow(true));
    return;
  }
  fitCapsNow(pen);
}
let capsDrawUntil = 0;
function fitCapsNow(pen) {
  requestAnimationFrame(() => {
    if (!pen && performance.now() < capsDrawUntil) return;   // 書いている最中は、字の大きさを測り直さない
    const caps = [...document.querySelectorAll('.cheki-cap')]; if (!caps.length) return;
    if (pen) capsDrawUntil = performance.now() + 1600;
    if (!pen) for (const cap of caps) { cap.querySelector('.cc-draw')?.remove(); cap.querySelector('.cc-t')?.classList.remove('drawing'); }
    // 字の大きさは全部そろえる。「Tシャツデザイン案」がちょうど1行に入る大きさを基準にする
    const cap0 = caps[0], probe = document.createElement('span');
    probe.className = 'cc-t one'; probe.style.letterSpacing = '-0.06em'; probe.textContent = 'Tシャツデザイン案'; probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
    cap0.appendChild(probe);
    let base = 24; probe.style.fontSize = base + 'px';
    while (base > 10 && probe.scrollWidth > cap0.clientWidth) { base -= 0.5; probe.style.fontSize = base + 'px'; }
    probe.remove();
    for (const cap of caps) {
      const t = cap.querySelector('.cc-t'); if (!t) continue;
      t.classList.remove('one'); let fs = base; t.style.fontSize = fs + 'px';
      // 長い名前は折り返す。それでも枠に入らないときだけ小さくする
      while (fs > 8 && (t.scrollHeight > cap.clientHeight + 1 || t.scrollWidth > cap.clientWidth + 1)) { fs -= 0.5; t.style.fontSize = fs + 'px'; }
      if (pen && !t.closest('.renaming')) writeCap(cap, t, fs);
    }
  });
}
addEventListener('resize', () => { if (state.mode === 'albums') fitCaps(); });
document.fonts?.addEventListener?.('loadingdone', () => { if (state.mode === 'albums' && !document.querySelector('.cc-draw')) fitCaps(); });
async function createAlbum(addItem = null) {
  const name = await dialog({ title: '新しいアルバム', input: '', ok: '作成' });
  if (!name) return null;
  try {
    const { album } = await api('/api/albums', { method: 'POST', json: { name } });
    if (addItem) { await api(`/api/albums/${album.id}/items`, { method: 'POST', json: { item_ids: [].concat(addItem).map((x) => x.id) } }); toast(`「${album.name}」を作って入れました`, 3000, () => { location.hash = '#/a/' + album.id; }); }
    else { toast('アルバムを作りました'); location.hash = '#/a/' + album.id; }
    if (state.mode === 'albums') load(true);
    return album;
  } catch (e) { toast(e.offline ? 'オフラインのため、電波があるときにしてください' : e.message); return null; }
}
// アルバムの名前を、写真の枠の中でその場で書き換える（⋮ の「名前を変更」から）
function editAlbumCap(ar) {
  if (!ar || ar.querySelector('input')) return;
  const a = (state.albums || []).find((x) => x.id === ar.dataset.arename); if (!a) return;
  ar.closest('.card')?.classList.add('renaming');
  ar.innerHTML = `<input class="cheki-in" value="${esc(a.name)}" maxlength="80" enterkeyhint="done" autocomplete="off">`;
  const inp = ar.firstElementChild; inp.focus(); inp.select();
  let done = false;
  const finish = async (save) => {
    if (done) return; done = true;
    const v = inp.value.normalize('NFC').trim();
    const show = (n) => { ar.closest('.card')?.classList.remove('renaming'); ar.innerHTML = `<span class="cc-t">${esc(n)}</span>`; fitCaps(); };
    show(save && v ? v : a.name);
    if (!save || !v || v === a.name) return;
    try { await api('/api/albums/' + a.id, { method: 'PATCH', json: { name: v } }); a.name = v; } catch (ex) { show(a.name); toast(ex.message); }
  };
  inp.addEventListener('keydown', (k) => { if (k.key === 'Enter' && !k.isComposing) { k.preventDefault(); finish(true); } if (k.key === 'Escape') finish(false); });
  inp.addEventListener('blur', () => finish(true));
  inp.addEventListener('click', (k) => k.stopPropagation());
}
function albumMenu(a, anchor) {
  if (!a) return;
  const show = anchor ? (h, m) => openPopover(anchor, h, m) : openSheet;
  const close = anchor ? closePopover : closeSheetReal;
  show(`
    <h2 class="pop-title">${esc(a.name)}</h2>
    <button class="menu-item" data-a="rename"><span class="ic">${ICON.edit}</span><span>名前を変更</span></button>
    <button class="menu-item" data-a="line"><span class="ic">${ICON.share}</span><span>共有</span></button>
    <button class="menu-item danger" data-a="delete"><span class="ic">${ICON.trash}</span><span>アルバムを削除</span></button>`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-a]')?.dataset.a; if (!act) return;
    close();
    if (act === 'line') shareItem(a.id, a.name);
    if (act === 'rename') {
      const cap = document.querySelector(`.cheki-cap[data-arename="${CSS.escape(a.id)}"]`);
      if (cap) { setTimeout(() => editAlbumCap(cap), 60); return; }   // 一覧ではチェキの枠の中で書き換える
      const v = await dialog({ title: 'アルバム名を変更', input: a.name, ok: '保存' });
      if (v && v !== a.name) { try { await api('/api/albums/' + a.id, { method: 'PATCH', json: { name: v } }); toast('名前を変更しました'); load(true); } catch (ex) { toast(ex.message); } }
    }
    if (act === 'delete') {
      const yes = await dialog({ title: `アルバム「${a.name}」を削除しますか？`, message: 'アルバムだけが消えます。中の写真・動画・ファイルは元のフォルダに残ります。', ok: '削除', danger: true });
      if (yes) { try { await api('/api/albums/' + a.id, { method: 'DELETE' }); toast('アルバムを削除しました'); if (state.mode === 'album') location.hash = '#/albums'; else load(true); } catch (ex) { toast(ex.message); } }
    }
  }));
}
// 「アルバムに追加」：アルバムを選ぶ（なければ作る）
async function albumPicker(target) {
  const list = [].concat(target), it = list[0];
  let as;
  try { as = (await api('/api/albums')).albums; }
  catch (e) { toast(e.offline ? 'オフラインのため、電波があるときにしてください' : e.message); return; }
  openSheet(`
    <h2>${list.length > 1 ? `${list.length}件` : `「${esc(it.name)}」`}をアルバムに追加</h2>
    <div class="album-pick">${as.map((a) => `<button type="button" data-pick="${a.id}">${a.cover ? `<img src="${esc(cardThumb({ type: /ytimg/.test(a.cover) ? 'video' : 'image', thumb_url: a.cover }))}" alt="" referrerpolicy="no-referrer">` : `<span class="ap-ic">${ICON.album.replace('type-ic album', '')}</span>`}<span class="ap-name">${esc(a.name)}</span><span class="small muted">${a.n} 件</span></button>`).join('')}</div>
    <button class="btn primary wide" id="apNew">＋ 新しいアルバムに追加</button>`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pick]');
    if (b) {
      b.blur(); closeSheet();
      const a = as.find((x) => x.id === b.dataset.pick);
      try {
        const r = await api(`/api/albums/${a.id}/items`, { method: 'POST', json: { item_ids: list.map((x) => x.id) } });
        if (list.length > 1) endSelect();
        toast(r.added ? (list.length > 1 ? `${r.added}件を「${a.name}」に入れました` : `「${a.name}」に入れました`) : `もう「${a.name}」に入っています`, 3000, () => { location.hash = '#/a/' + a.id; });
      } catch (ex) { toast(ex.message); }
      return;
    }
    if (e.target.closest('#apNew')) { closeSheet(); createAlbum(list.length > 1 ? list : it).then((al) => { if (al && list.length > 1) endSelect(); }); }
  }));
}

// 一覧のサムネイルは小さい版（YouTube は 320px の mqdefault）
// 一度読み込めたサムネイルは覚えておき、描き直しても読み込み中の表示を出さない
const THUMBS_OK = window.__thumbsOk = new Set();   // この画面で読み込めたもの（すぐ出せるので、読み込み中の表示を出さない）

window.__thumbOk = (img) => {
  img.parentNode?.classList.add('ld');
  const u = img.getAttribute('src'); if (!u || THUMBS_OK.has(u)) return;
  THUMBS_OK.add(u);
};
const cardThumb = (it) => (it.type === 'video' ? String(it.thumb_url || '').replace('/hqdefault.jpg', '/mqdefault.jpg') : it.thumb_url);
// 鍵：見られない人には中身を出さず、だれが見られるかだけ出す
function lockedCardHtml(it) {
  const label = esc(it.vis_label || '鍵つき');
  const meta = `${it.added_by ? avatarHtml(it.added_by, 'xs') + esc(it.added_by) + ' · ' : ''}${fmtDate(it.created_at)}`;
  const info = `<div class="info">${it.type === 'folder' ? (it.proj ? ICON.project : ICON.folder) : ICON.lock}<div class="ttl"><div class="name">${esc(it.name)}<span class="lock-tag">${ICON.lock}${label}</span></div><div class="meta">${meta}</div></div>${state.role === 'admin' ? `<button class="icon-btn more" data-more="${it.id}" aria-label="${esc(it.name)} のメニュー">${ICON.more}</button>` : ''}</div>`;
  if (it.type === 'folder') return `<div class="card folder locked" data-id="${it.id}" role="button" tabindex="0">${info}</div>`;
  return `<div class="card locked" data-id="${it.id}" role="button" tabindex="0"><div class="thumb"><div class="lock-thumb">${ICON.lock}<span>${label}</span></div></div>${info}</div>`;
}
const lockBadge = (it) => (it.vis ? `<span class="lock-badge" title="${esc(it.vis_label || '')}">${ICON.lock}${esc(it.vis_label || '鍵つき')}</span>` : '');
// 読み込み中：その場で照準がくるくる回る（文字は出さない）
const LOAD_SCOPE = `<span class="load-scope" aria-label="読み込み中"><svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="13"/><circle cx="30" cy="30" r="2.2" class="dot"/><path d="M30 10v9M30 41v9M10 30h9M41 30h9"/><path class="ring" d="M30 7a23 23 0 0 1 23 23M30 53A23 23 0 0 1 7 30"/></svg></span>`;
// サムネイルの読み込み中：UFO の照準が獲物を探す
const UFO_SCAN = `<span class="ufo-scan" aria-hidden="true"><svg viewBox="0 0 60 60"><g class="ufo-ret"><circle cx="30" cy="30" r="13" /><circle cx="30" cy="30" r="2.2" class="dot"/><path d="M30 10v9M30 41v9M10 30h9M41 30h9"/><path class="ring" d="M30 7a23 23 0 0 1 23 23M30 53A23 23 0 0 1 7 30"/></g></svg></span>`;
// 音源：レコードの見た目（ラベルの色は音源ごとに決まる）
const recHue = (it) => [...String(it.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
const recHtml = (it, cls = '') => `<div class="rec ${cls}" style="--lbl: hsl(${recHue(it)} 70% 55%)"><div class="rec-lbl"><span>${esc(String(it.name).replace(/\.[A-Za-z0-9]{1,6}$/, ''))}</span></div></div>`;
const DISC_IC = '<svg viewBox="0 0 24 24" class="type-ic file fk-audio disc-ic"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.6"/><path d="M12 6.2a5.8 5.8 0 0 1 5.8 5.8"/></svg>';
// 音源の再生ボタンと再生位置（iPhone でも必ず出るよう、自分で描く）
const AP_HTML = `<div class="ap"><button type="button" class="ap-play" aria-label="再生">${'<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>'}</button><span class="ap-t">0:00</span><input type="range" class="ap-seek" min="0" max="1000" value="0" aria-label="再生位置"><span class="ap-d">--:--</span><button type="button" class="ap-loop" aria-label="ループ再生" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/></svg><span>ループ</span></button></div><audio preload="metadata" playsinline></audio>`;
const apFmt = (t) => (isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '--:--');
// レコード：本当に音が出ているときだけ回す（再生を押しても、読み込み中や再生できないときは回さない）
// 再生中の音は1つだけ。画面を閉じたり隣へ行ったりしたら、必ず止める（消した後も裏で鳴り続けないように）
let curAudio = null;
function stopMedia() {
  const list = [...document.querySelectorAll('#vStage audio')]; if (curAudio) list.push(curAudio);
  for (const m of list) { try { m.pause(); m.removeAttribute('src'); m.load(); } catch {} }
  curAudio = null;
}
function mountRecord(cur) {
  const au = cur.querySelector('audio'), recW = cur.querySelector('.rec-wrap');
  const pb = cur.querySelector('.ap-play'), sk = cur.querySelector('.ap-seek'), tt = cur.querySelector('.ap-t'), dd = cur.querySelector('.ap-d');
  const PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>', PAUSE = '<svg viewBox="0 0 24 24"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
  if (curAudio && curAudio !== au) { try { curAudio.pause(); } catch {} }
  curAudio = au;
  let seeking = false, moving = false, prevT = 0;
  // ボタンの見た目とレコードの回転は「実際に再生位置が進んでいるか」で決める。準備中はボタンの中で照準を回す
  const paint = () => {
    const playing = !au.paused && !au.ended && moving;
    const busy = !au.paused && !au.ended && !moving;
    if (pb) { const k = busy ? 'b' : playing ? 'p' : 's'; if (pb.dataset.k !== k) { pb.dataset.k = k; pb.innerHTML = k === 'b' ? LOAD_SCOPE : k === 'p' ? PAUSE : PLAY; } pb.classList.toggle('busy', busy); }
    recW?.classList.toggle('on', playing);
  };
  const fail = (x) => { const st = cur.querySelector('.av-st'); if (st) st.textContent = '再生できませんでした'; if (x) logError('audio-play', x?.message || x); paint(); };
  const toggle = (e) => {
    e?.stopPropagation();
    if (!au.getAttribute('src')) { au.dataset.want = au.dataset.want ? '' : '1'; if (pb) { pb.dataset.k = au.dataset.want ? 'b' : 's'; pb.innerHTML = au.dataset.want ? LOAD_SCOPE : PLAY; } return; }
    if (au.paused || au.ended) { moving = false; au.play().catch((x) => { if (x?.name !== 'AbortError') fail(x); else paint(); }); }
    else au.pause();
    paint();
  };
  pb?.addEventListener('click', toggle);
  recW?.addEventListener('click', toggle);
  // ループ再生（端末ごとに覚える）
  const lp = cur.querySelector('.ap-loop');
  const paintLoop = () => { const on = !!store.get('apLoop'); au.loop = on; lp?.classList.toggle('on', on); lp?.setAttribute('aria-pressed', on ? 'true' : 'false'); };
  paintLoop();
  lp?.addEventListener('click', (e) => { e.stopPropagation(); e.currentTarget.blur(); store.set('apLoop', !store.get('apLoop')); paintLoop(); });
  au.addEventListener('loadedmetadata', () => { if (dd) dd.textContent = apFmt(au.duration); });
  au.addEventListener('timeupdate', () => {
    if (!au.paused && au.currentTime > prevT && !seeking) moving = true;
    prevT = au.currentTime;
    if (tt) tt.textContent = apFmt(au.currentTime);
    if (sk && !seeking && au.duration) { sk.value = Math.round(au.currentTime / au.duration * 1000); sk.style.setProperty('--p', sk.value / 10 + '%'); }
    paint();
  });
  ['play', 'pause', 'ended', 'waiting', 'stalled', 'emptied', 'abort', 'seeking'].forEach((ev) => au.addEventListener(ev, () => { moving = false; prevT = au.currentTime; paint(); }));
  au.addEventListener('error', () => { if (!au.getAttribute('src')) return; fail(); logError('audio-error', `code=${au.error?.code}`); });
  sk?.addEventListener('input', () => { seeking = true; sk.style.setProperty('--p', sk.value / 10 + '%'); if (tt && au.duration) tt.textContent = apFmt(sk.value / 1000 * au.duration); });
  sk?.addEventListener('change', () => { if (au.duration) au.currentTime = sk.value / 1000 * au.duration; seeking = false; });
}
const FOLDER_COLORS = ['', '#ff4d6d', '#ff9f1c', '#ffd60a', '#2ec4b6', '#4cc9f0', '#7b6cff', '#c77dff', '#f5f5f5', '#8d99ae'];
const folderIcon = (it) => {
  if (it.icon) return `<img class="type-ic folder ficon" src="/api/folder-icon/${it.id}?k=${encodeURIComponent(it.icon)}" alt="" draggable="false">`;
  const base = it.proj ? ICON.project : ICON.folder, cls = it.proj ? 'class="type-ic folder proj"' : 'class="type-ic folder"';
  return it.color ? base.replace(cls, `${cls} style="color:${it.color};fill:${it.color}"`) : base;
};
function cardHtml(it) {
  if (it.locked) return lockedCardHtml(it);
  const meta = it.type === 'folder' ? '' : `${it.added_by ? avatarHtml(it.added_by, 'xs') + esc(it.added_by) + ' · ' : ''}${fmtDate(it.created_at)}${it.type === 'file' && it.size ? ' · ' + fmtSize(it.size) : ''}`;
  const info = `<div class="info"><span class="ipick" data-pick>${IOS ? '<input type="checkbox" switch class="hap-under" tabindex="-1" aria-hidden="true">' : ''}${isAudio(it) ? DISC_IC : it.type === 'file' ? ICON.file.replace('type-ic file', 'type-ic file fk-' + fileKind(it)) : it.type === 'folder' ? folderIcon(it) : (ICON[it.type] || ICON.file)}</span><div class="ttl"><div class="name"><span class="nm">${esc(it.name)}</span></div><div class="meta">${meta}</div></div>
    <button class="icon-btn more" data-more="${it.id}" aria-label="${esc(it.name)} のメニュー">${ICON.more}</button></div>`;
  const nw = isNew(it);
  const bmk = state.bms.has(it.id) ? `<span class="bm-flag" title="ブックマーク">${ICON.bookmark}</span>` : '';
  if (it.type === 'folder') return `<div class="card folder${it.pinned_at ? ' pinned' : ''}${nw ? ' is-new' : ''}" data-id="${it.id}"${nw ? ` data-newk="${esc(shownKey(it))}"` : ''} role="button" tabindex="0">${info.replace('</div><div class="meta"></div>', (nw ? NEW_TAG : '') + (bmk ? `<span class="bm-inline">${ICON.bookmark}</span>` : '') + (it.vis ? `<span class="lock-tag">${ICON.lock}${esc(it.vis_label || '')}</span>` : '') + '</div>')}</div>`;
  if (it.host === 'cosense') { if (it.preview == null) csNeedPreview(it); return `<div class="card file cs-card${nw ? ' is-new' : ''}" data-id="${it.id}"${nw ? ` data-newk="${esc(shownKey(it))}"` : ''} role="button" tabindex="0">
    <div class="thumb">${nw ? NEW_TAG : ''}${bmk}${lockBadge(it)}<div class="cs-paper"><b>${esc(it.host_id || it.name)}</b>${esc(it.preview || '').split('\n').map((l) => `<span>${l || '&nbsp;'}</span>`).join('')}</div>${socBadge(it)}</div>${info}</div>`; }
  if (it.type === 'file') return `<div class="card file${nw ? ' is-new' : ''}" data-id="${it.id}"${nw ? ` data-newk="${esc(shownKey(it))}"` : ''} role="button" tabindex="0">
    <div class="thumb">${nw ? NEW_TAG : ''}${bmk}${lockBadge(it)}<div class="file-thumb ft-${fileKind(it)}"><span class="ft-name">${esc(String(it.name).replace(/\.[A-Za-z0-9]{1,6}$/, ''))}</span><span class="file-ext">${esc(fileExt(it))}</span></div>${it.host === 'audiocom' ? '' : isLink(it) ? (it.thumb_url ? `<img class="fthumb" src="${esc(it.thumb_url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : '') : `<img class="fthumb" src="https://drive.google.com/thumbnail?id=${encodeURIComponent(it.host_id)}&sz=w400" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">`}${socBadge(it)}</div>${info}</div>`;
  const badge = socBadge(it);
  return `<div class="card${nw ? ' is-new' : ''}" data-id="${it.id}"${nw ? ` data-newk="${esc(shownKey(it))}"` : ''} role="button" tabindex="0">
    <div class="thumb ufo-load${THUMBS_OK.has(cardThumb(it)) ? ' ld' : ''}">${UFO_SCAN}${nw ? NEW_TAG : ''}${bmk}${lockBadge(it)}<img src="${esc(cardThumb(it))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="__thumbOk(this)" onerror="this.style.visibility='hidden';this.parentNode.classList.add('ld')">${badge}</div>${info}</div>`;
}

const qThumbs = new Map();
function pendingCardHtml(q) {
  let thumb = '';
  if (q.kind === 'image' && q.file) {
    if (!qThumbs.has(q.id)) { try { qThumbs.set(q.id, URL.createObjectURL(q.file)); } catch { qThumbs.set(q.id, ''); } }
    thumb = qThumbs.get(q.id);
  }
  const label = q.kind === 'link' ? '登録待ち' : '送信待ち';
  return `<div class="card pending" data-q="${q.id}" role="button" tabindex="0">
    <div class="thumb">${thumb ? `<img src="${thumb}" alt="">` : `<div class="pend-ic">${ICON[q.type] || ICON.file}</div>`}<span class="badge wait">${ICON.clock}${label}</span></div>
    <div class="info">${ICON[q.type] || ICON.file}<div class="ttl"><div class="name">${esc(q.name)}</div><div class="meta">${esc(q.by || '')} · ${fmtDate(q.created_at)}</div></div>
    <button class="icon-btn more" data-qmore="${q.id}" aria-label="${esc(q.name)} のメニュー">${ICON.more}</button></div></div>`;
}

// ---------- 新着：ほかの人が追加して、まだ開いていないもの（2週間まで） ----------
const NEW_DAYS = 14 * 86400e3;
if (!store.get('newBase')) store.set('newBase', Date.now());
const seen = { items: store.get('seenItems', {}), folders: store.get('folderVisit', {}), shown: store.get('newShown', {}) };
// 新着の印は「最初に見たときだけ」。画面に一度映ったら覚えておき、次にアプリを開いたときからは出さない（開かなくても）
const SESSION_T = Date.now();
const shownKey = (it) => it.type === 'folder' ? it.id + ':' + (it.latest_child || it.created_at) : it.id;
const newObs = 'IntersectionObserver' in window ? new IntersectionObserver((es) => {
  let ch = false;
  for (const e of es) { if (!e.isIntersecting) continue; const k = e.target.dataset.newk; newObs.unobserve(e.target); if (k && !seen.shown[k]) { seen.shown[k] = Date.now(); ch = true; } }
  if (ch) { const cut = Date.now() - NEW_DAYS; for (const [k, v] of Object.entries(seen.shown)) if (v < cut) delete seen.shown[k]; store.set('newShown', seen.shown); pushSeen(); }
}, { threshold: 0.5 }) : null;
function watchNew(root = document) { if (newObs) root.querySelectorAll('.card.is-new[data-newk]').forEach((c) => newObs.observe(c)); }
{ let t = 0; new MutationObserver(() => { cancelAnimationFrame(t); t = requestAnimationFrame(() => watchNew()); }).observe(document.getElementById('list') || document.body, { childList: true, subtree: true }); }
// 「見た」記録をアカウントに保存（少し待ってまとめて送る）。ほかの端末の記録とは、新しい方を残して合わせる
let seenPushT = 0;
function pushSeen() { clearTimeout(seenPushT); seenPushT = setTimeout(() => { api('/api/me/seen', { method: 'PUT', json: { items: seen.items, folders: seen.folders, shown: seen.shown, base: store.get('newBase') } }).catch(() => {}); }, 2500); }
async function pullSeen() {
  try {
    const r = await api('/api/me/seen'); let ch = false;
    for (const key of ['items', 'folders', 'shown']) { const dst = seen[key]; for (const [k, v] of Object.entries(r[key] || {})) if (!(dst[k] >= v)) { dst[k] = v; ch = true; } }
    if (r.base && r.base < (store.get('newBase') || Infinity)) { store.set('newBase', r.base); ch = true; }
    store.set('seenItems', seen.items); store.set('folderVisit', seen.folders); store.set('newShown', seen.shown);
    pushSeen();   // この端末にしかない記録も、アカウントへ
    if (ch) render();
  } catch {}
}
function markSeen(it) {
  if (!it || seen.items[it.id]) return;
  seen.items[it.id] = Date.now();
  // 古い記録は消して軽く保つ
  const cut = Date.now() - NEW_DAYS;
  for (const [k, v] of Object.entries(seen.items)) if (v < cut) delete seen.items[k];
  store.set('seenItems', seen.items); pushSeen();
}
function markFolderVisit(id) { if (!id) return; seen.folders[id] = Date.now(); store.set('folderVisit', seen.folders); pushSeen(); }
function isNew(it) {
  const sh = seen.shown[shownKey(it)]; if (sh && sh < SESSION_T) return false;
  const base = Math.max(store.get('newBase', Date.now()), Date.now() - NEW_DAYS);
  if (it.type === 'folder') {
    const visited = seen.folders[it.id] || 0;
    const fresh = it.created_at > base && it.added_by !== state.name && !visited;
    return fresh || (it.latest_child > base && it.latest_child > visited);
  }
  return it.created_at > base && it.added_by !== state.name && !seen.items[it.id];
}
// ---------- バイブ（押したときに、ぷるっと手応え）。iPhone はスイッチの仕組みを使う ----------
// iPhone の振動：見えない「スイッチ」を押すと iPhone が軽く振動する（iOS 18 から）。
// 押した・離したなどの操作の中でしか振動しないので、長押しのように時間がたってから起きるものは、指を離したときに振動させる
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let hapticAt = 0, hapticPending = false;
// 画面の隅に、見えないけれど描かれているスイッチを置いておき、それを切り替えて振動させる
const HAP_SW = (() => { try { const l = document.createElement('label'); l.className = 'haptic-sw'; l.setAttribute('aria-hidden', 'true'); const i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1; l.appendChild(i); document.body.appendChild(l); return l; } catch { return null; } })();
function hapticTap() { try { HAP_SW?.click(); } catch {} }
function haptic(strong) {
  if (theme?.haptic === false) return;
  const now = Date.now(); if (now - hapticAt < 40) return; hapticAt = now;
  if (navigator.vibrate && !IOS) { try { navigator.vibrate(strong ? 18 : 8); } catch {} return; }
  if (!IOS) return;
  if (navigator.userActivation && !navigator.userActivation.isActive) { hapticPending = true; return; }
  hapticTap();
}
for (const ev of ['touchend', 'pointerup']) document.addEventListener(ev, () => { if (hapticPending) { hapticPending = false; hapticTap(); } }, true);
document.addEventListener('click', (e) => {
  if (e.target.closest?.('.haptic-sw')) { e.stopImmediatePropagation(); return; }
  if (e.target.classList?.contains('hap-under')) { hapticAt = Date.now(); return; }   // 本物のスイッチが振動するので、重ねて振動させない
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;   // 入力欄では振動させない（iPhone で入力欄から外れて打てなくなるため）
  if (e.target.closest?.('button, a, .card, .menu-item, [role=button], .chip, label')) haptic();
}, true);
const NEW_TAG = '<span class="new-tag">新着</span>';

// ---------- コメント・リアクション ----------
const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '🫪', '🤔', '👽', '🙏'];
// 🫪 は新しい絵文字で、Mac・iPhone がまだ表示できない。表示できない端末では、こちらで描いた絵を出す
const EMO_OK = (() => { try { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d', { willReadFrequently: true }); g.font = '28px sans-serif'; g.textBaseline = 'top'; g.fillText('🫪', 0, 0); const d = g.getImageData(0, 0, 32, 32).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40 && (Math.abs(d[i] - d[i + 1]) > 40 || Math.abs(d[i + 1] - d[i + 2]) > 40)) return true; return false; } catch { return true; } })();
const DISTORT_SVG = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><radialGradient id="g" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#ffe46b"/><stop offset=".7" stop-color="#ffc12e"/><stop offset="1" stop-color="#f29b14"/></radialGradient></defs><path d="M33 4c13 0 25 7 27 20 2 9-3 14-1 22 2 9-9 15-21 14-8 0-12 3-20-1C8 55 3 47 5 37c1-6-2-10 1-17C10 10 20 4 33 4z" fill="url(#g)"/><ellipse cx="22" cy="25" rx="5" ry="7.5" transform="rotate(-18 22 25)" fill="#3a2a12"/><ellipse cx="43" cy="22" rx="4" ry="5.5" transform="rotate(14 43 22)" fill="#3a2a12"/><path d="M17 46c5-6 9 3 14-2s9 4 13-1 5-1 6 1" fill="none" stroke="#3a2a12" stroke-width="3.6" stroke-linecap="round"/></svg>');
const emo = (e) => (e === '🫪' && !EMO_OK ? `<img class="emo" src="${DISTORT_SVG}" alt="🫪" draggable="false">` : e);
const parseReacts = (s) => Object.fromEntries(String(s || '').split(',').filter(Boolean).map((x) => { const i = x.lastIndexOf(':'); return [x.slice(0, i), Number(x.slice(i + 1)) || 0]; }));
const isMedia = (it) => it.type === 'image' || it.type === 'video' || it.host === 'audiocom';
const isPlayable = (it) => it.type === 'video' || it.host === 'audiocom' || (it.type === 'file' && /^(audio|video)\//.test(it.mime || ''));
function socBadge(it) {
  const r = parseReacts(it.reacts), parts = [];
  const top = Object.entries(r).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (top.length) parts.push(top.map(([e, n]) => `${emo(e)}${n > 1 ? n : ''}`).join(' '));
  if (it.n_comments) parts.push(`<span class="mini-ic">${ICON.comment}</span>${it.n_comments}`);
  if (it.plays && it.type !== 'folder') parts.push(`<span class="mini-ic">${isPlayable(it) ? PI.play : ICON.eye}</span>${it.plays}`);
  return parts.length ? `<span class="soc">${parts.join('　')}</span>` : '';
}
const socialCache = new Map();
async function loadSocial(id) {
  const d = await api(`/api/items/${id}/social`);
  socialCache.set(id, d);
  syncItemSocial(id, d);
  return d;
}
// 一覧の数も合わせて更新
function syncItemSocial(id, d) {
  const counts = {};
  for (const r of d.reactions) counts[r.emoji] = (counts[r.emoji] || 0) + 1;
  const reacts = Object.entries(counts).map(([e, n]) => `${e}:${n}`).join(',');
  for (const list of [state.items, viewerList]) for (const it of list) if (it.id === id) { it.reacts = reacts; it.n_comments = d.comments.length; }
}
function reactBarHtml(id, d) {
  const counts = {}, mine = new Set();
  for (const r of d?.reactions || []) { counts[r.emoji] = (counts[r.emoji] || 0) + 1; if (r.who_name === state.name) mine.add(r.emoji); }
  return EMOJIS.map((e) => `<button class="react${mine.has(e) ? ' on' : ''}" data-react="${e}" data-id="${id}" title="${esc((d?.reactions || []).filter((r) => r.emoji === e).map((r) => r.who_name).join('、'))}">${emo(e)}${counts[e] ? `<b>${counts[e]}</b>` : ''}</button>`).join('');
}
const reactBusy = new Set(), reactLast = new Map();
// だれがどのリアクションをしたか（人ごとにまとめる）
function reactorsHtml(d, max = 99) {
  const by = new Map();
  for (const r of d?.reactions || []) { if (!r.who_name) continue; if (!by.has(r.who_name)) by.set(r.who_name, []); by.get(r.who_name).push(r.emoji); }
  const rows = [...by.entries()];
  if (!rows.length) return '';
  const shown = rows.slice(0, max).map(([n, es]) => `<span class="who">${avatarHtml(n, 'xs')}${esc(n)} ${es.map(emo).join('')}</span>`).join('');
  return shown + (rows.length > max ? `<span class="who more">ほか ${rows.length - max} 人</span>` : '');
}
// リアクションを付けたとき、絵文字がわーっと舞い上がる（transform と opacity だけで動かす）
// 押したボタンの見た目だけ、その場で切り替える（データが届く前でも）
function reactFlip(btn) {
  const on = !btn.classList.contains('on'); btn.classList.toggle('on', on);
  const b = btn.querySelector('b'), n = (parseInt(b?.textContent, 10) || 0) + (on ? 1 : -1);
  if (n > 0) { if (b) b.textContent = n; else btn.insertAdjacentHTML('beforeend', `<b>${n}</b>`); } else b?.remove();
}
function reactBurst(btn, emoji) {
  const r = btn.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)', offset: .35 }, { transform: 'scale(.92)', offset: .7 }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
  const layer = document.createElement('div'); layer.className = 'burst-layer'; document.body.appendChild(layer);
  const N = 14; let left = N;
  for (let i = 0; i < N; i++) {
    const el = document.createElement('span'); el.className = 'burst'; el.innerHTML = emo(emoji);
    el.style.left = cx + 'px'; el.style.top = cy + 'px';
    layer.appendChild(el);
    const ang = (-90 + (Math.random() * 120 - 60)) * Math.PI / 180, dist = 90 + Math.random() * 170;
    const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist - 40, rot = Math.random() * 60 - 30, sc = .7 + Math.random() * .8;
    el.animate([
      { transform: 'translate(-50%,-50%) translate(0,0) scale(.3) rotate(0deg)', opacity: 0 },
      { transform: `translate(-50%,-50%) translate(${dx * .35}px,${dy * .35}px) scale(${sc * 1.15}) rotate(${rot * .4}deg)`, opacity: 1, offset: .25 },
      { transform: `translate(-50%,-50%) translate(${dx * .75}px,${dy * .75}px) scale(${sc}) rotate(${rot * .8}deg)`, opacity: .9, offset: .7 },
      { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(${sc}) rotate(${rot}deg)`, opacity: 0 },
    ], { duration: 1500 + Math.random() * 700, delay: Math.random() * 350, easing: 'cubic-bezier(.2,.6,.35,1)', fill: 'both' }).onfinish = () => { el.remove(); if (--left === 0) layer.remove(); };
  }
  haptic?.();
}
async function toggleReact(id, emoji) {
  const key = id + emoji;
  if (reactBusy.has(key)) return;   // 送っている途中の2回目は無視
  if (Date.now() - (reactLast.get(key) || 0) < 800) return;   // すばやく2回押しても、付けてすぐ外れないように
  reactLast.set(key, Date.now());
  reactBusy.add(key);
  // 押した瞬間に付いた（外れた）表示にして、保存は裏で行う
  const before = socialCache.get(id);
  if (before) {
    const has = before.reactions.some((r) => r.who_name === state.name && r.emoji === emoji);
    const d0 = { ...before, reactions: has ? before.reactions.filter((r) => !(r.who_name === state.name && r.emoji === emoji)) : [...before.reactions, { who_name: state.name, emoji, at: Date.now() }] };
    socialCache.set(id, d0); syncItemSocial(id, d0); paintSocial(id);
  }
  try { const d = await api(`/api/items/${id}/reactions`, { method: 'POST', json: { emoji } }); socialCache.set(id, d); syncItemSocial(id, d); paintSocial(id); }
  catch (e) { if (before) { socialCache.set(id, before); syncItemSocial(id, before); paintSocial(id); } toast(e.offline ? 'オフラインのため、電波があるときにしてください' : e.message); }
  finally { reactBusy.delete(key); }
}
// 開いている画面（ビューア・コメント画面）のリアクションとコメントを描き直す
function paintSocial(id) {
  const d = socialCache.get(id);
  const cur = viewerList[viewerIdx];
  if (!$('#viewer').hidden && cur?.id === id) {
    $('#vReacts').innerHTML = reactBarHtml(id, d);
    $('#vCmt').innerHTML = `${ICON.comment}<span>${d?.comments.length ? d.comments.length : 'コメント'}</span>`;
    paintViewerWho(d);
  }
  const sh = $('#sheet .cmt-sheet');
  if (sh && sh.dataset.id === id) {
    $('.cmt-reacts', sh).innerHTML = reactBarHtml(id, d);
    const rw = reactorsHtml(d);
    $('.cmt-who', sh).innerHTML = rw ? `<div class="small muted" style="margin-bottom:4px">リアクションした人</div><div class="who-line wrap">${rw}</div>` : '';
    const list = $('.cmt-list', sh);
    list.innerHTML = (d?.comments || []).map(cmtRow).join('') || '<p class="muted small cmt-empty">まだコメントはありません</p>';
    list.scrollTop = list.scrollHeight;
  }
}
// ビューア：リアクションした人と、いちばん新しいコメントを小さく表示
function paintViewerWho(d) {
  const el = $('#vWho'); if (!el) return;
  const last = d?.comments?.[d.comments.length - 1];
  const who = reactorsHtml(d, 4);
  const seen = (d?.views || []).filter((v) => v.who !== state.name);
  const seenHtml = seen.length ? `<div class="seen-line" data-seen>${ICON.eye}${seen.slice(0, 8).map((v) => avatarHtml(v.who, 'xs')).join('')}<span>${seen.length <= 3 ? seen.map((v) => esc(v.who)).join('・') : `${esc(seen[0].who)} ほか ${seen.length - 1}人`}が見ました</span></div>` : '';
  el.innerHTML = seenHtml + (who ? `<div class="who-line">${who}</div>` : '') + (last ? `<div class="last-cmt">${avatarHtml(last.who_name, 'xs')}<strong>${esc(last.who_name || '名無し')}</strong>${esc(last.body)}${d.comments.length > 1 ? `<span class="muted">（ほか ${d.comments.length - 1} 件）</span>` : ''}</div>` : '');
  el.hidden = !who && !last && !seenHtml;
}
const cmtRow = (c) => `<div class="cmt">${avatarHtml(c.who_name)}<div class="cmt-body"><div class="cmt-head"><strong>${esc(c.who_name || '名無し')}</strong><span class="small muted">${fmtWhen(c.at)}</span>
  ${c.who_name === state.name || state.role === 'admin' ? `<button class="cmt-del" data-cdel="${c.id}">削除</button>` : ''}</div><div class="cmt-text">${esc(c.body)}</div></div></div>`;
async function commentSheet(it) {
  openSheet(`
    <div class="cmt-sheet" data-id="${it.id}">
      <h2 class="pop-title">${esc(it.name)}</h2>
      <div class="cmt-reacts reacts"></div>
      <div class="cmt-who"></div>
      <div class="cmt-list"><div class="load-center">${LOAD_SCOPE}</div></div>
      <form class="cmt-form"><textarea rows="1" maxlength="1000" placeholder="コメントを書く"></textarea><button class="btn primary" type="submit">送信</button></form>
    </div>`,
  (sheet) => {
    const ta = $('textarea', sheet);
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'; });
    $('.cmt-form', sheet).addEventListener('submit', async (e) => {
      e.preventDefault(); e.submitter?.blur();
      const body = ta.value.trim(); if (!body) return;
      const btn = $('.cmt-form button', sheet); btn.disabled = true;
      try { const d = await api(`/api/items/${it.id}/comments`, { method: 'POST', json: { body } }); ta.value = ''; ta.style.height = ''; socialCache.set(it.id, d); syncItemSocial(it.id, d); paintSocial(it.id); }
      catch (ex) { toast(ex.offline ? 'オフラインのため、電波があるときに送ってください' : ex.message); }
      finally { btn.disabled = false; }
    });
    sheet.addEventListener('click', async (e) => {
      const r = e.target.closest('[data-react]'); if (r) { r.blur(); if (Date.now() - (reactLast.get(r.dataset.id + r.dataset.react) || 0) < 800) return; if (!r.classList.contains('on')) reactBurst(r, r.dataset.react); const had = socialCache.has(r.dataset.id); if (!had) reactFlip(r); toggleReact(r.dataset.id, r.dataset.react); return; }
      const d = e.target.closest('[data-cdel]');
      if (d) {
        d.blur();
        if (!d.dataset.armed) { d.dataset.armed = '1'; d.textContent = '削除する'; setTimeout(() => { if (d.isConnected) { delete d.dataset.armed; d.textContent = '削除'; } }, 3000); return; }
        try { const x = await api('/api/comments/' + d.dataset.cdel, { method: 'DELETE' }); socialCache.set(it.id, x); syncItemSocial(it.id, x); paintSocial(it.id); }
        catch (ex) { toast(ex.message); }
      }
    });
  });
  paintSocial(it.id);
  try { await loadSocial(it.id); paintSocial(it.id); } catch (e) { toast(e.offline ? 'オフラインのため表示できません' : e.message); }
}

// ---------- 小さなメニュー（押した場所の右下に出る） ----------
let popEl = null;
function closePopover() { if (popEl) { popEl.remove(); popEl = null; } }
function openPopover(anchor, html, onMount) {
  closePopover();
  const wrap = document.createElement('div');
  wrap.className = 'pop-wrap';
  wrap.innerHTML = `<div class="pop" role="menu">${html}</div>`;
  document.body.appendChild(wrap);
  popEl = wrap;
  const pop = wrap.firstElementChild;
  let x, y;
  if (anchor instanceof Element) { const r = anchor.getBoundingClientRect(); x = r.right; y = r.bottom + 4; }
  else { x = anchor.x; y = anchor.y; }
  const w = pop.offsetWidth, h = pop.offsetHeight, vw = innerWidth, vh = innerHeight;
  let left = anchor instanceof Element ? x - w : x;      // ボタンなら右端をそろえる、右クリックならその位置から
  left = Math.max(8, Math.min(left, vw - w - 8));
  let top = y;
  if (top + h > vh - 8) top = (anchor instanceof Element ? anchor.getBoundingClientRect().top - 4 : y) - h;
  pop.style.left = left + 'px'; pop.style.top = Math.max(8, top) + 'px';
  wrap.addEventListener('click', (e) => { if (e.target === wrap) closePopover(); });
  wrap.addEventListener('contextmenu', (e) => { if (e.target === wrap) { e.preventDefault(); closePopover(); } });
  onMount?.(pop);
  return pop;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePopover(); });
window.addEventListener('resize', closePopover);
document.addEventListener('scroll', closePopover, true);

function applyView() {
  $('#list').className = 'list ' + (state.view === 'grid' ? 'grid' : 'rows');
  $('#viewBtn').innerHTML = state.view === 'grid' ? ICON.grid : ICON.rows;
  $('#sortBtn').textContent = { new: '新しい順', old: '古い順', name: '名前順' }[state.sort];
  applyDensity();
}
// 表示密度：0.6〜2.2 の好きな大きさ（以前の 小・中・大 もそのまま使える）
const densNum = () => { const d = theme?.density; return typeof d === 'number' ? d : ({ s: 0.7, m: 1, l: 1.7 }[d] || 1); };
function applyDensity() {
  const d = densNum(), w = innerWidth;
  const base = w >= 1200 ? 240 : w >= 900 ? 210 : 160;
  const bs = document.body.style;
  bs.setProperty('--cw', Math.round(base * d) + 'px');
  bs.setProperty('--cgap', Math.round(Math.max(5, Math.min(18, 11 * d))) + 'px');
  document.body.classList.remove('dens-s', 'dens-m', 'dens-l');
  document.body.classList.add(d < 0.8 ? 'dens-s' : d > 1.5 ? 'dens-l' : 'dens-m');
}
window.addEventListener('resize', () => applyDensity());
// 並び順は、押すと一覧が出て、そこから選ぶ
// 並び順のメニュー
function viewMenu(anchor) {
  const opt = (v, label) => `<button class="menu-item${state.sort === v ? ' on' : ''}" data-v="${v}"><span class="ic">${state.sort === v ? '✓' : ''}</span><span>${label}</span></button>`;
  openPopover(anchor, `${opt('new', '新しい順')}${opt('old', '古い順')}${opt('name', '名前順')}`,
  (pop) => pop.addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    state.sort = b.dataset.v; store.set('sort', state.sort);
    closePopover(); applyView(); render();
  }));
}

// ---------- 画面の操作 ----------
$('#list').addEventListener('contextmenu', (e) => {
  const card = e.target.closest('.card'); if (!card) return;
  e.preventDefault();
  if (matchMedia('(pointer: coarse)').matches) return;   // スマホの長押しは「選択」に使う
  if (state.mode === 'trash') { trashMenu(state.items.find((i) => i.id === card.dataset.id), { x: e.clientX, y: e.clientY }); return; }
  const at = { x: e.clientX, y: e.clientY };
  if (card.classList.contains('pending')) return pendingMenu(state.pending.find((q) => q.id === card.dataset.q), at);
  const it = state.items.find((i) => i.id === card.dataset.id) || state.pinned.find((i) => i.id === card.dataset.id);
  itemMenu(it, false, at);
});
$('#list').addEventListener('click', (e) => {
  const pk = e.target.closest('[data-pick]');
  if (pk && state.mode !== 'trash') {
    const c = pk.closest('.card[data-id]');
    if (c && !c.classList.contains('locked') && !dragState.suppressClick) { e.stopPropagation(); toggleSel(c.dataset.id); return; }
  }
  if (e.target.closest('[data-new-album]')) { createAlbum(); return; }
  const am = e.target.closest('[data-amore]');
  if (am) { e.stopPropagation(); albumMenu((state.albums || []).find((a) => a.id === am.dataset.amore), am); return; }
  const ac = e.target.closest('[data-album]');
  if (ac) { location.hash = '#/a/' + ac.dataset.album; return; }
  const pc = e.target.closest('.card.pending');
  if (pc) { e.stopPropagation(); pendingMenu(state.pending.find((q) => q.id === pc.dataset.q), e.target.closest('[data-qmore]') || { x: e.clientX, y: e.clientY }); return; }
  if (dragState.suppressClick) { dragState.suppressClick = false; e.stopPropagation(); e.preventDefault(); return; }
  if ((state.selecting || e.metaKey || e.ctrlKey || e.shiftKey) && state.mode !== 'trash' && state.mode !== 'albums') {
    const c = e.target.closest('.card[data-id]'); if (!c || (e.target.closest('[data-more]') && !state.selecting)) return;
    e.stopPropagation(); e.preventDefault();
    toggleSel(c.dataset.id);
    return;
  }
  if (state.mode === 'trash') {
    const c = e.target.closest('.card'); if (!c) return;
    e.stopPropagation();
    trashMenu(state.items.find((i) => i.id === c.dataset.id), e.target.closest('[data-more]') || { x: e.clientX, y: e.clientY });
    return;
  }
  const more = e.target.closest('[data-more]');
  const item = (id) => state.items.find((i) => i.id === id) || state.pinned.find((i) => i.id === id);
  if (more) { e.stopPropagation(); itemMenu(item(more.dataset.more), false, more); return; }
  const card = e.target.closest('.card');
  if (!card) return;
  const it = item(card.dataset.id);
  if (it.locked) { lockedSheet(it); return; }
  if (it.type === 'folder') goFolder(it.id);
  else openViewer(it);
});
$('#list').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList.contains('card')) e.target.click(); });
$('#crumbs').addEventListener('click', (e) => {
  if (e.target.closest('[data-albums]')) { location.hash = '#/albums'; return; }
  if (e.target.closest('[data-album-menu]') && state.album) { albumMenu(state.album, e.target.closest('[data-album-menu]')); return; }
  const b = e.target.closest('button[data-id]');
  if (b) goFolder(b.dataset.id || null);
});
$('#backBtn').addEventListener('click', () => {
  if (state.query) { state.query = ''; $('#searchInput').value = ''; load(); return; }
  if (state.mode === 'album') { location.hash = '#/albums'; return; }
  if (state.mode === 'bookmarks' || state.mode === 'trash' || state.mode === 'recent') { goFolder(store.get('lastFolder', null)); return; }
  if (state.mode === 'albums') { goFolder(store.get('lastFolder', null)); return; }
  const up = state.path.length > 1 ? state.path[state.path.length - 2].id : ROOT_NAME[state.space] ? state.space : null;
  goFolder(up);
});
$('#viewBtn').addEventListener('click', (e) => { e.currentTarget.blur(); state.view = state.view === 'grid' ? 'rows' : 'grid'; store.set('view', state.view); applyView(); render(); });
$('#sortBtn').addEventListener('click', (e) => { e.currentTarget.blur(); viewMenu(e.currentTarget); });
$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('[data-filter]'); if (!b) return;
  state.filter = b.dataset.filter;
  $('#filters').querySelectorAll('[data-filter]').forEach((c) => c.classList.toggle('on', c === b));
  render();
});
let searchTimer;
$('#searchInput').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = e.target.value.trim();
    if (state.query) load(); else route();
  }, 300);
});

// ---------- アカウント（右上の丸を押す）：画像・名前・パスワード・ログアウト ----------
$('#menuBtn').addEventListener('click', (e) => { e.currentTarget.blur(); accountSheet(); });
function accountSheet() {
  const s = state.config, has = !!state.avatars[state.name];
  openSheet(`
    <div class="acct-head">
      <span class="acct-av"><button class="acct-avbtn" data-a="${has ? 'avEdit' : 'avatar'}" aria-label="アイコン画像の調整">${avatarHtml(state.name, 'xl')}</button><button class="acct-cam" data-a="avatar" aria-label="写真を選択">${ICON.camera}</button></span>
      <h2>${esc(state.name)}</h2>
      <span class="small muted">${state.role === 'admin' ? '管理者' : state.role === 'reviewer' ? '審査用' : 'メンバー'}</span>
    </div>
    <div class="acct-list">
      <button class="menu-item" data-a="name"><span class="ic">${ICON.edit}</span><span>名前の変更</span></button>
      ${state.config.hasPassword != null ? `<button class="menu-item" data-a="password"><span class="ic">${ICON.key}</span><span>${s.hasPassword ? 'パスワードの変更' : 'パスワードの設定'}</span></button>` : ''}
      <button class="menu-item danger" data-a="logout"><span class="ic">${ICON.logout}</span><span>ログアウト</span></button>
    </div>
    <p class="version">X-FILE v${VERSION}</p>`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    b.blur();
    const a = b.dataset.a;
    if (a === 'logout') { closeSheet(); logout(); }
    if (a === 'avatar') pickAvatar();   // アカウント画面は開いたまま、写真を選ぶ
    if (a === 'avEdit') reEditAvatar();
    if (a === 'password') { closeSheet(); passwordSheet(false); }
    if (a === 'name') {
      closeSheet();
      const v = await dialog({ title: '名前の変更', input: state.name, ok: '変更', max: 40 });
      if (v) {
        try {
          const r = await api('/api/me', { method: 'PATCH', json: { name: v.normalize('NFKC').slice(0, 40) } });
          const old = state.name;
          state.name = r.name; store.set('name', state.name);
          if (old !== state.name && state.avatars[old]) { state.avatars[state.name] = state.avatars[old]; delete state.avatars[old]; }
          if ($('#sideName')) $('#sideName').textContent = state.name;
          paintMyAvatar();
          toastMid('変更済み', 1200); loadPeople(); load(true);
        } catch (ex) { toast(ex.offline ? 'オフラインのため、電波があるときに変えてください' : ex.message); }
      }
    }
  }));
}


// ---------- 背景と色（自分・ほかの端末でも同じになる） ----------
const BG_PRESETS = ['#111317', '#000000', '#14192b', '#0f2420', '#22142e', '#2a1418', '#1f1f1f', '#2b2417'];
const ACCENT_PRESETS = ['#7b9bff', '#39ff14', '#ff5ca8', '#ffb020', '#3ad6ff', '#b18cff', '#ff6b4a', '#e9ebf0'];
let theme = store.get('theme', null);
// 背景の画像は PC とスマホで別々に持つ（色は共通）
const DEV = matchMedia('(pointer: coarse)').matches ? 'sp' : 'pc';
const DEV_JA = DEV === 'sp' ? 'スマホ' : 'PC';
function imgOf(t) {
  if (!t) return null;
  if (t.pc !== undefined || t.sp !== undefined) return t[DEV] || null;
  return t.image ? { image: t.image, pos: t.pos, iw: t.iw, ih: t.ih, dim: t.dim } : null;   // 前の形（両方共通）
}
// この端末の画像だけを変える（前の形のときは、もう片方にも今の画像を残す）
function withImg(t, img) {
  t = { ...(t || {}) };
  if (t.pc === undefined && t.sp === undefined) { const old = imgOf(t); t.pc = old; t.sp = old; }
  delete t.image; delete t.pos; delete t.iw; delete t.ih; delete t.dim;
  t[DEV] = img;
  return t;
}
function applyTheme(t) {
  const r = document.documentElement.style, b = document.body;
  const bg = t?.bg || '#111317', ac = t?.accent || '#7b9bff';
  r.setProperty('--bg', bg);
  r.setProperty('--surface', `color-mix(in srgb, ${bg} 90%, #ffffff)`);
  r.setProperty('--surface-2', `color-mix(in srgb, ${bg} 82%, #ffffff)`);
  r.setProperty('--line', `color-mix(in srgb, ${bg} 78%, #ffffff)`);
  r.setProperty('--accent', ac);
  r.setProperty('--accent-soft', `color-mix(in srgb, ${ac} 26%, ${bg})`);
  const im = imgOf(t);
  b.classList.toggle('has-bgimg', !!im?.image);
  if (im?.image) { r.setProperty('--bg-img', `url("${im.image}")`); r.setProperty('--bg-dim', String((im.dim ?? 40) / 100)); placeBg(im); } else r.removeProperty('--bg-img');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg);
}
// 背景の画像を、選んだ大きさと位置で画面に置く（画面の大きさが変わったら置き直す）
function placeBg(t) {
  const r = document.documentElement.style;
  if (!t?.pos || !t.iw || !t.ih) { r.setProperty('--bg-size', 'cover'); r.setProperty('--bg-pos', 'center'); return; }
  const BW = innerWidth, BH = innerHeight, s = Math.max(BW / t.iw, BH / t.ih) * t.pos.z, w = t.iw * s, h = t.ih * s;
  const lim = (v, len, B) => (len >= B ? Math.min(0, Math.max(B - len, v)) : Math.max(0, Math.min(B - len, v)));
  r.setProperty('--bg-size', `${w}px ${h}px`);
  r.setProperty('--bg-pos', `${lim(BW / 2 - t.pos.cx * s, w, BW)}px ${lim(BH / 2 - t.pos.cy * s, h, BH)}px`);
}
addEventListener('resize', () => { const im = imgOf(theme); if (im?.image) placeBg(im); });
applyTheme(theme);
async function loadTheme() {
  try {
    const r = await api('/api/me/theme?v=' + encodeURIComponent(store.get('themeV', '')));
    if (r.same) return;   // 変わっていなければ、描き直さない（開くたびに重くならないように）
    theme = r.theme; store.set('theme', theme); store.set('themeV', r.v || ''); applyTheme(theme); applyView(); render();
  } catch {}
}
// 「リセット」でも、表示密度・バイブ・字幕の設定は残す
const keepPrefs = (t) => { const k = {}; for (const x of ['density', 'haptic', 'cc']) if (t?.[x] !== undefined && t?.[x] !== null) k[x] = t[x]; return Object.keys(k).length ? k : null; };
// ---------- 設定 ----------
function settingsSheet() {
  const seg = (key, on) => `<div class="seg" data-set="${key}"><button type="button" data-v="1" class="${on ? 'on' : ''}">オン</button><button type="button" data-v="0" class="${on ? '' : 'on'}">オフ</button></div>`;
  openSheet(`
    <h2>設定</h2>
    <div class="set-cap">表示密度</div>
    <div class="dens-wrap"><span class="dens-ic s">${ICON.grid}</span><input type="range" class="dens-range" id="densRange" min="0.6" max="2.2" step="0.02" value="${densNum()}" aria-label="表示密度"><span class="dens-ic l">${ICON.grid}</span></div>
    ${matchMedia('(pointer: coarse)').matches ? `<div class="set-row"><span>バイブ</span><input type="checkbox" switch class="hap-switch" id="hapSw" ${theme?.haptic !== false ? 'checked' : ''} aria-label="バイブ"></div>` : ''}
    <button class="menu-item" data-go="theme"><span class="ic">${ICON.palette}</span><span>背景とカラー</span></button>
    ${matchMedia('(pointer: coarse)').matches ? '' : `<button class="menu-item" data-go="macsync"><span class="ic">${ICON.doc}</span><span>Pages の連携</span></button>`}
    <button class="menu-item" data-go="push"><span class="ic">${ICON.bell}</span><span>通知</span></button>
    ${guideOn() ? `<button class="menu-item" data-go="guide"><span class="ic">${ICON.info}</span><span>案内</span></button>` : ''}`,
  (sheet) => {
    const r = sheet.querySelector('#densRange');
    const paintR = () => r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min) * 100) + '%');
    paintR();
    let lastStep = Math.round(r.value * 10);
    sheet.querySelector('#hapSw')?.addEventListener('change', (e) => { theme = { ...(theme || {}), haptic: e.target.checked }; saveTheme(); if (e.target.checked) { hapticAt = 0; haptic(); } });
    r.addEventListener('input', () => { theme = { ...(theme || {}), density: Number(r.value) }; applyDensity(); fitNames(); paintR(); const st = Math.round(r.value * 10); if (st !== lastStep) { lastStep = st; haptic(); } });
    r.addEventListener('change', () => { saveTheme(); r.blur(); });
    sheet.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      b.blur();
      const sg = b.closest('[data-set]');
      if (sg) { theme = { ...(theme || {}), [sg.dataset.set]: b.dataset.v === '1' }; saveTheme(); sg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); haptic(); return; }
      if (b.dataset.go === 'theme') themeSheet();
      if (b.dataset.go === 'push') pushSheet();
      if (b.dataset.go === 'guide') { closeSheet(); setTimeout(() => maybeGuide(true), 350); }
      if (b.dataset.go === 'macsync') macSyncSheet();
    });
  });
}
let themeSaveTimer;
function saveTheme() {
  store.set('theme', theme); applyTheme(theme);
  clearTimeout(themeSaveTimer);
  themeSaveTimer = setTimeout(() => api('/api/me/theme', { method: 'PUT', json: { theme } }).catch((e) => toast(e.offline ? 'オフラインのため、この端末だけに保存しました' : e.message)), 600);
}
async function shrinkBg(file) {
  const src = await toJpegIfHeic(file);
  const url = URL.createObjectURL(src);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  for (const q of [0.75, 0.6, 0.45, 0.3]) { const d = c.toDataURL('image/jpeg', q); if (d.length < 650000) return d; }
  throw new Error('画像が大きすぎます');
}
// 背景の画像の大きさと位置（画面と同じ形の枠で決める）
async function bgEditor(t) {   // t = この端末の背景画像 { image, pos, dim, ... }
  let img;
  try { img = await loadImg(t.image); } catch { toast('画像を読み込めませんでした'); return; }
  const W = img.naturalWidth, H = img.naturalHeight, ar = innerHeight / innerWidth;
  let BH = Math.min(380, Math.round(innerHeight * 0.5)), BW = Math.round(BH / ar);
  if (BW > 300) { BW = 300; BH = Math.round(BW * ar); }
  openSheet(`
    <h2>${DEV_JA}の背景の画像</h2>
    <div class="crop bg-crop" id="bgCrop" style="width:${BW}px;height:${BH}px;background:${theme?.bg || '#111317'}"><img src="${t.image}" alt="" draggable="false"></div>
    <div style="height:10px"></div>
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" id="bgBack">キャンセル</button><button class="btn primary" id="bgOk">保存</button></div>`,
  (sheet) => {
    const box = $('#bgCrop', sheet);
    const cr = makeCropper(box, $('img', box), { W, H, BW, BH, crop: t.pos, zmin: 0.3, zmax: 8 });
    sheet.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      b.blur();
      if (b.id === 'bgBack') themeSheet();
      if (b.id === 'bgOk') { theme = withImg(theme, { ...t, iw: W, ih: H, pos: cr.crop() }); saveTheme(); themeSheet(); }
    });
  });
}
function themeSheet() {
  const t = () => theme || {};
  const im = () => imgOf(theme);
  const sw = (list, key, cur) => list.map((c) => `<button type="button" class="sw${(cur || list[0]).toLowerCase() === c ? ' on' : ''}" data-${key}="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')
    + `<label class="sw custom" aria-label="好きな色"><input type="color" data-c${key}="1" value="${cur || list[0]}"><span>＋</span></label>`;
  const draw = (sheet) => {
    sheet.querySelector('.th-body').innerHTML = `
      <div class="th-cap">背景</div><div class="sws">${sw(BG_PRESETS, 'bg', t().bg)}</div>
      <div class="th-cap">アクセント</div><div class="sws">${sw(ACCENT_PRESETS, 'ac', t().accent)}</div>
      <div class="th-row">
        <span class="th-cap">${DEV_JA}の画像</span>
        ${im() ? `<span class="th-prev" style="background-image:url('${im().image}')"></span>` : ''}
        <button type="button" class="chip" data-a="img">${im() ? '変更' : '選択'}</button>
        ${im() ? '<button type="button" class="chip" data-a="imgPos">調整</button><button type="button" class="chip" data-a="imgOff">削除</button>' : ''}
        <button type="button" class="chip th-reset" data-a="reset">リセット</button>
      </div>
      ${im() ? `<div class="th-row"><span class="th-cap">暗さ</span><input type="range" id="thDim" min="0" max="85" step="1" value="${im().dim ?? 40}" aria-label="画像の暗さ"></div>` : ''}`;
  };
  openSheet(`<h2>背景とカラー</h2><div class="th-body"></div>`, (sheet) => {
    $('#sheetWrap').classList.add('see-through');
    draw(sheet);
    sheet.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      b.blur();
      if (b.dataset.bg) { theme = { ...t(), bg: b.dataset.bg }; saveTheme(); draw(sheet); }
      if (b.dataset.ac) { theme = { ...t(), accent: b.dataset.ac }; saveTheme(); draw(sheet); }
      if (b.dataset.a === 'imgOff') { theme = withImg(theme, null); saveTheme(); draw(sheet); }
      if (b.dataset.a === 'imgPos') bgEditor(im());
      if (b.dataset.a === 'reset') {
        if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = '確定'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = 'リセット'; } }, 3000); return; }
        theme = keepPrefs(theme); saveTheme(); draw(sheet);
      }
      if (b.dataset.a === 'img') {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
        inp.onchange = async () => {
          const f = inp.files[0]; if (!f) return;
          try { const ni = { image: await shrinkBg(f), dim: im()?.dim ?? 40, pos: null, iw: null, ih: null }; theme = withImg(theme, ni); saveTheme(); bgEditor(ni); }
          catch (ex) { toast('画像を読み込めませんでした'); logError('bg-load', String(ex && ex.message || ex)); }
        };
        inp.click();
      }
    });
    sheet.addEventListener('input', (e) => {
      if (e.target.id === 'thDim') { theme = withImg(theme, { ...im(), dim: Number(e.target.value) }); saveTheme(); }
    });
    sheet.addEventListener('change', (e) => {
      if (e.target.dataset.cbg) { theme = { ...t(), bg: e.target.value }; saveTheme(); draw(sheet); }
      if (e.target.dataset.cac) { theme = { ...t(), accent: e.target.value }; saveTheme(); draw(sheet); }
    });
  });
}

// ---------- グループ（左のメニューから、作る・メンバーを変える） ----------
async function groupsSheet() {
  let groups, names;
  try { [groups, names] = await Promise.all([api('/api/groups').then((r) => r.groups), api('/api/people/names').then((r) => r.names)]); }
  catch (e) { toast(e.offline ? 'オフラインのため、電波があるときにしてください' : e.message); return; }
  const can = (g) => g.created_by === state.name || state.role === 'admin';
  openSheet(`
    <h2>グループ</h2>
    <div class="vis-body">
      ${groups.map((g) => `<div class="vis-g"><div class="vis-opt" style="cursor:default"><span class="vo-ic">${ICON.users}</span><span class="vo-t">${esc(g.name)}<span class="sub">${g.members.length}人：${esc(g.members.slice(0, 8).join('・'))}${g.members.length > 8 ? ' ほか' : ''}</span></span></div>${can(g) ? `<button type="button" class="vis-ge" data-ge="${esc(g.id)}" aria-label="グループの編集">${ICON.edit}</button>` : ''}</div>`).join('') || '<p class="muted small">まだグループがありません</p>'}
      <button type="button" class="vis-opt add" data-newgroup>＋ グループの作成</button>
    </div>`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    b.blur();
    if (b.dataset.ge) { await groupEditor(groups.find((g) => g.id === b.dataset.ge), names); groupsSheet(); return; }
    if (b.dataset.newgroup !== undefined) { await groupEditor(null, names); groupsSheet(); }
  }));
}

const NEWS_IC = {
  tasks: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12.5l3 3 5-6"/></svg>', cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  diary: '<svg viewBox="0 0 24 24"><path d="M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-5l-4 4v-4H5A1.5 1.5 0 0 1 3.5 14V6A1.5 1.5 0 0 1 5 4.5z"/><path d="M8 8.5h8M8 11.5h5"/></svg>',
  wish: '<svg viewBox="0 0 24 24"><path d="M9.5 17.5h5M10.5 20.5h3M8.6 14.4a6 6 0 1 1 6.8 0c-.6.5-.9 1-.9 1.7v.4h-5v-.4c0-.7-.3-1.2-.9-1.7z"/></svg>',
  news: '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.1 5.6 5.9.4-4.6 3.7 1.5 5.8L12 15.8 7.1 19l1.5-5.8L4 9.500l5.900-.4z"/></svg>',
};
// ---------- 左のメニュー（PC はいつも表示・スマホは ≡ で出す） ----------
function renderSideMore() {
  const s = state.config || {};
  const L = (a, ic, t, extra = '') => `<button class="side-link" data-sa="${a}">${ic}<span>${t}</span>${extra}</button>`;
  $('#sideMore').innerHTML = `
    ${taskOn() ? `<div class="side-sep"></div>${L('tasks', NEWS_IC.tasks, 'タスク', '<i class="dot tk-bdg" hidden></i>')}${planOn() ? L('cal', NEWS_IC.cal, 'カレンダー') : ''}` : ''}
    <div class="side-sep"></div>
    ${state.limited ? '' : L('requests', ICON.key, '閲覧リクエスト', state.reqCount ? `<i class="dot"></i>` : '')}
    ${L('trash', ICON.trash, 'ゴミ箱')}
    ${state.limited ? '' : L('groups', ICON.users, 'グループ')}
    ${L('settings', ICON.gear, '設定')}
    ${state.role === 'reviewer' ? '' : L('wish', NEWS_IC.wish, '機能リクエスト', state.role === 'admin' && state.wishN ? `<i class="dot tk-num num">${state.wishN}</i>` : '')}
    ${state.role === 'reviewer' ? '' : L('news', NEWS_IC.news, '追加された機能')}
    ${L('about', ICON.info, 'アプリの説明')}
    ${state.role === 'admin' ? `<div class="side-sep"></div><div class="side-cap">管理者</div>
      ${L('members', ICON.users, 'メンバー')}
      ${L('guide', ICON.info, '案内の試運転')}
      ${L('guideL', ICON.info, '案内の試運転（劇団員以外）')}
      ${L('adminpw', ICON.key, 'パスワードの管理')}
      ${L('yt', ICON.yt, 'YouTube アカウント')}
      ${L('drive', ICON.drive, 'Google ドライブ', s.driveConnected ? '' : '<i class="dot"></i>')}
      ${L('audio', ICON.audio, '音源の保存先', s.audioConnected ? '' : '<i class="dot"></i>')}
      ${L('cosense', ICON.doc, 'Cosense の連携')}
      ${L('backup', ICON.drive, 'バックアップ')}` : ''}
    <div class="side-sep"></div>
    <a class="side-link" href="/privacy.html" target="_blank">${ICON.doc}<span>プライバシーポリシー</span></a>
    <a class="side-link" href="/terms.html" target="_blank">${ICON.doc}<span>利用規約</span></a>
    <div class="side-ver drawer-ver">X-FILE v${VERSION}</div>`;
  tBadge();
}
const isDrawerMode = () => !matchMedia('(min-width: 900px)').matches;
function openDrawer() {
  renderSideMore();
  $('#side').classList.add('open'); $('#sideBackdrop').hidden = false;
  pushOverlay('drawer');
}
function closeDrawer(o = {}) {
  if (!$('#side').classList.contains('open')) return;
  $('#side').classList.remove('open'); $('#sideBackdrop').hidden = true;
  if (!o.fromPop) popOverlay('drawer', true);
}
$('#drawerBtn').addEventListener('click', (e) => { e.currentTarget.blur(); openDrawer(); });
$('#sideBackdrop').addEventListener('click', () => closeDrawer());
// メニューの中のボタンを押したら、スマホではメニューを閉じてから開く
$('#side').addEventListener('click', (e) => { if (e.target.closest('button, a') && isDrawerMode()) closeDrawer(); }, true);
$('#side').addEventListener('click', (e) => {
  const b = e.target.closest('[data-sa]'); if (!b) return;
  const a = b.dataset.sa;
  b.blur();
  if (a === 'trash') location.hash = '#/trash';
  if (a === 'push') pushSheet();
  if (a === 'settings') settingsSheet();
  if (a === 'theme') themeSheet();
  if (a === 'about') aboutSheet();
  if (a === 'wish') wishSheet();
  if (a === 'news') newsSheet();
  if (a === 'members') membersSheet();
  if (a === 'tasks') tasksSheet(tTab === 'cal' ? 'open' : tTab);
  if (a === 'cal') tasksSheet('cal');
  if (a === 'guide' || a === 'guideL') setTimeout(() => maybeGuide(a === 'guide' ? true : 'limited'), 300);
  if (a === 'requests') requestsSheet();
  if (a === 'adminpw') adminPasswordSheet();
  if (a === 'yt') accountsSheet();
  if (a === 'drive') driveSheet();
  if (a === 'audio') audioSheet();
  if (a === 'cosense') cosenseSheet();
  if (a === 'backup') backupSheet();
  if (a === 'groups') groupsSheet();
  if (a === 'macsync') macSyncSheet();
});

// ---------- ゴミ箱（30日たつと自動で消える） ----------
async function trashSheet() {
  let d;
  try { d = await api('/api/trash'); }
  catch (e) { toast(e.offline ? 'オフラインのため表示できません' : e.message); return; }
  const row = (it) => {
    const t = it.trash, thumb = !it.locked && it.thumb_url;
    return `<div class="trash-row" data-t="${esc(it.id)}">
      <span class="trash-th">${thumb ? `<img src="${esc(it.thumb_url)}" alt="" loading="lazy">` : (ICON[it.type] || ICON.file)}</span>
      <span class="trash-main"><strong>${it.locked ? ICON.lock : ''}${esc(it.name)}</strong><span class="small muted">${esc(t.by || '')} が削除・${fmtDate(t.at)}${t.n > 1 ? `・中の ${t.n - 1} 件も` : ''}・あと ${t.days_left} 日</span></span>
      ${t.can ? `<span class="trash-btns"><button class="chip" data-restore="${esc(it.id)}">${ICON.restore}復元</button><button class="chip danger" data-purge="${esc(it.id)}">完全に削除</button></span>` : ''}
    </div>`;
  };
  openSheet(`
    <h2>ゴミ箱</h2>
    <div class="trash-list">${d.items.map(row).join('') || '<p class="muted small" style="text-align:center;padding:24px 0">ゴミ箱は空です</p>'}</div>`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const r = e.target.closest('[data-restore]'), p = e.target.closest('[data-purge]');
    if (r) {
      r.blur();
      if (r._ac) { r._ac.abort(); return; }
      const rac = new AbortController(); r._ac = rac; r.classList.add('busy');
      try { const out = await api('/api/trash/' + r.dataset.restore + '/restore', { method: 'POST', signal: rac.signal }); toast(`「${out.item?.name || ''}」を元に戻しました`, 3500, out.item ? () => goToItem(out.item.id) : null); trashSheet(); load(true); }
      catch (ex) { toast(ex.canceled ? 'キャンセルしました' : ex.offline ? 'オフラインのため、電波があるときにしてください' : ex.message); }
      finally { r._ac = null; r.classList.remove('busy'); }
    }
    if (p) {
      p.blur();
      if (!p.dataset.armed) { p.dataset.armed = '1'; p.textContent = '完全に削除する'; setTimeout(() => { if (p.isConnected) { delete p.dataset.armed; p.textContent = '完全に削除'; } }, 3000); return; }
      const row = p.closest('.trash-row, .row, li') || p.parentElement; row?.classList.add('trash-gone'); toast('完全に削除しました');
      try { await api('/api/trash/' + p.dataset.purge, { method: 'DELETE' }); setTimeout(() => row?.remove(), 250); }
      catch (ex) { row?.classList.remove('trash-gone'); toast(ex.offline ? 'オフラインのため、電波があるときにしてください' : ex.message); }
    }
  }));
}

// ---------- ゴミ箱のページ：宇宙人に鎖で生け捕りにされている ----------
// 全身の骸骨（写真に近い描き方）
const SKELETON = `<svg viewBox="0 0 100 250" class="skel" aria-hidden="true"><defs>
<radialGradient id="skBone" cx="40%" cy="30%" r="75%"><stop offset="0" stop-color="#fbf5e4"/><stop offset=".55" stop-color="#e4d8b6"/><stop offset="1" stop-color="#a8996f"/></radialGradient>
<linearGradient id="skPole" x1="0" x2="1"><stop offset="0" stop-color="#4a4f57"/><stop offset=".5" stop-color="#c9ced6"/><stop offset="1" stop-color="#3c4047"/></linearGradient>
<g id="skThick"><path d="M33 64 30 104M67 64 70 104M41 150 39 192M59 150 61 192M38 196 37 232M62 196 63 232"/></g>
<g id="skMid"><path d="M50 62C44 59 36 58 30 61M50 62C56 59 64 58 70 61M29 107 23 142M31 107 27 143M71 107 77 142M69 107 73 143M41 197 42 231M59 197 58 231"/>
<path d="M49 68C38 66 31 70 31 77C32 81 38 82 47 80M51 68C62 66 69 70 69 77C68 81 62 82 53 80M49 74C37 72 29 77 30 85C31 89 38 89 47 86M51 74C63 72 71 77 70 85C69 89 62 89 53 86M49 80C36 79 28 85 30 93C32 96 39 95 47 92M51 80C64 79 72 85 70 93C68 96 61 95 53 92M49 86C36 86 29 92 31 100C33 103 40 101 47 98M51 86C64 86 71 92 69 100C67 103 60 101 53 98M49 92C38 93 32 99 34 106C36 108 41 106 46 103M51 92C62 93 68 99 66 106C64 108 59 106 54 103M49 98C41 100 37 105 38 110M51 98C59 100 63 105 62 110"/></g>
<g id="skThin"><path d="M22 145 20 156M24 146 23 158M26 146 26 158M28 145 29 156M78 145 80 156M76 146 77 158M74 146 74 158M72 145 71 156M36 234 31 241M37 235 34 242M39 235 38 242M64 234 69 241M63 235 66 242M61 235 62 242"/></g></defs>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">
<use href="#skThick" stroke="#4e4535" stroke-width="6.2"/><use href="#skThick" stroke="#e7dcbd" stroke-width="4.6"/><use href="#skThick" stroke="#fffbef" stroke-width="1.4" opacity=".7"/>
<use href="#skMid" stroke="#4e4535" stroke-width="3.4"/><use href="#skMid" stroke="#e7dcbd" stroke-width="2.2"/><use href="#skMid" stroke="#fffbef" stroke-width=".7" opacity=".7"/>
<use href="#skThin" stroke="#4e4535" stroke-width="2"/><use href="#skThin" stroke="#e7dcbd" stroke-width="1.1"/></g>
<g fill="url(#skBone)" stroke="#4e4535" stroke-width=".7">
<rect x="47" y="51" width="6" height="3.4" rx="1.4"/><rect x="47" y="55" width="6" height="3.4" rx="1.4"/><rect x="47.5" y="59" width="5" height="3" rx="1.3"/>
<rect x="47.3" y="66" width="5.4" height="34" rx="2.4"/>
<rect x="46" y="104" width="8" height="5" rx="2"/><rect x="45.6" y="110" width="8.8" height="5.2" rx="2"/><rect x="45.4" y="116.2" width="9.2" height="5.4" rx="2"/><rect x="45.4" y="122.6" width="9.2" height="5.4" rx="2"/>
<path d="M50 128c-5-2-13-4-17-1-4 4-3 13 1 18 3 4 8 5 12 5l4-6 4 6c4 0 9-1 12-5 4-5 5-14 1-18-4-3-12-1-17 1z"/>
<ellipse cx="33" cy="64" rx="4.4" ry="3.6"/><ellipse cx="67" cy="64" rx="4.4" ry="3.6"/>
<ellipse cx="29.5" cy="105" rx="3.4" ry="2.8"/><ellipse cx="70.5" cy="105" rx="3.4" ry="2.8"/>
<ellipse cx="41.5" cy="148" rx="3.8" ry="3.4"/><ellipse cx="58.5" cy="148" rx="3.8" ry="3.4"/>
<ellipse cx="39" cy="194" rx="4.2" ry="3.2"/><ellipse cx="61" cy="194" rx="4.2" ry="3.2"/>
<ellipse cx="25.5" cy="144" rx="4" ry="2.6"/><ellipse cx="74.5" cy="144" rx="4" ry="2.6"/>
<path d="M33 232c-2 2-4 4 0 5h8c1-2 0-4-2-5zM67 232c2 2 4 4 0 5h-8c-1-2 0-4 2-5z"/>
<path d="M50 9c9 0 15 6 15 15 0 5-2 9-4 11l-1 6h-20l-1-6c-2-2-4-6-4-11 0-9 6-15 15-15z"/>
<path d="M41 41h18l-1 6c-2 3-14 3-16 0z"/></g>
<g fill="#5b4f3a"><path d="M46 36c-1-2-2-6-1-8 2-1 4 0 5 2 1-2 3-3 5-2 1 2 0 6-1 8z" opacity=".25"/></g>
<path d="M50 9c6 0 11 3 13 8" stroke="#fffbef" stroke-width="1.2" fill="none" opacity=".6"/>
<g fill="#1a140d"><path d="M41.6 25.6c1-3 6-3.6 7-.4.4 2.6-1.4 5-3.8 5s-3.8-2-3.2-4.6zM58.4 25.6c-1-3-6-3.6-7-.4-.4 2.6 1.4 5 3.8 5s3.8-2 3.2-4.6z"/><path d="M50 30.6l-2 4.2c.6 1.2 3.4 1.2 4 0z"/></g>
<circle cx="45" cy="27.6" r=".9" fill="#ff2a2a" class="skel-eye"/><circle cx="55" cy="27.6" r=".9" fill="#ff2a2a" class="skel-eye"/>
<path d="M43 40.6h14M44.8 39v3.4M47 39v3.6M49 39v3.6M51 39v3.6M53 39v3.6M55.2 39v3.4M44 43.6h12M46.4 42.6v2.6M49 42.6v2.8M51 42.6v2.8M53.6 42.6v2.6" stroke="#4e4535" stroke-width=".5"/>
<g fill="#3b3226" opacity=".55"><ellipse cx="44" cy="141" rx="2.2" ry="3"/><ellipse cx="56" cy="141" rx="2.2" ry="3"/></g>
</svg>`;
// リアル寄りのグレイ型宇宙人（細い腕で鎖をにぎっている）
const ALIEN = `<svg viewBox="0 0 64 84" class="alien" aria-hidden="true"><defs>
<radialGradient id="alSkin" cx="42%" cy="28%" r="75%"><stop offset="0" stop-color="#d7e2cf"/><stop offset=".55" stop-color="#9db394"/><stop offset="1" stop-color="#55684f"/></radialGradient>
<linearGradient id="alBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a9bd9f"/><stop offset="1" stop-color="#4d5f48"/></linearGradient>
<radialGradient id="alEye" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#3a4250"/><stop offset=".45" stop-color="#0b0e13"/><stop offset="1" stop-color="#000"/></radialGradient>
<linearGradient id="alChain" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef1f5"/><stop offset="1" stop-color="#7d8592"/></linearGradient></defs>
<path d="M22 56c4-3 16-3 20 0l4 28H18z" fill="url(#alBody)"/>
<path d="M28.5 46h7l-.8 11h-5.4z" fill="#7d9175"/>
<path d="M32 3c15 0 24 11 23 24-1 12-11 22-23 22S10 39 9 27C8 14 17 3 32 3z" fill="url(#alSkin)"/>
<path d="M14 18c4-6 10-9 18-9" stroke="#eef4ea" stroke-opacity=".45" stroke-width="2" fill="none" stroke-linecap="round"/>
<path d="M13 27c3-8 12-8 16 2-5 4-13 4-16-2z" fill="url(#alEye)"/><path d="M51 27c-3-8-12-8-16 2 5 4 13 4 16-2z" fill="url(#alEye)"/>
<ellipse cx="18.5" cy="25" rx="2.4" ry="1.3" fill="#fff" opacity=".75" transform="rotate(-20 18.5 25)"/><ellipse cx="41.5" cy="25" rx="2.4" ry="1.3" fill="#fff" opacity=".75" transform="rotate(20 41.5 25)"/>
<circle cx="30.8" cy="36.5" r=".7" fill="#33402f"/><circle cx="33.2" cy="36.5" r=".7" fill="#33402f"/>
<path d="M29 41.5q3 1 6 0" stroke="#3d4b39" stroke-width="1" fill="none" stroke-linecap="round"/>
<path d="M23 59c-6 3-7 8-2 9l6 .5" stroke="#8ea585" stroke-width="2.6" fill="none" stroke-linecap="round"/>
<path d="M41 59c6 3 7 8 2 9l-6 .5" stroke="#7d9175" stroke-width="2.6" fill="none" stroke-linecap="round"/>
<g fill="none" stroke="url(#alChain)" stroke-width="1.8"><ellipse cx="20" cy="68" rx="4" ry="2.4"/><ellipse cx="26" cy="68" rx="2.4" ry="1.6"/><ellipse cx="32" cy="68" rx="4" ry="2.4"/><ellipse cx="38" cy="68" rx="2.4" ry="1.6"/><ellipse cx="44" cy="68" rx="4" ry="2.4"/></g>
<path d="M26 66.5l1.6 1.5-1.6 1.6M28 66.6l1.4 1.4-1.4 1.5M38 66.5l-1.6 1.5 1.6 1.6M36 66.6l-1.4 1.4 1.4 1.5" stroke="#9db394" stroke-width="1.2" fill="none" stroke-linecap="round"/>
</svg>`;
const CHAIN = '<i class="chain c1"></i><i class="chain c2"></i>';
function renderTrash(items) {
  const list = $('#list');
  const days = state.trashDays || 30;
  const head = `<div class="trash-head">${SKELETON}<div><strong>ゴミ箱</strong></div></div>`;
  if (!items.length) {
    list.innerHTML = head + `<div class="empty trash-empty">${ICON.trash}<h2>${state.filter === 'all' ? 'ゴミ箱は空です' : 'ここにはありません'}</h2></div>`;
    return;
  }
  const folders = items.filter((i) => i.type === 'folder'), files = items.filter((i) => i.type !== 'folder');
  let html = head;
  if (folders.length) html += `<div class="section-label">フォルダ</div>` + folders.map(cardHtml).join('');
  if (files.length) html += `<div class="section-label">ファイル（${files.length}）</div>` + files.map(cardHtml).join('');
  list.innerHTML = html;
  list.querySelectorAll('.card').forEach((c, i) => {
    const it = items.find((x) => x.id === c.dataset.id); if (!it) return;
    c.classList.add('captive');
    c.style.setProperty('--d', `${Math.min(i, 12) * 70}ms`);
    c.style.setProperty('--sw', `${2.4 + (i % 5) * 0.37}s`);
    c.style.setProperty('--bd', `${-(Date.now() % 6000) / 1000}s`);   // 全部いっしょに光るように、時計に合わせる
    const left = it.trash?.days_left ?? days;
    const host = (state.view !== 'rows' && it.type !== 'folder' && c.querySelector('.thumb')) || c;
    if (host !== c) c.classList.add('captive-media');
    host.insertAdjacentHTML('beforeend', `<div class="captive-fx grave-fx"><i class="alert"></i><span class="captor">${SKELETON}</span><span class="days-tag${left <= 3 ? ' soon' : ''}">あと ${left} 日</span></div>`);
    const meta = c.querySelector('.meta');
    if (meta && it.trash) meta.innerHTML = `${avatarHtml(it.trash.by || '', 'xs')}${esc(it.trash.by || '')} が削除 · ${fmtDate(it.trash.at)}${it.trash.n > 1 ? ` · 中の ${it.trash.n - 1} 件も` : ''}${it.type === 'folder' ? ` · あと ${left} 日` : ''}`;
  });
}
function trashMenu(it, anchor) {
  if (!it) return;
  const can = it.trash?.can;
  openPopover(anchor, `
    <h2 class="pop-title">${esc(it.name)}</h2>
    ${can ? `<button class="menu-item" data-a="restore"><span class="ic">${ICON.restore}</span><span>復元</span></button>
    <button class="menu-item danger" data-a="purge"><span class="ic">${ICON.trash}</span><span>完全に削除</span></button>` : `<p class="small muted" style="padding:8px 12px">鍵がかかっているので操作できません</p>`}`,
  (pop) => pop.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    b.blur();
    const card = $(`#list .card[data-id="${CSS.escape(it.id)}"]`);
    if (b.dataset.a === 'restore') {
      closePopover();
      try {
        const out = await api('/api/trash/' + it.id + '/restore', { method: 'POST' });
        if (card) { card.classList.add('freed'); await wait(900); }
        toast(`「${out.item?.name || it.name}」を復元しました`, 3500, out.item ? () => goToItem(out.item.id) : null);
        load(true);
      } catch (ex) { toast(ex.offline ? 'オフラインのため、電波があるときにしてください' : ex.message); }
    }
    if (b.dataset.a === 'purge') {
      const label = b.querySelector('span:last-child');
      if (!b.dataset.armed) { b.dataset.armed = '1'; label.textContent = '完全に削除する'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; label.textContent = '完全に削除'; } }, 3000); return; }
      closePopover();
      // 押した瞬間に消えて見せる（サーバーの返事は待たない）。失敗したときだけ戻す
      if (card) card.classList.add('abducted');
      toast('完全に削除しました');
      try { await api('/api/trash/' + it.id, { method: 'DELETE' }); setTimeout(() => load(true), card ? 900 : 0); }
      catch (ex) { card?.classList.remove('abducted'); toast(ex.offline ? 'オフラインのため、電波があるときにしてください' : ex.message); }
    }
  }));
}

// ---------- アプリの説明（だれでも読める・管理者が書き直せる） ----------
const ABOUT_DEFAULT = `# X-FILE とは
家族・友だち・劇団のみんなで、動画・画像・ファイルを置いておく場所です。Google ドライブのように、フォルダに分けて入れられます。

# 入れられるもの
- 動画：YouTube に「限定公開」で保存され、アプリの中で再生できます
- 画像：Gyazo に保存されます。指2本や、ダブルタップで拡大できます
- ファイル：Google ドライブに保存され、アプリの中で開けます
- リンク：Pages・Numbers・Keynote の共有リンクや、ウェブページ。Pages は自動で PDF になり、全ページ読めます

# 使い方
1. 右下の「＋ 新規」を押して、入れたいものを選びます
2. フォルダやアルバムを開いてから入れると、そこに入ります
3. ものを長押しか「︙」で、名前の変更・移動・削除・ダウンロードなどができます

# 公開範囲
- 追加した人が、「全員」「自分」「グループ」「選んだ人」から選べます
- 鍵がかかったものは、一覧に名前と鍵マークだけ出て、中身は見られる人にだけ見えます
- 管理者はすべて見られます

# みんなと使う
- コメントとリアクションを付けられます
- ブックマークは自分の一覧です
- 上のアイコンで、いま同じ場所を見ている人がわかります
- ベルの記号か「︙」の「通知を送る」で、そのものを見られる人の端末にすぐ通知が届きます
- 追加・コメント・アルバム・リアクション・共有・PDF の通知は、メニューの「通知」で、人ごとに受け取る種類と通知しない時間を選べます

# 削除とゴミ箱
- 削除したものは、ゴミ箱に 30 日間残ります。ゴミ箱から元に戻せます
- 30 日たつと、自動で完全に削除されます

# 履歴
- だれが・いつ・何を追加／削除／変更したかが残ります。履歴は消せません

# アカウント
- 右上の丸を押すと、アイコン画像・表示名・パスワードを変えられます
- はじめての人は「招待のパスワード」で入り、自分のパスワードを決めます
- 1つの名前が1人です。スマホと PC の両方で入っても1人と数えます`;
function aboutHtml(text) {
  const out = []; let list = null;
  const flush = () => { if (list) { out.push(`<${list.t}>${list.items.join('')}</${list.t}>`); list = null; } };
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trimEnd();
    let m;
    if ((m = line.match(/^#{1,3}\s+(.*)/))) { flush(); out.push(`<h3>${esc(m[1])}</h3>`); }
    else if ((m = line.match(/^\s*[-・]\s+(.*)/))) { if (list?.t !== 'ul') { flush(); list = { t: 'ul', items: [] }; } list.items.push(`<li>${esc(m[1])}</li>`); }
    else if ((m = line.match(/^\s*\d+[.．)]\s*(.*)/))) { if (list?.t !== 'ol') { flush(); list = { t: 'ol', items: [] }; } list.items.push(`<li>${esc(m[1])}</li>`); }
    else if (!line.trim()) flush();
    else { flush(); out.push(`<p>${esc(line)}</p>`); }
  }
  flush();
  return out.join('');
}
async function aboutSheet() {
  let d;
  try { d = await api('/api/about'); }
  catch (e) { toast(e.offline ? 'オフラインのため表示できません' : e.message); return; }
  const text = d.text || ABOUT_DEFAULT;
  openSheet(`
    <h2>アプリの説明</h2>
    <div class="about">${aboutHtml(text)}</div>
    ${d.updated ? `<p class="small muted" style="margin-top:14px">最終更新：${fmtDate(d.updated)}</p>` : ''}
    ${state.role === 'admin' ? '<button class="btn ghost wide" id="aboutEdit" style="margin-top:12px">編集</button>' : ''}`,
  (sheet) => sheet.addEventListener('click', (e) => {
    const b = e.target.closest('#aboutEdit'); if (!b) return;
    b.blur();
    openSheet(`
      <h2>アプリの説明の編集</h2>
      <textarea id="aboutText" style="min-height:50vh;font-size:15px">${esc(text)}</textarea>
      <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn ghost" id="aboutBack">キャンセル</button><button class="btn primary" id="aboutSave">保存</button></div>`,
    (sh) => sh.addEventListener('click', async (ev) => {
      const t = ev.target.closest('button'); if (!t) return;
      t.blur();
      if (t.id === 'aboutBack') aboutSheet();
      if (t.id === 'aboutSave') {
        try { await api('/api/about', { method: 'PUT', json: { text: $('#aboutText', sh).value } }); toastMid('保存しました'); aboutSheet(); }
        catch (ex) { toast(ex.offline ? 'オフラインのため、電波があるときに保存してください' : ex.message); }
      }
    }));
  }));
}

// 通知の設定画面（この端末のオン・オフと、人ごとの受け取り方）
async function pushSheet() {
  const st = await pushState();
  let pf = null; try { pf = await api('/api/npref'); } catch {}
  const msg = {
    denied: '端末の設定で通知が止められています。iPhone は「設定」→「通知」→「X-FILE」、Mac は「システム設定」→「通知」でブラウザを許可してください。',
    unsupported: isIOS() && !isStandalone() ? 'iPhone では、ホーム画面に追加した X-FILE からだけ通知を受け取れます。Safari の共有ボタン →「ホーム画面に追加」→ ホーム画面の X-FILE から開いてください。' : 'このブラウザは通知に対応していません。',
  }[st];
  const seg3 = (k, opts) => `<div class="seg np-seg" data-np="${k}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${pf[k] === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const sw = (k, label) => `<div class="set-row"><span>${label}</span><input type="checkbox" switch class="hap-switch" data-npsw="${k}" ${pf[k] !== 'off' ? 'checked' : ''} aria-label="${label}"></div>`;
  const hours = (k, v) => `<select class="np-h" data-nph="${k}">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === v ? ' selected' : ''}>${h}:00</option>`).join('')}</select>`;
  openSheet(`
    <h2>通知</h2>
    ${msg ? `<p class="note">${esc(msg)}</p>` : ''}
    ${st === 'on' || st === 'off' ? `<div class="set-row"><span>この端末に届ける</span><input type="checkbox" switch class="hap-switch" id="pushSw" ${st === 'on' ? 'checked' : ''} aria-label="この端末に届ける"></div>` : ''}
    ${st === 'unsupported' && isIOS() ? '<button class="btn ghost wide" id="pushOn">通知オン</button>' : ''}
    ${pf ? `
    <div class="np-h3">追加</div>${seg3('add', [['all', '全部'], ['mine', '自分のフォルダ'], ['off', 'なし']])}
    <div class="np-h3">コメント</div>${seg3('comment', [['all', '全部'], ['mine', '自分の投稿'], ['off', 'なし']])}
    <div class="np-h3">その他</div>
    ${sw('album', 'アルバム')}${sw('react', 'リアクション')}${sw('share', '共有')}${sw('pdf', 'PDF')}
    ${state.limited || state.role === 'reviewer' ? '' : '<div class="set-row"><span>閲覧リクエスト</span><input type="checkbox" switch class="hap-switch" checked disabled aria-label="閲覧リクエスト"></div>'}
    <div class="np-h3">通知しない時間</div>
    <div class="set-row"><span>時間を指定</span><input type="checkbox" switch class="hap-switch" id="npQuiet" ${pf.quiet?.on ? 'checked' : ''} aria-label="通知しない時間"></div>
    <div class="set-row np-time" ${pf.quiet?.on ? '' : 'hidden'}>${hours('from', pf.quiet?.from ?? 1)}<span>〜</span>${hours('to', pf.quiet?.to ?? 7)}</div>` : ''}
    ${st === 'on' ? '<button class="btn ghost wide" id="pushTest" style="margin-top:14px">テスト通知の送信</button>' : ''}`,
  (sheet) => {
    // 変えたらすぐ保存する
    const save = async (patch) => { try { pf = await api('/api/npref', { method: 'PUT', json: patch }); } catch (ex) { toast(ex.offline ? 'オフラインのため、電波があるときにしてください' : ex.message); } };
    sheet.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.id === 'pushSw') { if (t.checked) { if (!(await enablePush())) t.checked = false; } else await disablePush(); return; }
      if (t.dataset.npsw) { save({ [t.dataset.npsw]: t.checked ? 'on' : 'off' }); return; }
      if (t.id === 'npQuiet') { sheet.querySelector('.np-time').hidden = !t.checked; save({ quiet: { ...pf.quiet, on: t.checked } }); return; }
      if (t.dataset.nph) save({ quiet: { ...pf.quiet, [t.dataset.nph]: Number(t.value) } });
    });
    sheet.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      b.blur();
      const sg = b.closest('[data-np]');
      if (sg && b.dataset.v) { sg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); save({ [sg.dataset.np]: b.dataset.v }); return; }
      if (b.id === 'pushOn') { if (await enablePush()) pushSheet(); }
      if (b.id === 'pushTest') {
        if (b._ac) { b._ac.abort(); return; }
        const pac = new AbortController(); b._ac = pac; b.classList.add('busy');
        try { const r = await api('/api/push/test', { method: 'POST', signal: pac.signal }); toast(r.sent ? 'テスト通知を送りました。数秒で届きます' : 'この名前で登録された端末がありません', 3500); }
        catch (ex) { toast(ex.canceled ? 'キャンセルしました' : ex.message); } finally { b._ac = null; b.classList.remove('busy'); }
      }
    });
  });
}

// ---------- アイコン画像：選んだ画像を真ん中で正方形に切り抜いて、小さくしてから保存 ----------
function pickAvatar() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    try {
      const src = await toJpegIfHeic(f);
      const url = URL.createObjectURL(src);
      const img0 = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      // 元の写真も小さくして残す（あとで大きさや位置を直せるように）
      const k = Math.min(1, 1200 / Math.max(img0.naturalWidth, img0.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img0.naturalWidth * k); c.height = Math.round(img0.naturalHeight * k);
      c.getContext('2d').drawImage(img0, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let orig = c.toDataURL('image/jpeg', 0.85);
      if (orig.length > 1100000) orig = c.toDataURL('image/jpeg', 0.6);
      const img = await loadImg(orig);
      avatarEditor(img, orig, { orig });
    } catch (ex) { toast('画像を読み込めませんでした'); logError('avatar-load', String(ex && ex.message || ex)); }
  };
  inp.click();
}
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
// いまのアイコンの大きさ・位置を直す（元の写真があればそれを使う）
async function reEditAvatar() {
  let d;
  try { d = await api('/api/me/avatar'); } catch (e) { toast(e.offline ? 'オフラインのため、電波があるときにしてください' : e.message); return; }
  const src = d.orig || d.data || state.avatars[state.name];
  if (!src) { pickAvatar(); return; }
  try { avatarEditor(await loadImg(src), src, { crop: d.orig ? d.crop : null }); }
  catch { toast('画像を読み込めませんでした'); }
}
// 指で動かす・2本指（またはバー）で拡大して、丸の中に入れる部分を選ぶ
// 写真を枠の中で、1本指で動かす・2本指で大きさを変える（アイコンと背景の画像で使う）
// 枠より大きいときは枠からはみ出さないように、小さいときは枠の中で自由に動かせる
function makeCropper(box, im, { W, H, BW, BH, crop = null, zmin = 0.4, zmax = 10 }) {
  const base = Math.max(BW / W, BH / H);
  let zoom = 1, x = (BW - W * base) / 2, y = (BH - H * base) / 2;
  if (crop) { zoom = Math.max(zmin, Math.min(zmax, crop.z || 1)); const s0 = base * zoom; x = BW / 2 - crop.cx * s0; y = BH / 2 - crop.cy * s0; }
  const lim = (v, len, B) => (len >= B ? Math.min(0, Math.max(B - len, v)) : Math.max(0, Math.min(B - len, v)));
  // 真ん中に近づいたら、ぴたっと止めて中央の線を出す（縦・横それぞれ）
  const gv = document.createElement('i'), gh = document.createElement('i');
  gv.className = 'crop-guide v'; gh.className = 'crop-guide h'; box.append(gv, gh);
  let vx = x, vy = y, hideT = null, wasV = false, wasH = false;
  const SNAP = Math.max(4, BW * 0.02);
  const draw = (show = true) => {
    const s = base * zoom; x = lim(x, W * s, BW); y = lim(y, H * s, BH);
    const cxOff = x + W * s / 2 - BW / 2, cyOff = y + H * s / 2 - BH / 2;
    const onV = Math.abs(cxOff) < SNAP && W * s !== BW, onH = Math.abs(cyOff) < SNAP && H * s !== BH;
    vx = onV ? BW / 2 - W * s / 2 : x; vy = onH ? BH / 2 - H * s / 2 : y;
    vx = lim(vx, W * s, BW); vy = lim(vy, H * s, BH);
    im.style.transform = `translate(${vx}px, ${vy}px) scale(${s})`;
    if (show) {
      gv.classList.toggle('on', onV); gh.classList.toggle('on', onH);
      if ((onV && !wasV) || (onH && !wasH)) haptic();
      wasV = onV; wasH = onH;
      clearTimeout(hideT); hideT = setTimeout(() => { if (!pts.size) { gv.classList.remove('on'); gh.classList.remove('on'); } }, 900);
    }
  };
  const zoomAt = (nz, cx = BW / 2, cy = BH / 2) => {
    nz = Math.max(zmin, Math.min(zmax, nz));
    const s0 = base * zoom, s1 = base * nz;
    x = cx - (cx - x) * (s1 / s0); y = cy - (cy - y) * (s1 / s0);
    zoom = nz; draw();
  };
  const local = (e) => { const r = box.getBoundingClientRect(); return { x: (e.clientX - r.left) * (BW / r.width), y: (e.clientY - r.top) * (BH / r.height) }; };
  // 2本指：指の間の距離で大きさ（ゆっくり変わるように弱めてある）、指の真ん中の動きで位置
  const pts = new Map(); let pinch = null;
  const startPinch = () => {
    const [a, b] = [...pts.values()], s0 = base * zoom, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    pinch = { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), z: zoom, px: (mx - x) / s0, py: (my - y) / s0 };
  };
  box.addEventListener('pointerdown', (e) => { try { box.setPointerCapture(e.pointerId); } catch {} pts.set(e.pointerId, local(e)); if (pts.size === 2) startPinch(); });
  box.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    const prev = pts.get(e.pointerId), now = local(e);
    pts.set(e.pointerId, now);
    if (pts.size === 1 && !pinch) { x += now.x - prev.x; y += now.y - prev.y; draw(); }
    else if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      zoom = Math.max(zmin, Math.min(zmax, pinch.z * Math.pow(d / pinch.d, 0.6)));
      const s1 = base * zoom;
      x = (a.x + b.x) / 2 - pinch.px * s1; y = (a.y + b.y) / 2 - pinch.py * s1;
      draw();
    }
  });
  // 指を1本離したら、残った指でそのまま動かせるように仕切り直す
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  box.addEventListener('wheel', (e) => { e.preventDefault(); const p = local(e); zoomAt(zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)), p.x, p.y); }, { passive: false });
  // Mac の Safari のトラックパッド（2本指ピンチ）
  let g0 = null;
  box.addEventListener('gesturestart', (e) => { e.preventDefault(); g0 = pts.size ? null : { z: zoom, p: local(e) }; });
  box.addEventListener('gesturechange', (e) => { e.preventDefault(); if (g0 && !pts.size) zoomAt(g0.z * Math.pow(e.scale, 0.6), g0.p.x, g0.p.y); });
  box.addEventListener('gestureend', (e) => { e.preventDefault(); g0 = null; });
  draw(false);
  return { get: () => ({ x: vx, y: vy, s: base * zoom, zoom }), crop: () => { const s = base * zoom; return { z: zoom, cx: (BW / 2 - vx) / s, cy: (BH / 2 - vy) / s }; } };
}
function avatarEditor(img, url, opt = {}) {
  const BOX = 260, W = img.naturalWidth, H = img.naturalHeight;
  openSheet(`
    <h2>アイコン画像</h2>
    <div class="crop" id="crop"><img src="${url}" alt="" draggable="false"><div class="crop-ring"></div></div>
    <div style="height:10px"></div>
    ${state.avatars[state.name] || !opt.orig ? `<div class="row av-sub">${opt.orig ? '' : '<button class="btn ghost" id="avPick">写真を選択</button>'}${state.avatars[state.name] ? '<button class="btn ghost danger-text" id="avOff">画像を削除</button>' : ''}</div>` : ''}
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>キャンセル</button><button class="btn primary" id="cropOk">保存</button></div>`,
  (sheet) => {
    const box = $('#crop', sheet), im = $('img', box);
    const cr = makeCropper(box, im, { W, H, BW: BOX, BH: BOX, crop: opt.crop });
    $('#avPick', sheet)?.addEventListener('click', (e) => { e.currentTarget.blur(); pickAvatar(); });
    $('#avOff', sheet)?.addEventListener('click', async (e) => {
      const b = e.currentTarget; b.blur();
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = '削除する'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = '画像を削除'; } }, 3000); return; }
      try { await api('/api/me', { method: 'PATCH', json: { avatar: null } }); delete state.avatars[state.name]; store.set('avatars', state.avatars); paintMyAvatar(); render(); toast('アイコン画像を削除しました'); accountSheet(); }
      catch (ex) { toast(ex.offline ? 'オフラインのため、電波があるときにしてください' : ex.message); }
    });
    $('#cropOk', sheet).addEventListener('click', async (e) => {
      e.currentTarget.blur();
      const { x, y, s } = cr.get(), S = 200;
      const c = document.createElement('canvas'); c.width = S; c.height = S;
      const g = c.getContext('2d'); g.fillStyle = '#1a1d23'; g.fillRect(0, 0, S, S);
      g.drawImage(img, x * S / BOX, y * S / BOX, W * s * S / BOX, H * s * S / BOX);
      const data = c.toDataURL('image/jpeg', 0.86);
      const crop = cr.crop();
      try {
        await api('/api/me', { method: 'PATCH', json: { avatar: data, crop, ...(opt.orig ? { orig: opt.orig } : {}) } });
        state.avatars[state.name] = data; store.set('avatars', state.avatars);
        closeSheet(); paintMyAvatar(); render();
        toast('アイコン画像を変えました');
      } catch (ex) { toast(ex.offline ? 'オフラインのため、電波があるときに変えてください' : ex.message); }
    });
  });
}

// ---------- 通知・履歴から、その場所へ飛ぶ ----------
async function goToItem(id, action = null, type = null) {
  if (!id) return;
  if (type === 'album') { closeSheet({ silent: true }); if (!$('#viewer').hidden) closeViewer({ silent: true }); location.hash = '#/a/' + id; return; }
  let it;
  let home = null;
  try { const r = callPre.get(id) || await api('/api/items/' + encodeURIComponent(id)); callPre.delete(id); it = r.item; home = r.album_home; }
  catch (e) { toast(/見つかりません/.test(e.message) ? 'もう削除されています' : (e.offline ? 'オフラインのため開けません' : e.message)); return; }
  closeSheet({ silent: true }); closePopover();
  if (!$('#viewer').hidden) closeViewer({ silent: true });
  if (it.type === 'folder') { goFolder(it.id); return; }
  // その項目が入っているフォルダ（アルバムに直接入れたものはアルバム）を開いてから、項目を開く
  if (home) {
    if (state.mode !== 'album' || state.albumId !== home || state.query) { state.query = ''; $('#searchInput').value = ''; history.pushState(null, '', '#/a/' + home); await route(); }
  } else if ((pidOf(it) || null) !== (state.parent || null) || state.mode !== 'folder' || state.query) {
    state.query = ''; $('#searchInput').value = '';
    const h = folderHash(pidOf(it));
    history.pushState(null, '', h);
    await route();
  }
  if (state.filter !== 'all' && state.filter !== kindOf(it)) { state.filter = 'all'; $('#filters').querySelectorAll('[data-filter]').forEach((c) => c.classList.toggle('on', c.dataset.filter === 'all')); render(); }
  const target = state.items.find((i) => i.id === it.id) || it;
  if (action === 'comment' || action === 'react') { openViewer(target); commentSheet(target); return; }
  openViewer(target);
  const card = document.querySelector(`.card[data-id="${it.id}"]`); card?.scrollIntoView({ block: 'center' });
}

// ---------- 履歴 ----------
const ACT_TEXT = { icon: 'アイコン画像を変えました', unicon: 'アイコン画像を削除しました', order: 'フォルダを並べ替えました', vis: '公開範囲を変えました', dup: '複製しました', add: '追加しました', delete: 'ゴミ箱に入れました', restore: 'ゴミ箱から戻しました', purge: '完全に削除しました', rename: '名前を変えました', move: '移動しました', pin: 'ピン留めしました', unpin: 'ピン留めを解除しました' };
const TYPE_TEXT = { folder: 'フォルダ', video: '動画', image: '画像', file: 'ファイル', album: 'アルバム' };
function actSentence(e) {
  if (e.action === 'profile') return esc(e.detail || 'プロフィールを変えました');
  const what = `${TYPE_TEXT[e.item_type] || ''}「${esc(e.item_name || '')}」`;
  if (e.action === 'rename') return `${TYPE_TEXT[e.item_type] || ''}の名前を「${esc(e.detail || '')}」から「${esc(e.item_name || '')}」に変えました`;
  if (e.action === 'move') return `${what}を「${esc(e.detail || '')}」へ移動しました`;
  if (e.item_type === 'album' && e.action === 'delete') return `アルバム「${esc(e.item_name || '')}」を削除しました`;
  if (e.item_type === 'album' && e.action === 'add') return `アルバム「${esc(e.item_name || '')}」を作りました`;
  if (e.action === 'album') return `${what}をアルバム「${esc(e.detail || '')}」に入れました`;
  if (e.action === 'unalbum') return `${what}をアルバム「${esc(e.detail || '')}」から削除しました`;
  if (e.action === 'share' || e.action === 'unshare') { let n = []; try { n = JSON.parse(e.detail || '[]'); } catch {} return `${what}${e.action === 'share' ? 'を' : 'の共有を'}${esc(n.join('・'))}さん${e.action === 'share' ? 'に共有しました' : 'から解除しました'}`; }
  if (e.action === 'join') return 'はじめて入りました';
  if (e.action === 'guest') return `${what}にリンクから入りました`;
  if (e.action === 'lock') return `${what}の公開範囲を「${esc(e.detail || '')}」にしました`;
  if (e.action === 'pdf') return `『${esc(e.item_name || '').replace(/^『(.*)』$/, '$1')}』が更新されました`;
  if (e.action === 'comment') return `${what}にコメントしました：${esc(e.detail || '')}`;
  if (e.action === 'react') return `${what}に ${emo(e.detail || '')} しました`;
  if (e.action === 'icon') return `${what}のアイコン画像を変えました`;
  if (e.action === 'unicon') return `${what}のアイコン画像を削除しました`;
  if (e.action === 'order') return `${e.item_name ? what + 'の中の' : e.owner ? 'マイドライブの' : 'ハイパードライブの'}フォルダを並べ替えました`;
  if (e.action === 'edit') return `${what}を編集しました`;
  return `${what}を${ACT_TEXT[e.action] || e.action}${e.detail && e.action !== 'move' ? `（${esc(e.detail)}）` : ''}`;
}
const fmtWhen = (ms) => { const d = new Date(ms); return d.toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); };
const actRow = (e) => `<div class="act${e.item_id && e.action !== 'delete' ? ' go' : ''}" ${e.item_id && e.action !== 'delete' ? `data-go="${e.item_id}" data-act="${e.action}" data-type="${e.item_type || ''}"` : ''}>${e.who_id === 'system' || e.action === 'pdf' ? `<span class="av sys">${ICON.clock}</span>` : avatarHtml(e.who_name)}
  <div class="act-body"><div>${e.action === 'pdf' ? actSentence(e) : `<strong>${esc(e.who_name || '名無し')}</strong>${e.who_id === 'system' ? '' : ' さん'}が${actSentence(e)}`}</div><div class="small muted">${fmtWhen(e.at)}</div></div>${state.role === 'admin' && e.id ? `<button type="button" class="act-x" data-del="${e.id}">削除</button>` : ''}</div>`;
// 履歴は日ごとにまとめる（Safari の履歴のように「今日」「昨日」「11月16日（日）」）
const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
function dayLabel(ms) {
  const d = new Date(ms), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
  if (dayKey(ms) === dayKey(now)) return '今日';
  if (dayKey(ms) === dayKey(y)) return '昨日';
  const w = '日月火水木金土'[d.getDay()];
  return `${d.getFullYear() === now.getFullYear() ? '' : d.getFullYear() + '年'}${d.getMonth() + 1}月${d.getDate()}日（${w}）`;
}
// 同じ人が続けて追加したもの（間が10分以内）は1行にまとめる。押すと中身が開く
const hhmm = (ms) => new Date(ms).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
const actRowT = (e) => actRow(e).replace(`<div class="small muted">${fmtWhen(e.at)}</div>`, `<div class="small muted">${hhmm(e.at)}</div>`);
function actRowsHtml(rows) {
  const out = [];
  for (let i = 0; i < rows.length;) {
    const e = rows[i];
    let j = i + 1;
    if (e.action === 'add' && e.item_type !== 'album' && e.item_type !== 'folder') {
      while (j < rows.length && rows[j].action === 'add' && rows[j].who_name === e.who_name && rows[j].item_type !== 'album' && rows[j].item_type !== 'folder' && rows[j - 1].at - rows[j].at <= 10 * 60e3) j++;
    }
    if (j - i < 3) { for (let k = i; k < j; k++) out.push(actRowT(rows[k])); i = j; continue; }
    const run = rows.slice(i, j), types = new Set(run.map((r) => r.item_type));
    const what = types.size === 1 ? (TYPE_TEXT[e.item_type] || '') : '';
    out.push(`<div class="act-bundle"><button type="button" class="act act-bhead">${avatarHtml(e.who_name)}<div class="act-body"><div><strong>${esc(e.who_name || '名無し')}</strong> さんが${what}${run.length}件を追加しました</div><div class="small muted">${hhmm(run[run.length - 1].at)}〜${hhmm(e.at)}</div></div><svg class="act-chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button><div class="act-brows">${run.map(actRowT).join('')}</div></div>`);
    i = j;
  }
  return out.join('');
}
function actDays(list, open = false) {
  // 日ごとの見出しを押すと、その日の分が開く（数も出す）
  const groups = [];
  for (const e of list) { const k = dayKey(e.at); let g = groups[groups.length - 1]; if (!g || g.k !== k) { g = { k, at: e.at, rows: [] }; groups.push(g); } g.rows.push(e); }
  const today = dayKey(Date.now());
  // 今日の分はまとめずにそのまま並べ、昨日より前は日ごとにまとめる（検索したときは全部開いて出す）
  return groups.map((g) => g.k === today && !open ? `<div class="act-today">${actRowsHtml(g.rows)}</div>` : `<div class="act-group${open ? ' open' : ''}" data-day="${g.k}"><button type="button" class="act-day"><span>${dayLabel(g.at)}</span><b>${g.rows.length}件</b><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button><div class="act-rows"><div>${actRowsHtml(g.rows)}</div></div></div>`).join('');
}
async function historySheet() {
  let entries;
  try { entries = (await api('/api/activity?limit=300')).entries; }
  catch (e) { toast(e.offline ? 'オフラインのため表示できません' : e.message); return; }
  if (entries[0]) { store.set('seenAct', entries[0].id); }
  feedUnread = 0; paintBell();
  openSheet(`
    <div class="act-head"><h2>履歴</h2>${state.role === 'admin' ? '<button type="button" class="chip" id="actEdit">編集</button>' : ''}</div>
    <div class="act-search"><input id="actQ" type="search" placeholder="履歴を検索" autocomplete="off" enterkeyhint="search"></div>
    <div class="act-list" id="actList">${actDays(entries) || '<p class="muted small">まだありません</p>'}</div>
    <button class="btn ghost wide" id="actMore"${entries.length >= 300 ? '' : ' hidden'}>さらに表示</button>`,
  (sheet) => {
    const listEl = $('#actList', sheet), more = $('#actMore', sheet), qEl = $('#actQ', sheet);
    let last = entries[entries.length - 1]?.id, q = '', t;
    const run = async () => {
      try {
        const d = (await api('/api/activity?limit=300' + (q ? '&q=' + encodeURIComponent(q) : ''))).entries;
        entries = d; last = d[d.length - 1]?.id;
        listEl.innerHTML = actDays(d, !!q) || `<p class="muted small">${q ? '見つかりませんでした' : 'まだありません'}</p>`;
        more.hidden = d.length < 300;
      } catch (ex) { toast(ex.message); }
    };
    qEl.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { q = qEl.value.trim(); run(); }, 300); });
    qEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { clearTimeout(t); q = qEl.value.trim(); qEl.blur(); run(); } });
    sheet.addEventListener('click', async (e) => {
      const ed = e.target.closest('#actEdit');
      if (ed) { ed.blur(); const on = sheet.classList.toggle('act-editing'); ed.textContent = on ? '完了' : '編集'; ed.classList.toggle('on', on); return; }
      const x = e.target.closest('.act-x');
      if (x) {
        e.stopPropagation(); x.blur();
        if (!x.dataset.armed) { x.dataset.armed = '1'; x.textContent = '削除する'; setTimeout(() => { if (x.isConnected) { delete x.dataset.armed; x.textContent = '削除'; } }, 3000); return; }
        try {
          await api('/api/activity/' + x.dataset.del, { method: 'DELETE' });
          entries = entries.filter((a) => String(a.id) !== x.dataset.del);
          const row = x.closest('.act'), grp = row.closest('.act-group');
          row.remove();
          const bun = row.closest('.act-bundle'); if (bun && !bun.querySelector('.act-brows .act')) bun.remove();
          if (grp) { const n = grp.querySelectorAll('.act:not(.act-bhead)').length; if (!n) grp.remove(); else { const b = grp.querySelector('.act-day b'); if (b) b.textContent = n + '件'; } }
        } catch (ex) { toast(ex.message); }
        return;
      }
      if (sheet.classList.contains('act-editing') && e.target.closest('[data-go]')) return;
      const day = e.target.closest('.act-day');
      if (day) { day.blur(); day.parentElement.classList.toggle('open'); return; }
      const bh = e.target.closest('.act-bhead');
      if (bh) { bh.blur(); bh.parentElement.classList.toggle('open'); return; }
      const g = e.target.closest('[data-go]'); if (g) { goToItem(g.dataset.go, g.dataset.act, g.dataset.type); return; }
      const b = e.target.closest('#actMore'); if (!b) return;
      b.blur();
      if (b._ac) { b._ac.abort(); return; }
      const mac = new AbortController(); b._ac = mac; b.textContent = '読み込み中';
      try {
        const add = (await api('/api/activity?limit=300&before=' + last + (q ? '&q=' + encodeURIComponent(q) : ''), { signal: mac.signal })).entries;
        entries.push(...add); last = entries[entries.length - 1]?.id;
        const openDays = new Set([...listEl.querySelectorAll('.act-group.open')].map((x) => x.dataset.day));
        listEl.innerHTML = actDays(entries, !!q);
        for (const k of openDays) listEl.querySelector(`.act-group[data-day="${k}"]`)?.classList.add('open');
        b.hidden = add.length < 300;
      } catch (ex) { toast(ex.canceled ? 'キャンセルしました' : ex.message); }
      finally { b._ac = null; b.textContent = 'さらに表示'; }
    });
  });
}

// ---------- ほかの人の追加・変更を、更新を押さなくても反映する（数秒おきに確認） ----------
let feedCursor = null, feedUnread = 0, feedBusy = false, pollCount = 0;
// ---------- いまオンラインの人 ----------
let online = [];
// いま自分がいる場所（フォルダ・アルバム・開いている写真など）
function currentPlace() {
  if (!$('#viewer').hidden && viewerList[viewerIdx]) return 'v:' + viewerList[viewerIdx].id;
  if (state.query) return 'search';
  if (state.mode === 'album') return 'a:' + state.albumId;
  if (state.mode === 'albums') return 'albums';
  if (state.mode === 'bookmarks') return 'bm';
  if (state.mode === 'trash') return 'trash';
  if (state.mode === 'recent') return 'recent';
  return 'f:' + (state.parent || 'root');
}
let placeSent = null, placeTimer = null;
// 場所が変わったら、すぐ（0.4秒後）みんなに知らせる
function pingPlace() {
  clearTimeout(placeTimer);
  placeTimer = setTimeout(async () => {
    const pl = currentPlace();
    if (pl === placeSent || !state.token || !navigator.onLine) return;
    placeSent = pl;
    try { const r = await api('/api/feed?here=1&place=' + encodeURIComponent(pl)); if (r.online) paintOnline(r.online); } catch {}
  }, 400);
}
// 名前ごとの色（Google ドキュメントのように、だれか分かりやすく）
const RING = ['#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#38d9a9', '#4dabf7', '#748ffc', '#da77f2', '#f783ac'];
const ringOf = (n) => { let h = 0; for (const c of String(n)) h = (h * 31 + c.codePointAt(0)) >>> 0; return RING[h % RING.length]; };
const hereAv = (n, cls = '') => `<span class="here-av ${cls}" style="--ring:${ringOf(n)}" title="${esc(n)}">${avatarHtml(n)}<span class="here-name">${esc(n)}</span></span>`;
function hereStack(names, max = 5) {
  return names.slice(0, max).map((n) => hereAv(n)).join('') + (names.length > max ? `<span class="here-more">+${names.length - max}</span>` : '');
}
function othersAt(place) { return place === 'f:me' ? [] : online.filter((p) => p.name !== state.name && p.place === place).map((p) => p.name); }
// 同じ場所にいる人を、画面のあちこちに並べる
function paintHere() {
  const here = othersAt(currentPlace().replace(/^v:.*/, '') || 'x');
  // 同じフォルダにいる人＋このフォルダの中の写真などを開いている人
  const ids = new Set((state.items || []).map((i) => i.id)), cur = currentPlace();
  const fol = !$('#viewer').hidden ? [] : [...new Set(online.filter((p) => p.name !== state.name && ((p.place === cur && cur !== 'f:me') || (p.place?.startsWith('v:') && ids.has(p.place.slice(2))))).map((p) => p.name))];
  const hs = $('#hereStack');
  if (hs) { const html = hereStack(fol); if (hs.dataset.sig !== html) { hs.innerHTML = html; hs.dataset.sig = html; } hs.hidden = !fol.length; }
  const vh = $('#vHere');
  if (vh) { const it = viewerList[viewerIdx]; const names = it && !$('#viewer').hidden ? othersAt('v:' + it.id) : []; const html = hereStack(names, 4); if (vh.dataset.sig !== html) { vh.innerHTML = html; vh.dataset.sig = html; } vh.hidden = !names.length; }
  // カード：その写真を開いている人・そのフォルダ／アルバムの中にいる人
  document.querySelectorAll('#list .card[data-id], #list .card[data-album]').forEach((card) => {
    const id = card.dataset.id || card.dataset.album;
    const names = [...new Set([...othersAt('v:' + id), ...othersAt('f:' + id), ...othersAt('a:' + id)])];
    let el = card.querySelector('.here-mini');
    const html = names.length ? names.slice(0, 3).map((n) => hereAv(n, 'mini')).join('') + (names.length > 3 ? `<span class="here-more mini">+${names.length - 3}</span>` : '') : '';
    if (!html) { el?.remove(); return; }
    if (!el) { el = document.createElement('span'); el.className = 'here-mini'; card.appendChild(el); }
    if (el.dataset.sig !== html) { el.innerHTML = html; el.dataset.sig = html; }
  });
  void here;
}
function paintOnline(list) {
  online = list || [];
  paintHere();
  const others = online.filter((p) => p.name !== state.name);
  const btn = $('#onlineBtn');
  if (btn) {
    btn.hidden = false;
    btn.innerHTML = `<span class="ol-stack">${others.slice(0, 3).map((p) => avatarHtml(p.name)).join('')}</span><span class="ol-dot"></span><span class="ol-n">${others.length + 1}</span>`;
    btn.setAttribute('aria-label', `現在オンライン ${others.length + 1} 人`);
  }
  const side = $('#sideOnline');
  if (side) side.innerHTML = `<div class="side-cap">オンライン（${online.length || 1}）</div>` + (online.length ? online : [{ name: state.name }]).map((p) => `<div class="ol-row">${avatarHtml(p.name, 'xs')}<span>${esc(p.name)}${p.name === state.name ? '（自分）' : ''}</span><i class="ol-dot"></i></div>`).join('');
}
const agoText = (ms) => { const d = Date.now() - ms; return d < 3600e3 ? `${Math.max(1, Math.round(d / 60e3))}分前` : d < 86400e3 ? `${Math.round(d / 3600e3)}時間前` : `${Math.round(d / 86400e3)}日前`; };
async function presenceSheet() {
  let d;
  try { d = await api('/api/presence'); }
  catch (e) { toast(e.offline ? 'オフラインのため表示できません' : e.message); return; }
  const on = d.people.filter((p) => d.now - p.last_at < d.online_ms), off = d.people.filter((p) => d.now - p.last_at >= d.online_ms);
  openSheet(`
    <h2>ログイン状況</h2>
    <div class="small muted" style="margin:6px 0 2px">オンライン（${on.length}人）</div>
    <div class="pres-list">${on.map((p) => `<div class="pres">${avatarHtml(p.name)}<strong>${esc(p.name)}</strong>${p.name === state.name ? '<span class="small muted">自分</span>' : ''}<span class="pres-st on"><i class="ol-dot"></i>オンライン</span></div>`).join('') || '<p class="muted small">いません</p>'}</div>
    ${off.length ? `<div class="small muted" style="margin:14px 0 2px">最近見た人</div>
    <div class="pres-list">${off.map((p) => `<div class="pres">${avatarHtml(p.name)}<strong>${esc(p.name)}</strong><span class="pres-st">${agoText(p.last_at)}</span></div>`).join('')}</div>` : ''}`);
}
function paintBell() {
  $('#menuBtn')?.classList.remove('unread');
  const sd = $('#sideDot'); if (sd) sd.hidden = !(feedUnread > 0);
  const bd = $('#bnDot'); if (bd) bd.hidden = !(feedUnread > 0);
}
// 「ここを観て」の呼び出し：キャラクターが知らせる。押すとその場所へ
const CALL_CHARA = { src: 'https://i.gyazo.com/e9ea41d7d6e4964dba786dae53ed17b9.png', w: 1080, h: 1920, box: [71, 514, 936, 942] };
function callChara(size) { const c = CALL_CHARA, [x, y, w, h] = c.box, k = size / Math.max(w, h); return `<span class="call-crop" style="width:${Math.round(w * k)}px;height:${Math.round(h * k)}px"><img alt="" src="${c.src}" style="width:${c.w * k}px;height:${c.h * k}px;left:${-x * k}px;top:${-y * k}px"></span>`; }
// 通知を送る：送る前に宛先を選んで確認する
async function sendNotify(it) {
  const names = (await api('/api/people/names').then((r) => r.names || []).catch(() => [])).filter((x) => x && x !== state.name);
  const to = await new Promise((resolve) => {
    const sel = new Set(names);
    const sh = document.createElement('div'); sh.className = 'note-sheet';
    sh.innerHTML = `<div class="ns-bg"></div><div class="ns-box"><div class="ns-head"><b>通知を送りますか？</b><button class="ns-x" type="button" aria-label="閉じる">×</button></div><div class="ns-list"><div class="tg-chips"><button type="button" class="tg-chip on tg-all">全員</button>${names.map((x) => `<button type="button" class="tg-chip on" data-n="${esc(x)}">${esc(x)}</button>`).join('') || '<div class="ns-empty">宛先なし</div>'}</div><button type="button" class="ns-ans tg-ok">送る</button></div></div>`;
    document.body.appendChild(sh);
    const done = (v) => { sh.remove(); resolve(v); };
    const chips = [...sh.querySelectorAll('.tg-chip:not(.tg-all)')], all = sh.querySelector('.tg-all');
    const sync = () => all.classList.toggle('on', sel.size === names.length);
    sh.querySelector('.ns-bg').addEventListener('click', () => done(null)); sh.querySelector('.ns-x').addEventListener('click', () => done(null));
    all.addEventListener('click', () => { const on = sel.size !== names.length; chips.forEach((c) => { c.classList.toggle('on', on); on ? sel.add(c.dataset.n) : sel.delete(c.dataset.n); }); sync(); });
    chips.forEach((c) => c.addEventListener('click', () => { c.classList.toggle('on'); c.classList.contains('on') ? sel.add(c.dataset.n) : sel.delete(c.dataset.n); sync(); }));
    sh.querySelector('.tg-ok').addEventListener('click', () => { if (!sel.size) { toast('宛先を選んでください'); return; } done([...sel]); });
  });
  if (!to) return;
  try { const r = await api('/api/notify', { method: 'POST', json: { id: it.id, to } }); if (!r.n) toast('通知を受け取れる人がいません'); else toastMid('通知を送りました', 1200); } catch (ex) { toast(ex.offline ? 'オフラインのため送れません' : ex.message, 4000); }
}
const callPre = new Map();
function showCalls(calls) {
  if (!Array.isArray(calls) || !calls.length) return;
  const seen = Number(store.get('callSeen', 0)) || 0;
  const fresh = calls.filter((c) => c.id > seen);
  if (!fresh.length) return;
  store.set('callSeen', Math.max(...calls.map((c) => c.id)));
  const c = fresh[fresh.length - 1];
  if (c.type !== 'album') api('/api/items/' + encodeURIComponent(c.item)).then((r) => callPre.set(c.item, r)).catch(() => {});
  let el = $('#callPop');
  if (!el) { el = document.createElement('div'); el.id = 'callPop'; el.className = 'call-pop'; document.body.append(el); }
  el.innerHTML = `<div class="call-card" role="button" tabindex="0">${callChara(150)}<strong>${esc(c.who)} さんが呼んでいます</strong><span>「${esc(c.name)}」を観て</span></div>`;
  const close = () => { el.classList.remove('on'); clearTimeout(el._t); };
  el.onclick = (e) => { close(); if (e.target.closest('.call-card')) goToItem(c.item, null, c.type); };
  requestAnimationFrame(() => el.classList.add('on'));
  clearTimeout(el._t); el._t = setTimeout(close, 15000);
}
let callBusy = false;
async function pollCalls() {
  if (callBusy || document.visibilityState !== 'visible' || !state.token) return;
  callBusy = true;
  try { const r = await api('/api/calls'); showCalls(r.calls); } catch {} finally { callBusy = false; }
}
setInterval(pollCalls, 2500);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pollCalls(); });
async function pollFeed(first = false) {
  if (feedBusy || !state.token || !navigator.onLine || (!first && document.visibilityState !== 'visible')) return;
  feedBusy = true;
  try {
    if (feedCursor === null) {
      const seen = store.get('seenAct', null);
      const r = await api('/api/feed?here=1&place=' + encodeURIComponent(placeSent = currentPlace()) + '&since=' + (seen ?? ''));
      pollCount = 0; if (r.online) paintOnline(r.online); 
      feedCursor = r.latest;
      if (seen === null) store.set('seenAct', r.latest);
      feedUnread = r.entries.filter((e) => e.who_id !== state.config.uid && e.who_name !== state.name && e.action !== 'react').length;   // リアクションは未読の印を付けない
      paintBell();
      return;
    }
    // 18 秒に1回（3回に1回）「開いている」印と、いる場所を送る
    const here = (++pollCount % 3) === 0;
    const r = await api('/api/feed?since=' + feedCursor + (here ? '&here=1&place=' + encodeURIComponent(placeSent = currentPlace()) : ''));
    if (r.online) paintOnline(r.online);
    if (!r.entries.length) return;
    feedCursor = r.latest; warmReset();
    const others = r.entries.filter((e) => e.who_id !== state.config.uid && e.who_name !== state.name && e.action !== 'react');   // リアクションは未読の印を付けない
    if (r.entries.some((e) => e.action === 'profile')) loadPeople();
    const openId = !$('#viewer').hidden ? viewerList[viewerIdx]?.id : $('#sheet .cmt-sheet')?.dataset.id;
    if (openId && r.entries.some((e) => (e.action === 'comment' || e.action === 'react') && e.item_id === openId)) loadSocial(openId).then(() => paintSocial(openId)).catch(() => {});
    if (others.length) {
      feedUnread += others.length; paintBell();
      const e = others[0];
      const plain = (h) => h.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");
      const canGo = e.item_id && e.action !== 'delete';
      if (e.action !== 'profile' && e.action !== 'react') {
        toast(others.length > 1 ? `${e.who_name || '名無し'} さんたちが ${others.length} 件の追加・変更をしました` : `${e.who_name || '名無し'} さんが${plain(actSentence(e))}`, 3500,
          others.length > 1 ? () => historySheet() : canGo ? () => goToItem(e.item_id, e.action, e.item_type) : null);
      }
    }
    if (!state.query) await load(true);
  } catch {} finally { feedBusy = false; }
}
setInterval(() => pollFeed(), 6000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pollFeed(); });

$('#bottomNav').addEventListener('click', (e) => {
  const b = e.target.closest('[data-bn]'); if (!b) return;
  b.blur();
  const k = b.dataset.bn;
  if (k === 'home') goFolder(null);
  if (k === 'me') goFolder('me');
  if (k === 'tasks') tasksSheet();
  if (k === 'shared') goFolder('shared');
  if (k === 'bms') location.hash = '#/bookmarks';
  if (k === 'albums') location.hash = '#/albums';
  if (k === 'recent') location.hash = '#/recent';
  if (k === 'history') historySheet();
});
$('#sideHome').addEventListener('click', (e) => { e.currentTarget.blur(); goFolder(null); });
$('#sideMe').addEventListener('click', (e) => { e.currentTarget.blur(); goFolder('me'); });
$('#onlineBtn').addEventListener('click', (e) => { e.currentTarget.blur(); presenceSheet(); });
$('#sideOnline').addEventListener('click', () => presenceSheet());
$('#sideBms').addEventListener('click', (e) => { e.currentTarget.blur(); location.hash = '#/bookmarks'; });
$('#sideRecent').addEventListener('click', (e) => { e.currentTarget.blur(); location.hash = '#/recent'; });
$('#bmChip').addEventListener('click', (e) => { e.currentTarget.blur(); location.hash = inBms() ? (store.get('lastFolder', null) ? '#/f/' + store.get('lastFolder', null) : '#/') : '#/bookmarks'; });
$('#sideAlbums').addEventListener('click', (e) => { e.currentTarget.blur(); location.hash = '#/albums'; });
$('#albumChip').addEventListener('click', (e) => { e.currentTarget.blur(); location.hash = inAlbums() ? (store.get('lastFolder', null) ? '#/f/' + store.get('lastFolder', null) : '#/') : '#/albums'; });
$('#sideHistory').addEventListener('click', (e) => { e.currentTarget.blur(); historySheet(); });
$('#sideUser').addEventListener('click', (e) => { e.currentTarget.blur(); $('#menuBtn').click(); });
$('#sideNew').addEventListener('click', (e) => { e.currentTarget.blur(); $('#fab').click(); });

// ---------- PC：ドラッグ&ドロップ・貼り付け・キー操作 ----------
const isPC = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
// フォルダが File として来たとき（読めない）は入れない。中身のない OCTET ができるのを防ぐ
const isReadable = (f) => f.slice(0, 1).arrayBuffer().then(() => true, () => false);
async function addFiles(files) {
  const ok = await Promise.all(files.map((f) => (f.type ? true : isReadable(f))));
  const dirs = files.filter((_, i) => !ok[i]);
  if (dirs.length) toast(`「${dirs.map((f) => f.name).join('」「')}」は読み込めませんでした`, 4500);
  files = files.filter((_, i) => ok[i]);
  files = await confirmDups(files);
  if (files.length) addContent(files);
}
let dragDepth = 0;
const canDrop = (e) => state.token && !$('#app').hidden && [...(e.dataTransfer?.types || [])].includes('Files');
document.addEventListener('dragenter', (e) => {
  if (!canDrop(e) || !$('#sheetWrap').hidden || !$('#viewer').hidden) return;
  e.preventDefault(); dragDepth++;
  $('#dropWhere').textContent = `「${folderName()}」に入ります`;
  $('#dropZone').hidden = false;
});
document.addEventListener('dragover', (e) => { if (canDrop(e)) e.preventDefault(); });
document.addEventListener('dragleave', (e) => { if (!canDrop(e)) return; if (--dragDepth <= 0) { dragDepth = 0; $('#dropZone').hidden = true; } });
window.addEventListener('drop', () => { dragDepth = 0; $('#dropZone').hidden = true; }, true);
window.addEventListener('dragend', () => { dragDepth = 0; $('#dropZone').hidden = true; }, true);
document.addEventListener('drop', (e) => {
  if (!canDrop(e)) return;
  e.preventDefault(); dragDepth = 0; $('#dropZone').hidden = true;
  if (!$('#sheetWrap').hidden || !$('#viewer').hidden) return;
  // フォルダが入っていたら、中身を読んでフォルダごと作る
  const entries = [...(e.dataTransfer.items || [])].map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
  const all = [...e.dataTransfer.files];
  // Logic などのプロジェクトは、フォルダではなく1つのファイルとして入れる（読めるときだけ）
  const pkgFile = (en) => en.isDirectory && PKG_EXT.test(en.name) ? all.find((f) => f.name === en.name && f.size > 0) : null;
  (async () => {
    const pkgAll = [], rest = [];
    for (const en of entries) { if (en.isDirectory && (PKG_EXT.test(en.name) || await hasProjectFile(en))) pkgAll.push(en); else rest.push(en); }
    if (!pkgAll.length) { if (entries.some((en) => en.isDirectory)) dropEntries(entries); else addFiles(all); return; }
    const out = [];
    for (const en of pkgAll) {
      // 中身を読んで、こちらで zip にする（ブラウザが渡す1つのファイルは、zip でない・拡張子が .logicx のままのことがあり、Mac で開けないため）
      let f = await zipEntry(en).catch((er) => { toast(`「${en.name}」を zip にできませんでした：${er.message}`, 4000); return null; });
      if (!f) { const g = pkgFile(en); if (g && new TextDecoder().decode(await g.slice(0, 2).arrayBuffer()) === 'PK') f = new File([g], g.name + '.zip', { type: 'application/zip' }); }
      if (f) out.push(f);
    }
    if (out.length) await addFiles(out);
    if (rest.length) { if (rest.some((en) => en.isDirectory)) dropEntries(rest); else addFiles(all.filter((f) => rest.some((en) => en.name === f.name))); }
  })();
});
// ---------- フォルダごとのドロップ：同じ形のフォルダを作って、中身を1つずつ入れる ----------
const PKG_EXT = /\.(logicx|band|fcpbundle|fcpxmld|imovielibrary|screenflow|compressor|photoslibrary|musiclibrary|tvlibrary|aplibrary|xcodeproj|xcworkspace|playground|swiftpm|app|bundle|framework|plugin|component|vst|vst3|aaxplugin|pages|numbers|key|rtfd|sparsebundle)$/i;
// フォルダの形のプロジェクト（Ableton・Pro Tools・Cubase・Premiere・After Effects など）は、直下にプロジェクトのファイルがあるかで見分ける
const PROJ_FILE = /\.(als|ptx|ptf|cpr|npr|flp|rpp|song|reason|logicx|band|prproj|aep|aepx|drp|dorico|sib|veg|mscz|fcpxml|xcodeproj|blend|c4d|dspproj|bwproj|ardour|cwp)$/i;
async function hasProjectFile(dir) {
  try { const list = await readDir(dir); return list.some((en) => PROJ_FILE.test(en.name) && !/^\./.test(en.name)); } catch { return false; }
}
const readDir = (dir) => new Promise((resolve) => {
  const r = dir.createReader(), out = [];
  const next = () => r.readEntries((list) => { if (!list.length) resolve(out); else { out.push(...list); next(); } }, () => resolve(out));
  next();
});
const entryFile = (en) => new Promise((resolve) => en.file(resolve, () => resolve(null)));

// ---------- プロジェクト（パッケージ）を、中身そのままの zip 1つにする ----------
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
async function crc32(file) {
  let c = 0xFFFFFFFF; const r = file.stream().getReader();
  for (;;) { const { done, value } = await r.read(); if (done) break; for (let i = 0; i < value.length; i++) c = CRC_T[(c ^ value[i]) & 255] ^ (c >>> 8); }
  return (c ^ 0xFFFFFFFF) >>> 0;
}
async function zipEntry(root) {
  const items = []; // {path, file|null}
  const walk = async (dir, base) => {
    items.push({ path: base + '/', file: null });
    for (const en of await readDir(dir)) {
      if (/^\.DS_Store$/.test(en.name)) continue;
      if (en.isDirectory) await walk(en, base + '/' + en.name.normalize('NFC'));
      else { const f = await entryFile(en); if (f) items.push({ path: base + '/' + en.name.normalize('NFC'), file: f }); }
    }
  };
  await walk(root, root.name.normalize('NFC'));
  if (items.some((x) => x.file && x.file.size >= 0xFFFFFFFF) || items.reduce((a, x) => a + (x.file?.size || 0), 0) >= 0xFFFFFFFF) throw new Error('4GBを超えています');
  const ac = busyToast(`「${root.name}」を zip にしています`);
  try {
    const enc = new TextEncoder(), parts = [], central = []; let off = 0;
    for (const it of items) {
      const nm = enc.encode(it.path), size = it.file ? it.file.size : 0, crc = it.file ? await crc32(it.file) : 0;
      const d = new Date(it.file ? it.file.lastModified : Date.now());
      const dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
      const lh = new DataView(new ArrayBuffer(30 + nm.length));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dt, true); lh.setUint16(12, dd, true); lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true);
      lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true); new Uint8Array(lh.buffer).set(nm, 30);
      const ch = new DataView(new ArrayBuffer(46 + nm.length));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 0x031E, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dt, true); ch.setUint16(14, dd, true); ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true);
      ch.setUint16(28, nm.length, true); ch.setUint32(38, it.file ? (0o100644 << 16) >>> 0 : ((0o040755 << 16) | 0x10) >>> 0, true); ch.setUint32(42, off, true);
      new Uint8Array(ch.buffer).set(nm, 46);
      parts.push(lh.buffer); if (it.file) parts.push(it.file); central.push(ch.buffer);
      off += 30 + nm.length + size;
    }
    const cs = central.reduce((a, b) => a + b.byteLength, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, items.length, true); end.setUint16(10, items.length, true); end.setUint32(12, cs, true); end.setUint32(16, off, true);
    if (items.length > 65534) throw new Error('ファイルが多すぎます');
    ac.done?.();
    return new File([...parts, ...central, end.buffer], root.name.normalize('NFC') + '.zip', { type: 'application/zip' });
  } catch (e) { ac.done?.(); throw e; }
}
const skipName = (n) => /^\./.test(n) || /^(Thumbs\.db|desktop\.ini|Icon\r?)$/i.test(n);
async function dropEntries(entries) {
  if (state.mode !== 'folder' || state.query) { toast('フォルダは、ドライブの中にドロップしてください'); return; }
  const top = [], dirs = [];
  for (const en of entries) {
    if (skipName(en.name)) continue;
    if (en.isDirectory) dirs.push(en); else { const f = await entryFile(en); if (f) top.push(f); }
  }
  if (top.length) await addFiles(top);
  const ac = busyToast(`フォルダ「${dirs.map((d) => d.name).join('」「')}」を追加しています`);
  let nFiles = 0, nVideo = 0;
  const walk = async (dir, parent) => {
    if (ac.signal.aborted) return;
    const r = await api('/api/folders', { method: 'POST', json: { name: dir.name.normalize('NFC').slice(0, 80), parent_id: parent, ...(parent === state.parent ? visPayload() : {}) }, signal: ac.signal });
    const id = r.item.id;
    const list = (await readDir(dir)).filter((en) => !skipName(en.name));
    const files = [];
    for (const en of list) if (en.isFile) { const f = await entryFile(en); if (f) files.push(f); }
    // 動画は YouTube への上げ方を選ぶ画面が要るので、ここではほかのものだけ入れる
    const vids = files.filter((f) => kindOfFile(f) === 'video'), rest = files.filter((f) => kindOfFile(f) !== 'video');
    nVideo += vids.length; nFiles += rest.length;
    if (rest.length) { destOverride = id; try { await addContent(rest); } finally { destOverride = null; } }
    for (const en of list) if (en.isDirectory) await walk(en, id);
  };
  try {
    for (const d of dirs) await walk(d, state.parent);
    ac.done?.();
    toast(`フォルダを追加しました（${nFiles}件をアップロードします）${nVideo ? `。動画${nVideo}本は YouTube のリンクで追加してください` : ''}`, 4500);
  } catch (e) { ac.done?.(); if (!e.canceled) toast(e.offline ? 'オフラインのため、電波があるときにしてください' : e.message, 4500); }
  load();
}
document.addEventListener('paste', (e) => {
  if (!state.token || $('#app').hidden || e.target.closest('input, textarea')) return;
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
  if (files.length) { e.preventDefault(); uploadImages(files); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.target.closest('input, textarea') && $('#sheetWrap').hidden && $('#viewer').hidden) { e.preventDefault(); $('#searchInput').focus(); }
  if (e.key === 'Escape' && !$('#sheetWrap').hidden) closeSheet();
});

// ---------- 追加 ----------
function addMenu(at = null) {
  if (state.mode === 'albums') { if (at) openPopover(at, `<button class="menu-item" data-a="album"><span class="ic">${ICON.upload}</span><span>アルバムを作成</span></button>`, (pop) => pop.addEventListener('click', (e) => { if (e.target.closest('[data-a]')) { closePopover(); createAlbum(); } })); else createAlbum(); return; }
  const show = at ? (h, m) => openPopover(at, h, m) : openSheet, closeSheet = at ? closePopover : closeSheetReal;
  show(`
    <h2${at ? ' class="pop-title"' : ''}>「${esc(folderName())}」に追加</h2>
    <button class="menu-item" data-a="content"><span class="ic">${ICON.upload}</span><span>コンテンツを追加</span></button>
    <button class="menu-item" data-a="link"><span class="ic file">${ICON.link}</span><span>リンクを追加</span></button>
    ${state.mode === 'album' ? '' : `<button class="menu-item" data-a="folder"><span class="ic folder">${ICON.folder.replace('type-ic folder', '').replace('<path', '<path fill="currentColor" stroke="none"')}</span><span>${isTopProject() ? 'プロジェクトを作成' : 'フォルダを作成'}</span></button>`}
    ${state.mode === 'folder' && state.parent && !$('#fNotes') ? `<button class="menu-item" data-a="memo"><span class="ic">${ICON.edit}</span><span>付箋</span></button>` : ''}
    <button class="menu-item" data-a="csdoc"><span class="ic cs-ic">${ICON.doc}</span><span>Cosense ドキュメント</span></button>
    <button class="menu-item" data-a="gdoc"><span class="ic gapp gdoc"><i></i></span><span>ドキュメント</span></button>
    <button class="menu-item" data-a="gsheet"><span class="ic gapp gsheet"><i></i></span><span>スプレッドシート</span></button>
    `,
  (sheet) => sheet.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'content') { if (at) closePopover(); pickContent(); }
    if (a === 'link') { closeSheet(); addLink(); }
    if (a === 'gdoc' || a === 'gsheet' || a === 'gslide') { closeSheet(); createGdoc(a.slice(1)); }
    if (a === 'memo') { closeSheet(); fnOpen = state.parent; paintFolderNotes(); }
    if (a === 'csdoc') { closeSheet(); createCsDoc(); }
    if (a === 'folder') { closeSheet(); createFolder(); }
  }));
}
$('#fab').addEventListener('click', () => addMenu());
// PC：何もないところを右クリックでも追加の候補を出す（Google ドライブと同じ）
document.addEventListener('contextmenu', (e) => {
  if (matchMedia('(pointer: coarse)').matches || $('#fab').hidden || document.body.classList.contains('doc-open')) return;
  if (e.target.closest('.card, input, textarea, select, a, button, .pop-wrap, .sheet, .viewer, #viewer, #docPanel, dialog, header, nav, .side, .tabbar, [contenteditable]')) return;
  if (!e.target.closest('#list, #main, main, .main, .content')) return;
  e.preventDefault(); addMenu({ x: e.clientX, y: e.clientY });
});
// 追加する前に、公開範囲を聞く（前回選んだものが最初から選ばれている）
function askVis(next, ttl = null) {
  visSheet({ title: ttl || '公開範囲', top: ttl === 'メンバー', current: state.nextVis ? { vis: state.nextVis.vis, vis_group: state.nextVis.vis_group, vis_names: state.nextVis.vis_names } : null, okLabel: '次へ', onSave: (v, label) => {
    state.nextVis = v ? { ...v, label } : null; store.set('nextVis', state.nextVis);
    next();
  } });
}
// 「コンテンツを追加」：選んだファイルの種類で、動画・画像・音源・ファイルに自動で振り分ける
const IMG_EXT = /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp|tiff?)$/i, VID_EXT = /\.(mp4|mov|m4v|webm|avi|mkv|3gp)$/i;
const kindOfFile = (f) => (/^image\//.test(f.type) || (!f.type && IMG_EXT.test(f.name)) || IMG_EXT.test(f.name) && !/^video|^audio/.test(f.type) ? 'image'
  : /^video\//.test(f.type) || VID_EXT.test(f.name) ? 'video'
  : audioMime(f) ? 'audio' : 'file');
function pickContent() {
  closeSheet();
  const inp = document.createElement('input');
  inp.type = 'file'; inp.multiple = true;
  inp.onchange = async () => { const files = await confirmDups([...inp.files]); if (files.length) askVis(() => addContent(files)); };
  inp.click();
}
// 元の名前が同じ素材がすでにあるときは、追加するか確認する
async function confirmDups(files) {
  if (!files.length || !navigator.onLine) return files;
  let dups = [];
  try { dups = (await api('/api/dupcheck', { method: 'POST', json: { names: files.map((f) => f.name) } })).dups || []; } catch { return files; }
  if (!dups.length) return files;
  const set = new Set(dups), rest = files.filter((f) => !set.has(f.name));
  const list = dups.slice(0, 5).map((n) => `「${n}」`).join('') + (dups.length > 5 ? ` ほか${dups.length - 5}件` : '');
  const ok = await dialog({ title: 'すでに入っています', message: `${list}と同じ名前の素材があります。追加しますか？`, ok: rest.length ? 'すべて追加' : '追加', cancel: rest.length ? '重複を除いて追加' : 'キャンセル' });
  return ok ? files : rest;
}
async function addContent(files) {
  const g = { image: [], video: [], audio: [], file: [] };
  for (const f of files) g[kindOfFile(f)].push(f);
  if (g.image.length) await uploadImages(g.image);
  if (g.audio.length) { if (state.config.audioConnected) await uploadAudios(g.audio); else g.file.push(...g.audio); }
  if (g.file.length) await uploadFiles(g.file);
  if (g.video.length) {
    if (state.config.directUpload) directUploadSheet(g.video[0]);
    else { toast('動画はまだアプリから上げられないので、YouTube のリンクで追加してください', 4500); linkVideoSheet(); }
  }
}

// Google ドキュメント・スプレッドシート・スライドを新しく作る
async function createGdoc(kind) {
  const label = { doc: 'ドキュメント', sheet: 'スプレッドシート', slide: 'スライド' }[kind];
  if (state.config.driveConnected === false) { toast('まだ使えません', 4000); return; }
  const def = { doc: '無題のドキュメント', sheet: '無題のスプレッドシート', slide: '無題のプレゼンテーション' }[kind];
  const name = await dialog({ title: `新しい${label}`, input: def, ok: '次へ' });
  if (!name) return;
  await new Promise((r) => askVis(r));
  const gac = busyToast('作っています…');
  try {
    const r = await api('/api/gdocs', { method: 'POST', json: { kind, name: String(name).normalize('NFKC').trim(), ...destNow() }, signal: gac.signal });
    toast(`「${r.item.name}」を作りました`, 6000, () => window.open(r.item.page_url, '_blank', 'noopener'));
    load();
  } catch (e) { if (!e.canceled) toast(e.offline ? 'オフラインのため、電波があるときに作ってください' : e.message, 5000); }
}

const isTopProject = () => state.mode === 'folder' && !state.parent && state.space !== 'me';
async function createFolder() {
  const pj = isTopProject();
  const name = await dialog({ title: pj ? '新しいプロジェクト' : '新しいフォルダ', input: '', ok: '次へ' });
  if (!name) return;
  await new Promise((r) => askVis(r, pj ? 'メンバー' : null));
  try { const r = await api('/api/folders', { method: 'POST', json: { name, parent_id: state.parent, ...visPayload() } }); if (r.item?.id) { const id = r.item.id; pushUndo('フォルダの作成', () => api('/api/items/' + id, { method: 'DELETE' })); } toast(pj ? 'プロジェクトを作成しました' : 'フォルダを作成しました'); load(); }
  catch (e) { toast(e.message); }
}

// 審査前：YouTube アプリで上げて、リンクを登録する
let sheetOnVisible = null;
function linkVideoSheet(prefill = '') {
  openSheet(`
    <h2>動画を追加</h2>
    <div class="stack">
      <div class="step"><span class="num">1</span><div>
        <h3>YouTube に「限定公開」でアップロード</h3>
        <p>公開範囲は必ず「限定公開」を選んでください。</p>
        <a class="btn ghost" href="https://www.youtube.com/upload" target="_blank" rel="noopener">${ICON.yt} YouTube を起動</a>
      </div></div>
      <div class="step"><span class="num">2</span><div>
        <h3>動画のリンクを登録</h3>
        <p>YouTube の「共有」→「コピー」したリンクを貼り付けます。Android ならホーム画面に追加したこのアプリを共有先に選ぶだけでもOK。</p>
        <form id="linkForm" class="stack" style="gap:10px">
          <div class="row"><input id="linkInput" type="url" inputmode="url" placeholder="https://youtu.be/..." value="${esc(prefill)}" required>
            <button type="button" class="btn ghost" id="pasteBtn">貼り付け</button></div>
          <input id="linkTitle" type="text" maxlength="120" placeholder="名前">
          <button class="btn primary" type="submit">「${esc(folderName())}」に登録</button>
        </form>
      </div></div>
    </div>`,
  (sheet) => {
    const input = $('#linkInput', sheet);
    $('#pasteBtn', sheet).addEventListener('click', async () => {
      try { const t = await navigator.clipboard.readText(); if (t) input.value = t.trim(); else toast('クリップボードが空です'); }
      catch { input.focus(); toast('入力欄を長押しして貼り付けてください'); }
    });
    $('#linkForm', sheet).addEventListener('submit', async (e) => {
      e.preventDefault();
      e.submitter?.blur();
      const url = input.value.trim();
      if (!parseYouTubeId(url)) { toast('YouTube のリンクとして読み取れませんでした'); return; }
      const title = $('#linkTitle', sheet).value.trim();
      await enqueue({ kind: 'link', type: 'video', url, title, name: title || 'YouTube 動画', ...destNow() });
      closeSheet();
      if (!navigator.onLine) toast('オフラインです。つながったら自動で登録します', 3500);
      processQueue();
    });
    // YouTube から戻ってきたら、貼り付けボタンを目立たせる
    sheetOnVisible = () => { if (!input.value) { $('#pasteBtn', sheet).classList.replace('ghost', 'primary'); } };
  });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sheetOnVisible?.(); });

// 審査後：アプリから直接 YouTube にアップロード
function directUploadSheet(presetFile = null) {
  const def = state.config.defaultAccount || '未設定';
  openSheet(`
    <h2>動画をアップロード</h2>
    <form id="upForm" class="up-form">
      <label class="pick" id="pick">
        <input id="upFile" type="file" accept="video/*" class="visually-hidden">
        <span class="pick-empty">
          <span class="pick-ic">${ICON.upload}</span>
          <span class="pick-main">動画を選択</span>
          <span class="pick-sub">${isPC() ? 'クリックしてファイルを選択' : 'タップしてカメラロールから選択'}</span>
        </span>
        <span class="pick-full" hidden>
          <video id="pickVideo" muted playsinline preload="metadata"></video>
          <span class="pick-info"><span id="pickName"></span><span class="pick-change">再選択</span></span>
        </span>
      </label>
      <input id="upTitle" type="text" maxlength="100" placeholder="タイトル">
      <textarea id="upDesc" maxlength="4900" rows="2" placeholder="説明"></textarea>
      <div class="dest">
        <div class="dest-row"><span class="dest-cap">アップロード先</span><strong id="destLabel">${esc(def)}</strong><span class="tag" id="destTag">デフォルト</span>
          <button type="button" class="linkbtn" id="chgAcc">変更</button></div>
        <div id="accWrap" class="stack" style="gap:4px" hidden>
          <input id="upAcc" type="text" inputmode="email" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="別のチャンネル名">
          
        </div>
      </div>
      <label class="privacy-row">公開範囲
        <select id="upPrivacy">
          <option value="unlisted" selected>限定公開</option>
          <option value="private">非公開</option>
          <option value="public">公開</option>
        </select></label>
      <p class="fine">「アップロード」を押すと、<a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">YouTube 利用規約</a>に同意したことになります。動画は上の YouTube アカウントのチャンネルに入ります。電波がないときは、つながったら自動で送ります。<a href="/privacy.html" target="_blank">プライバシーポリシー</a></p>
      <button class="btn primary" type="submit">アップロード</button>
    </form>`,
  (sheet) => {
    const file = $('#upFile', sheet), title = $('#upTitle', sheet);
    const accWrap = $('#accWrap', sheet), acc = $('#upAcc', sheet), chg = $('#chgAcc', sheet);
    let preview = null;
    const pickEl = $('#pick', sheet);
    pickEl.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); pickEl.classList.add('over'); });
    pickEl.addEventListener('dragleave', () => pickEl.classList.remove('over'));
    pickEl.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation(); pickEl.classList.remove('over'); dragDepth = 0; $('#dropZone').hidden = true;
      const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('video/'));
      if (!f) { toast('動画ファイルを入れてください'); return; }
      const dt = new DataTransfer(); dt.items.add(f); file.files = dt.files; file.dispatchEvent(new Event('change'));
    });
    let chosen = null;
    const choose = (f) => {
      if (!f) return;
      chosen = f;
      if (!title.value) title.value = f.name.replace(/\.[^.]+$/, '').slice(0, 100);
      if (preview) URL.revokeObjectURL(preview);
      preview = URL.createObjectURL(f);
      const v = $('#pickVideo', sheet); v.src = preview + '#t=0.1';
      const mb = f.size / 1048576;
      $('#pickName', sheet).textContent = `${f.name}（${mb >= 1024 ? (mb / 1024).toFixed(1) + 'GB' : Math.max(0.1, mb).toFixed(1) + 'MB'}）`;
      $('.pick-empty', sheet).hidden = true; $('.pick-full', sheet).hidden = false;
      $('#pick', sheet).classList.add('chosen');
    };
    file.addEventListener('change', () => choose(file.files[0]));
    if (presetFile) choose(presetFile);
    chg.addEventListener('click', () => {
      const open = accWrap.hidden;
      accWrap.hidden = !open; acc.value = '';
      chg.textContent = open ? 'リセット' : '変更';
      $('#destLabel', sheet).style.opacity = open ? '.4' : '';
      $('#destTag', sheet).hidden = open;
      chg.blur(); if (open) acc.focus();
    });
    $('#upForm', sheet).addEventListener('submit', async (e) => {
      e.preventDefault();
      e.submitter?.blur();
      const f = chosen;
      if (!f) { toast('動画を選んでください'); $('#pick', sheet).classList.add('shake'); setTimeout(() => $('#pick', sheet)?.classList.remove('shake'), 500); return; }
      let account = null;
      if (!accWrap.hidden && acc.value.trim()) {
        account = normEmail(acc.value);
        if (!(await accountKnown(account))) { toast('そのチャンネルは連携されていません。管理者に追加してもらってください', 3500); return; }
      }
      const meta = { title: title.value.trim() || '無題の動画', description: $('#upDesc', sheet).value, privacy: $('#upPrivacy', sheet).value };
      await enqueue({ kind: 'video', type: 'video', file: f, fileName: f.name, name: meta.title, meta, account, ...destNow() });
      if (preview) URL.revokeObjectURL(preview);
      closeSheet();
      if (!navigator.onLine) toast('オフラインです。つながったら自動でアップロードします', 3500);
      processQueue();
    });
  });
}

const normEmail = (s) => String(s || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function accountKnown(email) {
  if (window.__DEMO_API) return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
  try { return (state.config.accountHashes || []).includes(await sha256(email)); } catch { return false; }
}
function parseYouTubeId(s) {
  s = String(s || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/|v\/))([\w-]{11})/);
  return m ? m[1] : null;
}

// ---------- 送信待ち（オフラインでも追加 → つながったら自動で送る） ----------
// ---------- 動作記録（失敗の理由をサーバーに残す。管理者側で読める） ----------
function logError(msg, detail = '') {
  try {
    if (!state.token || !navigator.onLine) return;
    api('/api/log', { method: 'POST', json: { msg: String(msg).slice(0, 200), detail: String(detail).slice(0, 2000), ua: navigator.userAgent, v: VERSION } }).catch(() => {});
  } catch {}
}
window.addEventListener('error', (e) => logError('js-error', `${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => logError('js-rejection', String(e.reason && (e.reason.stack || e.reason.message) || e.reason)));

const Q = (() => {
  const mem = new Map();
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res) => {
    try {
      const r = indexedDB.open('x-file', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('queue', { keyPath: 'id' });
      r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null);
    } catch { res(null); }
  }));
  const run = async (mode, fn) => {
    const db = await open();
    if (!db) return fn(null);
    return new Promise((res, rej) => {
      const t = db.transaction('queue', mode); const req = fn(t.objectStore('queue'));
      t.oncomplete = () => res(req && req.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  };
  // live: 選んだファイルそのもの（このページを開いている間はこれで送る）
  // 端末への保存はファイルではなく中身のバイト列で行う（Safari は保存したファイルを読み戻せないことがあるため）
  const live = new Map();
  const toStored = async (item) => {
    const { file, ...rest } = item;
    if (!file) return rest;
    if (rest.fileData) return rest;
    if (file.size <= 300 * 1024 * 1024) return { ...rest, fileData: await file.arrayBuffer(), fileType: file.type, fileName: rest.fileName || file.name };
    return { ...rest, file };
  };
  const fromStored = (row) => {
    const { fileData, fileType, ...rest } = row;
    if (live.has(row.id)) return { ...rest, file: live.get(row.id) };
    if (fileData) return { ...rest, fileData, fileType, file: new File([fileData], rest.fileName || 'file', { type: fileType || '' }) };
    return rest;
  };
  return {
    async all() {
      const list = await run('readonly', (s) => (s ? s.getAll() : null)).catch(() => null);
      const rows = (list || []).map(fromStored);
      const ids = new Set(rows.map((r) => r.id));
      return [...rows, ...[...mem.values()].filter((m) => !ids.has(m.id))].sort((a, b) => a.created_at - b.created_at);
    },
    async put(item) {
      if (item.file && !live.has(item.id) && !item.fileData) live.set(item.id, item.file);
      try { const db = await open(); if (!db) throw 0; const stored = await toStored(item); await run('readwrite', (s) => s.put(stored)); }
      catch (e) { mem.set(item.id, item); logError('queue-save', String(e && (e.message || e.name) || e)); return false; }
      return true;
    },
    async del(id) { mem.delete(id); live.delete(id); await run('readwrite', (s) => (s ? s.delete(id) : null)).catch(() => {}); },
  };
})();

async function enqueue(item) {
  item.id = 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  item.created_at = Date.now();
  item.by = state.name;
  const saved = await Q.put(item);
  if (!saved && item.file) toast('端末に保存できなかったので、アプリを閉じると送信待ちが消えます', 4000);
  await refreshPending();
  return true;
}
async function refreshPending() {
  state.pending = await Q.all();
  updateNetChip();
  if ($('#app').hidden === false && !state.query) render();
}
const pendingHere = () => state.pending.filter((q) => q.kind !== 'rename' && (state.mode === 'album' ? q.album_id === state.albumId : !q.album_id && (q.parent_id || null) === (state.parent || null)));

function updateNetChip() {
  const chip = $('#netChip'); if (!chip) return;
  const n = state.pending.length, off = !navigator.onLine;
  chip.hidden = !off && !n;
  chip.className = 'chip net ' + (off ? 'off' : 'wait');
  chip.textContent = off ? (n ? `オフライン・待ち ${n}` : 'オフライン') : `送信待ち ${n}`;
}
$('#netChip')?.addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (!navigator.onLine) toast('電波がつながったら、自動で送ります'); else processQueue();
});

function pendingMenu(q, anchor = null) {
  if (!q) return;
  const show = anchor ? (h, m) => openPopover(anchor, h, m) : openSheet;
  const closeSheet = anchor ? closePopover : closeSheetReal;
  show(`
    <h2 class="pop-title">${esc(q.name)}</h2>
    <p class="note" style="margin-bottom:8px">${navigator.onLine ? '送信待ちです。' : 'オフラインです。電波がつながったら自動で送ります。'}${q.account ? '<br>アップロード先：' + esc(q.account) : ''}${q.lastError ? '<br>前回：' + esc(q.lastError) : ''}</p>
    <button class="menu-item" data-a="send"><span class="ic">${ICON.clock}</span><span>今すぐ送信</span></button>
    <button class="menu-item danger" data-a="cancel"><span class="ic">${ICON.trash}</span><span>キャンセル</span></button>`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    closeSheet();
    if (a === 'send') { if (!navigator.onLine) toast('まだオフラインです'); else processQueue(); }
    if (a === 'cancel') {
      const yes = await dialog({ title: `「${q.name}」の送信を取り消しますか？`, message: 'この端末に保存していたデータも消えます。', ok: '取り消す', danger: true });
      if (yes) { await Q.del(q.id); qThumbs.delete(q.id); await refreshPending(); toast('取り消しました'); }
    }
  }));
}

function authHeaders() {
  const h = { authorization: 'Bearer ' + state.token };
  if (state.name) h['x-user-name'] = encodeURIComponent(state.name);
  return h;
}
function checkUpload(res) {
  if (res.status === 401) { logout(true); throw new Error('ログインしてください'); }
  if (res.status === 0 || res.status === 503 || res.status === 504) throw offlineError();
  if (res.status < 200 || res.status >= 300) {
    const msg = typeof res.data.error === 'string' ? res.data.error : res.data.error?.message;
    const er = new Error(msg || `エラー（${res.status}）`); er.status = res.status; throw er;
  }
}

// 動画・音源の元のファイル（圧縮されていないもの）を別に残す。失敗しても本体の追加は続ける
async function sendOriginal(q, onProgress) {
  // ドライブには残さない（元のファイルの保存先は Cloudflare R2 を用意してから切り替える）
  if (q.origId || !state.config.origStore) return q.origId || null;
  try { await sendDriveResumable(q, onProgress, { url: 'origUrl', off: 'origOff', id: 'origId' }); }
  catch (e) { if (e.offline) throw e; logError('orig-upload', String(e && e.message || e)); }
  return q.origId || null;
}
// 1件を送る。動画は YouTube に上がった時点で記録するので、途中で切れても二重に上げない
async function sendQueued(q, onProgress) {
  if (q.kind === 'rename') {
    try { const r = await api('/api/items/' + q.itemId, { method: 'PATCH', json: { name: q.newName } }); q.ytResult = r.youtube; }
    catch (e) { if (!/見つかりません/.test(e.message)) throw e; }
    return null;
  }
  if (q.kind === 'link') {
    try { await api('/api/videos', { method: 'POST', json: { url: q.url, title: q.title, parent_id: q.parent_id, album_id: q.album_id || null, ...visFields(q) } }); }
    catch (e) { if (!/もうこのフォルダにあります/.test(e.message)) throw e; }
    return null;
  }
  if (q.kind === 'audio') {
    const mime = audioMime(q.file) || 'audio/mpeg';
    if (!q.audioId) {
      const sess = await api('/api/audios/upload-session', { method: 'POST', json: { name: q.fileName || q.name, mime, size: q.file.size } });
      // まず端末から直接送る。だめなら X-FILE のサーバーを通して送る
      let res = null;
      try { res = await uploadWithProgress(sess.url, q.file, { method: 'PUT', onProgress }); } catch (e) { if (!navigator.onLine) throw e; }
      if (!res || res.status < 200 || res.status >= 300) {
        if (res) logError('audio-direct-put', String(res.status));
        res = await uploadWithProgress('/api/audios/put?u=' + encodeURIComponent(sess.url) + '&sig=' + encodeURIComponent(sess.sig), q.file, { method: 'PUT', headers: authHeaders(), onProgress });
        checkUpload(res);
      }
      q.audioId = sess.audio_id; q.success = sess.success;
      await Q.put(q).catch(() => {});
    } else onProgress?.(1);
    const orig = await sendOriginal(q, (x) => onProgress?.(0.5 + x / 2));
    const am = await mediaMeta(q.file);
    await api('/api/audios', { method: 'POST', json: { duration: am.duration, audio_id: q.audioId, orig_drive_id: orig, success: q.success, name: q.name, orig_name: q.fileName || q.name, mime, size: q.file.size, parent_id: q.parent_id, album_id: q.album_id || null, ...visFields(q) } });
    return null;
  }
  if (q.kind === 'file') {
    if (!q.driveId) await sendDriveResumable(q, onProgress);
    else onProgress?.(1);
    await api('/api/files', { method: 'POST', json: { drive_id: q.driveId, name: q.name, orig_name: q.fileName || q.name, parent_id: q.parent_id, album_id: q.album_id || null, ...visFields(q) } });
    return null;
  }
  if (q.kind === 'image') {
    const mkFd = (file, fname) => {
    const fd = new FormData();
    fd.append('file', file, fname || 'image'); fd.append('parent_id', q.parent_id || ''); fd.append('name', q.name); fd.append('orig_name', q.origName || q.fileName || ''); if (q.album_id) fd.append('album_id', q.album_id);
    return fd; };
    const sendFd = async (file, fname) => {
      const fd = mkFd(file, fname);
      { const mm = await mediaMeta(file); if (mm.width) { fd.append('width', mm.width); fd.append('height', mm.height); } fd.append('size', file.size); }
      if (q.vis) { fd.append('vis', q.vis); if (q.vis_group) fd.append('vis_group', q.vis_group); if (q.vis_names) fd.append('vis_names', JSON.stringify(q.vis_names)); }
      // 相手側の一時的な不調（502 など）は、間をあけて最大3回まで自動で送り直す
      let res;
      for (let a = 0; a < 3; a++) {
        res = await uploadWithProgress('/api/images', fd, { headers: authHeaders(), onProgress });
        if (res.status < 500 || res.status === 503) break;
        await wait(1500 * (a + 1));
      }
      return res;
    };
    let res = await sendFd(q.file, q.fileName);
    // 形式が合わなくて断られたときは、PNG（劣化しない形）にして、もう一度だけ送る
    if ((res.status === 400 || res.status === 502) && !/^image\/png$/i.test(q.file.type)) {
      const png = await toPngFile(q.file);
      if (png) { logError('image-retry-png', JSON.stringify({ type: q.file.type, size: q.file.size, name: q.fileName, first: res.status })); res = await sendFd(png, png.name); }
    }
    checkUpload(res);
    return null;
  }
  let dest = q.dest || null;
  if (!q.ytId) await sendVideoResumable(q, onProgress);
  else onProgress?.(1);
  dest = q.dest || dest;
  const orig = await sendOriginal(q);
  const vm = q.file ? { ...(await mediaMeta(q.file)), size: q.file.size } : {};
  try { await api('/api/videos', { method: 'POST', json: { ...vm, url: q.ytId, orig_drive_id: orig, title: q.meta.title, parent_id: q.parent_id, album_id: q.album_id || null, account_id: q.accId, ...visFields(q) } }); }
  catch (e) { if (!/もうこのフォルダにあります/.test(e.message)) throw e; }
  return dest;
}

// 動画は 8MB ずつ送る。途中で止まっても（アプリを閉じた・電波が切れた）、次に開いたとき続きから送る
const CHUNK = 8 * 1024 * 1024;
const rangeEnd = (r) => { const m = /bytes=\d+-(\d+)/.exec(r || ''); return m ? Number(m[1]) + 1 : null; };
async function sendVideoResumable(q, onProgress) {
  const size = q.file.size, type = q.file.type || 'video/*';
  for (let attempt = 0; attempt < 2 && !q.ytId; attempt++) {
    if (!q.uploadUrl) {
      const s = await api('/api/youtube/upload-session', { method: 'POST', json: { ...q.meta, account: q.account, size, type } });
      q.uploadUrl = s.uploadUrl; q.dest = s.account || null; q.accId = s.accountId || null; q.offset = 0;
      await Q.put(q).catch(() => {});
    } else {
      // 前回どこまで届いたかを YouTube に聞く
      const st = await uploadWithProgress(q.uploadUrl, null, { method: 'PUT', headers: { 'content-range': `bytes */${size}` } });
      if (st.status === 200 || st.status === 201) { q.ytId = st.data.id; break; }
      if (st.status === 308) q.offset = rangeEnd(st.range) || 0;
      else if (st.status === 404 || st.status === 410) { q.uploadUrl = null; continue; }   // 期限切れ → 最初から
      else checkUpload(st);
    }
    while (!q.ytId) {
      const start = q.offset || 0, end = Math.min(start + CHUNK, size);
      const res = await uploadWithProgress(q.uploadUrl, q.file.slice(start, end), {
        method: 'PUT',
        headers: { 'content-type': type, 'content-range': `bytes ${start}-${end - 1}/${size}` },
        onProgress: (p) => onProgress?.((start + p * (end - start)) / size),
      });
      if (res.status === 308) { q.offset = rangeEnd(res.range) ?? end; await Q.put(q).catch(() => {}); continue; }
      if (res.status === 404 || res.status === 410) { q.uploadUrl = null; break; }
      checkUpload(res);
      q.ytId = res.data.id;
    }
  }
  if (!q.ytId) throw new Error('YouTube へのアップロードをやり直せませんでした');
  await Q.put(q).catch(() => {});
}

// ファイルは Google ドライブへ 8MB ずつ送る（動画と同じく、止まっても続きから）
async function sendDriveResumable(q, onProgress, K = { url: 'uploadUrl', off: 'offset', id: 'driveId' }) {
  const size = q.file.size, type = q.file.type || 'application/octet-stream';
  for (let attempt = 0; attempt < 2 && !q[K.id]; attempt++) {
    if (!q[K.url]) {
      const s = await api('/api/files/upload-session', { method: 'POST', json: { name: q.fileName || q.name, size, type } });
      q[K.url] = s.uploadUrl; q[K.off] = 0;
      await Q.put(q).catch(() => {});
    } else {
      const st = await uploadWithProgress(q[K.url], null, { method: 'PUT', headers: { 'content-range': `bytes */${size}` } });
      if (st.status === 200 || st.status === 201) { q[K.id] = st.data.id; break; }
      if (st.status === 308) q[K.off] = rangeEnd(st.range) || 0;
      else if (st.status === 404 || st.status === 410) { q[K.url] = null; continue; }
      else checkUpload(st);
    }
    while (!q[K.id]) {
      const start = q[K.off] || 0, end = Math.min(start + CHUNK, size);
      const res = await uploadWithProgress(q[K.url], size ? q.file.slice(start, end) : q.file, {
        method: 'PUT',
        headers: size ? { 'content-range': `bytes ${start}-${end - 1}/${size}` } : {},
        onProgress: (p) => onProgress?.(size ? (start + p * (end - start)) / size : p),
      });
      if (res.status === 308) { q[K.off] = rangeEnd(res.range) ?? end; await Q.put(q).catch(() => {}); continue; }
      if (res.status === 404 || res.status === 410) { q[K.url] = null; break; }
      checkUpload(res);
      q[K.id] = res.data.id;
    }
  }
  if (!q[K.id]) throw new Error('アップロードをやり直せませんでした');
  await Q.put(q).catch(() => {});
}

// アップロード中は画面が消えないようにする（スマホが眠ると止まるため）
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}

let processing = false;
const retryN = new Map();
async function processQueue() {
  if (processing || !state.token) return;
  await refreshPending();
  if (!state.pending.length || !navigator.onLine) return;
  processing = true;
  keepAwake(true);
  const items = [...state.pending];
  const uploads = items.filter((q) => q.kind === 'video' || q.kind === 'image' || q.kind === 'file' || q.kind === 'audio');
  let ab = null, okUploads = 0, okLinks = 0, renamed = 0, n = 0;
  const dests = new Set();
  try {
    for (const q of items) {
      if (q.kind === 'rename') {
        try { await sendQueued(q); await Q.del(q.id); renamed++; }
        catch (e) { if (e.offline) break; await Q.del(q.id); }
        continue;
      }
      if (q.kind === 'link') {
        try { await sendQueued(q); await Q.del(q.id); okLinks++; }
        catch (e) { if (e.offline) break; logError('upload-failed', JSON.stringify({ kind: q.kind, type: q.file?.type, size: q.file?.size, name: q.fileName, err: e.message })); await Q.del(q.id); toast(`${q.name}：${e.message}`, 4000); }
        continue;
      }
      if (!ab) ab = abduction();
      ab.item(q.type, q.name, n++, uploads.length);
      try {
        const d = await sendQueued(q, ab.progress);
        if (d) dests.add(d);
        await Q.del(q.id); qThumbs.delete(q.id);
        await ab.absorb(); okUploads++;
      } catch (e) {
        logError('upload-failed', JSON.stringify({ kind: q.kind, type: q.file?.type, size: q.file?.size, name: q.fileName, offline: !!e.offline, onLine: navigator.onLine, err: e.message }));
        if (e.offline) { await ab.miss('電波が切れました。つながったら続きを送ります'); break; }
        // 相手側の不調（5xx）は消さずに残して、あとで自動でもう一度送る（1枚につき3回まで）
        if (q.kind === 'image' && e.status >= 500 && (retryN.get(q.id) || 0) < 3) { retryN.set(q.id, (retryN.get(q.id) || 0) + 1); await ab.miss('あとでもう一度送ります'); setTimeout(() => processQueue(), 60000); continue; }
        if (/ログイン/.test(e.message)) { ab.close(); ab = null; break; }
        await Q.del(q.id); qThumbs.delete(q.id);
        await ab.miss(e.message);
      }
    }
  } finally { processing = false; keepAwake(false); }
  if (ab) { if (okUploads) await ab.complete(); else await ab.fail(navigator.onLine ? '送れませんでした' : 'オフラインになりました'); }
  if (dests.size) toast('アップロード先：' + [...dests].join('、'), 3500);
  else if (okLinks) toast(okLinks > 1 ? `${okLinks} 本の動画を登録しました` : '動画を登録しました');
  else if (renamed) toast('オフライン中に変えた名前を反映しました');
  await refreshPending();
  if (okUploads || okLinks || renamed) load();
}
window.addEventListener('online', () => { updateNetChip(); setTimeout(processQueue, 800); });
window.addEventListener('offline', updateNetChip);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') processQueue(); });
setInterval(() => { if (state.pending.length && navigator.onLine) processQueue(); }, 30000);

// ---------- 管理者：YouTube アカウント ----------
// ---------- 管理者：メンバー ----------
async function membersSheet() {
  let list;
  try { list = (await api('/api/admin/members')).members; }
  catch (e) { toast(e.offline ? 'オフラインのため表示できません' : e.message); return; }
  const ago = (t) => { if (!t) return '—'; const d = Date.now() - t; return d < 600e3 ? 'オンライン' : d < 3600e3 ? `${Math.floor(d / 60e3)}分前` : d < 86400e3 ? `${Math.floor(d / 3600e3)}時間前` : `${Math.floor(d / 86400e3)}日前`; };
  openSheet(`
    <h2>メンバー（${list.length}人）</h2>
    <button type="button" class="btn wide mg-open" data-mgopen>同一人物の統合</button>
    <div class="mem-list">${list.map((mb) => `
      <div class="mem2" data-row="${esc(mb.name)}">
        ${avatarHtml(mb.name, 'xs')}
        <div class="mem2-t"><div class="mem2-n">${esc(mb.name)}${mb.has_pw ? `<span class="mem-key">${ICON.key}</span>` : ''}</div><div class="mem2-s">${ago(mb.last_seen)}${mb.devices > 1 ? `・${mb.devices}台` : ''}</div></div>
        <div class="seg mem2-seg"><button type="button" class="${mb.limited ? '' : 'on'}" data-lim="0" data-n="${esc(mb.name)}">劇団員</button><button type="button" class="${mb.limited ? 'on' : ''}" data-lim="1" data-n="${esc(mb.name)}">劇団員以外</button></div>
        <button class="icon-btn mem2-more" data-mm="${esc(mb.name)}" aria-label="${esc(mb.name)} のメニュー">${ICON.more}</button>
        <div class="mem2-acts" hidden><button class="chip" data-ren="${esc(mb.name)}">名前の変更</button>${mb.has_pw ? `<button class="chip" data-reset="${esc(mb.name)}">パスワードをリセット</button>` : ''}<button class="chip danger" data-kick="${esc(mb.name)}">ログアウト</button></div>
      </div>`).join('') || '<p class="muted small">まだだれもいません</p>'}</div>`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const mm = e.target.closest('[data-mm]');
    if (mm) { mm.blur(); const a = mm.closest('.mem2').querySelector('.mem2-acts'); a.hidden = !a.hidden; return; }
    const l = e.target.closest('[data-lim]');
    if (l) { l.blur(); if (l.classList.contains('on')) return; try { await api('/api/admin/limited/' + encodeURIComponent(l.dataset.n), { method: 'PUT', json: { limited: l.dataset.lim === '1' } }); l.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === l)); } catch (ex) { toast(ex.message); } return; }
    if (e.target.closest('[data-mgopen]')) { mergeNameSheet(); return; }
    const rn = e.target.closest('[data-ren]');
    if (rn) {
      rn.blur(); const from = rn.dataset.ren, v = await dialog({ title: '名前の変更', input: from, ok: '変更', max: 40 }); if (!v || v === from) return;
      try { const r = await api('/api/admin/rename', { method: 'POST', json: { from, to: v } }); if (from === state.name) { state.name = r.name; store.set('name', r.name); } toastMid('変更済み', 1200); await loadPeople(); paintMyAvatar(); load(true); membersSheet(); } catch (ex) { toast(ex.message, 4000); }
      return;
    }
    const r = e.target.closest('[data-reset]');
    if (r) {
      r.blur();
      if (!r.dataset.armed) { r.dataset.armed = '1'; r.textContent = 'リセットする'; setTimeout(() => { if (r.isConnected) { delete r.dataset.armed; r.textContent = 'パスワードをリセット'; } }, 3000); return; }
      try { await api('/api/admin/users/' + encodeURIComponent(r.dataset.reset), { method: 'DELETE' }); toast(`${r.dataset.reset} さんのパスワードをリセットしました。招待のパスワードで入れます`, 4000); membersSheet(); } catch (ex) { toast(ex.message); }
      return;
    }
    const t = e.target.closest('[data-kick]'); if (!t) return;
    t.blur();
    if (!t.dataset.armed) { t.dataset.armed = '1'; t.textContent = 'ログアウトする'; setTimeout(() => { if (t.isConnected) { delete t.dataset.armed; t.textContent = 'ログアウト'; } }, 3000); return; }
    try { await api('/api/admin/member-name/' + encodeURIComponent(t.dataset.kick), { method: 'DELETE' }); toast(`${t.dataset.kick} さんの端末をすべてログアウトしました`, 3500); membersSheet(); }
    catch (ex) { toast(ex.message); }
  }));
}

// 同じ人が別の名前で入っているとき、1つの名前にまとめる（次にその名前で入っても、まとめた先になる）
async function mergeNameSheet() {
  let names; try { names = (await api('/api/people/names')).names; } catch (e) { toast(e.message); return; }
  const sel = new Set(); let to = null, arm = false;
  openSheet(`<h2>同一人物の統合</h2><div class="tk-pp mg-list">${names.map((n) => `<button type="button" class="tk-p" data-n="${esc(n)}">${avatarHtml(n, 'xs')}<span class="tk-pn">${esc(n)}</span><span class="tk-box"></span></button>`).join('')}</div><div class="mg-to"></div>`,
  (sheet) => {
    const box = sheet.querySelector('.mg-to');
    const paint = () => { if (to && !sel.has(to)) to = null; box.innerHTML = sel.size < 2 ? '' : `<div class="tk-cap">残す名前</div><div class="tg-chips">${[...sel].map((n) => `<button type="button" class="tg-chip${n === to ? ' on' : ''}" data-to="${esc(n)}">${esc(n)}</button>`).join('')}</div><button type="button" class="ns-ans mg-ok"${to ? '' : ' disabled'}>${arm ? '統合を確定' : '統合'}</button>`; };
    sheet.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return; b.blur();
      if (b.dataset.n) { b.classList.toggle('on') ? sel.add(b.dataset.n) : sel.delete(b.dataset.n); arm = false; paint(); return; }
      if (b.dataset.to) { to = b.dataset.to; arm = false; paint(); return; }
      if (b.matches('.mg-ok') && to) {
        if (!arm) { arm = true; paint(); return; }
        b.disabled = true; b.textContent = '統合中';
        try { for (const from of [...sel]) if (from !== to) await api('/api/admin/merge-name', { method: 'POST', json: { from, to } }); toastMid('統合済み', 1200); loadPeople(); load(true); mergeNameSheet(); }
        catch (ex) { toast(ex.message, 4000); arm = false; paint(); }
      }
    });
  });
}

// ---------- 管理者：Google ドライブ（PDF などのファイルの保存先） ----------
async function driveSheet() {
  let cfg;
  try { cfg = await api('/api/config'); state.config = cfg; store.set('config', cfg); }
  catch (e) { toast(e.message); return; }
  openSheet(`
    <h2>Google ドライブ</h2>
    ${cfg.driveConnected
      ? `<div class="acc on"><div class="acc-main"><strong>${esc(cfg.driveEmail || '連携済み')}</strong><span class="tag">連携中</span></div>
           <div class="acc-actions"><button class="chip" id="driveRe">アカウントの変更</button><button class="chip danger" id="driveOff">連携を解除</button></div></div>`
      : `<button class="btn primary wide" id="driveOn">${ICON.drive} Google ドライブと連携</button>`}`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    t.blur();
    if (t.id === 'driveOn' || t.id === 'driveRe') { location.href = '/oauth/start?for=drive&token=' + encodeURIComponent(state.token); return; }
    if (t.id === 'driveOff') {
      if (!t.dataset.armed) { t.dataset.armed = '1'; t.textContent = '連携を解除する'; setTimeout(() => { if (t.isConnected) { delete t.dataset.armed; t.textContent = '連携を解除'; } }, 3000); return; }
      try { await api('/api/admin/drive', { method: 'DELETE' }); toast('連携を解除しました。ドライブのファイルはそのまま残ります'); driveSheet(); }
      catch (ex) { toast(ex.message); }
    }
  }));
}

// ---------- 管理者：音源の保存先（audio.com） ----------
async function audioSheet() {
  let d;
  try { d = await api('/api/admin/audio'); } catch (e) { toast(e.message); return; }
  openSheet(`
    <h2>音源の保存先</h2>
    ${d.connected
      ? `<div class="acc on"><div class="acc-main"><strong>${esc(d.username || '連携済み')}</strong><span class="tag">連携中</span></div>
           <div class="acc-actions"><button class="chip" id="acRe">アカウントの変更</button><button class="chip danger" id="acOff">連携を解除</button></div></div>`
      : `<button class="btn primary wide" id="acOn">${ICON.audio} audio.com と連携</button>`}`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    t.blur();
    if (t.id === 'acOn' || t.id === 'acRe') { location.href = '/oauth/audio/start?token=' + encodeURIComponent(state.token); return; }
    if (t.id === 'acOff') {
      if (!t.dataset.armed) { t.dataset.armed = '1'; t.textContent = '連携を解除する'; setTimeout(() => { if (t.isConnected) { delete t.dataset.armed; t.textContent = '連携を解除'; } }, 3000); return; }
      try { await api('/api/admin/audio', { method: 'DELETE' }); state.config.audioConnected = false; toast('連携を解除しました。保存済みの音源はそのまま残ります'); audioSheet(); }
      catch (ex) { toast(ex.message); }
    }
  }));
}

// ---------- 管理者：Google ドライブへのバックアップ ----------
async function backupSheet() {
  let d;
  try { d = await api('/api/admin/backup'); } catch (e) { toast(e.message); return; }
  openSheet(`
    <h2>バックアップ</h2>
    <div class="set-row"><span>最後のバックアップ</span><span>${d.at ? fmtWhen(d.at) : 'まだ'}</span></div>
    ${d.error ? `<p class="small danger-text">${esc(d.error)}</p>` : ''}
    <div class="set-row"><span>件数</span><span>${d.n}件・PDF ${d.pdfs}件</span></div>
    <div class="stack" style="gap:8px;margin-top:12px">
      ${d.folder ? `<a class="btn ghost wide" href="https://drive.google.com/drive/folders/${esc(d.folder)}" target="_blank" rel="noopener">ドライブで開く</a>` : ''}
      <button class="btn primary wide" id="bkNow" ${d.driveConnected ? '' : 'disabled'}>今すぐバックアップ</button>
    </div>`,
  (sheet) => sheet.querySelector('#bkNow').addEventListener('click', async (e) => {
    const b = e.currentTarget; b.blur(); b.disabled = true; b.textContent = 'バックアップ中…';
    try { const r = await api('/api/admin/backup', { method: 'POST' }); if (r.error) toast(r.error); else toast(`バックアップしました（${r.n}件）`); } catch (ex) { toast(ex.message); }
    backupSheet();
  }));
}

// ---------- 管理者：Cosense バックアップ ----------
async function cosenseSheet() {
  let d;
  try { d = await api('/api/admin/cosense'); } catch (e) { toast(e.message); return; }
  openSheet(`
    <h2>Cosense</h2>
    <label>プロジェクト名<input id="csProj" type="text" value="${esc(d.project)}" autocomplete="off"></label>
    <label style="margin-top:10px">connect.sid<span class="small muted">${d.hasSid ? '' : ''}</span><input id="csSid" type="password" autocomplete="off" placeholder="${d.hasSid ? '••••••••' : 's%3A…'}"></label>
    <details class="small muted" style="margin:8px 0"><summary>connect.sid の調べ方</summary>
      <ol style="margin:6px 0;padding-left:1.3em"><li>Safari の「設定」→「詳細」→「Web デベロッパ用の機能を表示」にチェック</li><li>scrapbox.io を開いて、ログインした状態にする</li><li>メニューの「開発」→「Web インスペクタを表示」</li><li>「ストレージ」→「Cookie」→「scrapbox.io」の「connect.sid」の値をコピーして、上に貼る</li></ol></details>
    <p class="small ${d.error ? 'danger-text' : 'muted'}">${d.error ? esc(d.error) : d.synced_at ? `最後に書き込んだ日時：${fmtDay(d.synced_at)}（${d.pages}ページ）` : 'まだ書き込んでいません'}</p>
    <div class="set-row"><span>毎日のバックアップ</span><div class="seg" id="csBk"><button type="button" data-v="1" class="${d.backup ? 'on' : ''}">オン</button><button type="button" data-v="0" class="${d.backup ? '' : 'on'}">オフ</button></div></div>
    <div class="stack" style="gap:8px">
      <button class="btn primary wide" id="csSave">保存</button>
      <button class="btn ghost wide" id="csExport">ファイルに書き出し</button>
    </div>`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    b.blur();
    if (b.closest('#csBk')) { $('#csBk', sheet).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); return; }
    if (b.id === 'csSave') {
      const project = $('#csProj', sheet).value.normalize('NFKC').trim(), sid = $('#csSid', sheet).value.trim();
      if (!project) { toast('プロジェクト名を入れてください'); return; }
      b.disabled = true; b.textContent = '書き込んでいます…';
      try {
        const backup = $('#csBk [data-v="1"]', sheet).classList.contains('on');
        await api('/api/admin/cosense', { method: 'PUT', json: { project, backup, ...(sid ? { sid } : {}) } });
        const info = await api('/api/cosense');
        state.config.cosenseReady = info.ready;
        if (!info.ready) toast('connect.sid を入れてください');
        else if (backup) { const r = await api('/api/admin/cosense', { method: 'POST' }); toast(r.ok ? `保存しました。バックアップを ${r.pages} ページ書き込みました` : '保存しました。バックアップは書き込めませんでした', 4000); }
        else toastMid('保存しました');
      } catch (ex) { toast(ex.message); }
      cosenseSheet();
    }
    if (b.id === 'csExport') {
      try {
        const r = await fetch('/api/admin/cosense/export', { headers: authHeaders() });
        if (!r.ok) throw new Error('書き出せませんでした（' + r.status + '）');
        const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'x-file-backup.json'; document.body.appendChild(a); a.click(); a.remove();
        toast('書き出しました。Cosense のプロジェクト設定 →「Page Data」→「Import Pages」で読み込めます', 6000);
      } catch (ex) { toast(ex.message); }
    }
  }));
}

async function accountsSheet() {
  let cfg;
  try { cfg = await api('/api/config'); state.config = cfg; store.set('config', cfg); }
  catch (e) { toast(e.message); return; }
  const accs = cfg.accounts || [];
  openSheet(`
    <h2>YouTube アカウント</h2>
    <p class="note">${cfg.directUploadEnabled ? '直接アップロード：有効' : '直接アップロード：オフ'}</p>
    <div class="acc-list">${accs.map((a) => `
      <div class="acc${a.default ? ' on' : ''}">
        <div class="acc-main"><strong>${esc(a.channel || a.email)}</strong>${a.default ? '<span class="tag">デフォルト</span>' : ''}<span class="small muted" style="margin-left:auto">${a.channel ? esc(a.email) : ''}</span></div>
        <div class="acc-actions">${a.default ? '' : `<button class="chip" data-def="${esc(a.id)}">デフォルトに設定</button>`}<button class="chip danger" data-del="${esc(a.id)}">連携を解除</button></div>
      </div>`).join('') || '<p class="muted small">まだありません</p>'}</div>
    <button class="btn primary wide" id="addAcc">＋ アカウントを追加</button>`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    t.blur();
    if (t.id === 'addAcc') { location.href = '/oauth/start?token=' + encodeURIComponent(state.token); return; }
    if (t.dataset.def) {
      try { await api('/api/admin/youtube/default', { method: 'POST', json: { id: t.dataset.def } }); toast('デフォルトアカウントを変えました'); accountsSheet(); }
      catch (ex) { toast(ex.message); }
    }
    if (t.dataset.del) {
      if (!t.dataset.armed) { t.dataset.armed = '1'; t.textContent = '連携を解除する'; setTimeout(() => { if (t.isConnected) { delete t.dataset.armed; t.textContent = '連携を解除'; } }, 3000); return; }
      try { await api('/api/admin/youtube/accounts/' + encodeURIComponent(t.dataset.del), { method: 'DELETE' }); toast('連携を解除しました'); accountsSheet(); }
      catch (ex) { toast(ex.message); }
    }
  }));
}

// ---------- アップロード（進み具合つき） ----------
function uploadWithProgress(url, body, { method = 'POST', headers = {}, onProgress } = {}) {
  if (!navigator.onLine) return Promise.reject(offlineError());
  if (window.__DEMO_UPLOAD) return window.__DEMO_UPLOAD(url, body, onProgress);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) onProgress?.(ev.loaded / ev.total); };
    xhr.onload = () => { let data = {}; try { data = JSON.parse(xhr.responseText); } catch {} resolve({ status: xhr.status, data, range: xhr.getResponseHeader('range') }); };
    xhr.onerror = () => reject(offlineError());
    xhr.send(body);
  });
}

// ---------- アップロード中の演出（キャトルミューティレーション） ----------
// 絵は public/art/ の ufo.svg・cow.png・sheep.png。
const ART = { ufo: '/art/ufo.svg', video: '/art/cow.png', image: '/art/sheep.png' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function abduction() {
  const el = document.createElement('div');
  el.className = 'abduct';
  el.innerHTML = `
    <div class="abduct-scene">
      <i class="star" style="left:12%;top:14%"></i><i class="star" style="left:78%;top:10%;animation-delay:.6s"></i>
      <i class="star" style="left:88%;top:38%;animation-delay:1.1s"></i><i class="star" style="left:20%;top:44%;animation-delay:.3s"></i>
      <div class="beam"></div>
      <img class="ufo" src="${ART.ufo}" alt="">
      <div class="ground"></div>
      <div class="victim"><img alt=""></div>
    </div>
    <p class="abduct-text"><span class="abduct-label">キャトルミューティレーション中</span><span class="dots"><i>.</i><i>.</i><i>.</i></span></p>
    <p class="abduct-sub"></p>
    <button class="abduct-min" type="button" aria-label="小さくする"><svg viewBox="0 0 24 24"><path d="M14 10l6-6M14 10V5M14 10h5M10 14l-6 6M10 14v5M10 14H5"/></svg></button>`;
  document.body.appendChild(el);
  // 右上の小さなマークを押したときだけ左下に縮める。縮めたものを押すと元に戻る（どちらでも送信は続く）
  $('.abduct-min', el).addEventListener('click', (e) => { e.stopPropagation(); e.currentTarget.blur(); el.classList.add('mini'); });
  el.addEventListener('click', () => { if (el.classList.contains('mini')) el.classList.remove('mini'); });
  document.activeElement?.blur?.();
  const scene = $('.abduct-scene', el), victim = $('.victim', el), sub = $('.abduct-sub', el), label = $('.abduct-label', el);
  let name = '', count = '';
  const setP = (p) => {
    p = Math.max(0, Math.min(1, p));
    scene.style.setProperty('--p', p);
    sub.textContent = `${count}${name}　${Math.round(p * 100)}%`;
  };
  return {
    item(kind, itemName, i = 0, n = 1) {
      name = itemName || ''; count = n > 1 ? `${i + 1} / ${n}　` : '';
      victim.classList.add('reset'); victim.classList.remove('gone', 'drop');
      $('img', victim).src = ART[kind] || ART.image; victim.classList.toggle('wide', kind === 'video');
      setP(0);
      victim.offsetWidth; victim.classList.remove('reset');
    },
    progress: setP,
    async absorb() { setP(1); await wait(350); victim.classList.add('gone'); scene.classList.add('flash'); await wait(650); scene.classList.remove('flash'); },
    async complete() {
      label.textContent = 'キャトルミューティレーション完了！'; el.classList.add('done'); sub.textContent = '';
      await wait(1300); el.classList.add('out'); await wait(250); el.remove();
    },
    async miss(msg) { victim.classList.add('drop'); setP(0); sub.textContent = `${count}${name}：${msg}`; await wait(1600); },
    async fail(msg) {
      label.textContent = '逃げられました'; el.classList.add('failed');
      victim.classList.add('drop'); setP(0); sub.textContent = msg;
      await wait(2200); el.classList.add('out'); await wait(250); el.remove();
    },
    close() { el.remove(); },
  };
}

// 画像
function pickImages() {
  closeSheet();
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true;
  inp.onchange = async () => uploadImages(await confirmDups([...inp.files]));
  inp.click();
}
// 画像を PNG にした File を返す（できなければ null）
async function toPngFile(f) {
  try {
    const url = URL.createObjectURL(f);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0); URL.revokeObjectURL(url);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    if (!blob || blob.size > 39 * 1024 * 1024) return null;
    return new File([blob], f.name.replace(/\.[^.]+$/, '') + '.png', { type: 'image/png' });
  } catch (e) { logError('png-convert', String(e)); return null; }
}
// iPhone の写真（HEIC）は JPEG に変えてから送る
async function toJpegIfHeic(f) {
  // Gyazo が受け付ける JPEG・PNG・GIF・WebP 以外（HEIC・AVIF・BMP・TIFF など）は、PNG に変えてから送る
  const okType = /^image\/(jpe?g|png|gif|webp)$/i.test(f.type) || (!f.type && /\.(jpe?g|png|gif|webp)$/i.test(f.name));
  if (okType || (!/^image\//i.test(f.type) && !IMG_EXT.test(f.name))) return f;
  try {
    const url = URL.createObjectURL(f);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0); URL.revokeObjectURL(url);
    // PNG にする（画質が落ちない形）。Gyazo の上限（1枚およそ 40MB）を超えるときだけ、最高画質の JPEG にする
    let blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    if (!blob) logError('heic-convert-null', JSON.stringify({ w: img.naturalWidth, h: img.naturalHeight, size: f.size }));
    if (blob && blob.size > 39 * 1024 * 1024) { logError('heic-png-too-big', String(blob.size)); blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 1)); }
    const png = blob?.type === 'image/png';
    return blob ? new File([blob], f.name.replace(/\.[^.]+$/, '') + (png ? '.png' : '.jpg'), { type: blob.type }) : f;
  } catch (e) { logError('heic-convert', String(e)); return f; }
}
// マイドライブに画像を入れるときは、自分の Gyazo につなぐ（入力すればすぐ使える）
async function ensureGyazo() {
  const d = destNow(); if (d.album_id) return true;
  let r; try { r = await api('/api/gyazo-token?parent_id=' + encodeURIComponent(d.parent_id || '')); } catch { return true; }
  if (!r.need || r.connected) return true;
  return new Promise((res) => {
    let done = false;
    openSheet(`<h2>Gyazo につなぐ</h2>
      <p class="note">マイドライブの画像は、自分の Gyazo に保存されます。Gyazo の「アクセストークン」を入力してください。</p>
      <input id="gzTok" class="input" type="text" inputmode="latin" autocomplete="off" spellcheck="false" placeholder="アクセストークン">
      <a class="btn ghost wide" href="https://gyazo.com/oauth/applications" target="_blank" rel="noopener" style="margin-top:8px">トークンを発行する画面</a>
      <button class="btn primary wide" id="gzOk" style="margin-top:8px">つなぐ</button>`,
    (sheet) => {
      const ok = $('#gzOk', sheet);
      ok.addEventListener('click', async () => {
        ok.blur(); ok.disabled = true;
        try { await api('/api/gyazo-token', { method: 'PUT', json: { token: $('#gzTok', sheet).value } }); done = true; closeSheet(); toast('つなぎました'); res(true); }
        catch (ex) { toast(ex.message); ok.disabled = false; }
      });
      sheet.closest('.sheet-wrap, .overlay, body')?.addEventListener('close', () => { if (!done) res(false); }, { once: true });
      setTimeout(() => $('#gzTok', sheet)?.focus(), 200);
    });
    const t = setInterval(() => { if (!document.querySelector('#gzOk')) { clearInterval(t); if (!done) res(false); } }, 300);
  });
}
async function uploadImages(files) {
  if (!files.length) return;
  if (!(await ensureGyazo())) { logError('image-no-gyazo', JSON.stringify({ n: files.length, parent: state.parent || null })); toast('画像の保存先（Gyazo）がつながっていないため、追加できません', 4000); return; }
  const origs = new Map();
  { const out = []; for (const f0 of files) { const f = await toJpegIfHeic(f0); origs.set(f, f0.name); out.push(f); } files = out; }   // 1枚ずつ変える（まとめてだと、iPhone で足りなくなる）
  for (const f of files) {
    if (f.size > 32 * 1024 * 1024) { logError('image-too-big', JSON.stringify({ size: f.size, name: f.name, type: f.type })); toast(`${f.name} は 32MB を超えているので追加できません`, 3500); continue; }
    await enqueue({ kind: 'image', type: 'image', file: f, fileName: f.name, origName: origs.get(f) || f.name, name: f.name.replace(/\.[^.]+$/, ''), ...destNow() });
  }
  if (!navigator.onLine) toast('オフラインです。つながったら自動でアップロードします', 3500);
  processQueue();
}

// リンク（Pages の共有リンクなど）
async function addLink(prefill = '') {
  const url = await dialog({ title: 'リンクを追加', input: prefill, ok: '次へ' });
  if (!url) return;
  if (!prefill) await new Promise((r) => askVis(r));
  const u = url.trim().replace(/^[^h]*(https?:\/\/)/, '$1');
  if (parseYouTubeId(u)) { await enqueue({ kind: 'link', type: 'video', url: u, title: '', name: 'YouTube 動画', ...destNow() }); processQueue(); return; }
  if (!/^https?:\/\//.test(u)) { toast('http から始まるリンクを貼り付けてください'); return; }
  if (!navigator.onLine) { toast('オフラインのため、電波があるときに追加してください'); return; }
  toast('リンクを確認しています…', 4000);
  try {
    const cst = csTitleFromUrl(u);
    if (cst) { const r = await api('/api/cosense/docs', { method: 'POST', json: { title: cst, from_link: true, ...destNow() } }); toast(`「${r.item.name}」を追加しました`); load(); return; }
    const r = await api('/api/links', { method: 'POST', json: { url: u, ...destNow() } });
    toast(`「${r.item.name}」を追加しました`, 3000, () => goToItem(r.item.id));
    load(true);
  } catch (e) { toast(e.message); }
}

// ファイル（PDF など）→ Google ドライブ
function pickFiles() {
  closeSheet();
  if (!state.config.driveConnected) {
    toast(state.role === 'admin' ? '≡ →「Google ドライブ」から連携すると使えます' : 'まだ使えません', 4500);
    return;
  }
  const inp = document.createElement('input');
  inp.type = 'file'; inp.multiple = true;
  inp.onchange = async () => uploadFiles(await confirmDups([...inp.files]));
  inp.click();
}
async function uploadFiles(files) {
  if (!files.length) return;
  if (!state.config.driveConnected) { toast('まだ使えません', 4000); return; }
  for (const f of files) {
    await enqueue({ kind: 'file', type: 'file', file: f, fileName: f.name, name: f.name, ...destNow() });
  }
  if (!navigator.onLine) toast('オフラインです。つながったら自動でアップロードします', 3500);
  processQueue();
}

// ---------- 音源（audio.com に限定公開で保存） ----------
const AUDIO_MIME = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'audio/mp4', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', aif: 'audio/aiff', aiff: 'audio/aiff', wv: 'audio/x-wavpack' };
const audioMime = (f) => AUDIO_MIME[(String(f.name).match(/\.([A-Za-z0-9]+)$/) || [])[1]?.toLowerCase()] || null;
function pickAudios() {
  closeSheet();
  if (!state.config.audioConnected) {
    toast(state.role === 'admin' ? '≡ →「音源の保存先」から連携すると使えます' : 'まだ使えません', 4500);
    return;
  }
  const inp = document.createElement('input');
  inp.type = 'file'; inp.multiple = true; inp.accept = 'audio/*,.mp3,.wav,.m4a,.flac,.ogg,.aif,.aiff';
  inp.onchange = async () => uploadAudios(await confirmDups([...inp.files]));
  inp.click();
}
async function uploadAudios(files) {
  const ok = files.filter(audioMime), ng = files.filter((f) => !audioMime(f));
  if (ng.length) toast(`${ng.map((f) => f.name).join('・')} は使えない形式です`, 5000);
  for (const f of ok) await enqueue({ kind: 'audio', type: 'file', file: f, fileName: f.name, name: f.name, ...destNow() });
  if (!ok.length) return;
  if (!navigator.onLine) toast('オフラインです。つながったら自動でアップロードします', 3500);
  processQueue();
}

// ---------- 見た人・詳細 ----------
const viewedAt = new Map();
function markViewed(id) {
  if (state.role === 'reviewer') return;
  const t = viewedAt.get(id) || 0;
  if (Date.now() - t < 10 * 60e3) return;   // 同じものは10分に1回だけ記録
  viewedAt.set(id, Date.now());
  api('/api/items/' + id + '/view' + (state.mode === 'album' ? '?from=album' : ''), { method: 'POST' }).catch(() => {});
}
// YouTube の動画は、再生したときに長さと解像度を覚えておく
const YT_Q = { highres: [7680, 4320], hd2160: [3840, 2160], hd1440: [2560, 1440], hd1080: [1920, 1080], hd720: [1280, 720], large: [854, 480], medium: [640, 360], small: [426, 240], tiny: [256, 144] };
function reportYtMeta(it, pl) {
  if (it.duration && it.height) return;
  try {
    const d = pl.getDuration?.() || null;
    const q = (pl.getAvailableQualityLevels?.() || []).find((x) => YT_Q[x]);
    const wh = q ? YT_Q[q] : null;
    if (!d && !wh) return;
    const body = { duration: d, width: wh?.[0], height: wh?.[1] };
    Object.assign(it, { duration: it.duration || d, width: it.width || wh?.[0], height: it.height || wh?.[1] });
    api('/api/items/' + it.id + '/meta', { method: 'POST', json: body }).catch(() => {});
  } catch {}
}
// 端末のファイルから、長さ・縦横の大きさを読む（読めなければ空）
function mediaMeta(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file), done = (v) => { URL.revokeObjectURL(url); resolve(v); };
    const t = setTimeout(() => done({}), 8000);
    if (/^image\//.test(file.type)) {
      const i = new Image(); i.onload = () => { clearTimeout(t); done({ width: i.naturalWidth, height: i.naturalHeight }); }; i.onerror = () => { clearTimeout(t); done({}); }; i.src = url; return;
    }
    const el = document.createElement(/^audio\//.test(file.type) || /\.(mp3|wav|m4a|flac|ogg|aiff?)$/i.test(file.name) ? 'audio' : 'video');
    el.preload = 'metadata'; el.muted = true;
    el.onloadedmetadata = () => { clearTimeout(t); done({ duration: isFinite(el.duration) ? el.duration : null, width: el.videoWidth || null, height: el.videoHeight || null }); };
    el.onerror = () => { clearTimeout(t); done({}); };
    el.src = url;
  });
}
const fmtDur = (sec) => { if (!sec) return ''; sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s2 = sec % 60; return h ? `${h}時間${m}分${s2}秒` : m ? `${m}分${s2}秒` : `${s2}秒`; };
const fmtDay = (ms) => { if (!ms) return '—'; const d = new Date(ms); return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const typeLabel = (it) => it.host === 'cosense' ? 'Cosense ドキュメント' : it.type === 'folder' ? 'フォルダ' : it.type === 'video' ? '動画' : it.type === 'image' ? '画像' : it.host === 'audiocom' ? '音源' : gapp(it) ? gapp(it)[2] : isLink(it) ? 'リンク' : 'ファイル（' + fileExt(it) + '）';
async function detailsSheet(it) {
  let d;
  try { d = await api('/api/items/' + it.id + '/details'); }
  catch (e) { toast(e.offline ? 'オフラインのため表示できません' : e.message); return; }
  const x = d.item;
  const rows = [
    ['名前', esc(x.name)],
    ['種類', esc(typeLabel(x))],
    x.size ? ['サイズ', fmtSize(x.size)] : null,
    x.duration ? ['長さ', fmtDur(x.duration)] : (x.type === 'video' ? ['長さ', '—'] : null),
    x.width && x.height ? ['解像度', `${x.width} × ${x.height}`] : (x.type === 'video' ? ['解像度', '—'] : null),
    ['追加者', x.added_by ? `${avatarHtml(x.added_by, 'xs')}${esc(x.added_by)}` : '—'],
    ['追加日', fmtDay(x.created_at)],
    ['更新日', fmtDay(x.updated_at || x.pdf_at || x.created_at)],
    ['場所', esc(d.place)],
    d.albums.length ? ['アルバム', esc(d.albums.join('・'))] : null,
    ['公開範囲', esc(x.vis ? x.vis_label || '鍵つき' : '全員')],
    x.type !== 'folder' ? [isPlayable(x) ? '再生回数' : '閲覧回数', `${d.views.reduce((a, v) => a + (v.n || 0), 0)}回`] : null,
  ].filter(Boolean);
  const views = d.views.map((v) => `<div class="vw">${avatarHtml(v.who, 'xs')}<strong>${esc(v.who)}</strong><span class="small muted">${agoText(v.last_at)}${v.n > 1 ? `・${v.n}回` : ''}</span></div>`).join('');
  const isF = x.type === 'folder';
  openSheet(`
    <h2>詳細</h2>
    ${isF ? `<div class="ficon-row"><div class="ficon-big">${folderIcon(x)}</div><div class="ficon-btns"><button class="btn ghost" id="fiPick">アイコン画像を選択</button>${x.icon ? '<button class="btn ghost danger-text" id="fiOff">画像を削除</button>' : ''}</div></div>` : ''}
    ${isF ? `<div class="fcol"><span class="fcol-k">色</span><div class="fcol-sw">${FOLDER_COLORS.map((c) => `<button type="button" class="sw${(x.color || '') === c ? ' on' : ''}" data-col="${c}" style="--c:${c || 'var(--folder)'}" aria-label="${c || '標準'}"></button>`).join('')}<button type="button" class="sw sw-any${x.color && !FOLDER_COLORS.includes(x.color) ? ' on' : ''}" style="--c:${x.color && !FOLDER_COLORS.includes(x.color) ? x.color : 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)'}" aria-label="好きな色"></button></div></div><div class="fcol-pad" hidden><i class="fcol-dot"></i></div>` : ''}
    <dl class="details">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
    ${isF ? '' : `<div class="th-cap" style="margin-top:16px">見た人（${d.views.length}人）</div>
    <div class="vw-list">${views || '<p class="small muted">まだだれも開いていません</p>'}</div>`}`,
  (sheet) => {
    if (!isF) return;
    // 色を選ぶと、すぐにその色になる
    const setCol = async (c) => {
      const prev = x.color || null; if (prev === c) return;
      x.color = c; paintCol();
      for (const arr of [state.items, state.pinned]) for (const i of arr || []) if (i.id === x.id) i.color = c;
      render(); renderSide?.();
      try { await api('/api/items/' + x.id, { method: 'PATCH', json: { color: c } }); }
      catch (ex) { x.color = prev; paintCol(); for (const arr of [state.items, state.pinned]) for (const i of arr || []) if (i.id === x.id) i.color = prev; render(); toast(ex.offline ? 'オフラインのため、電波があるときにしてください' : ex.message); }
    };
    const paintCol = () => {
      sheet.querySelectorAll('.fcol .sw[data-col]').forEach((b) => b.classList.toggle('on', (x.color || '') === b.dataset.col));
      const any = $('.sw-any', sheet), custom = x.color && !FOLDER_COLORS.includes(x.color);
      any.classList.toggle('on', !!custom); any.style.setProperty('--c', custom ? x.color : 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)');
      const big = $('.ficon-big', sheet); if (big) big.innerHTML = folderIcon(x);
    };
    sheet.querySelector('.fcol').addEventListener('click', (e) => { const b = e.target.closest('[data-col]'); if (!b) return; b.blur(); setCol(b.dataset.col || null); });
    // 虹色：押すと色の面が開く。指でなぞって好きな色を選び、離したところで決まる
    const pad = $('.fcol-pad', sheet), dot = $('.fcol-dot', pad);
    $('.sw-any', sheet).addEventListener('click', (e) => { e.currentTarget.blur(); pad.hidden = !pad.hidden; });
    const hex = (h, l) => { const a = Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12, c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(c * 255).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); };
    const at = (ev) => { const r = pad.getBoundingClientRect(); const px = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), py = Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height)); dot.style.left = px * 100 + '%'; dot.style.top = py * 100 + '%'; return hex(px * 359, 0.92 - py * 0.8); };
    let picking = false, live = null;
    pad.addEventListener('pointerdown', (ev) => { picking = true; try { pad.setPointerCapture(ev.pointerId); } catch {} live = at(ev); dot.style.background = live; const big = $('.ficon-big', sheet); if (big) big.innerHTML = folderIcon({ ...x, color: live }); });
    pad.addEventListener('pointermove', (ev) => { if (!picking) return; live = at(ev); dot.style.background = live; const big = $('.ficon-big', sheet); if (big) big.innerHTML = folderIcon({ ...x, color: live }); });
    const up = () => { if (!picking) return; picking = false; if (live) setCol(live); };
    pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
    $('#fiPick', sheet).addEventListener('click', (e) => { e.currentTarget.blur(); pickFolderIcon(x); });
    // 画像をこの画面にドロップしてもアイコンにできる
    const row = $('.ficon-row', sheet);
    sheet.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); e.stopPropagation(); row.classList.add('drop'); } });
    sheet.addEventListener('dragleave', (e) => { if (!sheet.contains(e.relatedTarget)) row.classList.remove('drop'); });
    sheet.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation(); row.classList.remove('drop');
      const f = [...(e.dataTransfer?.files || [])].find((x) => /^image\//.test(x.type) || /\.(heic|heif|jpe?g|png|gif|webp)$/i.test(x.name));
      if (f) iconFromFile(x, f); else toast('画像をドロップしてください');
    });
    $('#fiOff', sheet)?.addEventListener('click', async (e) => {
      const b = e.currentTarget; b.blur();
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = '削除する'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = '画像を削除'; } }, 3000); return; }
      try { await api('/api/items/' + x.id + '/icon', { method: 'DELETE' }); setIcon(x.id, null); toast('アイコン画像を削除しました'); detailsSheet({ ...x, icon: null }); }
      catch (ex) { toast(ex.offline ? 'オフラインのため、電波があるときにしてください' : ex.message); }
    });
  });
}
// ---------- フォルダのアイコン画像（公演のフライヤーなど）。二本指で拡大・位置を調整 ----------
function setIcon(id, icon) {
  for (const arr of [state.items, state.pinned]) for (const i of arr || []) if (i.id === id) i.icon = icon;
  render(); renderSide?.();
}
function pickFolderIcon(x) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = () => { if (inp.files[0]) iconFromFile(x, inp.files[0]); };
  inp.click();
}
async function iconFromFile(x, f0) {
  const f = await toJpegIfHeic(f0).catch(() => f0);
  const url = URL.createObjectURL(f);
  const img = new Image();
  img.onload = () => folderIconEditor(x, img, url);
  img.onerror = () => toast('この画像は読み込めませんでした');
  img.src = url;
}
function folderIconEditor(x, img, url) {
  const BOX = 260, W = img.naturalWidth, H = img.naturalHeight;
  openSheet(`
    <h2>アイコン画像</h2>
    <div class="crop" id="crop"><img src="${url}" alt="" draggable="false"><div class="crop-ring sq"></div></div>
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>キャンセル</button><button class="btn primary" id="cropOk">保存</button></div>`,
  (sheet) => {
    const box = $('#crop', sheet), im = $('img', box);
    const cr = makeCropper(box, im, { W, H, BW: BOX, BH: BOX });
    $('#cropOk', sheet).addEventListener('click', async (e) => {
      const b = e.currentTarget; b.blur();
      if (b._ac) { b._ac.abort(); return; }
      const fac = new AbortController(); b._ac = fac; b.textContent = '保存中';
      const { x: cx, y: cy, s } = cr.get(), S = 320;
      const c = document.createElement('canvas'); c.width = S; c.height = S;
      const g = c.getContext('2d');   // 透明なところは透明のまま（四角い枠が出ないように）
      g.drawImage(img, cx * S / BOX, cy * S / BOX, W * s * S / BOX, H * s * S / BOX);
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      try {
        const r = await api('/api/items/' + x.id + '/icon', { method: 'PUT', body: blob, headers: { 'content-type': 'image/png' }, signal: fac.signal });
        setIcon(x.id, r.icon); closeSheet(); toast('アイコン画像を変えました');
      } catch (ex) { toast(ex.canceled ? 'キャンセルしました' : ex.offline ? 'オフラインのため、電波があるときに変えてください' : ex.message); }
      finally { b._ac = null; if (b.isConnected) b.textContent = '保存'; }
    });
  });
}

// ---------- 複数選択（スマホは長押し・PC は ⌘／Ctrl／Shift ＋クリック） ----------
state.sel = new Set();
const selItems = () => { const all = [...state.items, ...state.pinned]; return [...state.sel].map((id) => all.find((i) => i.id === id)).filter(Boolean); };
function toggleSel(id, on = null) {
  const want = on ?? !state.sel.has(id);
  want ? state.sel.add(id) : state.sel.delete(id);
  state.selecting = state.sel.size > 0;
  haptic(want);
  paintSelect();
}
function endSelect() { state.sel = new Set(); state.selecting = false; paintSelect(); }
function paintSelect() {
  document.body.classList.toggle('selecting', !!state.selecting);
  $('#selBar').hidden = !state.selecting;
  $('#list').querySelectorAll('.card[data-id]').forEach((c) => {
    const on = state.sel.has(c.dataset.id);
    c.classList.toggle('sel-on', on);
    if (state.selecting && !c.querySelector('.sel-ck')) c.insertAdjacentHTML('beforeend', '<span class="sel-ck" aria-hidden="true"></span>');
    if (!state.selecting) c.querySelector('.sel-ck')?.remove();
  });
  $('#selCount').textContent = `${state.sel.size}件`;
  const list = selItems();
  $('#selBar [data-sel="dup"]').hidden = !list.length || list.some((i) => i.type === 'folder');
  $('#selBar [data-sel="album"]').hidden = !list.some((i) => i.type === 'image' || i.type === 'video');
}
window.addEventListener('hashchange', () => { if (state.selecting) endSelect(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.selecting && $('#sheetWrap').hidden) endSelect(); });
$('#selCancel').addEventListener('click', (e) => { e.currentTarget.blur(); endSelect(); });
$('#selBar').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-sel]'); if (!b) return;
  b.blur();
  const list = selItems(); if (!list.length) return;
  const k = b.dataset.sel;
  if (k === 'move') moveSheet(list);
  if (k === 'album') { const ph = list.filter((i) => i.type === 'image' || i.type === 'video'); if (!ph.length) { toast('写真か動画を選んでください'); return; } albumPicker(ph); }
  if (k === 'dup') { await duplicateItems(list); endSelect(); }
  if (k === 'share') { endSelect(); shareMany(list); }
  if (k === 'delete') {
    const yes = await dialog({ title: `${list.length}件をゴミ箱に入れますか？`, ok: 'ゴミ箱へ移動', danger: true });
    if (!yes) return;
    let ng = 0;
    const gone = [];
    for (const it of list) { try { await api('/api/items/' + it.id, { method: 'DELETE' }); gone.push(it.id); } catch { ng++; } }
    if (gone.length) pushUndo('削除', async () => { for (const id of gone) await api('/api/trash/' + id + '/restore', { method: 'POST' }); });
    endSelect(); load(true);
    toast(ng ? `${list.length - ng}件をゴミ箱に入れました（${ng}件はできませんでした）` : `${list.length}件をゴミ箱に入れました`, 4000, () => { location.hash = '#/trash'; });
  }
});
// まとめて移動
async function moveItems(list, target) {
  let ng = 0, msg = '';
  const done = [];
  for (const it of list) {
    if ((pidOf(it) || null) === (target || null) || it.id === target) continue;
    try { await api('/api/items/' + it.id, { method: 'PATCH', json: { parent_id: target } }); done.push([it.id, pidOf(it) || null]); } catch (e) { ng++; msg = e.message; }
  }
  if (done.length) pushUndo('移動', async () => { for (const [id, p] of done) await api('/api/items/' + id, { method: 'PATCH', json: { parent_id: p } }); });
  toast(ng ? `${list.length - ng}件を移動しました（${ng}件は${msg}）` : list.length > 1 ? `${list.length}件を移動しました` : '移動しました', 3500);
  load(true);
}
// 複製
async function duplicateItems(list) {
  let ok = 0;
  const made = [];
  for (const it of list) { if (it.type === 'folder') continue; try { const r = await api('/api/items/' + it.id + '/duplicate', { method: 'POST' }); if (r.item?.id) made.push(r.item.id); ok++; } catch (e) { toast(e.message); } }
  if (made.length) pushUndo('複製', async () => { for (const id of made) await api('/api/items/' + id, { method: 'DELETE' }); });
  if (ok) { toast(ok > 1 ? `${ok}件を複製しました` : '複製しました'); load(true); }
}
// まとめて共有：画像・音源はファイルそのもの、動画は動画のリンク、それ以外はアプリのリンク
async function shareMany(items) {
  const sheet = openSheet(`<h2>共有</h2><div class="share-prog"><i></i></div><button class="btn primary wide" id="shGo" disabled>共有</button>`);
  const files = [], links = [];
  let done = 0;
  for (const it of items) {
    if (it.type === 'image' || it.host === 'audiocom') {
      try {
        const r = await fetch('/api/download/' + it.id, { headers: authHeaders() });
        if (!r.ok) throw new Error();
        const blob = await r.blob(), cd = r.headers.get('content-disposition') || '';
        files.push(new File([blob], decodeURIComponent((cd.match(/filename\*=UTF-8''([^;]+)/) || [])[1] || '') || it.name, { type: blob.type || 'application/octet-stream' }));
      } catch { links.push(`「${it.name}」 ${location.origin}/s/${it.id}`); }
    } else if (it.type === 'video') links.push(`「${it.name}」 https://youtu.be/${it.youtube_id}`);
    else links.push(`「${it.name}」 ${location.origin}/s/${it.id}`);
    done++;
    if (!sheet.isConnected) return;
    $('.share-prog i', sheet).style.width = `${Math.round((done / items.length) * 100)}%`;
  }
  if (!sheet.isConnected) return;
  const data = { title: 'X-FILE', ...(files.length ? { files } : {}), ...(links.length ? { text: links.join('\n') } : {}) };
  const can = !!navigator.share && (!files.length || (navigator.canShare && navigator.canShare({ files })));
  const go = $('#shGo', sheet);
  go.disabled = !can;
  if (!can) go.textContent = 'この端末では共有できません';
  go.addEventListener('click', async () => {
    go.blur();
    try { await navigator.share(data); closeSheet(); }
    catch (e) { if (e?.name !== 'AbortError') toast('共有できませんでした'); }
  });
}

// ---------- ドラッグで移動（PC はそのままドラッグ、スマホは長押ししてから動かす） ----------
const dragState = { suppressClick: false };
(function setupDrag() {
  const list = $('#list');
  let start = null, timer = null, dragging = null, ghost = null, over = null;
  const isTouch = (e) => e.pointerType === 'touch' || e.pointerType === 'pen';
  const targetAt = (x, y) => {
    const el = document.elementFromPoint(x, y); if (!el) return null;
    const card = el.closest('#list .card.folder[data-id]');
    if (card && !dragging.ids.has(card.dataset.id)) return { el: card, id: card.dataset.id };
    const cr = el.closest('#crumbs button[data-id]'); if (cr) return { el: cr, id: cr.dataset.id || null };
    const me = el.closest('#sideMe, [data-bn="me"]'); if (me) return { el: me, id: 'me' };
    const home = el.closest('#sideHome, [data-bn="home"]'); if (home) return { el: home, id: null };
    return null;
  };
  const cancel = () => { clearTimeout(timer); timer = null; start = null; };
  // 掴んだカードそのものが指についてくる（ホーム画面のアプリを動かすときのように）
  let grab = null;
  const beginDrag = (e) => {
    const id = start.id;
    if (!state.sel.has(id)) { if (!isTouch(e)) { state.sel = new Set(); } toggleSel(id, true); }
    const items = selItems();
    dragging = { ids: new Set(items.map((i) => i.id)), items, reordered: false };
    dragging.canOrder = items.length === 1 && items[0].type === 'folder' && !state.query && (state.mode === 'folder' || state.mode === 'home' || !state.mode) && !!list.querySelector(`.card.folder[data-id="${CSS.escape(items[0].id)}"]`);
    const src = list.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
    if (!src) { dragging = null; return; }
    const r = src.getBoundingClientRect();
    grab = { dx: start.x - r.left, dy: start.y - r.top, x0: r.left, y0: r.top };
    ghost = document.createElement('div');
    ghost.className = 'drag-layer list ' + (state.view === 'grid' ? 'grid' : 'rows');
    ghost.style.width = r.width + 'px';
    const cl = src.cloneNode(true); cl.classList.remove('sel-on'); cl.querySelector('.sel-ck')?.remove();
    cl.style.height = r.height + 'px';
    ghost.appendChild(cl);
    if (items.length > 1) ghost.insertAdjacentHTML('beforeend', `<span class="drag-count">${items.length}</span><i class="drag-stack"></i>`);
    document.body.appendChild(ghost);
    list.querySelectorAll('.card[data-id]').forEach((c) => { if (dragging.ids.has(c.dataset.id)) c.classList.add('drag-src'); });
    document.body.classList.add('dragging');
    haptic(true);
    ghost.style.transform = `translate(${r.left}px, ${r.top}px)`;
    requestAnimationFrame(() => { if (ghost) { ghost.classList.add('lifted'); move(e); } });
  };
  // フォルダの並べ替え：カードの端に重ねると、その前後へずれて場所が空く（真ん中に重ねると中へ入れる）
  const placeSrc = (ref, after) => {
    const src = list.querySelector(`.card.folder[data-id="${CSS.escape([...dragging.ids][0])}"]`);
    if (!src || src === ref) return;
    if ((after ? ref.nextElementSibling : ref.previousElementSibling) === src) return;
    const cards = [...list.querySelectorAll('.card.folder[data-id]')];
    const before = new Map(cards.map((c) => [c, c.getBoundingClientRect()]));
    after ? ref.after(src) : ref.before(src);
    for (const c of cards) {
      const a = before.get(c), b = c.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (!dx && !dy) continue;
      c.animate([{ transform: `translate(${dx}px, ${dy}px)${c === src ? ' scale(.96)' : ''}` }, { transform: c === src ? 'scale(.96)' : 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.3,1)' });
    }
    dragging.reordered = true;
    haptic();
  };
  const move = (e) => {
    ghost.style.transform = `translate(${e.clientX - grab.dx}px, ${e.clientY - grab.dy}px)`;
    let t = targetAt(e.clientX, e.clientY);
    // ピン留めしたものとしていないものは、それぞれの中だけで並べ替える
    const pinOf = (id) => !!state.items.find((x) => x.id === id)?.pinned_at;
    if (t && dragging.canOrder && t.el.matches('#list .card.folder')) {
      const r = t.el.getBoundingClientRect();
      const f = state.view === 'grid' ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
      if (f < 0.3 || f > 0.7) { if (pinOf(t.el.dataset.id) === pinOf(dragging.items[0].id)) placeSrc(t.el, f > 0.5); t = null; }
    }
    if (over && over.el !== t?.el) over.el.classList.remove('drop-over');
    if (t && over?.el !== t.el) haptic();
    over = t; if (over) over.el.classList.add('drop-over');
  };
  const finish = async () => {
    const t = over, d = dragging, g = ghost, gb = grab;
    const srcEl = d?.reordered && !t ? list.querySelector(`.card.folder[data-id="${CSS.escape([...d.ids][0])}"]`) : null;
    if (srcEl) { const r = srcEl.getBoundingClientRect(); gb.x0 = r.left; gb.y0 = r.top; }
    over?.el.classList.remove('drop-over');
    ghost = null; dragging = null; over = null; grab = null;
    document.body.classList.remove('dragging');
    dragState.suppressClick = true; setTimeout(() => { dragState.suppressClick = false; }, 400);
    const clearSrc = () => list.querySelectorAll('.drag-src').forEach((c) => c.classList.remove('drag-src'));
    if (g) {
      g.classList.add('settle');
      if (t) {
        const tr = t.el.getBoundingClientRect(), w = g.offsetWidth;
        g.style.transform = `translate(${tr.left + tr.width / 2 - w / 2}px, ${tr.top + tr.height / 2 - g.offsetHeight / 2}px) scale(.2)`;
        g.style.opacity = '0';
      } else {
        g.classList.remove('lifted');
        g.style.transform = `translate(${gb.x0}px, ${gb.y0}px)`;
      }
      setTimeout(() => { g.remove(); if (!t) clearSrc(); }, 260);
    }
    if (t && d) { haptic(true); endSelect(); await moveItems(d.items, t.id); clearSrc(); return; }
    if (srcEl) {
      endSelect();
      const prevIds = state.items.filter((x) => x.type === 'folder').sort(byPos).map((x) => x.id), pp = state.parent || null;
      const ids = [...list.querySelectorAll('.card.folder[data-id]')].map((c) => c.dataset.id);
      pushUndo('並べ替え', () => api('/api/folders/order', { method: 'POST', json: { parent_id: pp, ids: prevIds } }));
      ids.forEach((id, i) => { const it = state.items.find((x) => x.id === id); if (it) it.pos = i; });
      try { await api('/api/folders/order', { method: 'POST', json: { parent_id: state.parent || null, ids } }); }
      catch (ex) { toast(ex.offline ? 'オフラインのため、並び順を保存できませんでした' : ex.message); }
    }
  };
  list.addEventListener('dragstart', (e) => { if (e.target.closest('#list .card')) e.preventDefault(); });
  list.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || state.mode === 'trash' || state.mode === 'albums') return;
    const card = e.target.closest('.card[data-id]');
    if (!card || card.classList.contains('locked') || e.target.closest('[data-more], .sel-ck, [data-pick]')) return;
    start = { x: e.clientX, y: e.clientY, id: card.dataset.id, armed: !isTouch(e), pid: e.pointerId };
    if (isTouch(e)) {
      // 長押しで選択。そのまま指を動かすとドラッグ
      timer = setTimeout(() => {
        if (!start) return;
        start.armed = true;
        dragState.suppressClick = true; setTimeout(() => { dragState.suppressClick = false; }, 600);
        if (!state.sel.has(start.id)) toggleSel(start.id, true);
        haptic(true);
      }, 420);
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (dragging) { move(e); return; }
    if (!start || e.pointerId !== start.pid) return;
    const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (!start.armed) { if (dist > 10) cancel(); return; }   // 長押しの前に動いたらスクロール
    if (dist > 8) beginDrag(e);
  });
  window.addEventListener('pointerup', () => { if (dragging) finish(); cancel(); });
  window.addEventListener('pointercancel', () => { if (dragging) finish(); cancel(); });
  // 長押しのあとは、指を動かしても画面がスクロールしないように
  list.addEventListener('touchmove', (e) => { if (start?.armed || dragging) e.preventDefault(); }, { passive: false });
})();


// ---------- 共有：スマホの共有画面（LINE・メッセージ・メールなど、入っているアプリがずらっと出る） ----------
// 受け取った人がリンクを押すと、アプリのその場所が開く
function shareItem(id, name) {
  closeSheet(); closePopover();
  const url = `${location.origin}/s/${id}`, text = `「${name}」`;
  if (navigator.share) {
    navigator.share({ title: name, text, url }).catch((e) => { if (e?.name !== 'AbortError') shareSheet(url, text); });
    return;
  }
  shareSheet(url, text);
}
// 「︙」→「共有」：送り方を選んでから、送り先を選ぶ
function shareMenu(it, extUrl) {
  const data = it.type === 'image' || it.host === 'audiocom';
  openSheet(`<h2>共有</h2>
    ${data || it.type === 'video' ? `<button class="menu-item" data-s="${data ? 'data' : 'yt'}"><span class="ic">${ICON.share}</span><span>素材を共有</span></button>` : ''}
    <button class="menu-item" data-s="app"><span class="ic">${ICON.share}</span><span>ドライブを共有</span></button>
    <button class="menu-item" data-s="copy"><span class="ic">${ICON.link}</span><span>リンクをコピー</span></button>`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    b.blur();
    const k = b.dataset.s;
    if (k === 'data') shareData(it);
    if (k === 'yt') shareLink(`https://youtu.be/${it.youtube_id}`, it.name);
    if (k === 'app') shareItem(it.id, it.name);
    if (k === 'copy') {
      const u = it.type !== 'folder' && extUrl ? extUrl : `${location.origin}/s/${it.id}`;
      try { await navigator.clipboard.writeText(u); toast('リンクをコピーしました'); closeSheet(); } catch { toast('コピーできませんでした'); }
    }
  }));
}
// 好きなリンクを共有（YouTube の動画など）
function shareLink(url, name) {
  closeSheet(); closePopover();
  const text = `「${name}」`;
  if (navigator.share) { navigator.share({ title: name, text, url }).catch((e) => { if (e?.name !== 'AbortError') shareSheet(url, text); }); return; }
  shareSheet(url, text);
}
// 画像・音源は、ファイルそのものを送る（LINE などにそのまま写真・音声として届く）
// ファイルを取ってくる間に「押した」扱いが切れるので、準備ができたらもう一度押してもらう
async function shareData(it) {
  closePopover();
  const sheet = openSheet(`<h2>共有</h2><p class="note share-st">${it.type === 'image' ? '画像' : '音源'}を準備しています…</p><button class="btn primary wide busy" id="shGo">共有</button>`);
  let file;
  const sac = new AbortController();
  $('#shGo', sheet).addEventListener('click', () => { if (!file) { sac.abort(); closeSheet(); toast('キャンセルしました'); } }, { once: true });
  try {
    const r = await fetch('/api/download/' + it.id, { headers: authHeaders(), signal: sac.signal });
    if (!r.ok) { let m = ''; try { m = (await r.json()).error; } catch {} throw new Error(m || '準備できませんでした（' + r.status + '）'); }
    const blob = await r.blob();
    const cd = r.headers.get('content-disposition') || '';
    const fname = decodeURIComponent((cd.match(/filename\*=UTF-8''([^;]+)/) || [])[1] || '') || it.name;
    file = new File([blob], fname, { type: blob.type || (it.type === 'image' ? 'image/jpeg' : 'audio/mpeg') });
  } catch (e) { if (sac.signal.aborted) return; if (sheet.isConnected) $('.share-st', sheet).textContent = e.message || '準備できませんでした'; return; }
  if (!sheet.isConnected) return;
  const can = navigator.canShare && navigator.canShare({ files: [file] });
  $('.share-st', sheet).textContent = can ? `準備ができました（${fmtSize(file.size)}）。下のボタンで送り先を選んでください。` : 'この端末はファイルの共有に対応していないので、保存してから送ってください。';
  const go = $('#shGo', sheet);
  go.classList.remove('busy'); go.textContent = can ? '共有' : '保存';
  go.addEventListener('click', async () => {
    go.blur();
    if (can) {
      try { await navigator.share({ files: [file], title: it.name }); closeSheet(); }
      catch (e) { if (e?.name !== 'AbortError') toast('共有できませんでした'); }
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000); closeSheet();
    }
  });
}
// 共有画面がない端末（PC のブラウザなど）用
function shareSheet(url, text) {
  const t = encodeURIComponent(text), u = encodeURIComponent(url), both = encodeURIComponent(text + '\n' + url);
  const L = [
    ['LINE', 'https://line.me/R/share?text=' + both],
    ['X', 'https://x.com/intent/post?text=' + t + '&url=' + u],
    ['Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + u],
    ['メール', 'mailto:?subject=' + t + '&body=' + both],
  ];
  openSheet(`<h2>共有</h2>
    <div class="share-url"><input type="text" readonly value="${esc(url)}"><button class="chip" id="shCopy">コピー</button></div>
    <div class="share-apps">${L.map(([n, h]) => `<a class="share-app" href="${esc(h)}" target="_blank" rel="noopener"><span class="ic">${n === 'メール' ? ICON.comment : ICON.share}</span>${n}</a>`).join('')}</div>`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    if (e.target.closest('#shCopy')) { e.target.blur(); try { await navigator.clipboard.writeText(url); toast('リンクをコピーしました'); } catch { toast('コピーできませんでした'); } }
    if (e.target.closest('.share-app')) closeSheet();
  }));
}

// ---------- ダウンロード ----------
// この Mac の「MAX Downloader」に、YouTube の動画を一番良い画質のまま保存させる（確認なし・すぐ始まる）
async function localOriginal(it) {
  if (it.type !== 'video' || !it.youtube_id || !isPC()) return false;
  // 動画か音声かを選ぶ（押すと、すぐ MAX Downloader の保存先の選択が出る）
  openSheet(`<h2>${esc(it.name)}</h2>
    <button class="menu-item" data-k="video"><span class="ic">${ICON.video}</span><span>動画</span></button>
    <button class="menu-item" data-k="audio"><span class="ic"><svg viewBox="0 0 24 24"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg></span><span>音声</span></button>`,
  (sheet) => sheet.addEventListener('click', (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return;
    closeSheetReal();
    const a = document.createElement('a'); a.href = `maxdownloader://save?kind=${k}&v=${encodeURIComponent(it.youtube_id)}&name=${encodeURIComponent(it.name || '')}`; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    toastMid('MAX Downloader に送りました', 1800);
  }));
  return true;
}
async function downloadItem(it) {
  if (await localOriginal(it)) return;
  // 元のファイルが残っているもの（動画・音源）は、それをそのまま落とす
  if (it.orig_id && isPC()) { window.open('https://drive.google.com/uc?export=download&id=' + encodeURIComponent(it.orig_id), '_blank', 'noopener'); return; }
  if (it.host === 'audiocom') {
    try {
      toast('ダウンロードの準備中…', 1500);
      const r = await fetch('/api/download/' + it.id, { headers: authHeaders() });
      if (!r.ok) { let m = ''; try { m = (await r.json()).error; } catch {} throw new Error(m || 'ダウンロードできませんでした（' + r.status + '）'); }
      const blob = await r.blob(), cd = r.headers.get('content-disposition') || '';
      const fn = decodeURIComponent((cd.match(/filename\*=UTF-8''([^;]+)/) || [])[1] || '') || it.name;
      if (!isPC()) { const f = new File([blob], fn, { type: blob.type }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); toastMid('保存しました'); return; } catch (e) { if (e.name === 'AbortError') return; } } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fn; toastMid('ダウンロードしました');
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch (e) { toast(e.offline ? 'オフラインのためダウンロードできません' : e.message); }
    return;
  }
  if (isLink(it) && it.pdf_at) {
    try {
      const r = await fetch('/api/pdf/' + it.id + '?dl=1', { headers: authHeaders() });
      if (!r.ok) throw new Error('ダウンロードできませんでした（' + r.status + '）');
      const blob = await r.blob(); const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = it.name + '.pdf'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch (e) { toast(e.message); }
    return;
  }
  if (it.type === 'file') { window.open(it.image_url, '_blank', 'noopener'); return; }
  if (it.type === 'video' && !it.orig_id) {
    // YouTube の動画は、YouTube の決まりでアプリからは保存できない（チャンネルの持ち主は YouTube Studio から保存できる）
    const yes = await dialog({ title: '動画のダウンロード', message: !isPC() ? 'この動画は元のファイルがないため、スマホには保存できません。Mac の MAX Downloader から保存できます。' : '動画は決まりでアプリから直接保存できません。管理者は「Studio で表示」から保存できます。', ok: state.role === 'admin' && isPC() ? 'Studio で表示' : 'OK', cancel: state.role === 'admin' && isPC() ? 'キャンセル' : '' });
    if (yes && state.role === 'admin' && isPC()) window.open(`https://studio.youtube.com/video/${encodeURIComponent(it.youtube_id)}/edit`, '_blank', 'noopener');
    return;
  }
  try {
    const cached = dlCache.get(it.id);
    if (!cached) toast('ダウンロードの準備中…', 1500);
    const file = await (cached || dlFile(it));
    // スマホ：共有メニューの「画像を保存」で、写真アプリに入る（開いた時点で用意しておくので、押してすぐ出る）
    if (!isPC() && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); toastMid('保存しました'); return; }
      catch (e) {
        if (e.name === 'AbortError') return;
        // 用意に時間がかかって押した操作が切れた機種だけ、ここで1回押し直してもらう
        if (e.name === 'NotAllowedError') { const ok = await dialog({ title: '保存', message: '次の画面で「画像を保存」を押すと写真アプリに入ります。', ok: '保存' }); if (!ok) return; try { await navigator.share({ files: [file] }); toastMid('保存しました'); return; } catch (e2) { if (e2.name === 'AbortError') return; } }
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    toastMid('ダウンロードしました');
  } catch (e) { toast(e.message); logError('download', e.message); }
}
// ダウンロードするものを、あらかじめ用意しておく（スマホの共有メニューを、押してすぐ出すため）
const dlCache = new Map();
function dlFile(it) {
  const p = (async () => {
    const r = await fetch('/api/download/' + it.id, { headers: authHeaders() });
    if (!r.ok) throw new Error('ダウンロードできませんでした（' + r.status + '）');
    const blob = await r.blob();
    const cd = r.headers.get('content-disposition') || '';
    const given = decodeURIComponent((cd.match(/filename\*=UTF-8''([^;]+)/) || [])[1] || '');
    const ext = { 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp' }[blob.type] || '.jpg';
    const fname = given || (/\.[a-z0-9]{2,5}$/i.test(it.name) ? it.name : it.name + ext);
    return new File([blob], fname, { type: blob.type });
  })();
  return p;
}
function prepareDownload(it) {
  if (isPC() || !it || it.type !== 'image' || it.orig_id || dlCache.has(it.id)) return;
  const p = dlFile(it); dlCache.set(it.id, p);
  p.catch(() => dlCache.delete(it.id));
  if (dlCache.size > 6) dlCache.delete(dlCache.keys().next().value);
}

// ---------- アイテムのメニュー ----------
function itemMenu(it, fromViewer = false, anchor = null) {
  if (!it) return;
  const extUrl = it.type === 'video' ? `https://youtu.be/${it.youtube_id}` : it.type === 'file' ? it.page_url : it.image_url;
  const show = anchor ? (h, m) => openPopover(anchor, h, m) : openSheet;
  const closeSheet = anchor ? closePopover : closeSheetReal;
  show(`
    <h2 class="pop-title">${esc(it.name)}</h2>
    <button class="menu-item" data-a="rename"><span class="ic">${ICON.edit}</span><span>名前を変更</span></button>
    ${it.type !== 'folder' && !isLink(it) && it.host !== 'cosense' ? `<button class="menu-item" data-a="download"><span class="ic">${ICON.download}</span><span>ダウンロード</span></button>` : ''}
    ${it.host === 'audiocom' ? `<button class="menu-item" data-a="open"><span class="ic">${ICON.ext}</span><span>元のファイル</span></button>` : ''}
    ${it.type === 'file' && it.host !== 'audiocom' ? `<button class="menu-item" data-a="open"><span class="ic">${isLink(it) ? ICON.ext : ICON.drive}</span><span>${isLink(it) ? '表示' : it.host === 'cosense' ? 'Cosense で表示' : 'ドライブで表示'}</span></button>` : ''}
    ${it.type === 'folder' ? `<button class="menu-item" data-a="memo"><span class="ic">${ICON.edit}</span><span>付箋</span></button>` : ''}
    <button class="menu-item" data-a="pin"><span class="ic">${ICON.pin}</span><span>${it.pinned_at ? 'ピン留めを解除' : 'ピン留め'}</span></button>
    <button class="menu-item" data-a="share"><span class="ic">${ICON.share}</span><span>共有</span></button>
    <button class="menu-item" data-a="notify"><span class="ic">${ICON.bell || ICON.share}</span><span>通知を送る</span></button>
    ${(it.type === 'image' || it.type === 'video') ? `<button class="menu-item" data-a="toAlbum"><span class="ic">${ICON.album.replace('type-ic album', '')}</span><span>アルバムに追加</span></button>` : ''}
    ${state.mode === 'album' && it.type !== 'folder' ? `<button class="menu-item" data-a="fromAlbum"><span class="ic">${ICON.album.replace('type-ic album', '')}</span><span>このアルバムから削除</span></button>` : ''}
    ${!it.locked && !it.owner && (it.added_by === state.name || state.role === 'admin') ? `<button class="menu-item" data-a="vis"><span class="ic">${ICON.lock}</span><span>${it.proj ? 'メンバー' : '公開範囲'}</span></button>` : ''}
    <button class="menu-item" data-a="move"><span class="ic">${ICON.move}</span><span>移動</span></button>
    ${it.type !== 'folder' ? `<button class="menu-item" data-a="dup"><span class="ic">${ICON.copy}</span><span>複製</span></button>` : ''}
    <button class="menu-item" data-a="details"><span class="ic">${ICON.info}</span><span>詳細</span></button>
    <button class="menu-item danger" data-a="delete"><span class="ic">${ICON.trash}</span><span>削除</span></button>`,
  (sheet) => sheet.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    closeSheet();
    if (a === 'open') window.open(it.page_url, '_blank', 'noopener');
    if (a === 'download') downloadItem(it);
    if (a === 'line') shareItem(it.id, it.name);
    if (a === 'share') shareMenu(it, extUrl);
    if (a === 'notify') sendNotify(it);
    if (a === 'shareData') shareData(it);
    if (a === 'details') detailsSheet(it);
    if (a === 'dup') duplicateItems([it]);
    if (a === 'shareYt') shareLink(`https://youtu.be/${it.youtube_id}`, it.name);
    if (a === 'comments') commentSheet(it);
    if (a === 'memo') { if (fromViewer) closeViewer(); fnOpen = it.id; goFolder(it.id); }
    if (a === 'toAlbum') albumPicker(it);
    if (a === 'bm') toggleBookmark(it);
    if (a === 'vis') visSheet({ title: it.proj ? `「${it.name}」のメンバー` : `「${it.name}」を見られる人`, top: !!it.proj, current: it, onSave: async (v) => {
      try { await api('/api/items/' + it.id, { method: 'PATCH', json: v ? { vis: v.vis, vis_group: v.vis_group || null, vis_names: v.vis_names || null } : { vis: null } }); toast(v ? '鍵をかけました' : '全員が見られるようにしました'); if (fromViewer) closeViewer(); load(true); }
      catch (ex) { toast(ex.message); }
    } });
    if (a === 'fromAlbum') {
      try { await api(`/api/albums/${state.albumId}/items/${it.id}`, { method: 'DELETE' }); toast('アルバムから削除しました', 3000); if (fromViewer) closeViewer(); load(true); }
      catch (ex) { toast(ex.message); }
    }
    if (a === 'copy') {
      try { await navigator.clipboard.writeText(extUrl); toast('リンクをコピーしました'); } catch { await dialog({ title: 'リンク', input: extUrl, ok: '閉じる', cancel: '' }); }
    }
    if (a === 'rename') {
      const v = await dialog({ title: '名前を変更', input: it.name, ok: '保存' });
      if (v && v !== it.name) await renameItem(it, v, fromViewer);
    }
    if (a === 'pin') {
      // 先に画面を変えて、裏で保存する（待たせない）
      const id = it.id, was = !!it.pinned_at, val = was ? null : Date.now();
      const setPin = (v) => { for (const arr of [state.items, state.pinned]) for (const i of arr || []) if (i.id === id) i.pinned_at = v; it.pinned_at = v; if (!v) state.pinned = state.pinned.filter((p) => p.id !== id); render(); };
      setPin(val);
      toast(was ? 'ピン留めを解除しました' : 'ピン留めしました');
      api('/api/items/' + id, { method: 'PATCH', json: { pinned: !was } })
        .then(() => pushUndo(was ? 'ピン留めの解除' : 'ピン留め', () => api('/api/items/' + id, { method: 'PATCH', json: { pinned: was } })))
        .catch((ex) => { setPin(was ? Date.now() : null); toast(ex.offline ? 'オフラインのため、ピン留めは電波があるときにしてください' : ex.message); });
    }
    if (a === 'move') moveSheet(it, fromViewer);
    if (a === 'delete') {
      const msg = (it.type === 'folder' ? '中のものもいっしょにゴミ箱に入ります。' : '') + '30 日間はゴミ箱から元に戻せます。30 日たつと完全に削除されます。';
      const yes = await dialog({ title: `「${it.name}」をゴミ箱に入れますか？`, message: msg, ok: 'ゴミ箱へ移動', danger: true });
      if (yes) {
        try {
          await api('/api/items/' + it.id, { method: 'DELETE' });
          { const id = it.id; pushUndo('削除', () => api('/api/trash/' + id + '/restore', { method: 'POST' })); }
          toast('ゴミ箱に入れました', 4000, () => { location.hash = '#/trash'; });
          if (fromViewer) closeViewer(); load();
        }
        catch (ex) { toast(ex.message); }
      }
    }
  }));
}

const YT_RESULT = {
  updated: '名前を変更しました',
  none: '名前を変更しました',
  not_owner: '名前を変更しました',
  scope: '名前を変更しました',
  error: '名前を変更しました',
};
async function renameItem(it, name, fromViewer) {
  if (!navigator.onLine) {
    // オフライン：あとで送る（動画なら YouTube のタイトルもその時に変わる）
    await enqueue({ kind: 'rename', type: it.type, itemId: it.id, newName: name, name, parent_id: '__none__' });
    it.name = name; render(); if (fromViewer) closeViewer();
    toast(it.type === 'video' ? 'オフラインです。つながったら名前を変えます' : 'オフラインです。つながったら名前を変えます', 3500);
    return;
  }
  try {
    const r = await api('/api/items/' + it.id, { method: 'PATCH', json: { name } });
    { const id = it.id, old = it.name; if (old !== name) pushUndo('名前の変更', () => api('/api/items/' + id, { method: 'PATCH', json: { name: old } })); }
    toast(it.type === 'video' ? (YT_RESULT[r.youtube] || '名前を変更しました') : it.type === 'file' ? (r.drive === 'error' ? '名前を変更しました' : '名前を変更しました') : '名前を変更しました', r.youtube && r.youtube !== 'updated' ? 4500 : 2600);
    if (fromViewer) closeViewer(); load();
  } catch (ex) { toast(ex.message); }
}

async function moveSheet(it, fromViewer) {
  const many = Array.isArray(it) ? it : null;
  if (many && many.length === 1) it = many[0];
  else if (many) it = { id: null, type: many.some((x) => x.type === 'folder') ? 'folder' : 'file', name: `${many.length}件`, parent_id: null };
  let folders;
  try { folders = (await api('/api/folders')).folders; } catch (e) { toast(e.message); return; }
  const children = (pid) => folders.filter((f) => (pid === 'me' ? !f.parent_id && f.me : pid === null ? !f.parent_id && !f.me : f.parent_id === pid));
  const own = (many || [it]).every((x) => x.added_by === state.name);
  // 自分自身とその中には移動できない
  const blocked = new Set();
  const roots = many ? many.filter((x) => x.type === 'folder').map((x) => x.id) : it.type === 'folder' ? [it.id] : [];
  for (const r of roots) { const walk = (id) => { blocked.add(id); children(id).forEach((c) => walk(c.id)); }; walk(r); }
  let target = many ? null : pidOf(it);
  const rows = [], meRows = [];
  const walk = (out) => function w(pid, depth) { children(pid).forEach((f) => { out.push({ ...f, depth }); w(f.id, depth + 1); }); };
  walk(rows)(null, 1); walk(meRows)('me', 1);
  for (const f of folders) if (f.locked || (f.me && !own)) blocked.add(f.id);
  if (!own) blocked.add('me');
  const btn = (id, name, depth) => `<button type="button" data-id="${id || ''}" style="padding-left:${10 + depth * 18}px" ${id && blocked.has(id) ? 'disabled' : ''} class="${(id || null) === target ? 'on' : ''}">${ICON.folder}${esc(name)}${id && folders.find((f) => f.id === id)?.locked ? ' 🔒' : ''}</button>`;
  openSheet(`
    <h2>「${esc(it.name)}」の移動先</h2>
    <div class="folder-pick">${btn(null, 'ハイパードライブ', 0)}${rows.map((r) => btn(r.id, r.name, r.depth)).join('')}${btn('me', 'マイドライブ', 0)}${meRows.map((r) => btn(r.id, r.name, r.depth)).join('')}</div>
    <div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn ghost" data-close>キャンセル</button><button class="btn primary" id="moveOk">ここに移動</button></div>`,
  (sheet) => {
    $('.folder-pick', sheet).addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      target = b.dataset.id || null;
      sheet.querySelectorAll('.folder-pick button').forEach((x) => x.classList.toggle('on', x === b));
    });
    $('#moveOk', sheet).addEventListener('click', async () => {
      if (many && many.length > 1) { closeSheet(); endSelect(); await moveItems(many, target); return; }
      try { await api('/api/items/' + it.id, { method: 'PATCH', json: { parent_id: target } }); { const id = it.id, p0 = pidOf(it) || null; pushUndo('移動', () => api('/api/items/' + id, { method: 'PATCH', json: { parent_id: p0 } })); } closeSheet(); if (state.selecting) endSelect(); toast('移動しました'); if (fromViewer) closeViewer(); load(); }
      catch (ex) { toast(ex.message); }
    });
  });
}

// ---------- ビューア ----------
let viewerList = [], viewerIdx = 0;
// 開く・閉じるとき：カードの絵が、そのままにゅっと大きくなって（小さくなって）行き来する
const ZOOM_MS = 300;
const zoomOK = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
const cardThumbEl = (id) => document.querySelector(`#list .card[data-id="${CSS.escape(id)}"] .thumb`);
// 画像が実際に描かれている四角（object-fit: contain の中身）
function drawnRect(img) {
  const r = img.getBoundingClientRect();
  if (!img.naturalWidth) return r;
  const k = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
  return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h };
}
// 動きは transform（位置と拡大）と clip-path（切り抜き）だけで行う。大きさそのものは変えないので、カクつかない
function ghostAt(rect, src) {
  const g = document.createElement('div');
  g.className = 'zoom-ghost' + (src ? '' : ' plain');
  if (src) g.innerHTML = `<img src="${esc(src)}" alt="" referrerpolicy="no-referrer">`;
  Object.assign(g.style, { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px' });
  document.body.appendChild(g);
  return g;
}
// big（ゴーストの本当の大きさ）を、small（カードの四角）にぴったり重ねて見せるための transform と切り抜き
function fitInto(big, small, radius = 12) {
  const k = Math.max(small.width / big.width, small.height / big.height);
  const cw = small.width / k, ch = small.height / k, ix = (big.width - cw) / 2, iy = (big.height - ch) / 2;
  const tx = small.left + small.width / 2 - (big.left + big.width / 2), ty = small.top + small.height / 2 - (big.top + big.height / 2);
  return { transform: `translate(${tx}px, ${ty}px) scale(${k})`, clipPath: `inset(${iy}px ${ix}px round ${radius / k}px)` };
}
async function zoomFromCard(it) {
  try {
    if (!zoomOK()) return;
    const card = cardThumbEl(it.id); if (!card) return;
    const from = card.getBoundingClientRect(); if (!from.width) return;
    const cimg = card.querySelector('img');
    if (!$('#viewer').classList.contains('zoom-in')) return;
    const src = cimg && cimg.complete && cimg.naturalWidth && getComputedStyle(cimg).visibility !== 'hidden' ? (cimg.currentSrc || cimg.src) : null;
    const v = $('#viewer');
    // 行き先：開いた画面で、実際に絵が出ている場所
    let to = null;
    const t0 = Date.now();
    while (Date.now() - t0 < 600) {
      const im = $('#vStage .cur img') || $('#vStage img');
      if (it.type === 'image' && im && im.naturalWidth) { to = drawnRect(im); break; }
      const pg = $('#vStage .cur .pdf-pre, #vStage .cur canvas.pdf-page[data-n="1"]');
      if (pg) { const r = pg.getBoundingClientRect(); if (r.width > 10) { to = r; break; } }
      if (it.type !== 'image' && !isDrivePdf(it)) { const el = $('#vStage .cur') || $('#vStage'); const r = el?.firstElementChild?.getBoundingClientRect() || el?.getBoundingClientRect(); if (r?.width) { to = r; break; } }
      await new Promise((r) => requestAnimationFrame(r));
    }
    if (!to) { const w = innerWidth * 0.9, h = w * from.height / from.width; to = { left: (innerWidth - w) / 2, top: (innerHeight - h) / 2, width: w, height: h }; }
    const g = ghostAt(to, src);
    Object.assign(g.style, fitInto(to, from));
    g.getBoundingClientRect();
    requestAnimationFrame(() => {
      g.classList.add('go');
      Object.assign(g.style, { transform: 'none', clipPath: 'inset(0px 0px round 2px)' });
      v.classList.add('zoom-go');
    });
    // 着いたら、下に本物を出してから（2コマ待って）重ねていた絵を消す。両方を半透明にしないので暗くならない
    setTimeout(() => { v.classList.remove('zoom-in', 'zoom-go'); requestAnimationFrame(() => requestAnimationFrame(() => g.remove())); }, ZOOM_MS + 20);
  } catch {}
}
function zoomToCard(it) {
  try {
    if (!zoomOK() || !it) return;
    const card = cardThumbEl(it.id); if (!card) return;
    const to = card.getBoundingClientRect();
    if (!to.width || to.bottom < 0 || to.top > innerHeight) return;
    const pg = $('#vStage .cur canvas.pdf-page[data-n="1"], #vStage .cur .pdf-pre');
    const im = pg ? null : $('#vStage .cur img') || $('#vStage img');
    let from, src = null;
    if (pg) { const r = pg.getBoundingClientRect(); if (r.width > 10 && r.bottom > 0 && r.top < innerHeight) from = r; const cimg = card.querySelector('img'); if (cimg?.naturalWidth) src = cimg.currentSrc || cimg.src; }
    else if (im && im.naturalWidth) { from = drawnRect(im); src = im.currentSrc || im.src; }
    else { const el = $('#vStage .cur') || $('#vStage'); from = el?.firstElementChild?.getBoundingClientRect() || el?.getBoundingClientRect(); const cimg = card.querySelector('img'); if (cimg?.naturalWidth) src = cimg.currentSrc || cimg.src; }
    if (!from?.width) return;
    const g = ghostAt(from, src);
    g.classList.add('back');
    if (!im && src) g.querySelector('img').style.objectFit = 'cover';
    Object.assign(g.style, { clipPath: 'inset(0px 0px round 2px)' });
    g.getBoundingClientRect();
    requestAnimationFrame(() => { g.classList.add('go'); Object.assign(g.style, fitInto(from, to)); });
    setTimeout(() => { g.classList.add('out'); }, ZOOM_MS);
    setTimeout(() => g.remove(), ZOOM_MS + 200);
  } catch {}
}
function openViewer(it) {
  const first = $('#viewer').hidden;
  if (first) pushOverlay('viewer');
  // にゅっと開くときは、画面を出す前に「透明から始める」印を付けておく（先に真っ黒が見えないように）
  if (first && zoomOK() && cardThumbEl(it.id)?.getBoundingClientRect().width) $('#viewer').classList.add('nofade', 'zoom-in');
  viewerList = visibleItems().filter((i) => !i.locked && (i.type === 'video' || i.type === 'image' || i.type === 'file'));
  if (!viewerList.some((i) => i.id === it.id)) viewerList = [it];
  viewerIdx = Math.max(0, viewerList.findIndex((i) => i.id === it.id));
  $('#viewer').hidden = false;
  document.body.style.overflow = 'hidden';
  showViewerItem();
  if (first) zoomFromCard(it);
  // 開いている間は、後ろの画面のぼかし（重い）を止めて、動きを軽くする
  if (first) setTimeout(() => { if (!$('#viewer').hidden) document.body.classList.add('v-open'); }, ZOOM_MS + 60);
}
// ---------- 動画プレーヤー（YouTube の再生回数に数えられる正式な埋め込みを使い、操作部分は X-FILE 側で用意） ----------
let ytApi = null, player = null, playerTimer = null;
function loadYtApi() {
  if (ytApi) return ytApi;
  ytApi = new Promise((res) => {
    window.onYouTubeIframeAPIReady = () => res(window.YT);
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
  });
  return ytApi;
}
const fmtTime = (s) => { s = Math.max(0, Math.floor(s || 0)); const m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}`; };
const PI = {
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z" fill="currentColor" stroke="none"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z" fill="currentColor" stroke="none"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
  full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  exitFull: '<svg viewBox="0 0 24 24"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
};
// 字幕：設定で「オン」のときだけ出す（自動の字幕も含めて、オフなら出さない）
function applyCc(p) { try { p.unloadModule?.('captions'); p.unloadModule?.('cc'); } catch {} }   // 字幕はいつも出さない
function destroyPlayer() { clearInterval(playerTimer); playerTimer = null; try { player?.destroy(); } catch {} player = null; }
// サムネイルの左右が真っ黒の帯なら、縦型の動画
const PORT_KEY = 'port.';
function detectPortrait(it, vp) {
  const id = it.youtube_id; if (!id) return;
  const apply = () => { vp.dataset.portrait = '1'; try { applyRot(false); measureViewer(); } catch {} };
  const known = store.get(PORT_KEY + id);
  if (known === 1) { apply(); return; }
  if (known === 0) return;
  const img = new Image();
  img.onload = () => {
    try {
      const w = 96, h = Math.max(1, Math.round(96 * img.naturalHeight / img.naturalWidth));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
      const dark = (x0, x1) => { const d = g.getImageData(x0, 0, x1 - x0, h).data; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 36) return false; return true; };
      const mid = g.getImageData(Math.round(w * .4), 0, Math.round(w * .2), h).data; let lum = 0; for (let i = 0; i < mid.length; i += 4) lum += mid[i] + mid[i + 1] + mid[i + 2];
      const port = dark(0, Math.round(w * .2)) && dark(Math.round(w * .8), w) && lum / (mid.length / 4) > 30;
      store.set(PORT_KEY + id, port ? 1 : 0);
      if (port && vp.isConnected) apply();
    } catch {}
  };
  fetch('/api/ythumb/' + encodeURIComponent(id), { headers: authHeaders() }).then((r) => r.ok ? r.blob() : null).then((b) => { if (b) img.src = URL.createObjectURL(b); }).catch(() => {});
}
async function mountPlayer(stage, it) {
  stage.innerHTML = `
    <div class="vp">
      <div class="vp-frame">
        <div id="vpTarget"></div>
        <img class="vp-poster" src="https://i.ytimg.com/vi/${encodeURIComponent(it.youtube_id || '')}/hqdefault.jpg" alt="" referrerpolicy="no-referrer" onerror="this.style.opacity=0">
        <div class="vp-hit"></div>
        <a class="vp-yt" href="https://www.youtube.com/watch?v=${encodeURIComponent(it.youtube_id || '')}" target="_blank" rel="noopener" aria-label="YouTube で開く"></a>
        <button class="vp-big" id="vpBig" aria-label="再生">${PI.play}</button>
        <div class="vp-ui">
          <div class="vp-prog" id="vpProg"><div class="vp-rail"><div class="vp-buf"></div><div class="vp-played"></div></div><div class="vp-knob"></div></div>
          <div class="vp-row">
            <button class="vp-btn" id="vpPlay" aria-label="再生">${PI.play}</button>
            <button class="vp-btn" id="vpMute" aria-label="音を消す">${PI.vol}</button>
            <span class="vp-time"><span id="vpCur">0:00</span> / <span id="vpDur">0:00</span></span>
            <span class="vp-sp"></span>
            <button class="vp-btn" id="vpFull" aria-label="全画面">${PI.full}</button>
          </div>
        </div>
      </div>
    </div>`;
  const $p = (s) => stage.querySelector(s);
  const vp = $p('.vp');
  if (it.width && it.height && it.height > it.width * 1.05) vp.dataset.portrait = '1';   // 縦型の動画は、縦のまま大きく出す
  else if (!(it.width && it.height)) detectPortrait(it, vp);   // 縦横の大きさが記録されていないものは、サムネイルの黒い帯から見分ける
  vp.classList.add('show-poster');
  // 全画面ボタンは動画の読み込みを待たずに使えるように
  const full = $p('#vpFull');
  if ($('#viewer').classList.contains('fs')) full.innerHTML = PI.exitFull;
  onTap(full, () => { document.activeElement?.blur?.(); toggleFullscreen(); });
  // 操作部分は再生中しばらく触らないと隠れる（YouTube と同じ）
  let hideT = null, playing = false;
  const showUi = () => { vp.classList.remove('idle'); clearTimeout(hideT); if (playing) hideT = setTimeout(() => vp.classList.add('idle'), 3000); };
  vp.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') showUi(); });
  const YT = await loadYtApi();
  if (!stage.isConnected || viewerList[viewerIdx]?.id !== it.id) return;
  destroyPlayer();
  let seeking = false, seekFrac = 0;
  const toggle = () => { const st = player?.getPlayerState?.(); if (st === YT.PlayerState.PLAYING) player.pauseVideo(); else player?.playVideo(); };
  // YouTube の枠は自分で作り、全画面を許さない（横にしたときに YouTube が勝手に自分の全画面に切り替えて、ボタンがずれて出るのを防ぐ）
  {
    const tg = $p('#vpTarget'), fr = document.createElement('iframe');
    const q = new URLSearchParams({ enablejsapi: 1, controls: 0, rel: 0, playsinline: 1, autoplay: 1, iv_load_policy: 3, fs: 0, disablekb: 0, cc_load_policy: 0, hl: 'ja', cc_lang_pref: 'ja', origin: location.origin, widget_referrer: location.origin });
    fr.id = 'vpTarget'; fr.src = `https://www.youtube.com/embed/${encodeURIComponent(it.youtube_id)}?${q}`;
    fr.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
    fr.setAttribute('frameborder', '0'); fr.title = it.name || '';
    tg.replaceWith(fr);
  }
  player = new YT.Player('vpTarget', {
    events: {
      onReady: (e) => { try { e.target.playVideo(); } catch {} applyCc(e.target); setTimeout(() => reportYtMeta(it, e.target), 2500); },
      onStateChange: (e) => {
        playing = e.data === YT.PlayerState.PLAYING;
        if (playing) applyCc(e.target);
        // 始まる前と終わったときは、YouTube の案内（題名・共有・おすすめ）ではなく、こちらのサムネイルを出す
        const st = e.data;
        vp.classList.toggle('show-poster', st === YT.PlayerState.ENDED || st === -1 || st === YT.PlayerState.CUED);
        const ic = playing ? PI.pause : PI.play;
        $p('#vpPlay').innerHTML = ic; $p('#vpBig').innerHTML = ic;
        vp.classList.toggle('paused', !playing);
        showUi();
      },
      onError: () => { $p('.vp-frame').insertAdjacentHTML('beforeend', '<div class="vp-msg">この動画は再生できません</div>'); },
    },
  });
  // 再生バーは毎コマなめらかに進める（位置は transform だけで動かす）
  const pl = $p('.vp-played'), kn = $p('.vp-knob'), rail = $p('.vp-rail');
  const paint = (frac) => { const f = Math.max(0, Math.min(1, frac)); pl.style.transform = `scaleX(${f.toFixed(5)})`; kn.style.setProperty('--kx', (f * rail.clientWidth).toFixed(2) + 'px'); };
  let smp = { c: 0, d: 0, t: performance.now(), on: false };
  playerTimer = setInterval(() => {
    if (!player?.getDuration) return;
    const d = player.getDuration() || 0, c = player.getCurrentTime() || 0;
    smp = { c, d, t: performance.now(), on: player.getPlayerState?.() === 1, r: player.getPlaybackRate?.() || 1 };
    $p('#vpDur').textContent = fmtTime(d);
    $p('.vp-buf').style.transform = `scaleX(${player.getVideoLoadedFraction?.() || 0})`;
    if (!seeking) $p('#vpCur').textContent = fmtTime(c);
  }, 250);
  const me = player;
  (function frame(now) {
    if (player !== me || !pl.isConnected) return;
    if (!seeking && smp.d) paint((smp.c + (smp.on ? Math.min(0.5, (now - smp.t) / 1000) * smp.r : 0)) / smp.d);
    requestAnimationFrame(frame);
  })(performance.now());
  // 画面をタップ：スマホは操作部分の表示切り替え、PC は再生・一時停止
  $p('.vp-hit').addEventListener('click', (e) => {
    if (matchMedia('(pointer: coarse)').matches) { if (vp.classList.contains('idle')) showUi(); else if (playing) { clearTimeout(hideT); vp.classList.add('idle'); } else showUi(); }
    else { toggle(); showUi(); }
  });
  $p('#vpBig').addEventListener('click', (e) => { e.stopPropagation(); e.currentTarget.blur(); toggle(); showUi(); });
  $p('#vpPlay').addEventListener('click', (e) => { e.stopPropagation(); e.currentTarget.blur(); toggle(); showUi(); });
  $p('#vpMute').addEventListener('click', (e) => { e.stopPropagation(); e.currentTarget.blur(); if (player.isMuted()) { player.unMute(); e.currentTarget.innerHTML = PI.vol; } else { player.mute(); e.currentTarget.innerHTML = PI.mute; } showUi(); });
  // 赤いバーと丸いつまみ：つまんで動かす・押した位置へ飛ぶ
  const prog = $p('#vpProg');
  // 横向きに回して見せているときは、バーが縦に並ぶので、指の縦の位置で読む
  const fracAt = (x, y) => { const r = prog.getBoundingClientRect(), a = curRot(); return Math.max(0, Math.min(1, a === 90 ? (y - r.top) / r.height : a === -90 ? (r.bottom - y) / r.height : (x - r.left) / r.width)); };
  prog.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation(); haptic();
    seeking = true; vp.classList.add('seeking'); prog.setPointerCapture(e.pointerId);
    seekFrac = fracAt(e.clientX, e.clientY); paint(seekFrac); $p('#vpCur').textContent = fmtTime(seekFrac * (player.getDuration() || 0)); showUi();
  });
  prog.addEventListener('pointermove', (e) => {
    if (!seeking) return;
    seekFrac = fracAt(e.clientX, e.clientY); paint(seekFrac); $p('#vpCur').textContent = fmtTime(seekFrac * (player.getDuration() || 0)); showUi();
  });
  const endSeek = () => { if (!seeking) return; seeking = false; vp.classList.remove('seeking'); player.seekTo(seekFrac * (player.getDuration() || 0), true); showUi(); };
  prog.addEventListener('pointerup', endSeek); prog.addEventListener('pointercancel', endSeek);
  prog.addEventListener('click', (e) => e.stopPropagation());
}

// 全画面：使える端末（Android・PC・iPad）はブラウザの全画面、iPhone は画面いっぱいに広げる
// 押したらすぐ動くように、指を離した瞬間にも受ける（スマホで「クリック」が届かないことがあっても効くように）
function onTap(el, fn) {
  let t = 0;
  el.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') return; t = Date.now(); e.preventDefault(); e.stopPropagation(); fn(e); });
  el.addEventListener('click', (e) => { e.stopPropagation(); if (Date.now() - t < 600) return; fn(e); });
}
function toggleFullscreen() {
  try { toggleFullscreen0(); } catch (e) { logError('fs-toggle', String(e && e.message || e)); const v = $('#viewer'); v.classList.remove('fs', 'rotv'); try { applyRot(false); } catch {} }
}
function toggleFullscreen0() {
  const v = $('#viewer');
  const realFs = document.fullscreenElement || document.webkitFullscreenElement;
  if (realFs) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
  if (v.classList.contains('fs')) { setViewerFs(false); return; }
  setViewerFs(true);
  const req = v.requestFullscreen || v.webkitRequestFullscreen;
  if (req) { try { const r = req.call(v); if (r?.catch) r.catch(() => {}); } catch {} }
}
['fullscreenchange', 'webkitfullscreenchange'].forEach((ev) => document.addEventListener(ev, () => {
  if (!(document.fullscreenElement || document.webkitFullscreenElement) && $('#viewer').classList.contains('fs') && document.fullscreenEnabled) setViewerFs(false);
}));

const FULL_OK = new Set();   // 読み込み済みの元の画像
// 画像が読めなかったら、X-FILE を通して読み直す（それでもだめなら壊れた画像の絵は出さない）
function imgRescue(im, it) {
  if (!im || im.dataset.rescue) return; im.dataset.rescue = '1';
  im.addEventListener('error', () => {
    if (im.dataset.rescue === '2') { im.replaceWith(Object.assign(document.createElement('div'), { className: 'img-gone', innerHTML: ICON.image || ICON.file })); return; }
    im.dataset.rescue = '2'; logError('viewer-img', JSON.stringify({ id: it.id, src: String(im.src).slice(0, 300) }));
    api('/api/img-url/' + it.id).then((r) => { if (r.src && im.isConnected) { im.style.visibility = ''; im.src = r.src; } }).catch(() => im.dispatchEvent(new Event('error')));
  });
  if (im.complete && im.src && !im.naturalWidth) im.dispatchEvent(new Event('error'));
}
function showViewerItem() {
  stopMedia();
  { const cur = viewerList[viewerIdx]; if (cur) markViewed(cur.id); }
  const it = viewerList[viewerIdx]; if (!it) return closeViewer();
  markSeen(it); prepareDownload(it);
  pingPlace(); paintHere();
  $('#vDl').hidden = isLink(it) && !it.pdf_at;
  paintStrip();
  requestAnimationFrame(measureViewer);
  paintVBm();
  zm.z = 1; zm.x = 0; zm.y = 0; $('#viewer').classList.remove('zoomed');
  $('#viewer').dataset.type = it.type;
  // 隣の画像を先に読み込んでおく（スライドがなめらかになる）
  for (const n of [viewerList[viewerIdx + 1], viewerList[viewerIdx - 1]]) if (n?.type === 'image' && !FULL_OK.has(n.image_url)) { const pre = new Image(); pre.referrerPolicy = 'no-referrer'; pre.onload = () => FULL_OK.add(n.image_url); pre.src = n.image_url; }
  const cached = socialCache.get(it.id);
  $('#vReacts').innerHTML = reactBarHtml(it.id, cached || { reactions: Object.entries(parseReacts(it.reacts)).flatMap(([e, n]) => Array.from({ length: n }, () => ({ emoji: e, who_name: '' }))), comments: [] });
  $('#vCmt').innerHTML = `${ICON.comment}<span>${(cached ? cached.comments.length : it.n_comments) || 'コメント'}</span>`;
  paintViewerWho(cached);
  loadSocial(it.id).then(() => paintSocial(it.id)).catch(() => {});
  PIN.hook = null; PIN.moving = null; $('#pinSheet')?.remove(); if (pinKind(it)) loadPins(it); else { PIN.id = null; PIN.list = []; setPinMode(false); paintPinBtn(); }
  $('#vTitle').textContent = it.name;
  $('#vMeta').innerHTML = `${it.added_by ? avatarHtml(it.added_by, 'xs') + esc(it.added_by) + ' · ' : ''}${fmtDate(it.created_at)}`;
  const stage = $('#vStage');
  destroyPlayer();
  stage.innerHTML = '<div class="slide cur"></div>';
  const cur = stage.firstElementChild;
  cur.dataset.t = it.type;   // 画面の高さの取り方は、その素材の種類で決める（となりの素材の種類に引っぱられないように）
  $('#vOpen').onclick = null;
  if (it.type === 'video') {
    mountPlayer(cur, it);
    // わざと YouTube で見たいときは、下のボタンから
    $('#vOpen').hidden = false;
    $('#vOpen').innerHTML = `${ICON.ext} YouTube で表示`;
    $('#vOpen').href = 'https://youtu.be/' + encodeURIComponent(it.youtube_id || '');
  } else if (it.host === 'cosense') {
    // Cosense ドキュメント：ほかの素材と同じ画面で読む（拡大もできる）。書くときは「編集」
    cur.innerHTML = `<div class="docview"><div class="dv-scroll"><div class="dv-inner"><div class="doc-page"><h1 class="doc-h">${esc(it.host_id || it.name)}</h1><div class="doc-ed dv-body"><div class="ln sk"></div><div class="ln sk"></div><div class="ln sk"></div></div></div></div></div></div>`;
    renderDocView(cur.querySelector('.docview'), it);
    $('#vOpen').hidden = false;
    $('#vOpen').innerHTML = `${ICON.edit} 編集`;
    $('#vOpen').href = '#';
    $('#vOpen').onclick = (e) => { e.preventDefault(); e.currentTarget.blur(); openDoc(it); };
  } else if (isLink(it) && it.pdf_at) {
    // Mac から届いた最新の PDF を、全ページそのままアプリの中で読む
    cur.innerHTML = `<div class="pdfview"><div class="pdf-bar"><span class="small pdf-when">${String(it.mime || '').startsWith('icloud/') ? '最新版' : '旧版'}：${fmtWhen(it.pdf_at)}</span><span class="pdf-zoom">${String(it.mime || '').startsWith('icloud/') ? '<button type="button" class="pdf-upd" data-upd>更新</button>' : ''}<span class="seg pdf-seg"><button type="button" data-sp="0">1ページ</button><button type="button" data-sp="1">見開き</button></span></span></div><div class="pdf-pages"><div class="pdf-loading">${LOAD_SCOPE}</div></div></div>`;
    renderPdf(cur.querySelector('.pdfview'), it);
    $('#vOpen').hidden = false;
    $('#vOpen').innerHTML = `${ICON.ext} Pages で表示`;
    $('#vOpen').href = it.page_url;
  } else if (it.host === 'audiocom') {
    // 音源：アプリの中で再生（変換が終わるまでは URL が空なので、聞き直す）
    // レコードが回る見た目（再生中だけ回る。止めるとその位置で止まる）
    cur.innerHTML = `<div class="audioview"><div class="rec-wrap">${recHtml(it)}<div class="rec-arm"></div></div>
      <h2>${esc(it.name)}</h2>${AP_HTML}<p class="small muted av-st"></p></div>`;
    const au = cur.querySelector('audio'), st = cur.querySelector('.av-st');
    mountRecord(cur);
    api('/api/audio-src/' + it.id + (it.image_url ? '' : '?fresh=1')).then((r) => {
      if (r.src) { au.src = r.src; st.textContent = ''; } else st.textContent = 'まだ変換中です。少したってから開き直してください';
    }).catch((e) => { st.textContent = e.offline ? 'オフラインのため再生できません' : e.message; });
    au.addEventListener('error', () => { api('/api/audio-src/' + it.id + '?fresh=1').then((r) => { if (r.src && r.src !== au.src) au.src = r.src; }).catch(() => {}); }, { once: true });
    $('#vOpen').hidden = false;
    $('#vOpen').innerHTML = `${ICON.ext} 元のページを表示`;
    $('#vOpen').href = it.page_url;
  } else if (linkImgSrc(it)) {
    cur.innerHTML = `<img src="${esc(linkImgSrc(it))}" alt="" draggable="false" referrerpolicy="no-referrer">`;
    imgRescue(cur.querySelector('img'), it);
    $('#vOpen').hidden = false;
    $('#vOpen').innerHTML = `${ICON.ext} 表示`;
    $('#vOpen').href = it.page_url;
  } else if (icPrev(it)) {
    // Numbers・Pages・Keynote：今あるのは1ページ目の絵だけ。拡大して読める。全ページは Mac に書き出してもらう（届いたら PDF の表示に切り替わる）
    const app = LINK_KIND[String(it.mime).split(';')[0]]?.[1] || 'iCloud', big = (w) => it.thumb_url.replace(/maxWidth=\d+/, 'maxWidth=' + w);
    cur.innerHTML = `<img class="ic-prev" src="${esc(it.thumb_url)}" alt="" draggable="false" referrerpolicy="no-referrer"><button type="button" class="pdf-upd ic-get">全ページ取得</button>`;
    const im = cur.querySelector('img'), get = cur.querySelector('.ic-get'), load = (ws) => { if (!ws.length) return; const x = new Image(); x.referrerPolicy = 'no-referrer'; x.onload = () => { if (im.isConnected && x.naturalWidth >= im.naturalWidth) { im.src = x.src; zoomApply(); } }; x.onerror = () => load(ws.slice(1)); x.src = big(ws[0]); };
    load([4000, 2400, 1600]);
    let until = (it.pdf_req_at || 0) > Date.now() - 120000 ? it.pdf_req_at + 120000 : 0;
    const paintGet = () => { const w = Date.now() < until; get.textContent = w ? '取得中' : '全ページ取得'; get.classList.toggle('busy', w); };
    const wait = async () => {
      if (!get.isConnected) return;
      if (Date.now() > until) { until = 0; paintGet(); toast('Mac から届きませんでした。書類を持っている人の Mac が起きているか確かめてください', 5000); return; }
      try { const r = await api('/api/items/' + it.id, { quiet: true }); if (r.item?.pdf_at) { Object.assign(it, { pdf_at: r.item.pdf_at, size: r.item.size, pdf_req_at: r.item.pdf_req_at }); if (get.isConnected) { toastMid('取得済み', 1000); showViewerItem(); } return; } } catch {}
      setTimeout(wait, 3000);
    };
    get.addEventListener('click', async (e) => {
      e.stopPropagation(); get.blur(); if (Date.now() < until) return;
      try { await api('/api/items/' + it.id + '/pdf-request', { method: 'POST' }); until = Date.now() + 120000; it.pdf_req_at = Date.now(); paintGet(); setTimeout(wait, 3000); } catch (er) { toast(er.offline ? 'オフラインのため、電波があるときに押してください' : er.message, 4000); }
    });
    paintGet(); if (until) setTimeout(wait, 3000);
    $('#vOpen').hidden = false;
    $('#vOpen').innerHTML = `${ICON.ext} ${app} で表示`;
    $('#vOpen').href = it.page_url;
  } else if (isLink(it)) {
    // リンク：埋め込めるページはアプリの中に表示、埋め込めないもの（iCloud など）は開くボタン
    let host = ''; try { host = new URL(it.page_url).hostname; } catch {}
    cur.innerHTML = linkEmbeds(it)
      ? `<div class="fileview"><div class="load-center fv-load">${LOAD_SCOPE}</div><iframe onload="this.classList.add('ok')" src="${esc(it.page_url)}" allow="fullscreen" referrerpolicy="no-referrer" title="${esc(it.name)}"></iframe></div>`
      : `<div class="linkview ft-${fileKind(it)}${it.thumb_url ? ' has-page' : ''}">${it.thumb_url
          ? `<img class="lv-page" src="${esc(it.thumb_url.replace(/maxWidth=\d+/, 'maxWidth=1600'))}" alt="1ページ目" referrerpolicy="no-referrer" onerror="this.remove()">`
          : `<div class="lv-ic">${ICON.file.replace('type-ic file', '')}<span class="file-ext">${esc(fileExt(it))}</span></div>`}
          <h2>${esc(it.name)}</h2><p class="muted">${esc(host)}${it.thumb_url && /^icloud/.test(it.mime || '') ? '　・　1ページ目のプレビュー' : ''}</p>
          <a class="btn primary" href="${esc(it.page_url)}" target="_blank" rel="noopener">${ICON.ext} 開いて読む</a>
          <p class="small muted lv-note">${/^icloud/.test(it.mime || '') ? 'Apple の決まりで、iCloud の書類はアプリの中に表示できません。押すと Pages の表示画面が開きます。' : 'このページはアプリの中に表示できないので、押して開いてください。'}</p></div>`;
    $('#vOpen').hidden = false;
    $('#vOpen').innerHTML = `${ICON.ext} 表示`;
    $('#vOpen').href = it.page_url;
  } else if (isDrivePdf(it)) {
    // ドライブの PDF も、ページが画面にちょうど収まるアプリの PDF 表示で見る（見開き・拡大もできる）
    cur.innerHTML = `<div class="pdfview"><div class="pdf-bar">${PDF_SEG}</div><div class="pdf-pages"></div></div>`;
    const box = cur.querySelector('.pdfview');
    pdfPre(box.querySelector('.pdf-pages'), it);   // 1ページ目の絵を、本物のページが出るのと同じ場所・大きさにすぐ出す
    drivePdf(it).then((doc) => box.isConnected && renderPdf(box, { ...it, pdfDoc: doc }))
      .catch((e) => { const l = box.querySelector('.pdf-loading'); if (l) l.textContent = e.offline ? 'オフラインのため表示できません' : (e.message || String(e)); });
    // 隣の PDF も先に準備しておく（スライドしたらすぐ出るように）
    setTimeout(() => { if (viewerList[viewerIdx]?.id !== it.id) return; for (const d of [1, -1]) { const n = viewerList[viewerIdx + d]; if (isDrivePdf(n)) { new Image().src = dthumb(n, 2000); drivePdf(n).catch(() => {}); } } }, 700);
    $('#vOpen').hidden = false;
    $('#vOpen').innerHTML = `${ICON.ext} ドライブで表示`;
    $('#vOpen').href = it.page_url;
  } else if (isAudio(it) && it.host === 'gdrive') {
    // ドライブの音源：レコードで再生（ファイルはそのまま流す）
    cur.innerHTML = `<div class="audioview"><div class="rec-wrap">${recHtml(it)}<div class="rec-arm"></div></div>
      <h2>${esc(it.name)}</h2>${AP_HTML}<p class="small muted av-st"></p></div>`;
    mountRecord(cur);
    const au = cur.querySelector('audio'), st = cur.querySelector('.av-st');
    api('/api/stream-url/' + it.id).then((r) => { if (!au.isConnected) return; au.src = r.src; if (au.dataset.want) { delete au.dataset.want; au.play().catch(() => au.dispatchEvent(new Event('pause'))); } }).catch((e) => { st.textContent = e.offline ? 'オフラインのため再生できません' : e.message; });
    $('#vOpen').hidden = false;
    $('#vOpen').innerHTML = `${ICON.ext} ドライブで表示`;
    $('#vOpen').href = it.page_url;
  } else if (it.type === 'file') {
    // ファイルは Google ドライブの表示画面をアプリの中に埋め込む（PDF・Word・Excel・画像・動画など）
    const ga = gapp(it);
    cur.innerHTML = `<div class="fileview"><div class="load-center fv-load">${LOAD_SCOPE}</div><iframe onload="this.classList.add('ok')" src="${ga ? `https://docs.google.com/${ga[0]}/d/${encodeURIComponent(it.host_id)}/preview` : `https://drive.google.com/file/d/${encodeURIComponent(it.host_id)}/preview`}" allow="autoplay; fullscreen" title="${esc(it.name)}"></iframe></div>`;
    $('#vOpen').hidden = false;
    $('#vOpen').innerHTML = ga ? `${ICON.edit} 編集` : `${ICON.ext} ドライブで表示`;
    $('#vOpen').href = it.page_url;
  } else {
    $('#vOpen').hidden = false;
    // まず一覧で読み込み済みの小さい画像を出して、元の画像が届いたら差し替える（すぐ表示される）
    const small = it.thumb_url && it.thumb_url !== it.image_url && !FULL_OK.has(it.image_url) ? it.thumb_url : it.image_url;   // 元の画像が読み込み済みなら最初からそれを出す
    cur.innerHTML = `<img src="${esc(small)}" alt="" referrerpolicy="no-referrer" draggable="false">`;
    imgRescue(cur.querySelector('img'), it);
    if (small === it.image_url && !FULL_OK.has(it.image_url)) {
      // 小さい画像がないときは、上から少しずつ描かれていくのを見せないよう、全部届いてから一度に出す（それまでは照準を回す）
      const im = cur.querySelector('img');
      if (!(im.complete && im.naturalWidth)) {
        im.style.visibility = 'hidden'; cur.insertAdjacentHTML('beforeend', `<div class="load-center img-wait">${LOAD_SCOPE}</div>`);
        const show = () => { FULL_OK.add(it.image_url); im.style.visibility = ''; cur.querySelector('.img-wait')?.remove(); };
        (im.decode ? im.decode() : new Promise((r) => im.addEventListener('load', r, { once: true }))).then(show, show);
      }
    }
    if (small !== it.image_url) {
      // 元の画像は、描く準備ができてから小さい画像の上に重ねて入れ替える（暗くなったり大きさが変わって見えないように）
      const full = new Image(); full.referrerPolicy = 'no-referrer'; full.alt = it.name; full.draggable = false;
      full.src = it.image_url;
      full.addEventListener('load', () => FULL_OK.add(it.image_url), { once: true });
      const swap = () => {
        const im = cur.querySelector('img');
        if (!im || !cur.isConnected || !full.naturalWidth) return;
        full.style.transform = im.style.transform; full.style.transformOrigin = im.style.transformOrigin;
        im.after(full);
        requestAnimationFrame(() => requestAnimationFrame(() => im.remove()));
      };
      (full.decode ? full.decode() : new Promise((r, j) => { full.onload = r; full.onerror = j; })).then(swap, () => {});
    }
    $('#vOpen').innerHTML = `${ICON.ext} 元の画像を表示`;
    $('#vOpen').href = it.host === 'gyazo' && it.page_url ? it.page_url : it.image_url;
  }
  $('#vPrev').hidden = viewerIdx <= 0;
  $('#vNext').hidden = viewerIdx >= viewerList.length - 1;
}
function closeViewer(o = {}) {
  setTimeout(() => { pingPlace(); paintHere(); }, 0);
  const wasOpen = !$('#viewer').hidden;
  if (wasOpen && $('#viewer').contains(document.activeElement)) document.activeElement.blur();   // 入力中のまま閉じると、iPhone が画面をずらしたままにする
  if (wasOpen && !o.fromPop) popOverlay('viewer', o.silent);
  setViewerFs(false);
  document.body.classList.remove('v-open');
  stopMedia();
  try { if (wasOpen) zoomToCard(viewerList[viewerIdx]); } catch {}
  destroyPlayer(); $('#viewer').hidden = true; $('#viewer').classList.remove('nofade', 'zoom-in', 'zoom-go'); $('#vStage').innerHTML = ''; document.body.style.overflow = '';
  if (wasOpen && state.token) render();   // 見たものの「新着」を消す
}
// ---------- 全画面（iPhone はブラウザの全画面が使えないので、画面いっぱいに広げる） ----------
function setViewerFs(on) {
  const v = $('#viewer');
  v.classList.toggle('fs', on);
  const btn = $('#vpFull'); if (btn) btn.innerHTML = on ? PI.exitFull : PI.full;
  // 動画の全画面は、スマホを縦に持っていても横向きで見せる（YouTube アプリと同じ）。
  // 向きを固定できる端末（Android）は本当に横にし、できない端末（iPhone）は画面の中で横向きに回して出す
  const isVid = v.dataset.type === 'video' && matchMedia('(pointer: coarse)').matches;
  v.classList.toggle('rotv', !!(on && isVid));
  if (on && isVid) {
    vrot = 0; applyRot(false);
    requestAnimationFrame(() => requestAnimationFrame(() => { vrot = 90; applyRot(true); }));
    try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch {}
  }
  if (!on) { try { screen.orientation?.unlock?.(); } catch {} vrot = 0; applyRot(true); }
  const hint = $('#fsHint');
  if (false && on && hint && !store.get('fsHintShown') && matchMedia('(orientation: portrait)').matches && !isPC()) { hint.hidden = false; store.set('fsHintShown', 1); setTimeout(() => { if (hint) hint.hidden = true; }, 3500); }
  if (!on && hint) hint.hidden = true;
}

// ---------- 落ちたことに気づく ----------
// iPhone はメモリが足りないと画面ごと落とす。そのとき「終わりの合図」が来ないので、次に開いたときに分かる。記録を残し、落ちた PDF は軽い表示で、同じページから開く
const MOB = matchMedia('(pointer: coarse)').matches;
let CRASH = null;
{ const l = store.get('live', null);
  if (l && !l.bg && Date.now() - l.t < 30 * 60e3) { CRASH = l; if (l.pdf) store.set('pdfSafe', { until: Date.now() + 14 * DAY_MS(), id: l.pdf, pg: l.pg || 1, at: Date.now() }); setTimeout(() => logError('crash', JSON.stringify(l)), 4000); }
  store.del?.('live'); }
function DAY_MS() { return 86400e3; }
const liveInfo = { pdf: null, pg: 0, sc: 1, mp: 0 };
function liveMark() {
  if (!state.token) return;
  const v = !$('#viewer').hidden ? viewerList[viewerIdx] : null;
  store.set('live', { t: Date.now(), v: VERSION, bg: document.hidden, w: v ? `${v.type}:${v.id}` : location.hash.slice(0, 40), ...liveInfo });
}
setInterval(() => { if (!document.hidden) liveMark(); }, 8000);
document.addEventListener('visibilitychange', liveMark);
window.addEventListener('pagehide', () => { try { localStorage.removeItem('vd.live'); } catch {} });
window.addEventListener('pageshow', (e) => { if (e.persisted) liveMark(); });
// ---------- PDF を全ページ表示（pdf.js をこのアプリの中に同梱） ----------
let pdfjsP = null;
// 中身を受け取り、大きすぎる画像があれば縮める（縮め終わったものは手元に残すので、次からすぐ開く）
async function pdfBytes(it, onSlim) {
  const key = `/pdf-view/${it.id}/${it.pdf_at || 0}/${MOB ? 'm' : 'p'}`; let c = null;
  try { c = await caches.open('xf-pdf'); const h = await c.match(key); if (h) return new Uint8Array(await h.arrayBuffer()); } catch {}
  const r = await fetch(`/api/pdf/${it.id}?v=${it.pdf_at || 0}${MOB ? '&lite=1' : ''}`, { headers: authHeaders() });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || '読み込めませんでした');
  let u8 = new Uint8Array(await r.arrayBuffer());
  const opt = MOB ? { limit: 9e6, side: 2200 } : { limit: 40e6, side: 5000 };
  try {
    const { bigImages } = await import('/pdf-slim.js');
    if (bigImages(u8, opt.limit).length) {
      onSlim?.();
      const wk = new Worker('/pdf-slim.js', { type: 'module' });
      const x = await new Promise((ok, ng) => { wk.onmessage = (e) => ok(e.data); wk.onerror = (e) => ng(new Error(e.message || 'worker')); wk.postMessage({ u8, opt }); }).finally(() => wk.terminate());
      if (x.u8) { u8 = x.u8; if (x.left.length) logError('pdf-big-left', JSON.stringify({ id: it.id, left: x.left }));
        if (MOB && x.done.length && !x.left.length && state.role === 'admin') fetch(`/api/pdf/${it.id}/lite?at=${it.pdf_at}`, { method: 'PUT', headers: { ...authHeaders(), 'content-type': 'application/pdf' }, body: u8.slice() }).catch(() => {}); }
      else logError('pdf-slim', x.error);
    }
  } catch (e) { logError('pdf-slim', String(e && e.message || e)); }
  try { if (c) { for (const k of await c.keys()) if (k.url.includes('/pdf-view/' + it.id + '/')) await c.delete(k); await c.put(key, new Response(u8.slice(), { headers: { 'content-type': 'application/pdf' } })); const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - 10))) await c.delete(k); } } catch {}
  return u8;
}
function loadPdfjs() {
  if (!pdfjsP) pdfjsP = import('/vendor/pdfjs/pdf.min.js').then((m) => { m.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.js'; return m; });
  return pdfjsP;
}
const isDrivePdf = (it) => !!it && it.host === 'gdrive' && (it.mime === 'application/pdf' || /\.pdf$/i.test(it.name || ''));
const dthumb = (it, w) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(it.host_id)}&sz=w${w}`;
// 開いたドライブの PDF は、しばらく手元にとっておく（戻ったり隣へ行ったりしても読み込み直さない）
const PDF_DOCS = new Map(), PDF_RATIO = new Map();
const PDF_SEG = '<span class="pdf-zoom"><span class="seg pdf-seg"><button type="button" data-sp="0">1ページ</button><button type="button" data-sp="1">見開き</button></span></span>';
// 読み込み中の1ページ目：本物のページと同じ計算で大きさと場所を決める（入れ替わってもガタッと動かないように）
function pdfPre(pagesEl, it) {
  const card = cardThumbEl(it.id)?.querySelector("img.fthumb");
  let ratio = PDF_RATIO.get(it.id) || (card?.naturalWidth ? card.naturalWidth / card.naturalHeight : 0.707);
  pagesEl.innerHTML = '<div class="pdf-inner"><div class="pdf-row"><img class="pdf-page drawn pdf-pre" alt="" referrerpolicy="no-referrer" draggable="false"></div></div>';
  const im = pagesEl.querySelector('img'); let spread = store.get('pdfSpread', false);
  const size = () => {
    const W = pagesEl.clientWidth - 16, H = pagesEl.clientHeight - 16; if (W <= 0) return false;
    const w = Math.round(Math.max(120, spread ? Math.min((W - 3) / 2, H * ratio) : Math.min(W, H * ratio)));
    im.style.width = w + 'px'; im.style.height = Math.round(w / ratio) + 'px'; return true;
  };
  if (!size()) requestAnimationFrame(function f() { if (im.isConnected && !size()) requestAnimationFrame(f); });
  // 画面の大きさが決まる前に測ってしまうことがあるので、大きさが変わったら測り直す（本物のページに替わるまで）
  try { const ro = new ResizeObserver(() => { if (!im.isConnected) { ro.disconnect(); return; } size(); }); ro.observe(pagesEl); } catch {}
  // 本物のページが出る前でも「1ページ／見開き」を選べるように
  const box = pagesEl.closest('.pdfview');
  box?.querySelectorAll('[data-sp]').forEach((b) => b.classList.toggle('on', (b.dataset.sp === '1') === spread));
  if (box && !box.dataset.preSeg) { box.dataset.preSeg = 1; box.addEventListener('click', (e) => { const b = e.target.closest('[data-sp]'); if (!b || !im.isConnected) return; b.blur(); spread = b.dataset.sp === '1'; store.set('pdfSpread', spread); box.querySelectorAll('[data-sp]').forEach((x) => x.classList.toggle('on', x === b)); size(); }); }
  im.onload = () => { if (!PDF_RATIO.has(it.id) && im.naturalWidth) { ratio = im.naturalWidth / im.naturalHeight; PDF_RATIO.set(it.id, ratio); size(); } };
  im.onerror = () => { if (im.isConnected && !im.dataset.big) pagesEl.innerHTML = `<div class="pdf-loading">${LOAD_SCOPE}</div>`; };
  const big = new Image(); big.referrerPolicy = 'no-referrer';
  big.onload = () => { if (im.isConnected) { im.dataset.big = 1; im.src = big.src; } };
  im.src = dthumb(it, 400); big.src = dthumb(it, 2000);
  return im;
}
function drivePdf(it) {
  if (PDF_DOCS.has(it.id)) { const p = PDF_DOCS.get(it.id); PDF_DOCS.delete(it.id); PDF_DOCS.set(it.id, p); return p; }
  const p = (async () => {
    const r = await api('/api/stream-url/' + it.id), lib = await loadPdfjs();
    return lib.getDocument({ url: r.src, disableAutoFetch: true, rangeChunkSize: 1 << 20, isEvalSupported: false, ...(MOB ? { maxImageSize: 40e6 } : {}), cMapUrl: '/vendor/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/vendor/pdfjs/standard_fonts/' }).promise;
  })();
  p.catch(() => PDF_DOCS.get(it.id) === p && PDF_DOCS.delete(it.id));
  PDF_DOCS.set(it.id, p);
  while (PDF_DOCS.size > (MOB ? 3 : 6)) { const k = PDF_DOCS.keys().next().value; PDF_DOCS.get(k).then((d) => d.destroy()).catch(() => {}); PDF_DOCS.delete(k); }
  return p;
}
async function renderPdf(box, it) {
  const pagesEl = box.querySelector('.pdf-pages');
  let doc, scale = 1, spread = store.get('pdfSpread', false), token = 0, sizes = [], rtl = false, layoutKey = '';
  // 縦書きの書類は右から左に読むので、見開きも右開きにする（書類ごとに文字の向きを調べる）
  const detectRtl = async () => {
    let v = 0, h = 0;
    for (let n = 1; n <= Math.min(doc.numPages, 6); n++) {
      try {
        const tc = await (await doc.getPage(n)).getTextContent();
        // 縦書きの字は、同じ横位置のまま下へ1文字ずつ並ぶ。横書きは同じ高さのまま右へ並ぶ
        let prev = null;
        for (const t of tc.items) {
          if (!t.str || !t.str.trim()) continue;
          const st = tc.styles[t.fontName]; if (st?.vertical) { v += t.str.length; prev = null; continue; }
          const x = t.transform[4], y = t.transform[5], sz = Math.hypot(t.transform[2], t.transform[3]) || 10;
          if (prev) {
            const dx = x - prev.x, dy = y - prev.y;
            if (Math.abs(dx) < sz * 0.3 && dy < 0 && -dy < sz * 2.2) v += t.str.length;
            else if (Math.abs(dy) < sz * 0.3 && dx > 0) h += t.str.length;
          }
          prev = { x, y };
        }
      } catch {}
    }
    return v > h;
  };
  let task = null, dead = false, pz = null;
  const open = async () => {
    if (it.pdfDoc) return it.pdfDoc;
    const [lib, data] = await Promise.all([loadPdfjs(), it.pdfUrl ? null : pdfBytes(it)]);
    if (dead) throw new Error('closed');
    const old = task;
    task = lib.getDocument({ ...(it.pdfUrl ? { url: it.pdfUrl, disableAutoFetch: true, rangeChunkSize: 1 << 20 } : { data }), isEvalSupported: false, ...(MOB ? { maxImageSize: 40e6 } : {}), cMapUrl: '/vendor/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/vendor/pdfjs/standard_fonts/' });
    const d = await task.promise; if (old) old.destroy().catch(() => {});   // 新しい版に入れ替えたら、前の版は片づける
    return d;
  };
  try { doc = await open(); }
  catch (e) { if (!box.isConnected) return; pagesEl.innerHTML = `<p class="muted small pdf-loading">PDF を読み込めませんでした（${esc(e.message || e)}）</p>`; logError('pdf-load', String(e && e.message || e)); return; }
  const inner = document.createElement('div'); inner.className = 'pdf-inner';
  const paintSeg = () => box.querySelectorAll('[data-sp]').forEach((b) => b.classList.toggle('on', (b.dataset.sp === '1') === spread));
  // ---- 描き方（使うメモリに上限をつける。何ページあっても、どれだけ拡大しても増えない） ----
  // ・見えているページと前後だけをくっきり描く。離れたら小さな絵に置きかえて、メモリをすぐ返す
  // ・一度描いたページは、大きさが変わらないかぎり描き直さない
  // ・拡大したときは、ページ全体ではなく画面に見えている範囲だけを、画面の細かさで重ねて描く
  const safe = MOB && (store.get('pdfSafe', null)?.until || 0) > Date.now();   // 前に落ちた端末は、さらに控えめに
  const dpr = window.devicePixelRatio || 1;
  const Q = safe ? Math.min(2, dpr) : Math.min(4, dpr * 1.35), CAP1 = safe ? 2.2e6 : MOB ? 4e6 : 12e6, CAPALL = safe ? 6e6 : MOB ? 14e6 : 60e6, CAPDET = safe ? 2.5e6 : MOB ? 5e6 : 16e6, LOW = 160;
  const free = (c) => { if (c) { c.width = 0; c.height = 0; } };
  let fitPw = 0, cs = [], busy = false, job = null, det = [], lowT = 0;
  const layout = (keep) => {
    if (!box.isConnected) return;
    $('#viewer').classList.toggle('zoomed', scale > 1.01);
    const W = pagesEl.clientWidth - 16, H = pagesEl.clientHeight - 16, gap = 3;
    const [w1, h1] = sizes[0]; if (it.host === 'gdrive') PDF_RATIO.set(it.id, w1 / h1);
    fitPw = Math.max(120, spread ? Math.min((W - gap) / 2, H * (w1 / h1)) : Math.min(W, H * (w1 / h1)));
    const pw = fitPw * scale, rows = [];
    if (spread) { rows.push([1]); for (let n = 2; n <= doc.numPages; n += 2) { const pr = n + 1 <= doc.numPages ? [n, n + 1] : [n]; rows.push(rtl ? pr.reverse() : pr); } }
    else for (let n = 1; n <= doc.numPages; n++) rows.push([n]);
    // ページの並びが同じなら、今の絵を残したまま大きさだけ変える（画面が消えたりちらついたりしないように）
    const key = rows.map((r) => r.join(',')).join('|');
    const css = (n) => { const [w, h] = sizes[n - 1], cw = Math.round(pw * (w / w1)); return [cw, Math.round(cw * h / w)]; };
    if (key === layoutKey && cs.length) for (const c of cs) { const [a, b] = css(+c.dataset.n); c.style.width = a + 'px'; c.style.height = b + 'px'; }
    else {
      layoutKey = key; cs.forEach(free); dropDet();
      inner.innerHTML = rows.map((r) => `<div class="pdf-row">${r.map((n) => { const [a, b] = css(n); return `<canvas class="pdf-page" data-n="${n}" width="0" height="0" style="width:${a}px;height:${b}px"></canvas>`; }).join('')}</div>`).join('');
      cs = [...inner.querySelectorAll('canvas')]; cs.sort((a, b) => a.dataset.n - b.dataset.n);
    }
    if (!inner.isConnected) {
      const pre = pagesEl.querySelector('.pdf-pre'), c1 = cs[0];
      if (pre?.src && c1) { c1.style.setProperty('--pre', `url("${pre.src}")`); c1.classList.add('pre-bg'); }
      pagesEl.innerHTML = ''; pagesEl.appendChild(inner);
    }
    keep?.();
  };
  const full = (c) => { const [w, h] = sizes[c.dataset.n - 1], fw = fitPw * (w / sizes[0][0]), fh = fw * h / w; return Math.round(fw * Math.min(Q, Math.sqrt(CAP1 / (fw * fh)))); };   // くっきり描くときの横幅（拡大しても同じ）
  function dropDet(keepSet) { det = det.filter((d) => { if (keepSet?.has(d)) return true; free(d.el); d.el.remove(); return false; }); }
  const toLow = (c) => {   // 小さな絵に置きかえる
    if (c.dataset.s !== 'full') return; const lw = Math.min(LOW, c.width), lh = Math.max(1, Math.round(lw * c.height / c.width)), t = document.createElement('canvas'); t.width = lw; t.height = lh; t.getContext('2d').drawImage(c, 0, 0, lw, lh);
    c.width = lw; c.height = lh; c.getContext('2d').drawImage(t, 0, 0); free(t); c.dataset.s = 'low';
  };
  // 今やるべきことを1つ選ぶ（いらなくなった絵はここで片づける）
  const plan = () => {
    const pr = pagesEl.getBoundingClientRect(), hh = pr.height || 800, mid = pr.top + hh / 2; if (!hh) return null;
    const up = safe ? 0.1 : 0.7, dn = safe ? 0.3 : 1.2, near = [], vis = [];
    for (const c of cs) { const r = c.getBoundingClientRect(); if (r.bottom > pr.top - hh * up && r.top < pr.bottom + hh * dn) near.push([c, r, Math.abs((r.top + r.bottom) / 2 - mid)]); if (r.bottom > pr.top && r.top < pr.bottom && r.right > pr.left && r.left < pr.right) vis.push([c, r]); }
    near.sort((a, b) => a[2] - b[2]);
    let px = 0; const keep = new Set(); for (const [c] of near) { const w = full(c), a = w * w * sizes[c.dataset.n - 1][1] / sizes[c.dataset.n - 1][0]; if (keep.size && px + a > CAPALL) break; px += a; keep.add(c); }
    for (const c of cs) if (!keep.has(c)) toLow(c);
    if (vis.length) { const top = vis.reduce((a, b) => (Math.abs(b[1].top + b[1].height / 2 - mid) < Math.abs(a[1].top + a[1].height / 2 - mid) ? b : a)); liveInfo.pg = +top[0].dataset.n; }
    liveInfo.pdf = it.id; liveInfo.sc = +scale.toFixed(2);
    for (const [c] of near) if (keep.has(c) && (c.dataset.s !== 'full' || Math.abs(c.width - full(c)) > 2)) return { c, n: +c.dataset.n, w: full(c), still: () => { const r = c.getBoundingClientRect(), q = pagesEl.getBoundingClientRect(); return cs.includes(c) && r.bottom > q.top - hh * 1.2 && r.top < q.bottom + hh * 1.6; } };
    // 拡大中：見えている範囲だけを細かく
    const used = new Set();
    for (const [c, r] of vis) {
      if (r.width * dpr <= c.width * 1.12) continue;
      const vx0 = Math.max(r.left, pr.left), vx1 = Math.min(r.right, pr.right), vy0 = Math.max(r.top, pr.top), vy1 = Math.min(r.bottom, pr.bottom); if (vx1 - vx0 < 4 || vy1 - vy0 < 4) continue;
      const n = +c.dataset.n, ok = det.find((d) => d.n === n && Math.abs(d.cw - r.width) < 1.5 && d.x <= vx0 - r.left + 1 && d.y <= vy0 - r.top + 1 && d.x + d.w >= vx1 - r.left - 1 && d.y + d.h >= vy1 - r.top - 1);
      if (ok) { used.add(ok); continue; }
      const mx = pr.width * 0.18, my = hh * 0.2, x = Math.max(0, Math.floor(vx0 - r.left - mx)), y = Math.max(0, Math.floor(vy0 - r.top - my)), w = Math.min(r.width, vx1 - r.left + mx) - x, h = Math.min(r.height, vy1 - r.top + my) - y;
      const ir = inner.getBoundingClientRect(), cw = r.width;
      return { det: true, c, n, cw, x, y, w, h, L: r.left - ir.left + x, T: r.top - ir.top + y, q: Math.min(dpr, Math.sqrt(CAPDET / vis.length / (w * h))), still: () => { const a = c.getBoundingClientRect(), b = pagesEl.getBoundingClientRect(); return !pz && Math.abs(a.width - cw) < 1.5 && a.top + y < b.bottom && a.top + y + h > b.top && a.left + x < b.right && a.left + x + w > b.left; } };
    }
    dropDet(used);
    return null;
  };
  const run = async (j) => {
    const page = await doc.getPage(j.n), [w] = sizes[j.n - 1], t = document.createElement('canvas');
    const vp = j.det ? page.getViewport({ scale: (j.cw / w) * j.q, offsetX: -j.x * j.q, offsetY: -j.y * j.q }) : page.getViewport({ scale: j.w / w });
    t.width = j.det ? Math.round(j.w * j.q) : j.w; t.height = j.det ? Math.round(j.h * j.q) : Math.round(vp.height);
    const g = t.getContext('2d', { alpha: false }); g.fillStyle = '#fff'; g.fillRect(0, 0, t.width, t.height);
    j.task = page.render({ canvasContext: g, viewport: vp });
    try { await j.task.promise; } catch (e) { free(t); if (e?.name !== 'RenderingCancelledException') { j.c.dataset.bad = (+j.c.dataset.bad || 0) + 1; throw e; } return; }
    finally { try { page.cleanup(); } catch {} }
    if (dead || !box.isConnected || !cs.includes(j.c)) { free(t); return; }
    if (j.det) {
      if (!j.still()) { free(t); return; }
      t.className = 'pdf-det'; t.style.cssText = `left:${j.L}px;top:${j.T}px;width:${j.w}px;height:${j.h}px`; inner.appendChild(t);
      const old = det.filter((d) => d.n === j.n); det = det.filter((d) => d.n !== j.n); old.forEach((d) => { free(d.el); d.el.remove(); });
      det.push({ el: t, n: j.n, cw: j.cw, x: j.x, y: j.y, w: j.w, h: j.h });
    } else {
      j.c.width = t.width; j.c.height = t.height; j.c.getContext('2d', { alpha: false }).drawImage(t, 0, 0); free(t);
      j.c.dataset.s = 'full'; j.c.classList.add('drawn'); if (j.c.classList.contains('pre-bg')) { j.c.classList.remove('pre-bg'); j.c.style.removeProperty('--pre'); }   // 描けてから見せる（白い四角が先に出ないように）
      box.querySelector('.pdf-thumb')?.remove();
    }
    liveInfo.mp = +([...cs, ...det.map((d) => d.el)].reduce((a, c) => a + c.width * c.height, 0) / 1e6).toFixed(1);
  };
  const pump = async () => {
    if (busy || dead) return; busy = true; let err = 0;
    try {
      for (;;) {
        if (dead || !box.isConnected || pz) break;
        job = plan(); if (!job) break;
        try { await run(job); } catch (e) { if (++err > 3) { logError('pdf-draw', String(e && e.message || e)); break; } }
        job = null; await new Promise((ok) => setTimeout(ok, 0));
      }
    } finally { busy = false; job = null; }
    clearTimeout(lowT); if (!safe && !dead) lowT = setTimeout(lowNext, 350);
  };
  // 並べ方や大きさを変えても、読んでいたページのまま
  const toPage = (n, f = 0) => { const c = cs[n - 1]; if (!c) return; const r = c.getBoundingClientRect(); pagesEl.scrollTop += r.top + r.height * f - pagesEl.getBoundingClientRect().top - (parseFloat(getComputedStyle(pagesEl).paddingTop) || 0); };
  const here = () => { const n = liveInfo.pg || 1, c = cs[n - 1]; if (!c) return () => {}; const r = c.getBoundingClientRect(), f = (pagesEl.getBoundingClientRect().top + (parseFloat(getComputedStyle(pagesEl).paddingTop) || 0) - r.top) / (r.height || 1); return () => toPage(n, Math.max(0, Math.min(0.95, f))); };
  const kick = () => { if (job?.task && !job.still()) job.task.cancel(); pump(); };
  // 手があいたら、まだ見ていないページの小さな絵を近い順に用意する（速くスクロールしても灰色にならないように）
  const lowNext = async () => {
    if (busy || dead || pz || !box.isConnected || document.hidden) return;
    const at = liveInfo.pg || 1, c = cs.filter((x) => !x.dataset.s && Math.abs(x.dataset.n - at) <= 60).sort((a, b) => Math.abs(a.dataset.n - at) - Math.abs(b.dataset.n - at))[0]; if (!c) return;
    busy = true;
    try {
      const page = await doc.getPage(+c.dataset.n), [w] = sizes[c.dataset.n - 1], vp = page.getViewport({ scale: LOW / w }), t = document.createElement('canvas'); t.width = LOW; t.height = Math.round(vp.height);
      const g = t.getContext('2d', { alpha: false }); g.fillStyle = '#fff'; g.fillRect(0, 0, t.width, t.height); await page.render({ canvasContext: g, viewport: vp }).promise; page.cleanup();
      if (!c.dataset.s) { c.width = t.width; c.height = t.height; c.getContext('2d', { alpha: false }).drawImage(t, 0, 0); c.dataset.s = 'low'; c.classList.add('drawn'); } free(t);
    } catch { c.dataset.s = 'none'; }
    busy = false; if (dead) return; if (plan()) pump(); else lowT = setTimeout(lowNext, 30);
  };
  // 大きさを決めて並べ、描き始める。ページの大きさは1ページ目と同じとみなしてすぐ出し、違うページがあれば裏で確かめて直す
  const draw = async (keep) => {
    if (!box.isConnected || dead) return;
    if (!sizes.length) {
      const d0 = doc, v = (await d0.getPage(1)).getViewport({ scale: 1 }); if (doc !== d0 || dead) return; sizes = Array.from({ length: d0.numPages }, () => [v.width, v.height]);
      cs.forEach((c) => { if (c.dataset.s === 'full') c.dataset.s = 'old'; else delete c.dataset.s; }); dropDet(); if (cs.length !== d0.numPages) layoutKey = '';
      (async () => { let diff = false; const real = []; for (let n = 1; n <= d0.numPages; n++) { if (dead || doc !== d0) return; const x = (await d0.getPage(n)).getViewport({ scale: 1 }); real.push([x.width, x.height]); if (Math.abs(x.width - v.width) > 1 || Math.abs(x.height - v.height) > 1) diff = true; }
        if (diff && !dead && doc === d0) { const c = cs[(liveInfo.pg || 1) - 1], y0 = c ? c.getBoundingClientRect().top : 0; sizes = real; layout(() => { if (c) pagesEl.scrollTop += c.getBoundingClientRect().top - y0; }); repaintPins(); kick(); } })().catch(() => {});
    }
    layout(keep); repaintPins(); kick();
  };
  // 閉じたら全部返す（閉じても残っていた分が積み重なって落ちるのを防ぐ）
  const dispose = () => {
    if (dead) return; dead = true; clearInterval(alive); clearTimeout(lowT); clearTimeout(sct); try { job?.task?.cancel(); } catch {}
    cs.forEach(free); det.forEach((d) => free(d.el)); cs = []; det = []; inner.innerHTML = ''; ptCache.clear?.(); strCache.clear();
    document.removeEventListener('zoom-reset', zr); window.removeEventListener('resize', onSize); if (liveInfo.pdf === it.id) { liveInfo.pdf = null; liveInfo.pg = 0; liveInfo.mp = 0; liveInfo.sc = 1; }
    if (!it.pdfDoc) task?.destroy().catch(() => {}); else try { doc.cleanup(); } catch {}
  };
  let gone = 0; const alive = setInterval(() => { if (box.isConnected) gone = 0; else if (++gone >= 2) dispose(); }, 700);
  // 指2本（トラックパッドのピンチも）で大きさを変える。動かしている間は見た目だけ拡大し、離したらくっきり描き直す
  const pzStart = (fx, fy) => { const r = pagesEl.getBoundingClientRect(); pz = { fx: fx - r.left, fy: fy - r.top, cx: pagesEl.scrollLeft + fx - r.left, cy: pagesEl.scrollTop + fy - r.top, r: 1 }; inner.style.transformOrigin = `${pz.cx}px ${pz.cy}px`; inner.style.willChange = 'transform'; };
  const pzMove = (ratio) => { const ns = Math.max(0.5, Math.min(6, scale * ratio)); pz.r = ns / scale; inner.style.transform = `scale(${pz.r})`; };
  const pzEnd = () => {
    if (!pz) return; const p = pz; pz = null;
    scale = scale * p.r;
    draw(() => { inner.style.transform = ''; inner.style.willChange = ''; dropDet(); pagesEl.scrollLeft = p.cx * p.r - p.fx; pagesEl.scrollTop = p.cy * p.r - p.fy; });
  };
  // スクロールしたら、新しく見えるページを描く（動かしている間も、止まるのを待たずに）
  let sct = null, scl = 0;
  pagesEl.addEventListener('scroll', () => { const go = () => { scl = performance.now(); if (box.isConnected && !pz) kick(); }; clearTimeout(sct); if (performance.now() - scl > 160) go(); else sct = setTimeout(go, 90); }, { passive: true });
  let td = 0;
  pagesEl.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { const [a, b] = e.touches; td = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); pzStart((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2); e.stopPropagation(); } }, { passive: true });
  pagesEl.addEventListener('touchmove', (e) => { if (pz && e.touches.length === 2) { e.preventDefault(); e.stopPropagation(); const [a, b] = e.touches; pzMove(Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / td); } }, { passive: false });
  pagesEl.addEventListener('touchend', (e) => { if (pz && e.touches.length < 2) pzEnd(); });
  let wt = null, wr = 1;
  pagesEl.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); if (!pz) { pzStart(e.clientX, e.clientY); wr = 1; } wr *= Math.exp(-e.deltaY * 0.01); pzMove(wr); clearTimeout(wt); wt = setTimeout(pzEnd, 180); }, { passive: false });
  pagesEl.addEventListener('gesturestart', (e) => { e.preventDefault(); pzStart(e.clientX, e.clientY); });
  pagesEl.addEventListener('gesturechange', (e) => { e.preventDefault(); if (pz) pzMove(e.scale); });
  pagesEl.addEventListener('gestureend', (e) => { e.preventDefault(); pzEnd(); });
  // 「更新」：Mac に最新の PDF を作ってもらう。届くまで「更新中」にして、届いたらその場で入れ替える
  let waitUntil = 0;
  const updBtn = box.querySelector('[data-upd]');
  const paintUpd = () => { if (!updBtn) return; const w = Date.now() < waitUntil; updBtn.textContent = w ? '更新中' : '更新'; updBtn.classList.toggle('busy', w); };
  if ((it.pdf_req_at || 0) > (it.pdf_at || 0) && Date.now() - it.pdf_req_at < 120000) { waitUntil = it.pdf_req_at + 120000; paintUpd(); }
  box.querySelector('.pdf-zoom').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; b.blur();
    if (b.dataset.upd !== undefined) {
      // 更新中にもう一度押すとキャンセル（まだ Mac が始めていなければ、書き出しも取りやめる）
      if (Date.now() < waitUntil) { waitUntil = 0; paintUpd(); api('/api/items/' + it.id + '/pdf-request', { method: 'DELETE' }).catch(() => {}); toast('更新をキャンセルしました'); return; }
      try { await api('/api/items/' + it.id + '/pdf-request', { method: 'POST' }); waitUntil = Date.now() + 120000; paintUpd(); haptic(); setTimeout(fastPoll, 3000); }
      catch (ex) { toast(ex.offline ? 'オフラインのため、電波があるときに押してください' : ex.message); }
      return;
    }
    if (b.dataset.sp) { spread = b.dataset.sp === '1'; store.set('pdfSpread', spread); paintSeg(); const h = here(); scale = 1; draw(h); }
  });
  pagesEl.addEventListener('dblclick', (e) => { if (scale !== 1) { e.stopPropagation(); const h = here(); scale = 1; draw(h); } });
  const zr = () => { if (!box.isConnected) { document.removeEventListener('zoom-reset', zr); return; } if (scale !== 1) { const h = here(); scale = 1; draw(h); } };
  document.addEventListener('zoom-reset', zr);
  // ---- 場所つき付箋（PDF）：なぞった範囲に貼る。PDF が新しくなったら、貼った文を探して付け直す ----
  const ptCache = new Map(), strCache = new Map();   // 細かい位置は直近の数ページ分だけ、文字だけは全ページ分（軽い）
  const mulM = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const pageText = async (n) => {   // その頁の文字と、それぞれの位置（頁の中の割合）
    const m = ptCache; if (m.has(n)) return m.get(n);
    const page = await doc.getPage(n), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent(), out = [];
    for (const t of tc.items) {
      if (!t.str) continue;
      const st = tc.styles[t.fontName], vert = !!st?.vertical, tx = mulM(vp.transform, t.transform), fh = Math.hypot(tx[2], tx[3]) || 10;
      const ang = Math.atan2(tx[1], tx[0]) + (vert ? Math.PI / 2 : 0), len = (vert ? t.height : t.width) * vp.scale, dx = Math.cos(ang), dy = Math.sin(ang), ux = dy, uy = -dx;
      const a = vert ? 0.55 : 1, b = vert ? -0.55 : -0.25, pts = [[tx[4] + ux * fh * a, tx[5] + uy * fh * a], [tx[4] + ux * fh * b, tx[5] + uy * fh * b], [tx[4] + dx * len + ux * fh * a, tx[5] + dy * len + uy * fh * a], [tx[4] + dx * len + ux * fh * b, tx[5] + dy * len + uy * fh * b]];
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      out.push({ str: t.str, x0: Math.min(...xs) / vp.width, x1: Math.max(...xs) / vp.width, y0: Math.min(...ys) / vp.height, y1: Math.max(...ys) / vp.height });
    }
    try { page.cleanup(); } catch {}
    m.set(n, out); while (m.size > 8) m.delete(m.keys().next().value); return out;
  };
  const normQ = (x) => x.replace(/\s+/g, '');
  const pageStr = async (n) => { if (!strCache.has(n)) { const pg = await doc.getPage(n), tc = await pg.getTextContent(); strCache.set(n, tc.items.map((t) => normQ(t.str || '')).join('')); try { pg.cleanup(); } catch {} } return strCache.get(n); };
  const quoteIn = async (n, r) => (await pageText(n)).filter((t) => t.x1 > r.x && t.x0 < r.x + r.w && t.y1 > r.y && t.y0 < r.y + r.h).map((t) => t.str).join('');
  const findQuote = async (p) => {
    const q0 = normQ(p.quote); if (!q0) return null;
    const order = Array.from({ length: doc.numPages }, (_, i) => i + 1).sort((a, b) => Math.abs(a - p.page) - Math.abs(b - p.page));
    for (const q of [q0.slice(0, 80), q0.slice(0, 24)]) {
      if (q.length < 3) continue;
      for (const n of order) {
        if (dead) return null; if (!(await pageStr(n)).includes(q)) continue;
        const items = await pageText(n); let full = '', spans = [];
        for (const t of items) { const s0 = full.length; full += normQ(t.str); spans.push([s0, full.length, t]); }
        const i = full.indexOf(q); if (i < 0) continue;
        const hit = spans.filter(([a, b]) => b > i && a < i + q.length).map((x) => x[2]); if (!hit.length) continue;
        const x0 = Math.min(...hit.map((t) => t.x0)), x1 = Math.max(...hit.map((t) => t.x1)), y0 = Math.min(...hit.map((t) => t.y0)), y1 = Math.max(...hit.map((t) => t.y1));
        return { page: n, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      }
    }
    return null;
  };
  const locate = async (p) => {
    const key = p.id + '@' + (it.pdf_at || 0); if (PIN.loc.has(key)) return PIN.loc.get(key);
    let r; if ((p.ver || 0) === (it.pdf_at || 0) || !p.quote) r = { page: p.page, x: p.x, y: p.y, w: p.w, h: p.h }; else r = await findQuote(p);
    PIN.loc.set(key, r); PIN.loc.set(p.id, r); return r;
  };
  let lay = null, drag = null;
  const layer = () => { if (!lay || lay.parentNode !== inner) { lay = document.createElement('div'); lay.className = 'pin-lay'; inner.appendChild(lay); } return lay; };
  const repaintPins = async () => {
    if (!box.isConnected || !inner.isConnected || !PIN.loaded || PIN.id !== it.id) return;
    const l = layer(); l.innerHTML = '';
    const ir = inner.getBoundingClientRect(); let i = 0;
    for (const p of PIN.list) {
      i++;
      const loc = await locate(p); if (!loc) continue;
      const c = inner.querySelector(`canvas[data-n="${loc.page}"]`); if (!c) continue;
      const cr = c.getBoundingClientRect(), L = cr.left - ir.left, T = cr.top - ir.top;
      if (loc.w > 0) { const r = document.createElement('button'); r.type = 'button'; r.className = 'pin-rect'; r.style.cssText = `left:${L + loc.x * cr.width}px;top:${T + loc.y * cr.height}px;width:${loc.w * cr.width}px;height:${loc.h * cr.height}px`; r.addEventListener('click', (e) => { e.stopPropagation(); openPinSheet(p.id); }); l.appendChild(r); }
      const d = pinNoteEl(p); l.appendChild(d); pinPlace(d, L + (loc.x + loc.w) * cr.width, T + loc.y * cr.height, ir.width);
    }
    paintPinBtn();
  };
  PIN.hook = {
    repaint: repaintPins,
    mode: (on) => { pagesEl.classList.toggle('pinmode', on); },
    goto: async (p) => {
      $('#pinSheet')?.remove(); const loc = await locate(p); if (!loc) { toast('この版では位置が見つかりません', 3000); return; }
      const c = inner.querySelector(`canvas[data-n="${loc.page}"]`); if (!c) return;
      const top = c.getBoundingClientRect().top - pagesEl.getBoundingClientRect().top + pagesEl.scrollTop + loc.y * c.offsetHeight - pagesEl.clientHeight / 3;
      pagesEl.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    },
  };
  pagesEl.addEventListener('pointerdown', (e) => {
    if (!PIN.mode) return; const c = e.target.closest?.('canvas.pdf-page'); if (!c) return;
    e.preventDefault(); const r = c.getBoundingClientRect(); drag = { c, n: +c.dataset.n, x0: (e.clientX - r.left) / r.width, y0: (e.clientY - r.top) / r.height, x1: 0, y1: 0, el: document.createElement('div') };
    drag.x1 = drag.x0; drag.y1 = drag.y0; drag.el.className = 'pin-band'; layer().appendChild(drag.el); try { pagesEl.setPointerCapture(e.pointerId); } catch {}
  });
  const bandBox = () => ({ x: Math.max(0, Math.min(drag.x0, drag.x1)), y: Math.max(0, Math.min(drag.y0, drag.y1)), w: Math.min(1, Math.abs(drag.x1 - drag.x0)), h: Math.min(1, Math.abs(drag.y1 - drag.y0)) });
  pagesEl.addEventListener('pointermove', (e) => {
    if (!drag) return; e.preventDefault(); const r = drag.c.getBoundingClientRect();
    drag.x1 = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); drag.y1 = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    const b = bandBox(), ir = inner.getBoundingClientRect(); drag.el.style.cssText = `left:${r.left - ir.left + b.x * r.width}px;top:${r.top - ir.top + b.y * r.height}px;width:${b.w * r.width}px;height:${b.h * r.height}px`;
  });
  const endDrag = async (e) => {
    if (!drag) return; const d = drag; drag = null; d.el.remove();
    let b = { x: Math.max(0, Math.min(d.x0, d.x1)), y: Math.max(0, Math.min(d.y0, d.y1)), w: Math.abs(d.x1 - d.x0), h: Math.abs(d.y1 - d.y0) };
    if (b.w < 0.01 && b.h < 0.01) b = { x: Math.max(0, b.x - 0.02), y: Math.max(0, b.y - 0.012), w: 0.04, h: 0.024 };   // タップだけのときは、その場所のすぐそばの文字を拾う
    const quote = await quoteIn(d.n, b).catch(() => '');
    await pinCreate({ page: d.n, x: b.x, y: b.y, w: b.w, h: b.h, quote: quote.slice(0, 300) });
  };
  pagesEl.addEventListener('pointerup', endDrag); pagesEl.addEventListener('pointercancel', () => { if (drag) { drag.el.remove(); drag = null; } });
  paintSeg();
  let rt; const onSize = () => { clearTimeout(rt); rt = setTimeout(() => { if (box.isConnected) draw(); }, 250); }; window.addEventListener('resize', onSize);
  // 前に落ちた書類は、そのとき読んでいたページから
  const sv = store.get('pdfSafe', null), back = CRASH?.pdf === it.id && sv?.pg > 1 && Date.now() - sv.at < 3600e3 ? sv.pg : 0;
  await draw(() => { if (back) toPage(back); });
  if (back) { CRASH = null; store.set('pdfSafe', { ...sv, pg: 1 }); }
  // 縦書きかどうかは、1ページ目を出してから裏で調べる（見開きのときだけ並びが変わる）
  detectRtl().then((v) => { if (v !== rtl) { rtl = v; if (spread && box.isConnected) draw(); } }).catch(() => {});
  // 新しい PDF が届いたら、その場で入れ替える（読んでいる位置はそのまま）
  const poll = async () => {
    if (!box.isConnected || it.pdfUrl || it.pdfDoc) return;   // ドライブの PDF は書き換わらないので見に行かない
    if (!document.hidden) {
      try {
        const r = await api('/api/items/' + it.id);
        if (r.item?.pdf_at && r.item.pdf_at !== it.pdf_at) {
          it.pdf_at = r.item.pdf_at;
          const nd = await open(); if (!box.isConnected) return;
          doc = nd; sizes = []; ptCache.clear(); strCache.clear(); PIN.loc.clear(); rtl = await detectRtl();
          const fx = pagesEl.scrollLeft, fy = pagesEl.scrollTop;
          await draw(() => { pagesEl.scrollLeft = fx; pagesEl.scrollTop = fy; });
          const lab = box.querySelector('.pdf-when'); if (lab) lab.textContent = '最新版：' + fmtWhen(it.pdf_at);
        }
      } catch {}
    }
    setTimeout(poll, 10000);
  };
  setTimeout(poll, 10000);
  // 更新を待っている間は、3秒おきに確かめる
  const fastPoll = async () => {
    if (!box.isConnected || Date.now() > waitUntil) { if (box.isConnected && waitUntil && Date.now() > waitUntil) { waitUntil = 0; paintUpd(); toast('Mac から届きませんでした。書類を持っている人の Mac が起きているか確かめてください', 5000); } return; }
    try {
      const r = await api('/api/items/' + it.id);
      if (r.item?.pdf_at && r.item.pdf_at !== it.pdf_at) {
        it.pdf_at = r.item.pdf_at; waitUntil = 0; paintUpd();
        const nd = await open(); if (!box.isConnected) return;
        doc = nd; sizes = []; ptCache.clear(); strCache.clear(); PIN.loc.clear(); rtl = await detectRtl();
        const fx = pagesEl.scrollLeft, fy = pagesEl.scrollTop;
        await draw(() => { pagesEl.scrollLeft = fx; pagesEl.scrollTop = fy; });
        const lab = box.querySelector('.pdf-when'); if (lab) lab.textContent = '最新版：' + fmtWhen(it.pdf_at);
        toast('最新版になりました');
        return;
      }
    } catch {}
    setTimeout(fastPoll, 3000);
  };
  if (waitUntil) setTimeout(fastPoll, 3000);
}

// ---------- 隣へスライド（写真アプリのように、指に合わせて次の画像が入ってくる） ----------
const GAP = 24;
let slide = null;
const peekSrc = (it) => (it.type === 'image' ? (it.thumb_url || it.image_url) : cardThumb(it));
function beginSlide() {
  const stage = $('#vStage'), cur = $('.slide.cur', stage);
  if (!cur) return null;
  stage.querySelectorAll('.slide.peek').forEach((x) => x.remove());
  const mk = (it, side) => {
    if (!it) return null;
    const el = document.createElement('div');
    el.className = 'slide peek ' + side; el.dataset.t = it.type;
    el.innerHTML = isDrivePdf(it) ? `<div class="pdfview"><div class="pdf-bar">${PDF_SEG}</div><div class="pdf-pages"></div></div>` : it.type === 'file' ? `<div class="file-thumb peek-file"><span class="file-ext">${esc(fileExt(it))}</span></div>`
      : `<img src="${esc(peekSrc(it))}" alt="" referrerpolicy="no-referrer" draggable="false">${it.type === 'video' ? `<span class="peek-play">${ICON.play}</span>` : ''}`;
    stage.appendChild(el);
    if (isDrivePdf(it)) { pdfPre(el.querySelector('.pdf-pages'), it); el.querySelectorAll('[data-sp]').forEach((b) => b.classList.toggle('on', (b.dataset.sp === '1') === store.get('pdfSpread', false))); }
    return el;
  };
  slide = { W: stage.clientWidth, cur, prev: mk(viewerList[viewerIdx - 1], 'prev'), next: mk(viewerList[viewerIdx + 1], 'next') };
  for (const el of [slide.cur, slide.prev, slide.next]) if (el) el.style.transition = 'none';
  dragSlide(0);
  return slide;
}
function dragSlide(dx) {
  if (!slide) return;
  if ((dx > 0 && !slide.prev) || (dx < 0 && !slide.next)) dx *= 0.3;   // 端はゴムのように重く
  slide.cur.style.transform = `translateX(${dx}px)`;
  if (slide.prev) slide.prev.style.transform = `translateX(${dx - slide.W - GAP}px)`;
  if (slide.next) slide.next.style.transform = `translateX(${dx + slide.W + GAP}px)`;
  stripFollow(-dx / (slide.W + GAP));
}
function endSlide(dir) {
  if (!slide) return;
  const s = slide; slide = null;
  const target = dir > 0 ? s.next : dir < 0 ? s.prev : null;
  stripSettle(target ? viewerIdx + dir : viewerIdx);
  const ease = 'transform .3s cubic-bezier(.2,.8,.2,1)';
  for (const el of [s.cur, s.prev, s.next]) if (el) el.style.transition = ease;
  if (!target) {
    s.cur.style.transform = 'translateX(0)';
    if (s.prev) s.prev.style.transform = `translateX(${-s.W - GAP}px)`;
    if (s.next) s.next.style.transform = `translateX(${s.W + GAP}px)`;
    setTimeout(() => { s.prev?.remove(); s.next?.remove(); if (s.cur.isConnected) s.cur.style.transition = ''; }, 320);
    return;
  }
  s.cur.style.transform = `translateX(${dir > 0 ? -s.W - GAP : s.W + GAP}px)`;
  target.style.transform = 'translateX(0)';
  setTimeout(() => {
    // 入れ替えの瞬間に真っ暗にならないよう、新しい画面の絵が描けるまで、すべってきた絵をそのまま重ねておく
    target.remove();
    viewerIdx += dir; showViewerItem();
    const stage = $('#vStage');
    target.classList.add('hold'); target.style.transition = 'none'; target.style.transform = 'none';
    stage.appendChild(target);
    let gone = false;
    const done = () => { if (gone) return; gone = true; requestAnimationFrame(() => requestAnimationFrame(() => target.remove())); };   // 新しい絵が描けてから、薄くせずにそのまま外す（重ねて薄くすると一瞬暗く見えるため）
    const it = viewerList[viewerIdx], im = stage.querySelector('.slide.cur img');
    if (it?.type === 'image' && im) { if (im.complete && im.naturalWidth) requestAnimationFrame(() => requestAnimationFrame(done)); else { im.decode?.().then(done, done); im.addEventListener('load', done, { once: true }); setTimeout(done, 1500); } }
    else setTimeout(done, it?.type === 'video' ? 450 : 200);
  }, 300);
}
function step(d) {
  const n = viewerIdx + d;
  if (n < 0 || n >= viewerList.length || slide) return;
  if (!beginSlide()) { viewerIdx = n; showViewerItem(); return; }
  $('#vStage').offsetWidth;   // 位置を確定させてから動かす
  endSlide(d);
}
$('[data-vclose]').addEventListener('click', () => closeViewer());
$('#vPrev').addEventListener('click', (e) => { e.currentTarget.blur(); step(-1); });
$('#vNext').addEventListener('click', (e) => { e.currentTarget.blur(); step(1); });
$('#vBm').addEventListener('click', (e) => { e.currentTarget.blur(); const it = viewerList[viewerIdx]; if (it) toggleBookmark(it); });
$('#vFull').addEventListener('click', (e) => { e.currentTarget.blur(); toggleFullscreen(); });
onTap($('#vFsExit'), () => { document.activeElement?.blur?.(); toggleFullscreen(); });
$('#vReacts').addEventListener('click', (e) => { const r = e.target.closest('[data-react]'); if (r) { r.blur(); if (Date.now() - (reactLast.get(r.dataset.id + r.dataset.react) || 0) < 800) return; if (!r.classList.contains('on')) reactBurst(r, r.dataset.react); if (!socialCache.has(r.dataset.id)) reactFlip(r); toggleReact(r.dataset.id, r.dataset.react); } });
$('#vWho').addEventListener('click', (e) => { const it = viewerList[viewerIdx]; if (!it) return; if (e.target.closest('[data-seen]')) detailsSheet(it); else commentSheet(it); });
$('#vCmt').addEventListener('click', (e) => { e.currentTarget.blur(); const it = viewerList[viewerIdx]; if (it) commentSheet(it); });
$('#vNotify').addEventListener('click', (e) => { e.currentTarget.blur(); const it = viewerList[viewerIdx]; if (it) sendNotify(it); });
$('#vCall').addEventListener('click', async (e) => {
  const b = e.currentTarget; b.blur();
  const it = viewerList[viewerIdx]; if (!it) return;
  if (b.classList.contains('sent')) return;
  b.classList.add('sent'); toast('みんなを呼びました');
  setTimeout(() => b.classList.remove('sent'), 1600);
  try { await api('/api/call', { method: 'POST', json: { id: it.id } }); } catch (ex) { b.classList.remove('sent'); toast(ex.offline ? 'オフラインのため、電波があるときにしてください' : ex.message); }
});
// 下のボタンの並び：呼び出し｜ダウンロード｜外部（ダウンロードを真ん中に）。外部へ出すボタンは記号だけ
(() => {
  const o = $('#vOpen'); if (!o) return; let busy = false;
  new MutationObserver(() => {
    if (busy) return; const t = o.textContent.trim(); if (!t) return;
    busy = true; const svg = o.querySelector('svg'); o.setAttribute('aria-label', t); o.title = t; o.innerHTML = svg ? svg.outerHTML : ''; busy = false;
  }).observe(o, { childList: true });
})();
$('#vDl').addEventListener('click', (e) => { e.currentTarget.blur(); const it = viewerList[viewerIdx]; if (it) downloadItem(it); });
$('#vMore').addEventListener('click', (e) => itemMenu(viewerList[viewerIdx], true, e.currentTarget));
document.addEventListener('keydown', (e) => {
  if ($('#viewer').hidden) return;
  if (e.key === 'Escape') { if ($('#viewer').classList.contains('fs')) setViewerFs(false); else closeViewer(); }
  if (e.key === 'f') toggleFullscreen();
  if (e.key === 'b') { const it = viewerList[viewerIdx]; if (it) toggleBookmark(it); }
  if (e.key === '+' || e.key === '=') zoomTo(zm.z * 1.4);
  if (e.key === '-') zoomTo(zm.z / 1.4);
  if (e.key === '0') zoomReset();
  if (e.key === 'ArrowLeft') step(-1);
  if (e.key === 'ArrowRight') step(1);
});
// 上と下のバーの高さ（動画・ファイルはその間に表示。写真は画面いっぱいに使える）
// ---------- アルバム：下に前後の写真が並ぶ列（カメラロールのように） ----------
// 列の位置は「何枚目か」を小数で持つ（3.4 なら 3枚目と4枚目の間）。指の動きにそのままついて行き、真ん中の写真はなめらかに大きくなる
const VS = { w: 30, big: 64, h: 42, bigH: 48, gap: 2, pad: 4 };
let stripFor = null, stripP = 0, stripAnim = 0, stripDrag = null, stripTiles = [];
function stripLayout(p) {
  const el = $('#vStrip'), inn = el.firstElementChild; if (!inn || !stripTiles.length) return;
  stripP = p;
  let x = 0; const cs = [];
  for (let i = 0; i < stripTiles.length; i++) {
    const g = Math.max(0, 1 - Math.abs(i - p));
    const w = VS.w + (VS.big - VS.w) * g, h = VS.h + (VS.bigH - VS.h) * g, m = VS.pad * g;
    x += m;
    // 枠の大きさは変えずに、位置（transform）と切り抜き（clip-path）だけを動かす。並べ直しの計算が起きないので軽い
    const t = stripTiles[i], ix = (VS.big - w) / 2, iy = (VS.bigH - h) / 2;
    const tr = `translate3d(${(x - ix).toFixed(2)}px,0,0)`, cp = g > 0 ? `inset(${iy.toFixed(2)}px ${ix.toFixed(2)}px)` : 'inset(3px 17px)';
    if (t._tr !== tr) { t.style.transform = tr; t._tr = tr; }
    if (t._cp !== cp) { t.style.clipPath = cp; t._cp = cp; }
    cs.push(x + w / 2);
    x += w + m + VS.gap;
  }
  const i0 = Math.max(0, Math.min(cs.length - 1, Math.floor(p))), i1 = Math.min(cs.length - 1, i0 + 1), f = Math.max(0, Math.min(1, p - i0));
  let c = cs[i0] + (cs[i1] - cs[i0]) * f;
  if (p < 0) c = cs[0] + p * (VS.w + VS.gap); if (p > cs.length - 1) c = cs[cs.length - 1] + (p - cs.length + 1) * (VS.w + VS.gap);
  inn.style.transform = `translate3d(${(el.clientWidth / 2 - c).toFixed(2)}px,0,0)`;
}
function paintStrip() {
  const el = $('#vStrip');
  const on = state.mode === 'album' && !state.query && viewerList.length > 1;
  el.hidden = !on; if (!on) { stripFor = null; return; }
  if (stripFor !== viewerList) {
    stripFor = viewerList;
    el.innerHTML = `<div class="vs-in">${viewerList.map((x, i) => `<div class="vs-t" data-i="${i}">${x.type === 'image' || x.type === 'video' ? `<img src="${esc(peekSrc(x))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" draggable="false">` : ''}</div>`).join('')}</div>`;
    stripTiles = [...el.querySelectorAll('.vs-t')];
    stripP = viewerIdx;
  }
  if (stripDrag || stripAnim) return;   // 指で動かしている最中・止まる途中は、そのまま
  stripLayout(viewerIdx);
}
// p0 → to へ、写真と同じ動き（最初は速く、最後はぴたっと止まる）で動かす
function stripSettle(to, ms = 300, onStep) {
  const el = $('#vStrip'); if (el.hidden || !stripTiles.length) return;
  cancelAnimationFrame(stripAnim);
  const from = stripP, t0 = performance.now();
  const tick = (now) => {
    const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
    stripLayout(from + (to - from) * e); onStep?.();
    stripAnim = k < 1 ? requestAnimationFrame(tick) : 0;
  };
  stripAnim = requestAnimationFrame(tick);
}
function stripFollow(frac) { if (!$('#vStrip').hidden && !stripDrag) { cancelAnimationFrame(stripAnim); stripAnim = 0; stripLayout(viewerIdx + frac); } }
{
  const el = $('#vStrip');
  const STEP = VS.w + VS.gap;
  // 列の真ん中に来た写真を、上にもすぐ出す
  const sync = () => { const i = Math.max(0, Math.min(viewerList.length - 1, Math.round(stripP))); if (i !== viewerIdx && !slide) { viewerIdx = i; showViewerItem(); } };
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    cancelAnimationFrame(stripAnim); stripAnim = 0;
    stripDrag = { x: e.clientX, p: stripP, moved: false, hist: [[performance.now(), stripP]], id: e.pointerId };
    try { el.setPointerCapture(e.pointerId); } catch {}
  });
  el.addEventListener('pointermove', (e) => {
    const d = stripDrag; if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x; if (!d.moved && Math.abs(dx) < 5) return;
    d.moved = true;
    let p = d.p - dx / STEP; const n = viewerList.length - 1;
    if (p < 0) p *= 0.35; if (p > n) p = n + (p - n) * 0.35;   // 端はゴムのように重く
    stripLayout(p); sync();
    d.hist.push([performance.now(), p]); if (d.hist.length > 6) d.hist.shift();
  });
  const up = (e) => {
    const d = stripDrag; if (!d || e.pointerId !== d.id) return; stripDrag = null;
    const n = viewerList.length - 1;
    if (!d.moved) {
      const t = e.target.closest?.('.vs-t') || document.elementFromPoint(e.clientX, e.clientY)?.closest('.vs-t');
      const i = t ? +t.dataset.i : viewerIdx;
      if (i !== viewerIdx && !slide) { viewerIdx = i; showViewerItem(); }
      stripSettle(i, 280); return;
    }
    // はじいた勢いで少し進んでから、いちばん近い写真でぴたっと止まる
    const [t0, p0] = d.hist[0], [t1, p1] = d.hist[d.hist.length - 1];
    const v = t1 > t0 ? (p1 - p0) / (t1 - t0) : 0;   // 1ミリ秒あたりの枚数
    const to = Math.max(0, Math.min(n, Math.round(stripP + v * 220)));
    stripSettle(to, Math.min(520, 240 + Math.abs(to - stripP) * 40), sync);
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}
function measureViewer() {
  const v = $('#viewer'); if (v.hidden) return;
  v.style.setProperty('--vtop', $('.viewer-top', v).offsetHeight + 'px');
  v.style.setProperty('--vfoot', $('#vFoot').offsetHeight + 'px');
  if (stripTiles.length && !$('#vStrip').hidden) stripLayout(stripP);
}
window.addEventListener('resize', () => { if (!$('#viewer').hidden) measureViewer(); });

// ---------- 写真の拡大・縮小（スマホは2本指・ダブルタップ、PC はホイール・トラックパッド・ダブルクリック） ----------

// ---------- 場所つき付箋（画像はタップした場所、PDF はなぞった範囲に貼る。PDF が新しくなっても、貼った文を探して付け直す） ----------
const PIN = { id: null, list: [], mode: false, loaded: false, ver: 0, hook: null, loc: new Map() };
const pinIcon = '<svg viewBox="0 0 24 24"><path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/></svg>';
const pinKind = (it) => !it ? null : (it.type === 'image' || linkImgSrc(it)) ? 'img' : (isDrivePdf(it) || (isLink(it) && it.pdf_at)) ? 'pdf' : null;
function paintPinBtn() {
  const b = $('#vPin'), it = viewerList[viewerIdx], k = pinKind(it);
  b.hidden = !k;
  const e = $('#vPinEye'); e.hidden = !k;
  if (!k) return;
  b.innerHTML = `${pinIcon}<span>付箋</span>`;
  const off = !!store.get('pinsOff');
  e.innerHTML = `<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>${off ? '<path d="M3 3l18 18"/>' : ''}</svg><span>付箋表示</span>`;
  e.classList.toggle('off', off); e.setAttribute('aria-pressed', off ? 'false' : 'true');
  $('#viewer').classList.toggle('pins-off', off);
  $('#viewer').classList.toggle('pin-pdf', k === 'pdf');
}
async function loadPins(it) {
  PIN.id = it.id; PIN.list = []; PIN.loaded = false; PIN.loc.clear(); setPinMode(false); paintPinBtn();
  try {
    const r = await api('/api/pins?item_id=' + encodeURIComponent(it.id)); if (PIN.id !== it.id) return;
    PIN.list = r.pins || []; PIN.ver = r.ver || 0; PIN.loaded = true;
  } catch { return; }
  paintPinBtn(); pinPaint(); setTimeout(pinPaint, 400); setTimeout(pinPaint, 1400);
}
function pinPaint() { const k = pinKind(viewerList[viewerIdx]); if (k === 'img') imgPinPaint(); else if (k === 'pdf') PIN.hook?.repaint(); }
function setPinMode(on) {
  PIN.mode = on; $('#viewer').classList.toggle('pinning', on);
  let chip = $('#pinChip');
  if (!on) { chip?.remove(); PIN.hook?.mode(false); return; }
  if (!chip) { chip = document.createElement('div'); chip.id = 'pinChip'; chip.className = 'pin-chip'; chip.innerHTML = `<span>${pinKind(viewerList[viewerIdx]) === 'pdf' ? '範囲をなぞる' : '場所をタップ'}</span><button type="button" data-a="list">一覧</button><button type="button" data-a="end">終了</button>`; $('#viewer').appendChild(chip); chip.querySelector('[data-a=end]').onclick = () => setPinMode(false); chip.querySelector('[data-a=list]').onclick = () => openPinSheet(); }
  PIN.hook?.mode(true);
}
// 画像：タップした場所（画像の中の割合）に貼る
// 付箋そのものを、貼った場所に出す（押さなくても読めるように）
function pinNoteEl(p) {
  const d = document.createElement('button'); d.type = 'button'; d.className = 'pin-note c' + noteColor(p.who_name); d.dataset.id = p.id;
  d.innerHTML = `<i class="pn-dot"></i><span class="pn-t">${esc(p.body)}${(p.replies || []).length ? `<em class="pn-rc">返信 ${p.replies.length}</em>` : ''}</span>`;
  d.addEventListener('click', (e) => { e.stopPropagation(); openPinSheet(p.id); });
  return d;
}
const pinPlace = (d, left, top, W) => { d.style.left = left + 'px'; d.style.top = top + 'px'; d.classList.toggle('lf', left > W * 0.58); };
// 画像が実際に映っている範囲（枠の中に収めた後）。付箋の位置はこの範囲での割合で持つ（端末の画面比に左右されないように）
function imgShown(img, mode) {
  const r = img.getBoundingClientRect(); if (!mode) return r;   // 古い付箋は、枠全体に対する割合のまま
  const bw = img.clientWidth || r.width, bh = img.clientHeight || r.height;
  const nw = img.naturalWidth || bw, nh = img.naturalHeight || bh, sc = bw ? r.width / bw : 1, k = Math.min(bw / nw, bh / nh);
  const w = nw * k * sc, h = nh * k * sc;
  return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h };
}
function imgPinPaint() {
  const cur = $('#vStage .slide.cur'), img = $('#vStage .slide.cur > img'); if (!cur || !img) return;
  let lay = cur.querySelector('.pin-lay'); if (!lay) { lay = document.createElement('div'); lay.className = 'pin-lay'; cur.appendChild(lay); }
  const cr = cur.getBoundingClientRect(), r = img.getBoundingClientRect(); if (!r.width) return;
  const rs = imgShown(img, 1);
  const have = new Map([...lay.children].map((d) => [d.dataset.id, d]));
  // ゆいとさんが付けた古い付箋は全てスマホ。スマホの画面の割合から、画像基準の位置へ一度だけ換算して保存する
  if (state.name === 'ゆいと' && img.naturalWidth) {
    const a = img.naturalHeight / img.naturalWidth, W = 1125, H = 2268;
    for (const p of PIN.list) {
      if (p.mode || p.who_name !== 'ゆいと' || p._cv) continue; p._cv = 1;
      let x = p.x, y = p.y; const ch = W * a;
      if (ch <= H) y = (p.y * H - (H - ch) / 2) / ch; else { const cw = H / a; x = (p.x * W - (W - cw) / 2) / cw; }
      x = Math.min(1, Math.max(0, x)); y = Math.min(1, Math.max(0, y));
      api('/api/pins', { method: 'PUT', json: { id: p.id, x, y } }).then(() => { p.x = x; p.y = y; p.mode = 1; pinPaint(); }).catch(() => {});
    }
  }
  PIN.list.forEach((p, i) => {
    let d = have.get(p.id); have.delete(p.id);
    if (d && (d.querySelector('.pn-t').firstChild?.textContent !== p.body || (d.querySelector('.pn-rc') ? +d.querySelector('.pn-rc').textContent.replace(/\D/g, '') : 0) !== (p.replies || []).length)) { d.remove(); d = null; }
    if (!d) { d = pinNoteEl(p); lay.appendChild(d); }
    {
      let fx = p.x, fy = p.y;
      if (!p.mode) {   // 古い付箋はスマホで貼ったもの。スマホの画面枠（幅1125×高さ2268の比）での割合から、画像の映っている範囲での割合に直す
        const nw = img.naturalWidth || 1, nh = img.naturalHeight || 1, a = nh / nw, W = 1125, H = 2268, wc = Math.min(W, H / a), hc = a * wc;
        fx = (p.x * W - (W - wc) / 2) / wc; fy = (p.y * H - (H - hc) / 2) / hc;
      }
      pinPlace(d, rs.left - cr.left + fx * rs.width, rs.top - cr.top + fy * rs.height, cr.width);
    }
  });
  for (const d of have.values()) d.remove();
}
document.addEventListener('click', async (e) => {
  if (!(PIN.mode || PIN.moving) || pinKind(viewerList[viewerIdx]) !== 'img') return;
  const img = $('#vStage .slide.cur > img'); if (!img || e.target !== img) return;
  e.preventDefault(); e.stopPropagation();
  const r = imgShown(img, 1), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return;
  if (PIN.moving) {
    const pid = PIN.moving; PIN.moving = null;
    try { const r = await api('/api/pins', { method: 'PUT', json: { id: pid, x, y } }); const p = PIN.list.find((q) => q.id === pid); if (p) { p.x = r.x; p.y = r.y; p.mode = 1; } pinPaint(); toastMid('移しました', 900); } catch (er) { toast(er.message, 4000); }
    return;
  }
  await pinCreate({ page: 0, x, y, w: 0, h: 0, quote: '' });
}, true);
async function pinCreate(pos) {
  const it = viewerList[viewerIdx]; if (!it) return;
  const body = await dialog({ title: '', input: '', ok: '貼る', max: 1000, message: pos.quote ? pos.quote.replace(/\s+/g, ' ').slice(0, 40) : '' }); if (!body) { pinPaint(); return; }
  try { const r = await api('/api/pins', { method: 'POST', json: { item_id: it.id, body, ver: it.pdf_at || PIN.ver, ...pos } }); if (PIN.id === it.id) { PIN.list.push(r.pin); paintPinBtn(); pinPaint(); } toastMid('貼りました', 900); }
  catch (er) { toast(er.message, 4000); }
}
// 付箋への返信（文書の付箋・場所つき付箋で共通）
function repliesHtml(n) {
  const me = state.name, adm = state.role === 'admin';
  const rs = (n.replies || []).map((r) => `<div class="ns-rp" data-rid="${esc(r.id)}"><div class="ns-rpm"><b>${esc(r.who_name || '名前なし')}</b><span>${noteDt(r.at)}</span>${editedMark(r)}${r.who_name === me ? '<button class="rp-ed" type="button">編集</button>' : ''}${(r.who_name === me || adm) ? '<button class="rp-del" type="button">削除</button>' : ''}</div><div class="ns-rpb">${esc(r.body)}</div></div>`).join('');
  return `<div class="ns-rps">${rs}</div>`;
}
const REP_IC = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
const replyBtn = (n) => state.role === 'reviewer' ? '' : `<div class="ns-repw"><button class="ns-rep" type="button">${REP_IC}<span>返信</span></button></div>`;
// 返信まわりの押下を処理。処理したら true
async function replyClick(e, kind, n, reopen) {
  const t = e.target;
  if (t.closest('.ns-rep')) {
    const b = await dialog({ title: '', message: (n.body || '').replace(/\s+/g, ' ').slice(0, 40), input: '', ok: '送信', max: 1000 }); if (!b) return true;
    try { const r = await api('/api/note-replies', { method: 'POST', json: { kind, note_id: n.id, body: b } }); (n.replies ||= []).push(r.reply); reopen(); } catch (er) { toast(er.message, 4000); }
    return true;
  }
  const rp = t.closest('.ns-rp'); if (!rp) return false;
  const r = (n.replies || []).find((x) => x.id === rp.dataset.rid); if (!r) return true;
  if (t.closest('.rp-ed')) {
    const nb = await dialog({ title: '', message: r.body.replace(/\s+/g, ' ').slice(0, 40), input: r.body, ok: '保存', max: 1000 }); if (!nb || nb === r.body) return true;
    try { const x = await api('/api/note-replies', { method: 'PUT', json: { id: r.id, body: nb } }); r.body = x.body; r.edited_at = x.edited_at; reopen(); } catch (er) { toast(er.message, 4000); }
    return true;
  }
  const del = t.closest('.rp-del');
  if (del) {
    if (!del.classList.contains('arm')) { del.classList.add('arm'); del.textContent = '削除を確定'; return true; }
    try { await api('/api/note-replies?id=' + encodeURIComponent(r.id), { method: 'DELETE' }); n.replies = n.replies.filter((x) => x.id !== r.id); reopen(); } catch (er) { toast(er.message, 4000); }
    return true;
  }
  return true;
}
function openPinSheet(focusId) {
  const it = viewerList[viewerIdx]; if (!it) return;
  $('#pinSheet')?.remove();
  const sh = document.createElement('div'); sh.id = 'pinSheet'; sh.className = 'note-sheet';
  const isAdmin = state.role === 'admin', k = pinKind(it);
  const one = (p, i) => `<div class="ns-it c${noteColor(p.who_name)}${p.id === focusId ? ' on' : ''}" data-id="${esc(p.id)}"><div class="ns-q"><b>${i + 1}</b>　${p.quote ? esc(p.quote.length > 80 ? p.quote.slice(0, 80) + '…' : p.quote) : (k === 'pdf' ? `${p.page}ページ` : '画像')}${k === 'pdf' && PIN.loc.get(p.id) === null ? '<span class="ns-tab">位置不明</span>' : ''}</div><div class="ns-b">${esc(p.body)}</div>${repliesHtml(p)}${replyBtn(p)}<div class="ns-m"><b class="ns-who">${esc(p.who_name || '名前なし')}</b><span>${noteDt(p.at)}</span>${editedMark(p)}${p.who_name === state.name ? '<button class="ns-ed" type="button">編集</button>' + '' : ''}${(p.who_name === state.name || isAdmin) ? '<button class="ns-del" type="button">削除</button>' : ''}</div></div>`;
  sh.innerHTML = `<div class="ns-bg"></div><div class="ns-box"><div class="ns-head"><b></b><button class="ns-x" type="button" aria-label="閉じる">×</button></div><div class="ns-list">${PIN.list.length ? PIN.list.map(one).join('') : ''}</div></div>`;
  document.body.appendChild(sh);
  const close = () => sh.remove();
  $('.ns-bg', sh).addEventListener('click', close); $('.ns-x', sh).addEventListener('click', close);
  sh.querySelectorAll('.ns-it').forEach((el) => {
    const p = PIN.list.find((x) => x.id === el.dataset.id);
    el.addEventListener('click', async (e) => {
      if (await replyClick(e, 'pin', p, () => { pinPaint(); openPinSheet(p.id); })) return;
      if (e.target.closest('.ns-mv')) { sh.remove(); PIN.moving = p.id; toast('移す場所をタップ', 9000); return; }
      if (e.target.closest('.ns-ed')) {
        const nb = await dialog({ title: '', message: (p.quote || '').replace(/\s+/g, ' ').slice(0, 40), input: p.body, ok: '保存', max: 1000 }); if (!nb || nb === p.body) return;
        try { const r = await api('/api/pins', { method: 'PUT', json: { id: p.id, body: nb } }); p.body = r.body; p.edited_at = r.edited_at; openPinSheet(p.id); } catch (er) { toast(er.message, 4000); }
        return;
      }
      const del = e.target.closest('.ns-del');
      if (del) {
        if (!del.classList.contains('arm')) { del.classList.add('arm'); del.textContent = '削除を確定'; return; }
        try { await api('/api/pins?id=' + encodeURIComponent(p.id), { method: 'DELETE' }); PIN.list = PIN.list.filter((x) => x.id !== p.id); paintPinBtn(); pinPaint(); openPinSheet(); } catch (er) { toast(er.message, 4000); }
        return;
      }
      if (PIN.hook) PIN.hook.goto(p); else { sh.remove(); const d = $(`.pin-note[data-id="${p.id}"]`); d?.classList.add('flash'); setTimeout(() => d?.classList.remove('flash'), 1600); }
    });
  });
  sh.querySelector('.ns-it.on')?.scrollIntoView({ block: 'center' });
}
window.addEventListener('resize', () => { if (PIN.list.length) setTimeout(pinPaint, 120); });
$('#vStage').addEventListener('load', () => { if (PIN.list.length) pinPaint(); }, true);
$('#vPin').addEventListener('click', (e) => { e.currentTarget.blur(); if (!PIN.mode && store.get('pinsOff')) { store.set('pinsOff', false); paintPinBtn(); } setPinMode(!PIN.mode); });
$('#vPinEye').addEventListener('click', (e) => { e.currentTarget.blur(); const off = !store.get('pinsOff'); store.set('pinsOff', off); if (off && PIN.mode) setPinMode(false); paintPinBtn(); });
const zm = { z: 1, x: 0, y: 0 };
// 拡大する対象：画像はその画像、動画は動画の画面（操作ボタンはそのまま）
const icPrev = (it) => isLink(it) && /^icloud\//.test(it.mime || '') && !it.pdf_at && it.thumb_url ? it.thumb_url : null;
const zImg = () => { const v = viewerList[viewerIdx], t = v?.type; return (t === 'image' || (v && (linkImgSrc(v) || icPrev(v)))) ? $('#vStage .slide.cur > img') : t === 'video' ? $('#vStage .slide.cur .vp-frame iframe') : null; };
const zBox = () => vStage;   // 動画も画像と同じく、画面いっぱいまで広げて見られるように
function zoomApply() {
  const img = zImg();
  if (img) { img.style.transform = zm.z > 1.001 ? `translate(${zm.x}px, ${zm.y}px) scale(${zm.z})` : ''; img.style.transition = 'none'; if (img.tagName === 'IFRAME') img.style.transformOrigin = 'center center'; }
  $('#viewer').classList.toggle('zoomed', zm.z > 1.001);
  if (PIN.list.length) imgPinPaint();
}
function zoomReset() { zm.z = 1; zm.x = 0; zm.y = 0; zoomApply(); }
// 画像の中身が実際に表示されている大きさ（枠に収めた後）
function zContent(img) {
  if (img.tagName !== 'IMG') return { w: img.clientWidth, h: img.clientHeight };
  const bw = img.clientWidth, bh = img.clientHeight, nw = img.naturalWidth || bw, nh = img.naturalHeight || bh;
  const k = Math.min(bw / nw, bh / nh);
  return { w: nw * k, h: nh * k };
}
// 拡大した画像は画面全体まで広げて見られる（端まで動かせる）
function zoomClamp() {
  const img = zImg(); if (!img) return;
  const st = zBox(img).getBoundingClientRect(), sl = img.parentElement.getBoundingClientRect();
  const c = zContent(img);
  const offX = (sl.left + sl.width / 2) - (st.left + st.width / 2), offY = (sl.top + sl.height / 2) - (st.top + st.height / 2);
  const mx = (c.w * zm.z - st.width) / 2, my = (c.h * zm.z - st.height) / 2;
  zm.x = mx > 0 ? Math.max(-offX - mx, Math.min(-offX + mx, zm.x)) : -offX;
  zm.y = my > 0 ? Math.max(-offY - my, Math.min(-offY + my, zm.y)) : -offY;
}
// 画面上の点（clientX, clientY）を中心に倍率を変える
function zoomTo(nz, cx, cy) {
  if (!zImg()) return;
  const sl = zImg().parentElement.getBoundingClientRect();
  const px = (cx ?? sl.left + sl.width / 2) - (sl.left + sl.width / 2), py = (cy ?? sl.top + sl.height / 2) - (sl.top + sl.height / 2);
  nz = Math.max(1, Math.min(6, nz));
  const k = nz / zm.z;
  zm.x = px - (px - zm.x) * k; zm.y = py - (py - zm.y) * k; zm.z = nz;
  if (nz <= 1.001) { zm.z = 1; zm.x = 0; zm.y = 0; }
  zoomClamp(); zoomApply();
}
const zoomToggle = (cx, cy) => (zm.z > 1.001 ? zoomTo(1) : zoomTo(2.5, cx, cy));

let touch = null, pinch = null, panT = null, tapTimer = null, lastTap = 0;
const vStage = $('#vStage');
vStage.addEventListener('touchstart', (e) => {
  touch = null;
  if (e.touches.length === 2 && zImg()) {
    // 2本指：拡大・縮小
    if (slide) endSlide(0);
    const [a, b] = e.touches;
    pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: zm.z };
    return;
  }
  if (slide && !touch) endSlide(0);   // 途中で止まったスライドがあれば戻す
  if (e.touches.length !== 1 || slide || e.target.closest('.vp-ui, .vp-big, .pdf-bar, button, a, input')) return;
  const pp = e.target.closest('.pdf-pages, .dv-scroll');
  if (zm.z > 1.001) { panT = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), moved: false }; return; }   // 拡大中は1本指で動かす
  // 横に流れる PDF は、端まで来るまでは PDF を動かし、端からさらに引っぱったら次のものへ
  touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), dx: 0, on: false, pp: pp && pp.scrollWidth > pp.clientWidth + 2 ? pp : null };
}, { passive: true });
window.addEventListener('touchmove', (e) => {
  if (!touch && !pinch && !panT) return;
  if (pinch && e.touches.length === 2) {
    e.preventDefault();
    const [a, b] = e.touches;
    zoomTo(pinch.z * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch.d, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    return;
  }
  if (panT && e.touches.length === 1) {
    e.preventDefault();
    const t = e.touches[0];
    zm.x += t.clientX - panT.x; zm.y += t.clientY - panT.y; panT.x = t.clientX; panT.y = t.clientY; panT.moved = true;
    zoomClamp(); zoomApply();
    return;
  }
  if (!touch) return;
  if (e.touches.length !== 1) { if (touch.on) endSlide(0); touch = null; return; }
  const dx = e.touches[0].clientX - touch.x, dy = e.touches[0].clientY - touch.y;
  if (!touch.on) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    if (Math.abs(dy) > Math.abs(dx)) { touch = null; return; }
    if (touch.pp) {
      const pp = touch.pp, max = pp.scrollWidth - pp.clientWidth, sl = Math.abs(pp.scrollLeft);   // 右から左に読む PDF は scrollLeft がマイナスになる
      const rtl = getComputedStyle(pp).direction === 'rtl';
      const canGo = (dx < 0) !== rtl ? sl < max - 2 : sl > 2;
      if (canGo) { touch = null; return; }
    }
    if (!beginSlide()) { touch = null; return; }
    touch.on = true; touch.x = e.touches[0].clientX; touch.t = Date.now();
  }
  e.preventDefault();
  touch.dx = e.touches[0].clientX - touch.x;
  dragSlide(touch.dx);
}, { passive: false });
// 写真のタップ：1回 → 全画面の切り替え、2回すばやく → 拡大・元に戻す
function imageTap(x, y) {
  if (viewerList[viewerIdx]?.type !== 'image' && !icPrev(viewerList[viewerIdx])) return;
  const now = Date.now();
  if (now - lastTap < 300) { clearTimeout(tapTimer); lastTap = 0; zoomToggle(x, y); return; }
  lastTap = now;
  tapTimer = setTimeout(() => toggleFullscreen(), 300);
}
const touchDone = (e) => {
  if (pinch) { if (!e?.touches?.length) pinch = null; return; }
  if (panT) {
    const p = panT; panT = null;
    if (!p.moved && Date.now() - p.t < 300) imageTap(p.x, p.y);
    return;
  }
  if (!touch) return;
  const t = touch; touch = null;
  if (!t.on) {
    if (Date.now() - t.t < 300) imageTap(t.x, t.y);
    return;
  }
  const v = t.dx / Math.max(1, Date.now() - t.t), W = vStage.clientWidth;   // 速くはじいたときも次へ
  let dir = 0;
  if (t.dx < -W * 0.22 || (v < -0.4 && t.dx < -20)) dir = 1;
  if (t.dx > W * 0.22 || (v > 0.4 && t.dx > 20)) dir = -1;
  if ((dir > 0 && viewerIdx >= viewerList.length - 1) || (dir < 0 && viewerIdx <= 0)) dir = 0;
  endSlide(dir);
};
// 指を置いた絵が途中で入れ替わっても（画質の切り替えなど）、離したことを必ず受け取れるよう、画面全体で受け取る
window.addEventListener('touchend', (e) => { if (touch || pinch || panT) touchDone(e); });
window.addEventListener('touchcancel', () => { if (touch?.on || slide) endSlide(0); touch = null; pinch = null; panT = null; });
// PC：ホイール・トラックパッドで拡大、ダブルクリックで拡大／元に戻す、拡大中はドラッグで移動
vStage.addEventListener('wheel', (e) => {
  if (!zImg() || (viewerList[viewerIdx]?.type === 'video' && !e.ctrlKey)) return;
  e.preventDefault();
  const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025));
  zoomTo(zm.z * f, e.clientX, e.clientY);
}, { passive: false });
vStage.addEventListener('dblclick', (e) => { if (zImg() && (viewerList[viewerIdx]?.type === 'image' || linkImgSrc(viewerList[viewerIdx]) || icPrev(viewerList[viewerIdx])) && !matchMedia('(hover: none)').matches) zoomToggle(e.clientX, e.clientY); });
let mDrag = null;
vStage.addEventListener('mousedown', (e) => { if (zm.z > 1.001 && zImg() && e.button === 0) { e.preventDefault(); mDrag = { x: e.clientX, y: e.clientY }; vStage.classList.add('dragging'); } });
window.addEventListener('mousemove', (e) => { if (!mDrag) return; zm.x += e.clientX - mDrag.x; zm.y += e.clientY - mDrag.y; mDrag.x = e.clientX; mDrag.y = e.clientY; zoomClamp(); zoomApply(); });
window.addEventListener('mouseup', () => { if (mDrag) { mDrag = null; vStage.classList.remove('dragging'); } });
// Mac の Safari：トラックパッドの2本指ピンチで画面全体が拡大されてズレないように、アプリの拡大に使う
let gz = null;
document.addEventListener('gesturestart', (e) => {
  e.preventDefault();
  if (!$('#viewer').hidden && zImg()) gz = { z: zm.z, x: e.clientX, y: e.clientY };
}, { passive: false });
document.addEventListener('gesturechange', (e) => { e.preventDefault(); if (gz) zoomTo(gz.z * e.scale, gz.x, gz.y); }, { passive: false });
document.addEventListener('gestureend', (e) => { e.preventDefault(); gz = null; }, { passive: false });

// ---------- 共有メニューから受け取ったリンク（Android） ----------
function readShareParams() {
  if (location.pathname !== '/share') return null;
  const q = new URLSearchParams(location.search);
  const text = [q.get('url'), q.get('text'), q.get('title')].filter(Boolean).join(' ');
  const m = text.match(/https?:\/\/\S+/);
  history.replaceState(null, '', '/' + (store.get('lastFolder') ? '#/f/' + store.get('lastFolder') : ''));
  return m ? m[0] : text.trim() || null;
}
function handleSharedLink(link) {
  if (parseYouTubeId(link)) { linkVideoSheet(link); toast('共有された動画を、現在のフォルダに登録できます'); }
  else addLink(link);
}

// ---------- はじめに ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
state.pendingShare = readShareParams();
if (!location.hash && store.get('lastFolder') && !state.pendingShare) history.replaceState(null, '', folderHash(store.get('lastFolder')));
if (state.token) start(); else showLogin();

// iPhone：画面全体が拡大されて戻せなくなるのを防ぐ（写真の拡大などはアプリ側で行う）
['gesturestart', 'gesturechange'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }));
document.addEventListener('dblclick', (e) => { if (matchMedia('(pointer: coarse)').matches && !e.target.closest('input, textarea')) e.preventDefault(); }, { passive: false });


// ---------- Cosense をアプリの中で読む・書く ----------
const cs = { stack: [], q: '' };
function csPanel() {
  let p = $('#csPanel');
  if (p) return p;
  p = document.createElement('div'); p.id = 'csPanel'; p.className = 'cs-panel'; p.hidden = true;
  p.innerHTML = `<div class="cs-head"><button class="icon-btn" id="csBack" aria-label="戻る"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><div class="cs-title" id="csTitle">Cosense</div><button class="btn ghost cs-act" id="csAct"></button></div><div class="cs-body" id="csBody"></div>`;
  document.body.appendChild(p);
  $('#csBack', p).addEventListener('click', (e) => { e.currentTarget.blur(); csBack(); });
  $('#csAct', p).addEventListener('click', (e) => { e.currentTarget.blur(); const f = $('#csAct', p)._fn; if (f) f(); });
  p.addEventListener('click', (e) => {
    const a = e.target.closest('[data-cs]'); if (!a) return;
    e.preventDefault(); csOpen(a.dataset.cs);
  });
  return p;
}
const csSetHead = (title, act, fn) => { const p = csPanel(); $('#csTitle', p).textContent = title; const b = $('#csAct', p); b.hidden = !act; b.textContent = act || ''; b._fn = fn; };
async function openCosense(title = null) {
  let info;
  try { info = await api('/api/cosense'); } catch (e) { toast(e.offline ? 'オフラインのため開けません' : e.message); return; }
  if (!info.ready) { if (state.role === 'admin') cosenseSheet(); else toast('Cosense はまだ連携されていません'); return; }
  cs.project = info.project;
  const p = csPanel(); p.hidden = false; document.body.classList.add('cs-open');
  cs.stack = [];
  title ? csOpen(title) : csList();
}
function csClose() { const p = $('#csPanel'); if (p) p.hidden = true; document.body.classList.remove('cs-open'); }
function csBack() {
  if ($('#csText')) { const t = cs.stack.pop(); if (cs.isNew) { cs.isNew = false; const prev = cs.stack.pop(); prev ? csOpen(prev) : csList(); } else csOpen(t); return; }
  cs.stack.pop();
  const prev = cs.stack.pop();
  if (prev === undefined) { csClose(); return; }
  prev === null ? csList() : csOpen(prev);
}
async function csList() {
  cs.stack.push(null);
  csSetHead(cs.project, '新規', csNew);
  const body = $('#csBody');
  body.innerHTML = `<div class="cs-search"><input id="csQ" type="search" placeholder="ページを検索" value="${esc(cs.q)}" autocomplete="off"></div><div class="cs-list" id="csList">${'<div class="cs-item sk"></div>'.repeat(6)}</div>`;
  const q = $('#csQ', body);
  let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { cs.q = q.value.trim(); csLoad(); }, 350); });
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { clearTimeout(t); cs.q = q.value.trim(); q.blur(); csLoad(); } });
  csLoad();
}
async function csLoad() {
  const box = $('#csList'); if (!box) return;
  let d;
  try { d = await api('/api/cosense/pages' + (cs.q ? '?q=' + encodeURIComponent(cs.q) : '')); }
  catch (e) { box.innerHTML = `<div class="empty"><h2>読み込めませんでした</h2><p>${esc(e.message)}</p></div>`; return; }
  if (!$('#csList')) return;
  box.innerHTML = d.pages.length ? d.pages.map((x) => `<button class="cs-item" data-cs="${esc(x.title)}">${x.image ? `<img src="${esc(csImg(x.image))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span class="cs-t">${esc(x.title)}</span><span class="cs-d">${esc(x.desc || '')}</span></button>`).join('')
    : '<div class="empty"><h2>ページがありません</h2></div>';
}
const csImg = (u) => { const g = String(u).match(/^https?:\/\/(?:i\.)?gyazo\.com\/([0-9a-f]{32})/); return g ? `https://gyazo.com/${g[1]}/max_size/1000` : u; };
function csInline(t) {
  let out = '', i = 0;
  const re = /\[([^\[\]]+)\]|(https?:\/\/[^\s\]]+)|(^|\s)#([^\s#]+)/g;
  let m;
  while ((m = re.exec(t))) {
    out += esc(t.slice(i, m.index)); i = re.lastIndex;
    if (m[2]) { out += `<a href="${esc(m[2])}" target="_blank" rel="noopener">${esc(m[2])}</a>`; continue; }
    if (m[4] !== undefined) { out += esc(m[3]) + `<a href="#" class="cs-link" data-cs="${esc(m[4])}">#${esc(m[4])}</a>`; continue; }
    const v = m[1];
    const deco = v.match(/^([*\/\-_!]+)\s+(.*)$/);
    if (deco) { const k = deco[1]; let h = csInline(deco[2]); if (k.includes('*')) h = `<strong class="${k.length > 1 ? 'big' : ''}">${h}</strong>`; if (k.includes('/')) h = `<em>${h}</em>`; if (k.includes('-')) h = `<s>${h}</s>`; out += h; continue; }
    const u = v.match(/https?:\/\/\S+/);
    if (u) {
      const href = u[0], label = v.replace(href, '').trim();
      if (!label && (/\.(png|jpe?g|gif|webp)(\?|$)/i.test(href) || /gyazo\.com\/[0-9a-f]{32}/.test(href))) out += `<img class="cs-img" src="${esc(csImg(href))}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
      else out += `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(label || href)}</a>`;
      continue;
    }
    out += `<a href="#" class="cs-link" data-cs="${esc(v)}">${esc(v)}</a>`;
  }
  return out + esc(t.slice(i));
}
function csRender(lines) {
  let code = false;
  return lines.slice(1).map((ln) => {
    const ind = (ln.match(/^[ \t　]*/) || [''])[0].length, txt = ln.slice(ind);
    if (code) { if (ind === 0 && txt) code = false; else return `<div class="cs-code">${esc(ln)}</div>`; }
    if (/^code:/.test(txt)) { code = true; return `<div class="cs-code cap">${esc(txt.slice(5))}</div>`; }
    if (!txt) return '<div class="cs-line">&nbsp;</div>';
    return `<div class="cs-line${ind ? ' li' : ''}" style="padding-left:${ind * 18}px">${csInline(txt)}</div>`;
  }).join('');
}
async function csOpen(title) {
  cs.stack.push(title);
  csSetHead(title, '編集', null);
  const body = $('#csBody');
  body.innerHTML = '<div class="cs-page"><div class="cs-line sk"></div><div class="cs-line sk"></div><div class="cs-line sk"></div></div>';
  body.scrollTop = 0;
  let d;
  try { d = await api('/api/cosense/page?title=' + encodeURIComponent(title)); }
  catch (e) { body.innerHTML = `<div class="empty"><h2>読み込めませんでした</h2><p>${esc(e.message)}</p></div>`; return; }
  if (cs.stack[cs.stack.length - 1] !== title) return;
  const lines = d.lines?.length ? d.lines : [title];
  csSetHead(d.title || title, '編集', () => csEdit(d.title || title, lines.slice(1).join('\n')));
  body.innerHTML = `<div class="cs-page"><h1 class="cs-h">${esc(d.title || title)}</h1>${d.exists === false ? '<div class="empty"><h2>まだ書かれていません</h2></div>' : csRender(lines)}</div>`;
}
function csEdit(title, text) {
  csSetHead(title, '保存', async () => {
    const b = $('#csAct'); b.disabled = true;
    try {
      await api('/api/cosense/page', { method: 'PUT', json: { title, text: $('#csText').value } });
      b.disabled = false; toast('Cosense に保存しました');
      cs.stack.pop(); cs.isNew = false; csOpen(title);
    } catch (e) { b.disabled = false; toast(e.offline ? 'オフラインのため保存できません' : e.message); }
  });
  $('#csBody').innerHTML = `<div class="cs-edit"><div class="cs-h">${esc(title)}</div><textarea id="csText" spellcheck="false">${esc(text)}</textarea></div>`;
  const ta = $('#csText'); ta.focus();
}
async function csNew() {
  const title = await dialog({ title: '新しいページ', input: '', ok: '次へ' });
  if (!title) return;
  cs.stack.push(title); cs.isNew = true;
  csEdit(title, '');
}

// ---------- Cosense ドキュメント（Google ドキュメントのように、アプリの中で書く。中身は Cosense のページ） ----------
async function createCsDoc() {
  if (!state.config.cosenseReady) { if (state.role === 'admin') { toast('先に Cosense を連携してください'); cosenseSheet(); } else toast('Cosense はまだ連携されていません', 4000); return; }
  const name = await dialog({ title: '新しい Cosense ドキュメント', input: '', ok: '次へ' });
  if (!name) return;
  await new Promise((r) => askVis(r));
  try {
    const r = await api('/api/cosense/docs', { method: 'POST', json: { title: String(name).normalize('NFKC').trim(), ...destNow() } });
    load(); openDoc(r.item);
  } catch (e) { toast(e.offline ? 'オフラインのため、電波があるときに作ってください' : e.message, 5000); }
}
const doc = { it: null, timer: null, saving: false, dirty: false, last: '', tab: null, tabs: [], notes: [], main: { name: '', hidden: false } };
const dTitle = () => doc.tab || doc.it.host_id;
// 読む画面（ビューア）の文書。タブの切り替えと付箋はここ
const vw = { it: null, tab: null, tabs: [], main: { name: '', hidden: false }, notes: [], author: null, body: null, box: null };
const vTitle = () => vw.tab || vw.it.host_id;
// Cosense の1行 → 編集画面の HTML
// 文字の飾り（Cosense の [記号 文字] の記法。色・フォントなどは記号ごとに決めて、Cosense 側は CSS で同じ見た目にする）
const DD = {
  color: { '!': '赤', '#': '青', '%': '緑', '&': 'オレンジ', '+': '紫', "'": 'グレー' },
  font: { '{': '明朝', '}': '等幅' },
  mark: { '~': '黄色' },
  align: { '|': '中央', '>': '右' },
};
const DD_CAT = {}; for (const [c, m] of Object.entries(DD)) for (const k of Object.keys(m)) DD_CAT[k] = c;
const DECO_RE = /^([*\/\-_!#%&+'.{}~|>]+)\s+([\s\S]*)$/;
function docInline(t) {
  let out = '', i = 0, m;
  const re = /\[([^\[\]]+)\]|(https?:\/\/[^\s\]]+)/g;
  while ((m = re.exec(t))) {
    out += esc(t.slice(i, m.index)); i = re.lastIndex;
    if (m[2]) { out += `<a href="${esc(m[2])}">${esc(m[2])}</a>`; continue; }
    const v = m[1], deco = v.match(DECO_RE);
    if (deco) {
      const k = deco[1]; let h = docInline(deco[2]);
      const stars = (k.match(/\*/g) || []).length;
      if (k.includes('/')) h = `<i>${h}</i>`;
      if (k.includes('-')) h = `<s>${h}</s>`;
      if (k.includes('_')) h = `<u>${h}</u>`;
      if (stars === 1) h = `<b>${h}</b>`;
      for (const ch of k) if (DD_CAT[ch]) h = `<span class="dd" data-cat="${DD_CAT[ch]}" data-v="${esc(ch)}">${h}</span>`;
      if (stars >= 2) h = `<span class="dd" data-cat="size" data-v="${'*'.repeat(stars)}">${h}</span>`;
      else if (k.includes('.')) h = `<span class="dd" data-cat="size" data-v=".">${h}</span>`;
      out += h; continue;
    }
    const u = v.match(/https?:\/\/\S+/);
    if (u) {
      const href = u[0], label = v.replace(href, '').trim();
      if (!label && (/\.(png|jpe?g|gif|webp)(\?|$)/i.test(href) || /gyazo\.com\/[0-9a-f]{32}/.test(href))) out += `<img class="d-img" data-src="${esc(href)}" src="${esc(csImg(href))}" alt="" contenteditable="false" referrerpolicy="no-referrer">`;
      else out += `<a href="${esc(href)}">${esc(label || href)}</a>`;
      continue;
    }
    out += `<a class="d-pg" data-cs="${esc(v)}">${esc(v)}</a>`;
  }
  return out + esc(t.slice(i));
}
function docToHtml(lines) {
  const body = lines.slice(1);
  if (!body.length || (body.length === 1 && !body[0])) return '<div class="ln" data-i="0"><br></div>';
  return body.map((ln) => {
    const ind = (ln.match(/^[ \t　]*/) || [''])[0].length, txt = ln.slice(ind);
    const h = txt.match(/^\[(\*{2,})\s+([^\[\]]*)\]$/);
    if (h) return `<div class="ln h${h[1].length > 2 ? '1' : '2'}" data-i="${ind}">${esc(h[2]) || '<br>'}</div>`;
    // 配置（中央・右）は行ごと。Cosense では各まとまりに同じ記号を付けて表す
    let html = txt ? docInline(txt) : '<br>', al = '';
    if (html.includes('data-cat="align"')) {
      const tmp = document.createElement('div'); tmp.innerHTML = html;
      for (const a of [...tmp.querySelectorAll('.dd[data-cat="align"]')]) { al = al || a.dataset.v; a.replaceWith(...a.childNodes); }
      html = tmp.innerHTML;
    }
    return `<div class="ln" data-i="${ind}"${al ? ` data-al="${esc(al)}"` : ''}>${html}</div>`;
  }).join('');
}
// 編集画面 → Cosense の行（同じ飾りの文字をひとまとめにして [記号 文字] にする）
function ddStyle(st, el) {
  const s2 = { ...st }, tag = el.tagName;
  if (tag === 'B' || tag === 'STRONG' || (tag === 'SPAN' && /bold|[6-9]00/.test(el.style.fontWeight))) s2.b = 1;
  if (tag === 'I' || tag === 'EM') s2.i = 1;
  if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') s2.s = 1;
  if (tag === 'U') s2.u = 1;
  if (el.classList?.contains('dd')) s2[el.dataset.cat] = el.dataset.v || '';
  return s2;
}
function ddChars(st) {
  const size = st.size || '';
  return ((size.startsWith('*') ? size : st.b ? '*' : '') + (size === '.' ? '.' : '') + (st.i ? '/' : '') + (st.s ? '-' : '') + (st.u ? '_' : '') + (st.color || '') + (st.font || '') + (st.mark || '') + (st.align || '')) || null;
}
function docInlineOut(node, base = {}) {
  let out = '', run = null, buf = '';
  const flush = () => { if (buf) out += run && buf.trim() ? `[${run} ${buf}]` : buf; buf = ''; };
  const push = (t, d) => { if (d !== run) { flush(); run = d; } buf += t; };
  const walk = (n, st) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { const t = c.nodeValue.replace(/ /g, ' ').replace(/\n/g, ''); if (t) push(t, ddChars(st)); continue; }
      if (c.nodeType !== 1 || c.tagName === 'BR') continue;
      if (c.tagName === 'IMG') { flush(); run = null; const u = c.dataset.src || c.getAttribute('src'); if (u) out += `[${u}]`; continue; }
      if (c.tagName === 'A') {
        flush(); run = null;
        const t = c.textContent.trim();
        if (c.dataset.cs !== undefined) out += t ? `[${t}]` : '';
        else { const h = c.getAttribute('href') || ''; out += !h ? t : (t && t !== h ? `[${h} ${t}]` : h); }
        continue;
      }
      walk(c, ddStyle(st, c));
    }
  };
  walk(node, base);
  flush();
  return out;
}
const BLOCK = /^(DIV|P|H[1-6]|LI|UL|OL|BLOCKQUOTE|PRE|SECTION)$/;
function docToLines(ed) {
  const out = [];
  const walk = (parent, baseInd) => {
    let buf = null;
    const flush = () => { if (buf !== null) { out.push(' '.repeat(baseInd) + buf); buf = null; } };
    for (const n of parent.childNodes) {
      if (n.nodeType === 1 && BLOCK.test(n.tagName)) {
        flush();
        const ind = n.dataset?.i !== undefined ? +n.dataset.i : baseInd + (n.tagName === 'LI' ? 1 : 0);
        if ([...n.children].some((c) => BLOCK.test(c.tagName))) { walk(n, ind); continue; }
        const t = docInlineOut(n, n.dataset?.al ? { align: n.dataset.al } : {});
        const hd = n.classList.contains('h1') ? '***' : n.classList.contains('h2') || /^H[1-3]$/.test(n.tagName) ? '**' : '';
        out.push(' '.repeat(ind) + (hd && t.trim() ? `[${hd} ${t.replace(/\[\*+ ([^\]]*)\]/g, '$1')}]` : t));
      } else {
        const t = n.nodeType === 3 ? n.nodeValue.replace(/ /g, ' ') : docInlineOut({ childNodes: [n] });
        buf = (buf || '') + t;
      }
    }
    flush();
  };
  walk(ed, 0);
  while (out.length > 1 && !out[out.length - 1].trim()) out.pop();
  return out;
}
function docPanel() {
  let p = $('#docPanel');
  if (p) return p;
  p = document.createElement('div'); p.id = 'docPanel'; p.className = 'doc-panel'; p.hidden = true;
  p.innerHTML = `
    <div class="doc-head"><button class="icon-btn" id="docBack" aria-label="閉じる"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
      <div class="doc-title" id="docTitle"></div><span class="doc-st" id="docSt"></span></div>
    <div class="doc-tabs" id="docTabs"></div>
    <div class="doc-tools" id="docTools">
      <button data-t="h1"><b>大見出し</b></button><button data-t="h2"><b>見出し</b></button><button data-t="p">本文</button>
      <i></i><button data-t="bold" aria-label="太字"><b>B</b></button><button data-t="italic" aria-label="斜体"><i>I</i></button><button data-t="strike" aria-label="取り消し線"><s>S</s></button><button data-t="u" aria-label="下線"><u>U</u></button>
      <i></i><button data-t="size">サイズ</button><button data-t="color" class="dt-color">色<span></span></button><button data-t="mark">マーカー</button><button data-t="font">フォント</button><button data-t="align">配置</button>
      <i></i><button data-t="in" aria-label="字下げ"><svg viewBox="0 0 24 24"><path d="M4 6h16M10 12h10M10 18h10M4 10l3 2-3 2"/></svg></button><button data-t="out" aria-label="字下げを戻す"><svg viewBox="0 0 24 24"><path d="M4 6h16M10 12h10M10 18h10M7 10l-3 2 3 2"/></svg></button>
      <i></i><button data-t="link" aria-label="リンク">${ICON.link}</button><button data-t="img" aria-label="画像">${ICON.image.replace('type-ic image', '')}</button>
    </div>
    <div class="doc-scroll"><div class="doc-page"><h1 class="doc-h" id="docH"></h1><div class="doc-ed" id="docEd" contenteditable="true" spellcheck="false"></div></div></div>`;
  document.body.appendChild(p);
  const ed = $('#docEd', p);
  docZoomSetup(p);
  $('#docBack', p).addEventListener('click', (e) => { e.currentTarget.blur(); closeDoc(); });
  ed.addEventListener('input', (e) => {
    if (e.inputType === 'insertParagraph') { const l = curLine(); if (l && !l.textContent.trim()) l.classList.remove('h1', 'h2'); }
    docDirty();
  });
  ed.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') { e.preventDefault(); indentLines(e.shiftKey ? -1 : 1); }
    if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); docSave(); }
  });
  ed.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a || !(e.metaKey || e.ctrlKey || !document.activeElement || document.activeElement !== ed)) return;
    e.preventDefault();
    if (a.dataset.cs !== undefined) openCosense(a.dataset.cs); else window.open(a.href, '_blank', 'noopener');
  });
  ed.addEventListener('paste', (e) => {
    const t = e.clipboardData?.getData('text/plain');
    if (t == null) return;
    e.preventDefault();
    const lines = t.replace(/\r/g, '').split('\n');
    if (lines.length === 1) { document.execCommand('insertText', false, t); return; }
    document.execCommand('insertHTML', false, lines.map((l) => esc(l)).join('<br>'));
    setTimeout(() => { normalizeBr(ed); docDirty(); }, 0);
  });
  $('#docTools', p).addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  $('#docTools', p).addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-t]'); if (!b) return;
    const t = b.dataset.t;
    if (t === 'bold' || t === 'italic' || t === 'strike' || t === 'u') { document.execCommand(t === 'strike' ? 'strikeThrough' : t === 'u' ? 'underline' : t); docDirty(); return; }
    if (DD_MENU[t]) { ddMenu(b, t); return; }
    docSnap(true);
    if (t === 'h1' || t === 'h2' || t === 'p') { for (const l of selLines()) { l.classList.remove('h1', 'h2'); if (t !== 'p') l.classList.add(t); } docDirty(); return; }
    if (t === 'in' || t === 'out') { indentLines(t === 'in' ? 1 : -1); return; }
    if (t === 'link') {
      const sel = getSelection(), range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null, txt = sel.toString();
      const v = await dialog({ title: 'リンク', input: txt && !/^https?:/.test(txt) ? '' : '', ok: '追加' });
      if (!v) return;
      ed.focus(); if (range) { sel.removeAllRanges(); sel.addRange(range); }
      const url = String(v).trim();
      if (/^https?:\/\//.test(url)) document.execCommand('insertHTML', false, `<a href="${esc(url)}">${esc(txt || url)}</a>`);
      else document.execCommand('insertHTML', false, `<a class="d-pg" data-cs="${esc(url)}">${esc(url)}</a>`);
      docDirty(); return;
    }
    if (t === 'img') {
      const sel = getSelection(), range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = async () => {
        const f0 = inp.files[0]; if (!f0) return;
        const iac = busyToast('画像を送っています…');
        try {
          const f = await toJpegIfHeic(f0).catch(() => f0);
          const fd = new FormData(); fd.append('file', f, f.name || 'image');
          const r = await api('/api/cosense/image', { method: 'POST', body: fd, signal: iac.signal });
          ed.focus(); if (range) { sel.removeAllRanges(); sel.addRange(range); }
          document.execCommand('insertHTML', false, `<img class="d-img" data-src="${esc(r.url)}" src="${esc(csImg(r.url))}" alt="" contenteditable="false" referrerpolicy="no-referrer">`);
          toast('画像を入れました'); docDirty();
        } catch (ex) { if (!ex.canceled) toast(ex.offline ? 'オフラインのため送れません' : ex.message); }
      };
      inp.click();
    }
  });
  return p;
}
function normalizeBr(ed) {
  // 貼り付けで1つの行に入った改行を、行に分ける
  for (const l of [...ed.querySelectorAll('.ln')]) {
    if (!l.querySelector('br') || l.childNodes.length === 1) continue;
    const parts = []; let cur = document.createElement('div');
    for (const n of [...l.childNodes]) { if (n.nodeName === 'BR') { parts.push(cur); cur = document.createElement('div'); } else cur.appendChild(n); }
    parts.push(cur);
    for (const pt of parts) { pt.className = 'ln'; pt.dataset.i = l.dataset.i || '0'; if (!pt.childNodes.length) pt.innerHTML = '<br>'; }
    l.replaceWith(...parts);
  }
}
function curLine() {
  const sel = getSelection(); if (!sel.rangeCount) return null;
  let n = sel.anchorNode; const ed = $('#docEd');
  while (n && n.parentNode !== ed) n = n.parentNode;
  if (n && n.nodeType === 3) { const d = document.createElement('div'); d.className = 'ln'; d.dataset.i = '0'; n.replaceWith(d); d.appendChild(n); return d; }
  if (n && !n.classList.contains('ln')) { n.classList.add('ln'); n.dataset.i ||= '0'; }
  return n;
}
function selLines() {
  const ed = $('#docEd'), sel = getSelection(); if (!sel.rangeCount) return [];
  const r = sel.getRangeAt(0);
  const ls = [...ed.children].filter((l) => r.intersectsNode(l));
  return ls.length ? ls : [curLine()].filter(Boolean);
}
function indentLines(d) {
  docSnap(true);
  for (const l of selLines()) { l.classList.add('ln'); l.dataset.i = String(Math.max(0, Math.min(8, (+l.dataset.i || 0) + d))); }
  docDirty();
}
function docStatus(t) { const s = $('#docSt'); if (s) s.textContent = t; }
function docDirty() { doc.dirty = true; docStatus('編集中'); clearTimeout(doc.timer); doc.timer = setTimeout(docSave, 1500); }
async function docSave() {
  clearTimeout(doc.timer);
  if (!doc.it || doc.saving) { if (doc.saving) doc.timer = setTimeout(docSave, 800); return; }
  const ed = $('#docEd'); if (!ed) return; const text = docToLines(ed).join('\n');
  if (text === doc.last) { doc.dirty = false; docStatus('保存済み'); return; }
  const it = doc.it, tb = doc.tab, ttl = dTitle();
  doc.saving = true; docStatus('保存中');
  try { await api('/api/cosense/page', { method: 'PUT', json: { title: ttl, text, item_id: it.id, log: !doc.logged, tab: !!tb } }); doc.logged = true; if (doc.it === it && doc.tab === tb) { doc.last = text; doc.dirty = false; docStatus('保存済み'); } if (!tb && !doc.tabs.length) csSetPreview(it.id, text); }
  catch (e) { docStatus('保存できません'); toast(e.offline ? 'オフラインのため保存できません。電波が戻ったら自動で保存します' : e.message, 4000); doc.timer = setTimeout(docSave, 8000); }
  finally { doc.saving = false; }
}
async function openDoc(it) {
  if (!it.host_id) { toast('この文書は開けません'); return; }
  const p = docPanel(), ed = $('#docEd', p);
  doc.it = it; doc.dirty = false; doc.last = ''; doc.logged = false; doc.tab = null; doc.tabs = []; doc.main = { name: '', hidden: false }; try { const c = JSON.parse(store.get('tabs.' + it.id) || 'null'); if (c) { doc.tabs = c.tabs || []; doc.main = c.main || doc.main; } } catch {} paintTabs(); $('#docH', p).hidden = false; loadTabs(it);
  $('#docTitle', p).textContent = it.name; $('#docH', p).textContent = doc.main.name || it.host_id; docStatus('');
  ed.innerHTML = '<div class="ln sk"></div><div class="ln sk"></div><div class="ln sk"></div>'; ed.contentEditable = 'false';
  if (p.hidden) pushOverlay('doc');
  p.hidden = false; document.body.classList.add('doc-open');
  try { markViewed(it.id); } catch {}
  try {
    const d = await api('/api/cosense/page?title=' + encodeURIComponent(it.host_id) + '&item_id=' + encodeURIComponent(it.id));
    if (doc.it !== it) return;
    docZoom(1);
    ed.innerHTML = docToHtml(d.lines?.length ? d.lines : [it.host_id]);
    dHist.back = []; dHist.fwd = []; dHist.lastAt = 0;
    ed.contentEditable = 'true';
    doc.last = docToLines(ed).join('\n');
    docStatus('保存済み');
  } catch (e) { ed.innerHTML = `<div class="empty"><h2>読み込めませんでした</h2><p>${esc(e.message)}</p></div>`; }
}
// ---- 文書のタブ（Cosense の「文書名／タブ名」のページ） ----
function paintTabs() {
  const el = $('#docTabs'); if (!el) return;
  const cur = doc.tab;
  el.innerHTML = (doc.main.hidden ? '' : `<button data-tab="" class="${cur ? '' : 'on'}">${esc(doc.main.name || '本文')}</button>`) + doc.tabs.map((t) => `<button data-tab="${esc(t.title)}" class="${cur === t.title ? 'on' : ''}">${esc(t.name)}</button>`).join('') + '<button data-add="1" class="add" aria-label="タブ追加">＋</button>' + '<button data-ren="1" class="act">名前</button><button data-hide="1" class="act">非表示</button>';
  el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { b.blur(); if (b.dataset.add) addTab(); else if (b.dataset.ren) renameTab(); else if (b.dataset.hide) hideTab(b); else switchTab(b.dataset.tab || null); }));
}
async function loadTabs(it) {
  try {
    const d = await api('/api/cosense/tabs?item_id=' + encodeURIComponent(it.id));
    store.set('tabs.' + it.id, JSON.stringify({ tabs: d.tabs || [], main: d.main || { name: '', hidden: false } }));
    if (doc.it === it) { doc.tabs = d.tabs || []; doc.main = d.main || { name: '', hidden: false }; paintTabs(); paintMainHead(); if (doc.main.hidden && !doc.tab && doc.tabs.length && !doc.dirty) switchTab(doc.tabs[0].title); }
  } catch {}
}
function paintMainHead() { const h = $('#docH'); if (!h || !doc.it) return; if (!doc.tab) { h.textContent = doc.main.name || doc.it.host_id; h.hidden = false; } }
async function switchTab(title) {
  if (!doc.it || (title || null) === doc.tab) return;
  if (doc.dirty) await docSave();
  const it = doc.it, ed = $('#docEd');
  doc.tab = title; paintTabs(); doc.dirty = false; doc.last = ''; doc.logged = true;
  $('#docH').textContent = title ? '' : (doc.main.name || it.host_id); $('#docH').hidden = !!title;
  ed.innerHTML = '<div class="ln sk"></div><div class="ln sk"></div><div class="ln sk"></div>'; ed.contentEditable = 'false';
  try {
    const d = await api('/api/cosense/page?title=' + encodeURIComponent(title || it.host_id) + '&item_id=' + encodeURIComponent(it.id) + (title ? '&tab=1' : ''));
    if (doc.it !== it || doc.tab !== title) return;
    ed.innerHTML = docToHtml(d.lines?.length ? d.lines : [title || it.host_id]);
    dHist.back = []; dHist.fwd = []; dHist.lastAt = 0;
    ed.contentEditable = 'true'; doc.last = docToLines(ed).join('\n'); docStatus('保存済み');
  } catch (e) { ed.innerHTML = `<div class="empty"><h2>読み込めませんでした</h2><p>${esc(e.message)}</p></div>`; }
}
// ---- 選んだ文にだけ付けるコメント（付箋） ----
const noteDt = (t) => new Date(t).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' }) + ' ' + new Date(t).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
const editedMark = (x) => x.edited_at ? `<i class="ed">（編集済み ${noteDt(x.edited_at)}）</i>` : '';
async function loadNotes(it) {
  try { const d = await api('/api/cosense/notes?item_id=' + encodeURIComponent(it.id)); if (vw.it === it) { vw.notes = d.notes || []; vw.author = d.author || null; paintNotes(); if (window.__qFocus && vw.notes.some((n) => n.id === window.__qFocus)) { const f = window.__qFocus; window.__qFocus = null; openNoteSheet(f); } } } catch {}
}
function paintNotes() {
  const c = $('#vwNCount'); if (c) c.textContent = vw.notes.length ? String(vw.notes.length) : '';
  paintHl();
}
// 文の中から、コメントを付けた部分の範囲を探す
function noteRange(n) {
  const ed = vw.body; if (!ed || !ed.isConnected) return null;
  const nodes = [], w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let full = '', x;
  while ((x = w.nextNode())) { nodes.push([x, full.length]); full += x.data; }
  let at = -1, from = 0;
  for (let i = 0; i <= (n.occ || 0); i++) { at = full.indexOf(n.quote, from); if (at < 0) break; from = at + n.quote.length; }
  if (at < 0) at = full.indexOf(n.quote);
  if (at < 0) return null;
  const end = at + n.quote.length, pos = (o, atEnd) => { for (let i = nodes.length - 1; i >= 0; i--) { const [nd, st] = nodes[i]; if (o > st || (o === st && !atEnd) || (atEnd && o > st)) { if (o - st <= nd.length) return [nd, o - st]; } } return null; };
  let a = null, b = null;
  for (const [nd, st] of nodes) { if (!a && at >= st && at < st + nd.length) a = [nd, at - st]; if (end > st && end <= st + nd.length) b = [nd, end - st]; }
  if (!a || !b) return null;
  const r = document.createRange(); r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]); return r;
}
let hlTimer = 0;
function paintHl() {
  clearTimeout(hlTimer);
  hlTimer = setTimeout(() => {
    if (!window.CSS || !CSS.highlights || typeof Highlight === 'undefined') return;
    const cur = vw.it && vw.body && vw.body.isConnected ? vTitle() : null, rs = [];
    for (const n of vw.notes) if (n.title === cur) { const r = noteRange(n); if (r) rs.push(r); }
    try { if (rs.length) CSS.highlights.set('docnote', new Highlight(...rs)); else CSS.highlights.delete('docnote'); } catch {}
  }, 60);
}
let notesReady = false;
function notesSetup() {
  if (notesReady) return; notesReady = true;
  const btn = document.createElement('div'); btn.id = 'noteFab'; btn.hidden = true; btn.innerHTML = '<button type="button" data-k="">付箋</button><button type="button" data-k="q">質問付箋</button>'; document.body.appendChild(btn);
  let pend = null;
  const upd = () => {
    const ed = vw.body, sel = getSelection();
    if (!vw.it || !ed || !ed.isConnected || !sel || sel.isCollapsed || !sel.rangeCount || !ed.contains(sel.anchorNode) || !ed.contains(sel.focusNode)) { btn.hidden = true; pend = null; return; }
    const r = sel.getRangeAt(0), q = r.toString();
    if (!q.trim()) { btn.hidden = true; pend = null; return; }
    const pre = document.createRange(); pre.selectNodeContents(ed); pre.setEnd(r.startContainer, r.startOffset);
    let occ = 0, from = 0; const before = pre.toString(); for (;;) { const i = before.indexOf(q, from); if (i < 0) break; occ++; from = i + q.length; }
    pend = { quote: q.slice(0, 600), occ };
    btn.hidden = false;
  };
  let updT = 0; const updSoon = () => { clearTimeout(updT); updT = setTimeout(upd, 150); };
  document.addEventListener('selectionchange', () => { if (vw.it) updSoon(); });
  btn.addEventListener('pointerdown', (e) => e.preventDefault());
  btn.addEventListener('click', async (e) => {
    const kb = e.target.closest('button'); if (!kb) return; const kind = kb.dataset.k || null;
    if (!pend || !vw.it) return; const q = pend, it = vw.it, tt = vTitle(); btn.hidden = true;
    let to;
    if (kind) { to = await pickTargets(q); if (!to) return; }
    const body = await dialog({ title: kind ? '質問' : '', message: q.quote.replace(/\s+/g, ' ').slice(0, 40) + (q.quote.length > 40 ? '…' : ''), input: '', ok: '追加' }); if (!body) return;
    try { const d = await api('/api/cosense/notes', { method: 'POST', json: { item_id: it.id, title: tt, quote: q.quote, occ: q.occ, body, kind, to } }); if (vw.it === it) { vw.notes.push(d.note); paintNotes(); } toastMid(kind ? '質問を送りました' : '付箋を追加しました'); } catch (e) { toast(e.message, 4000); }
  });
}
// 読んでいる文書の本文を押して、付箋の付いた所なら付箋を開く
function noteHit(e) {
  if (!vw.notes.length || !getSelection().isCollapsed) return false;
  const pt = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null; if (!pt) return false;
  const cur = vTitle(); const hit = vw.notes.find((n) => { if (n.title !== cur) return false; const r = noteRange(n); return r && r.comparePoint(pt.startContainer, pt.startOffset) === 0; });
  if (hit) { openNoteSheet(hit.id); return true; }
  return false;
}
// 書いた人ごとの色（この文書に書いた人の順に、重ならないように割り当てる。12色）
function noteColor(name) {
  // 名前から決める（誰の付箋かで、どの画面でも同じ色になる）
  let h = 0; for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h % 12;
}
// 劇団員だけ：タスクの依頼・カレンダー・日記。劇団員以外は、頼まれたタスクがあるときだけタスクが出る
function planOn() { return !!state.token && !state.limited && (state.role === 'admin' || state.role === 'member'); }
function taskOn() { return planOn() || (!!state.token && state.role === 'member' && tList.length > 0); }
// ---- タスク：名指しで頼み、終わるまで通知が続く。自分宛ては終わるまで画面の下に出続ける ----
function paintBn() {
  const nav = $('#bottomNav'); if (!nav) return;
  const adm = taskOn(), me = nav.querySelector('[data-bn="me"]'), tk = nav.querySelector('[data-bn="tasks"]');
  if (me) me.hidden = true;
  if (tk) tk.hidden = !adm;
  nav.classList.toggle('n4', !adm);
  const k = `${state.role}|${!!state.limited}|${adm}`; if (paintBn.k !== k) { const first = !paintBn.k; paintBn.k = k; if (!first || $('#sideMore').childElementCount) renderSideMore(); }
}
let tList = [], tMe = '';
{ const c = store.get('tasksC', null); if (c && c.me && c.me === state.name) { tList = c.tasks || []; tMe = c.me; } }   // 前の中身で、印をすぐ出す
// 日付は、どの端末でも日本時間で扱う
const J9 = 9 * 3600e3, DAY1 = 86400e3, WD = '日月火水木金土', j2 = (n) => String(n).padStart(2, '0');
const jd = (ms) => new Date(ms + J9), j0 = (ms) => Math.floor((ms + J9) / DAY1) * DAY1 - J9;
const jMD = (ms) => `${jd(ms).getUTCMonth() + 1}/${jd(ms).getUTCDate()}`, jW = (ms) => WD[jd(ms).getUTCDay()], jHM = (ms) => `${jd(ms).getUTCHours()}:${j2(jd(ms).getUTCMinutes())}`;
const isoD = (ms) => `${jd(ms).getUTCFullYear()}-${j2(jd(ms).getUTCMonth() + 1)}-${j2(jd(ms).getUTCDate())}`, isoT = (ms) => `${j2(jd(ms).getUTCHours())}:${j2(jd(ms).getUTCMinutes())}`;
const tDueTx = (t) => t.due ? `${jMD(t.due)} ${jW(t.due)}${t.due_t ? ' ' + jHM(t.due) : ''}` : '';
const tOver = (t) => t.due && !t.done_at && Date.now() >= (t.due_t ? t.due : t.due + DAY1);
const tNear = (t) => t.due && !t.done_at && Date.now() >= j0(t.due) - DAY1;
// 画面の下の帯：一度見るか、横にスライドすると消える。次の通知の時刻（1日・3時間・2時間）か、期限が近づいた・過ぎたときに、また出る
const tStage = (t, at) => !t.due ? 0 : at >= (t.due_t ? t.due : t.due + DAY1) ? 2 : at >= j0(t.due) - DAY1 ? 1 : 0;
const tHushed = (t, now = Date.now()) => { const a = tSeen[t.id]; return !!a && tStage(t, a) === tStage(t, now) && now - a < [24, 3, 2][tStage(t, now)] * 3600e3; };
let tSeen = store.get('tSeen', {}) || {};
function tMark(ids) {
  const now = Date.now(); ids = ids.filter((id) => !(now - tSeen[id] < 60e3)); if (tMe && !tSeen._tab) ids.push('_tab'); if (!ids.length) return;
  for (const id of ids) tSeen[id] = now; store.set('tSeen', tSeen); tBarPaint();
  api('/api/tasks', { method: 'PUT', quiet: true, json: { seen: ids } }).catch(() => {});
}
const tDid = (t, n) => t.done_names ? Object.hasOwn(t.done_names, n) : !!t.done_at;   // その人の分が終わっているか
const tMine = () => tList.filter((t) => !t.done_at && (t.to_names || []).includes(tMe) && !tDid(t, tMe));
// タスクの印：自分の残りの件数。ひとつもない人には、はじめて開くまでだけ新着の点
function tBadge() {
  const n = taskOn() ? tMine().length : 0, nw = planOn() && !n && tMe && !tSeen._tab;
  for (const el of document.querySelectorAll('.tk-bdg')) { el.hidden = !n && !nw; el.classList.toggle('num', !!n); el.textContent = n ? (n > 99 ? '99+' : n) : ''; }
}
function tBarPaint() {
  const show = tMine().filter((t) => !tHushed(t)); tBadge();
  let bar = $('#tBar');
  if (!show.length) { if (bar && !bar._out) bar.remove(); return; }
  if (!bar || bar._out) { bar?.remove(); bar = document.createElement('button'); bar.id = 'tBar'; bar.type = 'button'; document.body.appendChild(bar); tBarSwipe(bar); }
  bar._ids = show.map((t) => t.id);
  bar.classList.toggle('over', show.some(tOver));
  bar.innerHTML = `タスク <b>${show.length}件</b>　${esc(show[0].from_name)}：${esc(show[0].title.slice(0, 24))}`;
}
function tBarSwipe(bar) {
  let x0 = 0, y0 = 0, dx = 0, on = false, act = false, t0 = 0;
  bar.addEventListener('pointerdown', (e) => { if (bar._out) return; on = true; act = false; dx = 0; x0 = e.clientX; y0 = e.clientY; t0 = performance.now(); bar.style.transition = 'none'; });
  bar.addEventListener('pointermove', (e) => { if (!on) return; dx = e.clientX - x0; if (!act && Math.abs(dx) > 7) { act = true; try { bar.setPointerCapture(e.pointerId); } catch {} } if (act) { bar.style.transform = `translateX(${dx}px)`; bar.style.opacity = Math.max(.25, 1 - Math.abs(dx) / 320); } });
  const end = (e) => {
    if (!on) return; on = false; bar.style.transition = 'transform .2s ease-out, opacity .2s ease-out';
    const go = act && e.type === 'pointerup' && (Math.abs(dx) > 80 || Math.abs(dx) / (performance.now() - t0) > .45);
    if (go) { bar._out = true; bar.style.transform = `translateX(${dx > 0 ? 110 : -110}vw)`; bar.style.opacity = 0; const ids = bar._ids; setTimeout(() => bar.remove(), 220); tMark(ids); }
    else { bar.style.transform = ''; bar.style.opacity = ''; }
  };
  bar.addEventListener('pointerup', end); bar.addEventListener('pointercancel', end);
  bar.addEventListener('click', () => { if (act || bar._out) { act = false; return; } tasksSheet('open', bar._ids); });
}
async function tPoll() {
  if (!state.token || (state.role !== 'admin' && state.role !== 'member')) return;
  try {
    const d = await api('/api/tasks', { fresh: true, quiet: true }); tList = d.tasks || []; tMe = d.me || state.name; store.set('tasksC', { ...d, names: store.get('tasksC', null)?.names || [] });
    for (const [k, v] of Object.entries(d.seen || {})) if (!(tSeen[k] >= v)) tSeen[k] = v;
    store.set('tSeen', tSeen); paintBn(); tBarPaint();
    if (document.body.classList.contains('has-q') !== !!$('#qBar')) document.body.classList.toggle('has-q', !!$('#qBar'));
  } catch {}
}
setTimeout(() => { tBadge(); tPoll(); }, 1500); setInterval(tPoll, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tPoll(); });
// 頼んだ直後：だれに何を頼んだかを中央に出す　／　終わったとき：「済」のハンコ
function tCard(html, ms) {
  document.querySelector('.tk-stamp')?.remove();
  const el = document.createElement('div'); el.className = 'tk-stamp'; el.innerHTML = `<div class="tk-sc">${html}</div>`; document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), ms); setTimeout(() => el.remove(), ms + 400);
}
const tSent = (to, title) => tCard(`<div class="tk-s1">タスクを送信</div><div class="tk-s3">${to.map((n) => `<span class="tk-w">${avatarHtml(n, 'xs')}${esc(n)}</span>`).join('')}</div><div class="tk-s4">${esc(title)}</div>`, 1700);
const tStamp = (title, rest) => tCard(`<div class="tk-s2">済</div><div class="tk-s4">${esc(title)}</div>${rest ? `<div class="tk-s1">${rest}</div>` : ''}`, 1500);
let tTab = 'open', calAt = null, calDay = null;
const CAL_C = ['#e5484d', '#e8703a', '#c99700', '#2f9e5f', '#3f7df0', '#9b5cf6'];
async function tasksSheet(tab, hit) {   // hit：光らせるタスク（帯や通知から開いたとき）
  const hits = new Set(hit || []), hitAt = Date.now();
  if (typeof tab === 'string') tTab = tab; if (!planOn() && tTab === 'cal') tTab = 'open';
  let d = store.get('tasksC', null), names = d?.names || [], openId = null, form = null;   // form = { kind: 'task' | 'ev', it }
  const sel = new Set(), me = () => tMe || state.name, wide = () => matchMedia('(min-width: 900px)').matches;
  const who = (n) => `<span class="tk-w${[...n].length > 12 ? ' lg' : ''}">${avatarHtml(n, 'xs')}<span>${esc(n)}</span></span>`;
  const ppl = (a, f = who) => a?.length ? `<div class="tk-ppl">${a.map((n) => f(n)).join('')}</div>` : '—';
  const isTo = (t) => (t.to_names || []).includes(me()), isFrom = (t) => t.from_name === me(), my = (t) => isTo(t) && tDid(t, me());
  const cnt = (t) => `${(t.to_names || []).filter((n) => tDid(t, n)).length}/${(t.to_names || []).length}`, many = (t) => (t.to_names || []).length > 1;
  const whoT = (t) => (n) => who(n).replace('class="tk-w', `class="${tDid(t, n) ? 'dn ' : ''}tk-w`);
  const kv = (k, v) => v ? `<div class="tk-k">${k}</div><div class="tk-v">${v}</div>` : '';
  const isArch = (t) => t.done_at && (t.arch || Date.now() - t.done_at >= DAY1);
  const acts = (own, done, del = '削除') => `<div class="tk-acts">${done || ''}${own ? `<button type="button" class="tk-e">編集</button>${del ? `<button type="button" class="tk-x">${del}</button>` : ''}` : ''}</div>`;
  const when = (ms, t) => `<span class="tk-d">${jMD(ms)}</span><span class="tk-dw">${jW(ms)}${t ? ' ' + jHM(ms) : ''}</span>`;
  // ---- タスクの表 ----
  const taskDt = (t, cs, cal) => `<tr class="tk-dt" data-id="${esc(t.id)}"><td colspan="${cs}"><div class="tk-kv">${kv('内容', esc(t.title))}${kv('依頼', who(t.from_name))}${kv('担当', (t.to_names || []).map(whoT(t)).join(''))}${kv('依頼日', jMD(t.created_at))}${kv('期限', tDueTx(t))}${kv('プロジェクト', esc(t.project_name || ''))}${kv('完了', (t.to_names || []).filter((n) => tDid(t, n)).map((n) => `<span class="tk-w">${jMD(t.done_names?.[n] || t.done_at)}　${esc(n)}</span>`).join(''))}</div>${acts(isFrom(t), !isTo(t) && !isFrom(t) ? '' : cal ? (isTo(t) ? `<button type="button" class="tk-fin">${my(t) ? '未完了' : '完了'}</button>` : '') : t.done_at && !isArch(t) ? '<button type="button" class="tk-ar2">アーカイブ</button>' : '', t.done_at ? '削除' : cal ? '取り消し' : '')}</td></tr>`;
  const row = (t) => {
    const can = isTo(t) || isFrom(t), arch = tTab === 'arch';
    return `<tr class="tk${t.done_at ? ' done' : ''}${tOver(t) ? ' over' : tNear(t) ? ' near' : ''}${openId === t.id ? ' open' : ''}${can && t.done_at && !isArch(t) ? ' sw' : ''}${hits.has(t.id) ? ' hit' : ''}" data-id="${esc(t.id)}"${hits.has(t.id) ? ` style="--hd:-${Date.now() - hitAt}ms"` : ''}><td class="tk-c1">${isTo(t) ? `<button type="button" class="tk-ck${my(t) ? ' ok' : ''}" aria-label="${my(t) ? '未完了に戻す' : '完了'}">${my(t) ? '✓' : ''}</button>` : `<span class="tk-ck no${t.done_at ? ' ok' : ''}">${t.done_at ? '✓' : ''}</span>`}${many(t) ? `<div class="tk-pg">${cnt(t)}</div>` : ''}</td><td class="tk-c2"><div class="tk-t">${esc(t.title)}</div>${t.project_name ? `<div class="tk-pjs">${esc(t.project_name)}</div>` : ''}<div class="tk-by">依頼${who(t.from_name)}</div>${isFrom(t) && !t.done_at ? '<button type="button" class="tk-x tk-cx">取り消し</button>' : ''}</td><td class="tk-c3">${ppl([t.from_name])}</td><td class="tk-c4">${ppl(t.to_names, whoT(t))}</td><td class="tk-c5">${arch ? when(t.done_at, 0) : t.due ? when(t.due, t.due_t) : '—'}</td><td class="tk-c6">${esc(t.project_name || '—')}</td></tr>`
      + (openId === t.id ? taskDt(t, wide() ? 6 : 4) : '');
  };
  const grp = (cap, a) => a.length ? `<tr class="tk-g"><th colspan="${wide() ? 6 : 4}">${cap}　${a.length}</th></tr>${a.map(row).join('')}` : '';
  const table = (rows) => rows ? `<table class="tk-tb"><thead><tr><th class="tk-c1">完了</th><th class="tk-c2">内容</th><th class="tk-c3">依頼</th><th class="tk-c4">担当</th><th class="tk-c5">${tTab === 'arch' ? '完了日' : '期限'}</th><th class="tk-c6">プロジェクト</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="ns-empty">なし</div>';
  // ---- カレンダー ----
  const evEnd = (e) => { const x = j0(e.end ?? e.start); return e.et && e.end > e.start && e.end === x ? x - DAY1 : Math.max(x, j0(e.start)); };
  const calItems = () => {
    const pj = store.get('calPj', ''), ok = (x) => !pj || x.project_id === pj;
    return [...(d?.events || []).filter(ok).map((e) => ({ k: 'ev', id: e.id, o: e, sd: j0(e.start), ed: evEnd(e), at: e.start, c: CAL_C[e.color] || CAL_C[4] })),
      ...(d?.tasks || []).filter((t) => t.due && ok(t)).map((t) => ({ k: 'task', id: t.id, o: t, sd: j0(t.due), ed: j0(t.due), at: t.due, c: t.done_at ? '#2f9e5f' : tOver(t) ? '#ff5252' : tNear(t) ? '#f0a030' : '#4f8ef7' }))]
      .sort((a, b) => a.sd - b.sd || (b.ed - b.sd) - (a.ed - a.sd) || (a.k === 'task') - (b.k === 'task') || a.at - b.at);
  };
  const calRow = (x) => {
    const o = x.o, ev = x.k === 'ev', on = openId === x.id, multi = x.ed > x.sd;
    const t1 = ev && multi ? `<span class="tk-d">${jMD(o.start)} ${jW(o.start)}</span><span class="tk-d">〜${jMD(x.ed)} ${jW(x.ed)}</span>` : ev ? when(o.start, o.st) + (o.et && o.end > o.start ? `<span class="tk-dw">〜${jHM(o.end)}</span>` : '') : when(o.due, o.due_t);
    return `<tr class="tk ${x.k}${o.done_at ? ' done' : ''}${on ? ' open' : ''}" data-id="${esc(x.id)}" style="--c:${x.c}"><td class="cal-c1">${t1}</td><td class="tk-c2"><div class="tk-t">${esc(o.title)}</div><div class="tk-pjs show">${ev ? '' : '<span class="cal-tag">タスク</span>'}${esc(o.project_name || '')}</div></td><td class="tk-c4">${ppl(o.to_names, ev ? who : whoT(o))}</td></tr>`
      + (!on ? '' : !ev ? taskDt(o, 3, true) : `<tr class="tk-dt" data-id="${esc(x.id)}"><td colspan="3"><div class="tk-kv">${kv('内容', esc(o.title))}${kv('開始', `${jMD(o.start)} ${jW(o.start)}${o.st ? ' ' + jHM(o.start) : ''}`)}${multi || o.et ? kv('終了', `${jMD(o.end)} ${jW(o.end)}${o.et ? ' ' + jHM(o.end) : ''}`) : ''}${kv('担当', (o.to_names || []).map(who).join(''))}${kv('プロジェクト', esc(o.project_name || ''))}${kv('作成', who(o.from_name))}</div>${acts(true, '', isFrom(o) || state.role === 'admin' ? '削除' : '')}</td></tr>`);
  };
  const cal = () => {
    const today = j0(Date.now()); calAt ??= Date.UTC(jd(today).getUTCFullYear(), jd(today).getUTCMonth(), 1) - J9;
    const y = jd(calAt).getUTCFullYear(), mo = jd(calAt).getUTCMonth(), next = Date.UTC(y, mo + 1, 1) - J9, first = calAt - jd(calAt).getUTCDay() * DAY1;
    const items = calItems(), L = wide() ? 3 : 2, weeks = [];
    for (let w = first; w < next; w += 7 * DAY1) {
      const lanes = [], more = Array(7).fill(0); let bars = '';
      for (const x of items) {
        if (x.ed < w || x.sd >= w + 7 * DAY1) continue;
        const a = Math.max(0, Math.round((x.sd - w) / DAY1)), b = Math.min(6, Math.round((x.ed - w) / DAY1));
        let n = 0; while (lanes[n]?.some(([p, q]) => a <= q && b >= p)) n++;
        (lanes[n] ||= []).push([a, b]);
        if (n >= L) { for (let i = a; i <= b; i++) more[i]++; continue; }
        bars += `<i class="cal-b ${x.k}${x.o.done_at ? ' done' : ''}${x.sd < w ? ' pl' : ''}${x.ed >= w + 7 * DAY1 ? ' pr' : ''}" style="grid-column:${a + 1}/${b + 2};grid-row:${n + 2};--c:${x.c}">${esc(x.o.title)}</i>`;
      }
      let days = '';
      for (let i = 0; i < 7; i++) { const t = w + i * DAY1; days += `<button type="button" class="cal-d${t < calAt || t >= next ? ' out' : ''}${t === today ? ' today' : ''}${t === calDay ? ' on' : ''}${i === 0 ? ' su' : i === 6 ? ' sa' : ''}" data-day="${t}" style="grid-column:${i + 1}"><span>${jd(t).getUTCDate()}</span></button>${more[i] ? `<i class="cal-m" style="grid-column:${i + 1};grid-row:${L + 2}">+${more[i]}</i>` : ''}`; }
      weeks.push(`<div class="cal-w" style="--l:${L}">${days}${bars}</div>`);
    }
    const list = items.filter((x) => calDay != null ? x.sd <= calDay && x.ed >= calDay : x.sd < next && x.ed >= calAt), pj = store.get('calPj', '');
    const cap = calDay != null ? `${jMD(calDay)} ${jW(calDay)}` : `${mo + 1}月`;
    return `<div class="cal-h"><button type="button" class="cal-a" data-cm="-1" aria-label="前の月"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><b>${y}年${mo + 1}月</b><button type="button" class="cal-a" data-cm="1" aria-label="次の月"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button><button type="button" class="cal-t" data-cm="0">今日</button><select class="cal-pj" aria-label="プロジェクト"><option value="">すべて</option>${(d?.projects || []).map((p) => `<option value="${esc(p.id)}"${p.id === pj ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
      <div class="cal-g"><div class="cal-wd">${[...WD].map((c, i) => `<span class="${i === 0 ? 'su' : i === 6 ? 'sa' : ''}">${c}</span>`).join('')}</div>${weeks.join('')}</div>
      <table class="tk-tb cal-tb"><thead><tr><th class="cal-c1">日時</th><th class="tk-c2">内容</th><th class="tk-c4">担当</th></tr></thead><tbody><tr class="tk-g"><th colspan="3">${cap}　${list.length}</th></tr>${list.map(calRow).join('')}</tbody></table>`;
  };
  const body = () => {
    const all = d?.tasks || [], open = all.filter((t) => !t.done_at);
    const recent = all.filter((t) => t.done_at && !isArch(t)), arch = all.filter(isArch).sort((a, b) => b.done_at - a.done_at);
    const mine = open.filter((t) => isTo(t) && !my(t)), wait = open.filter(my), from = open.filter((t) => !isTo(t) && isFrom(t)), rest = open.filter((t) => !isTo(t) && !isFrom(t));
    const tb = (k, tx) => `<button type="button" data-tt="${k}" class="${tTab === k ? 'on' : ''}">${tx}</button>`;
    return `<div class="seg tk-seg">${tb('open', `進行中 ${open.length}`)}${planOn() ? tb('cal', 'カレンダー') : ''}${tb('arch', `アーカイブ ${arch.length}`)}</div>`
      + (!d ? '<div class="skeleton tk-sk"></div>' : tTab === 'cal' ? cal() : table(tTab === 'arch' ? arch.map(row).join('') : grp('自分宛て', mine) + grp('ほかの担当待ち', wait) + grp('自分から', from) + grp('ほかのメンバー', rest) + grp('完了', recent)));
  };
  // ---- 入力 ----
  const people = () => names.map((n) => `<button type="button" class="tk-p${sel.has(n) ? ' on' : ''}" data-n="${esc(n)}">${avatarHtml(n, 'xs')}<span class="tk-pn">${esc(n)}</span><span class="tk-box"></span></button>`).join('');
  const dt = (cap, k, ms, t) => `<div class="tk-2"><label>${cap}<input type="date" class="tk-in2" data-f="${k}d" value="${ms != null ? isoD(ms) : ''}"></label><label>時刻<input type="time" class="tk-in2" data-f="${k}t" value="${ms != null && t ? isoT(ms) : ''}"></label></div>`;
  const formHtml = () => {
    const o = form.it, ev = form.kind === 'ev', pid = o ? o.project_id : ev ? store.get('calPj', '') || state.project?.id : state.project?.id;
    const ms = ev ? (o ? o.start : calDay ?? j0(Date.now())) : o?.due, col = o?.color ?? 4;
    return `<input class="tk-in" maxlength="200" placeholder="${ev ? '予定' : '内容'}" value="${esc(o?.title || '')}">
      ${ev ? dt('開始', 's', ms, o?.st) + dt('終了', 'e', o && (evEnd(o) > j0(o.start) || o.et) ? o.end : null, o?.et) : dt('期限', 's', ms, o?.due_t)}
      <label class="tk-lb">プロジェクト<select class="tk-pj"><option value="">なし</option>${(d?.projects || []).map((p) => `<option value="${esc(p.id)}"${p.id === pid ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      ${ev ? `<div class="tk-lb">色<div class="cal-cs">${CAL_C.map((c, i) => `<button type="button" class="cal-sw${i === col ? ' on' : ''}" data-col="${i}" style="--c:${c}" aria-label="色${i + 1}"></button>`).join('')}</div></div>` : ''}
      <div class="tk-lb">担当<div class="tk-pp">${people()}</div></div>
      <button type="button" class="ns-ans tk-add">${o ? '保存' : ev ? '追加' : '送信'}</button>`;
  };
  const sheet = openSheet(`<h2>タスク</h2><button type="button" class="ns-ans tk-open"></button><div class="tk-new" hidden></div><div class="tk-body"></div>`);
  sheet.classList.add('tk-sheet');
  const $s = (q) => sheet.querySelector(q);
  const paint = () => { if (!sheet.isConnected) return; const o = $s('.tk-open'); o.textContent = form ? '閉じる' : tTab === 'cal' ? '予定追加' : '依頼'; o.classList.toggle('sub', !!form); o.hidden = !planOn(); $s('.tk-new').hidden = !form; $s('.tk-body').hidden = !!form; if (!form) { $s('.tk-body').innerHTML = body(); if (tTab === 'open') tMark(tMine().map((t) => t.id)); } };
  const setForm = (f) => { form = f; sel.clear(); (f?.it?.to_names || []).forEach((n) => sel.add(n)); $s('.tk-new').innerHTML = f ? formHtml() : ''; paint(); if (f) sheet.scrollTop = 0; };
  const pull = async () => {
    try {
      const [a, nm] = await Promise.all([api('/api/tasks', { fresh: true }), api('/api/people/names').then((r) => r.names || []).catch(() => names)]);
      tMe = a.me || state.name; const grew = !names.length; names = [...new Set([tMe, ...nm])].filter(Boolean); d = { ...a, names }; tList = a.tasks; store.set('tasksC', d);
      if (!sheet.isConnected) return; if (!form && !swiping) paint(); else if (grew) $s('.tk-pp').innerHTML = people();
    } catch (er) { if (sheet.isConnected) toast(er.message, 3000); }
  };
  let swiping = null, swAt = 0;
  paint(); pull();
  if (hits.size) setTimeout(() => $s('tr.hit')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 260);
  // 終わったタスクを横にスライド → アーカイブ
  const archive = async (t) => { t.arch = 1; openId = null; paint(); try { await api('/api/tasks', { method: 'PUT', json: { id: t.id, arch: true } }); store.set('tasksC', d); } catch (er) { t.arch = null; paint(); toast(er.message, 4000); } };
  sheet.addEventListener('pointerdown', (e) => { const tr = e.target.closest('tr.sw'); if (tr && !swiping) swiping = { tr, id: tr.dataset.id, x: e.clientX, y: e.clientY, dx: 0, at: performance.now() }; });
  sheet.addEventListener('pointermove', (e) => {
    const w = swiping; if (!w || w.end) return; const dx = e.clientX - w.x, dy = e.clientY - w.y;
    if (!w.box) {
      if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx)) { swiping = null; return; } if (Math.abs(dx) < 9) return;
      const r = w.tr.getBoundingClientRect(), b = $s('.tk-body').getBoundingClientRect();
      w.box = document.createElement('div'); w.box.className = 'tk-swc'; w.box.style.cssText = `left:${r.left - b.left}px;top:${r.top - b.top}px;width:${r.width}px;height:${r.height}px`; w.box.innerHTML = '<div class="tk-swp">アーカイブ</div>'; $s('.tk-body').appendChild(w.box); w.w = r.width;
      w.tr.classList.add('mv'); try { sheet.setPointerCapture(e.pointerId); } catch {}
    }
    w.dx = dx; w.tr.style.setProperty('--dx', dx + 'px'); const p = w.box.firstChild; p.classList.toggle('r', dx > 0); p.style.transform = `translateX(${dx > 0 ? dx - w.w : w.w + dx}px)`; p.classList.toggle('ok', Math.abs(dx) > w.w * .3);
  });
  const swEnd = (e) => {
    const w = swiping; if (!w || w.end) return; if (!w.box) { swiping = null; return; }
    w.end = true; swAt = performance.now(); const go = e.type === 'pointerup' && (Math.abs(w.dx) > w.w * .3 || Math.abs(w.dx) / (swAt - w.at) > .6), p = w.box.firstChild;
    w.tr.classList.add('an'); p.classList.add('an'); w.tr.style.setProperty('--dx', go ? (w.dx > 0 ? w.w : -w.w) + 'px' : '0px'); p.style.transform = go ? 'none' : `translateX(${w.dx > 0 ? -w.w : w.w}px)`;
    setTimeout(() => { w.box.remove(); swiping = null; if (go) { const t = d.tasks.find((x) => x.id === w.id); if (t) archive(t); } else { w.tr.classList.remove('mv', 'an'); w.tr.style.removeProperty('--dx'); } }, 210);
  };
  sheet.addEventListener('pointerup', swEnd); sheet.addEventListener('pointercancel', swEnd);
  sheet.addEventListener('click', (e) => { if (performance.now() - swAt < 350) { e.stopPropagation(); e.preventDefault(); } }, true);
  sheet.addEventListener('change', (e) => { if (e.target.matches('.cal-pj')) { store.set('calPj', e.target.value); paint(); } });
  const finish = async (t) => {
    if (!isTo(t)) return;
    const was = [t.done_at, t.done_by, t.arch, t.done_names], on = !my(t), map = { ...(t.done_names || Object.fromEntries(t.done_at ? t.to_names.map((n) => [n, t.done_at]) : [])) };
    if (on) map[me()] = Date.now(); else delete map[me()];
    t.done_names = map; const all = t.to_names.every((n) => Object.hasOwn(map, n));
    if (!all) t.arch = t.done_at = t.done_by = null; else if (!t.done_at) { t.done_at = Date.now(); t.done_by = me(); }
    paint(); if (on) tStamp(t.title, all ? '' : `あと${t.to_names.filter((n) => !Object.hasOwn(map, n)).length}人`);   // 押したらすぐ反映
    try { const r = await api('/api/tasks', { method: 'PUT', json: { id: t.id, done: on } }); Object.assign(t, { done_at: r.done_at, done_by: r.done_by, done_names: r.done_names }); store.set('tasksC', d); tList = d.tasks; paint(); tBarPaint(); } catch (er) { [t.done_at, t.done_by, t.arch, t.done_names] = was; paint(); document.querySelector('.tk-stamp')?.remove(); toast(er.message, 4000); }
  };
  sheet.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) { const tr = e.target.closest('tr.tk'); if (tr) { openId = openId === tr.dataset.id ? null : tr.dataset.id; paint(); } return; }
    b.blur();
    if (b.matches('.tk-open')) { setForm(form ? null : { kind: tTab === 'cal' ? 'ev' : 'task' }); return; }
    if (b.dataset.tt) { tTab = b.dataset.tt; openId = null; paint(); return; }
    if (b.dataset.cm) {
      const k = +b.dataset.cm; openId = null; calDay = null;
      calAt = k ? Date.UTC(jd(calAt).getUTCFullYear(), jd(calAt).getUTCMonth() + k, 1) - J9 : null; paint(); return;
    }
    if (b.dataset.day) { const t = +b.dataset.day; openId = null; calDay = calDay === t ? null : t; paint(); if (calDay != null) $s('.cal-tb')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
    if (b.dataset.col) { sheet.querySelectorAll('.cal-sw').forEach((x) => x.classList.toggle('on', x === b)); return; }
    if (b.matches('.tk-p')) { const n = b.dataset.n; b.classList.toggle('on') ? sel.add(n) : sel.delete(n); return; }
    if (b.matches('.tk-add')) {
      const f = form, ev = f.kind === 'ev', v = (k) => $s(`[data-f="${k}"]`)?.value || null, title = $s('.tk-in').value.trim(), to = [...sel], project = $s('.tk-pj').value || null;
      if (!title) { toast('内容を入力'); return; } if (!ev && !to.length) { toast('担当を選択'); return; }
      if (ev ? !v('sd') : v('st') && !v('sd')) { toast('日付を選択'); return; }
      const tx = b.textContent; b.disabled = true; b.textContent = '保存中';
      try {
        const method = f.it ? 'PUT' : 'POST', id = f.it?.id;
        if (ev) await api('/api/cal', { method, json: { id, title, to, project, start: v('sd'), stime: v('st'), end: v('ed'), etime: v('et'), color: $s('.cal-sw.on')?.dataset.col } });
        else await api('/api/tasks', { method, json: { id, title, to, project, due: v('sd'), time: v('st') } });
        if (ev) { const t = Date.parse(v('sd') + 'T00:00:00+09:00'); calAt = Date.UTC(jd(t).getUTCFullYear(), jd(t).getUTCMonth(), 1) - J9; if (calDay != null) calDay = t; }
        if (!ev && !f.it) { tSent(to, title); tTab = 'open'; } else toastMid(f.it ? '保存済み' : '追加済み', 1000);
        if (sheet.isConnected) setForm(null); await pull(); tPoll();
      } catch (er) { toast(er.message, 4000); b.disabled = false; b.textContent = tx; }
      return;
    }
    const r = b.closest('tr[data-id]'); if (!r) return; const t = d.tasks.find((x) => x.id === r.dataset.id), ev = t ? null : (d.events || []).find((x) => x.id === r.dataset.id), it = t || ev; if (!it) return;
    if (t && b.matches('.tk-ck, .tk-fin')) return finish(t);
    if (t && b.matches('.tk-ar2')) return archive(t);
    if (b.matches('.tk-e')) { setForm({ kind: t ? 'task' : 'ev', it }); return; }
    if (b.matches('.tk-x')) {
      if (!b.classList.contains('arm')) { b.classList.add('arm'); b.textContent = b.textContent.startsWith('取り消し') ? '取り消しを確定' : '削除を確定'; return; }
      b.disabled = true;
      try { await api((t ? '/api/tasks?id=' : '/api/cal?id=') + encodeURIComponent(it.id), { method: 'DELETE' }); if (t) d.tasks = d.tasks.filter((x) => x !== t); else d.events = d.events.filter((x) => x !== ev); openId = null; store.set('tasksC', d); paint(); tPoll(); } catch (er) { b.disabled = false; toast(er.message, 4000); }
    }
  });
}
// ---- 追加された機能：はじめて開いたときに一度だけ出る（アカウントごと）。メニューからいつでも見られる ----
const NEWS_ID = '2027-01-01';
function newsSheet() {
  const it = [
    planOn() && ['tasks', '#e8562a', 'タスク', '人を選んで依頼。|終わるまで通知。|全員の完了で終了'],
    planOn() && ['cal', '#3f7df0', 'カレンダー', '本番・場当たり・|印刷などの予定と、|タスクの期限を一覧で'],
    planOn() && ['diary', '#d59a00', '日記', 'プロジェクトの一番上に、|アイコンと吹き出し。|表示は24時間'],
    ['wish', '#2f9e5f', '機能リクエスト', '欲しい機能・|直してほしいところの|送り先'],
  ].filter(Boolean);
  const sheet = openSheet(`<h2>追加された機能</h2><div class="nw-l">${it.map(([k, c, t, x]) => `<button type="button" class="nw" data-nw="${k}"><span class="nw-i" style="--c:${c}">${NEWS_IC[k]}</span><span class="nw-t"><b>${t}</b><span>${x.split('|').map((y) => `<i>${y}</i>`).join('')}</span></span><svg class="nw-a" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>`).join('')}</div>
    <div class="nw-o"><b>ほか</b>${['付箋への返信', '付箋の表示・非表示', '音源のループ', '表示の高速化'].map((x) => `<span>${x}</span>`).join('')}</div>
    <button type="button" class="ns-ans tk-open sub" data-close>閉じる</button>`);
  sheet.addEventListener('click', (e) => { const b = e.target.closest('[data-nw]'); if (!b) return; const k = b.dataset.nw; closeSheet(); setTimeout(() => (k === 'wish' ? wishSheet() : k === 'diary' ? diarySheet() : tasksSheet(k === 'cal' ? 'cal' : 'open')), 260); });
  return sheet;
}
function newsOnce() {
  if (!state.token || !state.config?.role || state.role === 'reviewer' || state.config.news === NEWS_ID) return;
  const done = () => { state.config.news = NEWS_ID; store.set('config', state.config); api('/api/me/news', { method: 'POST', quiet: true, json: { id: NEWS_ID } }).catch(() => {}); };
  if (state.firstLogin && !state.config.news) { done(); return; }   // はじめて入った人には出さない
  const busy = document.hidden || !$('#sheetWrap').hidden || !$('#viewer').hidden || !$('#dialogWrap').hidden || !$('#login').hidden || document.querySelector('.note-sheet, .guide, .tk-stamp');
  if (busy) { setTimeout(newsOnce, 2500); return; }
  const sh = newsSheet(); setTimeout(() => { if (sh.isConnected && !document.hidden) done(); else newsOnce(); }, 1500);
}
// ---- 機能リクエスト：だれでも送れる窓口。状態と返事が付く ----
const WISH = [['受付', '#4f8ef7'], ['検討中', '#e09a20'], ['対応済み', '#2e9d57'], ['見送り', '#7c8496']];
function wishCount(a) { state.wishN = (a || []).filter((x) => !x.status).length; if (state.role === 'admin') renderSideMore(); }
async function wishSheet() {
  let list = store.get('wishC', null), openId = null;
  const adm = () => state.role === 'admin', me = () => state.name;
  const row = (x) => {
    const on = openId === x.id, own = x.who_name === me(), [st, c] = WISH[x.status] || WISH[0];
    return `<tr class="tk ws" data-id="${esc(x.id)}" style="--c:${c}"><td class="ws-c1"><span class="ws-st">${st}</span></td><td class="tk-c2"><div class="ws-b">${esc(x.body)}</div>${x.reply && !(on && adm()) ? `<div class="ws-r"><b>返事</b>${esc(x.reply)}</div>` : ''}<div class="tk-by"><span class="tk-w">${avatarHtml(x.who_name, 'xs')}<span>${esc(x.who_name)}</span></span>${jMD(x.at)} ${jW(x.at)}</div></td></tr>`
      + (on && (adm() || own) ? `<tr class="tk-dt" data-id="${esc(x.id)}"><td colspan="2">${adm() ? `<div class="tg-chips ws-ch">${WISH.map(([n], i) => `<button type="button" class="tg-chip${i === x.status ? ' on' : ''}" data-st="${i}">${n}</button>`).join('')}</div><textarea class="dy-ta ws-rp" rows="3" maxlength="1000" placeholder="返事">${esc(x.reply || '')}</textarea>` : ''}<div class="tk-acts">${adm() ? '<button type="button" class="tk-fin ws-ok">保存</button>' : ''}<button type="button" class="tk-x">削除</button></div></td></tr>` : '');
  };
  const sheet = openSheet(`<h2>機能リクエスト</h2><textarea class="dy-ta ws-in" rows="4" maxlength="1000" placeholder="欲しい機能・直してほしいところ"></textarea><button type="button" class="ns-ans tk-open ws-add">送信</button><div class="ws-list"></div>`);
  sheet.classList.add('ws-sheet');
  const $s = (q) => sheet.querySelector(q);
  const paint = () => { if (!sheet.isConnected) return; const g = WISH.map(([n], i) => { const a = (list || []).filter((x) => (x.status || 0) === i); return a.length ? `<tr class="tk-g"><th colspan="2">${n}　${a.length}</th></tr>${a.map(row).join('')}` : ''; }).join(''); $s('.ws-list').innerHTML = list ? (g ? `<table class="tk-tb"><thead><tr><th class="ws-c1">状態</th><th class="tk-c2">内容</th></tr></thead><tbody>${g}</tbody></table>` : '<div class="ns-empty">なし</div>') : '<div class="skeleton tk-sk"></div>'; };
  const pull = async () => { try { list = (await api('/api/wishes')).wishes; store.set('wishC', list); wishCount(list); if (!$s('.ws-rp')) paint(); } catch (er) { if (sheet.isConnected) toast(er.message, 3000); } };
  paint(); pull();
  sheet.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) { const tr = e.target.closest('tr.ws'); if (tr) { const x = list.find((y) => y.id === tr.dataset.id); if (adm() || x?.who_name === me()) { openId = openId === x.id ? null : x.id; paint(); } } return; }
    if (b.matches('.ws-add')) {
      const body = $s('.ws-in').value.trim(); if (!body) { toast('内容を入力'); return; } b.disabled = true; b.textContent = '送信中';
      try { await api('/api/wishes', { method: 'POST', json: { body } }); $s('.ws-in').value = ''; $s('.ws-in').blur(); toastMid('送信済み', 1200); openId = null; await pull(); } catch (er) { toast(er.message, 4000); }
      b.disabled = false; b.textContent = '送信'; return;
    }
    if (b.dataset.st) { b.parentElement.querySelectorAll('.tg-chip').forEach((x) => x.classList.toggle('on', x === b)); return; }
    const x = list?.find((y) => y.id === b.closest('tr[data-id]')?.dataset.id); if (!x) return;
    if (b.matches('.ws-ok')) {
      const status = +($s('.ws-ch .on')?.dataset.st || 0), reply = $s('.ws-rp').value.trim(); b.disabled = true;
      try { await api('/api/wishes', { method: 'PUT', json: { id: x.id, status, reply } }); x.status = status; x.reply = reply || null; openId = null; paint(); wishCount(list); store.set('wishC', list); toastMid('保存済み', 1000); } catch (er) { b.disabled = false; toast(er.message, 4000); }
      return;
    }
    if (b.matches('.tk-x')) {
      if (!b.classList.contains('arm')) { b.classList.add('arm'); b.textContent = '削除を確定'; return; }
      b.disabled = true; try { await api('/api/wishes?id=' + encodeURIComponent(x.id), { method: 'DELETE' }); list = list.filter((y) => y !== x); openId = null; paint(); wishCount(list); store.set('wishC', list); } catch (er) { b.disabled = false; toast(er.message, 4000); }
    }
  });
}
// ---- 自分宛ての質問（答えるまで、画面の下に出続ける） ----
let qList = [];
async function qPoll() {
  try {
    const d = await api('/api/cosense/questions'); qList = d.questions || [];
    let bar = $('#qBar');
    if (!qList.length) { if (bar) bar.remove(); return; }
    if (!bar) { bar = document.createElement('button'); bar.id = 'qBar'; bar.type = 'button'; document.body.appendChild(bar); bar.addEventListener('click', () => { const q = qList[0]; if (!q) return; window.__qFocus = q.id; if (vw.it && vw.box?.isConnected && vw.it.id === q.item_id) { loadNotes(vw.it); } else goFromHash('#/go/' + q.item_id); }); }
    bar.innerHTML = `質問 <b>${qList.length}件</b>　${esc(qList[0].who_name)}：${esc(qList[0].body.slice(0, 24))}`;
  } catch {}
}
setTimeout(qPoll, 4000); setInterval(qPoll, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) qPoll(); });
// フォルダの付箋：開いたとき上に出る。見られる人なら、だれでも書き換えられて、コメントと返信もつけられる
let fnSeq = 0, fnTimer = 0, fnDirty = null, fnOpen = null;   // fnOpen：メモを書き始めるために開いたフォルダ
async function fnSave(id, body, box) {
  const st = box.querySelector('.fm-st'); st.textContent = '保存中';
  try { const r = await api('/api/folders/' + id + '/memo', { method: 'PUT', json: { body } }); if (fnDirty === id && box.querySelector('textarea').value === body) fnDirty = null; st.textContent = '保存済み'; box.querySelector('.fm-by').textContent = r.by ? r.by + ' · ' + noteDt(r.at) : ''; }
  catch (e) { st.textContent = '保存できません'; toast(e.message, 4000); }
}
// 付箋に付いたコメントと、その返信
function fnThread(box, d) {
  const el = box.querySelector('.fm-th'), dt = (t) => new Date(t).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' }) + ' ' + new Date(t).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
  const isAdmin = state.role === 'admin', cs = d.comments || [], tops = cs.filter((c) => !c.parent_id);
  const one = (c, reply) => `<div class="fm-c${reply ? ' re' : ''}" data-id="${esc(c.id)}"><div class="fm-cw">${avatarHtml(c.who_name || '', 'xs')}<b>${esc(c.who_name || '名前なし')}</b><span>${dt(c.at)}${editedMark(c)}</span></div><div class="fm-cb">${esc(c.body)}</div><div class="fm-ca">${reply ? '' : '<button type="button" class="fm-re">返信</button>'}${c.who_name === state.name ? '<button type="button" class="fm-ed">編集</button>' : ''}${(c.who_id === state.config?.uid || c.who_name === state.name || isAdmin) ? '<button type="button" class="fm-del">削除</button>' : ''}</div></div>`;
  el.innerHTML = tops.map((c) => one(c, false) + cs.filter((r) => r.parent_id === c.id).map((r) => one(r, true)).join('')).join('');
  box._comments = cs;
}
// ---------- 日記（劇団員）：アイコンの上の短い吹き出し。24時間で消える ----------
let diarySeq = 0;
async function paintDiary() {
  const seq = ++diarySeq, pj = state.project;
  if (!planOn() || !pj || state.mode !== 'folder' || state.query) { $('#diaryBar')?.remove(); return; }
  const k = 'diary:' + pj.id, live = (a) => (a || []).filter((e) => e.expires > Date.now());
  const draw = (list) => {
    let bar = $('#diaryBar'); if (bar && bar.dataset.id !== pj.id) { bar.remove(); bar = null; }
    const mine = list.find((e) => e.who_name === state.name), others = list.filter((e) => e !== mine);
    const slot = (e, me) => `<button type="button" class="dy-it${me ? ' me' : ''}" ${me ? 'data-me="1"' : `data-id="${esc(e.id)}"`}><span class="dy-b"><span class="dy-x">${e ? esc(e.body) : '日記'}</span></span>${avatarHtml(me ? state.name : e.who_name, 'dy-av')}<span class="dy-n">${esc(me ? state.name : e.who_name)}</span></button>`;
    const html = slot(mine, true) + others.map((e) => slot(e, false)).join('');
    if (!bar) { bar = document.createElement('div'); bar.id = 'diaryBar'; bar.dataset.id = pj.id; ($('#fNotes') || $('#list')).before(bar); bar.addEventListener('click', (ev) => { const b = ev.target.closest('.dy-it'); if (!b) return; if (b.dataset.me) diarySheet(); else { const x = (bar._l || []).find((y) => y.id === b.dataset.id); if (x) diaryView(x); } }); }
    bar._l = list;
    if (bar._h !== html) { bar._h = html; bar.innerHTML = html; }
  };
  draw(live(store.get(k, [])));   // まず手元の中身で出す
  let d; try { d = await api('/api/diary?project=' + encodeURIComponent(pj.id), { quiet: true }); } catch { return; }
  store.set(k, d.entries || []);
  if (seq !== diarySeq || state.project?.id !== pj.id) return;
  draw(live(d.entries));
}
function diaryView(e) {
  openSheet(`<div class="dy-vh">${avatarHtml(e.who_name, 'dy-av')}<div><b>${esc(e.who_name)}</b><span>${esc(noteDt(e.at))}</span></div></div><div class="dy-full">${esc(e.body)}</div>`);
}
async function diarySheet() {
  let d; try { d = await api('/api/diary/mine'); } catch (er) { toast(er.message, 3000); return; }
  const now = Date.now(), cur = (d.entries || []).find((e) => e.expires > now);
  const sel = new Set(state.project ? [state.project.id] : (cur ? cur.projects : []));
  const sh = document.createElement('div'); sh.className = 'note-sheet';
  const past = (d.entries || []).filter((e) => e !== cur).slice(0, 10);
  sh.innerHTML = `<div class="ns-bg"></div><div class="ns-box"><div class="ns-head"><b>日記</b><button class="ns-x" type="button" aria-label="閉じる">×</button></div><div class="ns-list dy-w">
    <textarea class="dy-ta" rows="5" maxlength="500" placeholder="内容">${esc(cur ? cur.body : '')}</textarea><div class="dy-cnt"></div>
    <div class="dy-lb">載せる場所</div><div class="tg-chips">${(d.projects || []).map((x) => `<button type="button" class="tg-chip${sel.has(x.id) ? ' on' : ''}" data-id="${esc(x.id)}">${esc(x.name)}</button>`).join('') || '<div class="ns-empty">プロジェクトなし</div>'}</div>
    <div class="dy-lb">表示は24時間</div>
    <button type="button" class="ns-ans dy-ok">投稿</button>${cur ? '<button type="button" class="ns-del dy-del">削除</button>' : ''}
    ${past.length ? `<div class="dy-lb">過去</div>${past.map((e) => `<div class="dy-past"><span>${esc(noteDt(e.at))}</span>${esc(e.body)}</div>`).join('')}` : ''}</div></div>`;
  document.body.appendChild(sh);
  const ta = sh.querySelector('.dy-ta'), cnt = sh.querySelector('.dy-cnt'), upd = () => { cnt.textContent = `${ta.value.length}/500`; ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, innerHeight * .42) + 'px'; }; upd(); ta.addEventListener('input', upd);
  const done = () => sh.remove();
  sh.querySelector('.ns-bg').addEventListener('click', done); sh.querySelector('.ns-x').addEventListener('click', done);
  sh.querySelectorAll('.tg-chip').forEach((c) => c.addEventListener('click', () => { c.classList.toggle('on'); c.classList.contains('on') ? sel.add(c.dataset.id) : sel.delete(c.dataset.id); }));
  sh.querySelector('.dy-ok').addEventListener('click', async () => {
    const body = ta.value.trim(); if (!body) { toast('内容を入力してください'); return; } if (!sel.size) { toast('載せるプロジェクトを選んでください'); return; }
    try { await api('/api/diary', { method: 'POST', json: { body, projects: [...sel] } }); done(); toastMid('投稿しました', 900); paintDiary(); } catch (er) { toast(er.message, 4000); }
  });
  const del = sh.querySelector('.dy-del');
  del?.addEventListener('click', async () => {
    if (!del.classList.contains('arm')) { del.classList.add('arm'); del.textContent = '削除を確定'; return; }
    try { await api('/api/diary?id=' + encodeURIComponent(cur.id), { method: 'DELETE' }); done(); paintDiary(); } catch (er) { toast(er.message, 4000); }
  });
}
async function paintFolderNotes() {
  const seq = ++fnSeq, id = state.parent;
  let box = $('#fNotes');
  if (!id || state.mode !== 'folder' || state.query) { if (box) box.remove(); return; }
  if (box && box.dataset.id !== id) { box.remove(); box = null; }
  if (box && box.dataset.id === id && (fnDirty === id || box._busy)) return;   // 書いている途中は、上書きしない
  let d;
  try { d = await api('/api/folders/' + id + '/memo'); } catch { return; }
  if (seq !== fnSeq || state.parent !== id) return;
  // 付箋を書いたフォルダにだけ、欄を出す（書き始めるときは、メニューの「付箋」から）
  if (!d.body && !(d.comments || []).length && fnOpen !== id && fnDirty !== id) { if (box) box.remove(); return; }
  if (!box || box.dataset.id !== id) {
    if (box) box.remove();
    box = document.createElement('div'); box.id = 'fNotes'; box.dataset.id = id;
    box.innerHTML = '<div class="fm-h"><span class="fm-by"></span><span class="fm-st"></span></div><textarea rows="1" maxlength="5000"></textarea><div class="fm-th"></div><form class="fm-f"><div class="fm-to" hidden></div><div class="fm-row"><input type="text" maxlength="1000" placeholder="コメント" enterkeyhint="send"><button type="submit">送信</button></div></form>';
    $('#list').before(box);
    const ta = box.querySelector('textarea'), fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 132) + 'px'; };
    box._fit = fit; box._to = null;
    ta.addEventListener('input', () => { fit(); fnDirty = id; box.querySelector('.fm-st').textContent = ''; clearTimeout(fnTimer); fnTimer = setTimeout(() => fnSave(id, ta.value, box), 900); });
    ta.addEventListener('blur', () => { if (fnDirty === id) { clearTimeout(fnTimer); fnSave(id, ta.value, box); } });
    const inp = box.querySelector('.fm-f input'), toEl = box.querySelector('.fm-to');
    const setTo = (c) => { box._to = c ? c.id : null; toEl.hidden = !c; toEl.innerHTML = c ? `${esc(c.who_name)} への返信<button type="button" aria-label="返信をやめる">×</button>` : ''; inp.placeholder = c ? '返信' : 'コメント'; };
    toEl.addEventListener('click', (e) => { if (e.target.closest('button')) setTo(null); });
    box.querySelector('.fm-f').addEventListener('submit', async (e) => {
      e.preventDefault(); const body = inp.value.trim(); if (!body || box._busy) return; box._busy = true;
      try { await api('/api/folders/' + id + '/memo/comments', { method: 'POST', json: { body, parent_id: box._to } }); inp.value = ''; setTo(null); box._busy = false; fnDirty = null; await paintFolderNotes(); }
      catch (er) { toast(er.message, 4000); } finally { box._busy = false; }
    });
    box.querySelector('.fm-th').addEventListener('click', async (e) => {
      const c = e.target.closest('.fm-c'); if (!c) return; const cm = box._comments.find((x) => x.id === c.dataset.id); if (!cm) return;
      if (e.target.closest('.fm-re')) { setTo(cm); inp.focus(); return; }
      if (e.target.closest('.fm-ed')) {
        const nb = await dialog({ title: '', input: cm.body, ok: '保存', max: 1000 }); if (!nb || nb === cm.body) return;
        try { await api('/api/folder-comments/' + encodeURIComponent(cm.id), { method: 'PUT', json: { body: nb } }); await paintFolderNotes(); } catch (er) { toast(er.message, 4000); }
        return;
      }
      const del = e.target.closest('.fm-del');
      if (del) {
        if (!del.classList.contains('arm')) { del.classList.add('arm'); del.textContent = '削除を確定'; return; }
        try { await api('/api/folder-comments/' + encodeURIComponent(cm.id), { method: 'DELETE' }); if (box._to === cm.id) setTo(null); await paintFolderNotes(); } catch (er) { toast(er.message, 4000); }
      }
    });
  }
  const ta = box.querySelector('textarea'); ta.value = d.body || ''; box._fit();
  fnThread(box, d);
  if (fnOpen === id) { fnOpen = null; ta.focus(); }
  box.querySelector('.fm-by').textContent = d.by ? d.by + ' · ' + noteDt(d.at) : '';
}
// 質問付箋の宛先を選ぶ（文を書いたと分かっている人は、最初から選んである）
async function pickTargets(q) {
  const [nm, au] = await Promise.all([api('/api/people/names').then((r) => r.names || []).catch(() => []), api('/api/cosense/authors?item_id=' + encodeURIComponent(vw.it.id) + '&title=' + encodeURIComponent(vTitle()) + '&quote=' + encodeURIComponent(q.quote)).then((r) => r.names || []).catch(() => [])]);
  const names = nm.filter((x) => x && x !== state.name);
  return new Promise((resolve) => {
    const sel = new Set(au.filter((x) => names.includes(x)));
    const sh = document.createElement('div'); sh.className = 'note-sheet';
    sh.innerHTML = `<div class="ns-bg"></div><div class="ns-box"><div class="ns-head"><b>宛先</b><button class="ns-x" type="button" aria-label="閉じる">×</button></div><div class="ns-list"><div class="tg-chips">${names.map((x) => `<button type="button" class="tg-chip${sel.has(x) ? ' on' : ''}" data-n="${esc(x)}">${esc(x)}</button>`).join('') || '<div class="ns-empty">宛先なし</div>'}</div><button type="button" class="ns-ans tg-ok">次へ</button></div></div>`;
    document.body.appendChild(sh);
    const done = (v) => { sh.remove(); resolve(v); };
    sh.querySelector('.ns-bg').addEventListener('click', () => done(null)); sh.querySelector('.ns-x').addEventListener('click', () => done(null));
    sh.querySelectorAll('.tg-chip').forEach((c) => c.addEventListener('click', () => { c.classList.toggle('on'); if (c.classList.contains('on')) sel.add(c.dataset.n); else sel.delete(c.dataset.n); }));
    sh.querySelector('.tg-ok').addEventListener('click', () => done([...sel]));
  });
}
function openNoteSheet(focusId) {
  let sh = $('#noteSheet'); if (sh) sh.remove();
  sh = document.createElement('div'); sh.id = 'noteSheet'; sh.className = 'note-sheet';
  const cur = vw.it ? vTitle() : '', pre = vw.it ? (vw.it.host_id || '') + '／' : '';
  const list = [...vw.notes].sort((a, b) => (a.title === cur ? 0 : 1) - (b.title === cur ? 0 : 1) || a.at - b.at);
  const isAdmin = state.role === 'admin';
  sh.innerHTML = `<div class="ns-bg"></div><div class="ns-box"><div class="ns-head"><b></b><button class="ns-x" type="button" aria-label="閉じる">×</button></div><div class="ns-list">${list.length ? list.map((n) => `<div class="ns-it c${noteColor(n.who_name)}${n.id === focusId ? ' on' : ''}" data-id="${esc(n.id)}"><div class="ns-q">${esc(n.quote.length > 80 ? n.quote.slice(0, 80) + '…' : n.quote)}${n.title !== cur ? `<span class="ns-tab">${esc(n.title === vw.it.host_id ? '本文' : (vw.tabs.find((t) => t.title === n.title)?.name || n.title.slice(pre.length)))}</span>` : ''}</div><div class="ns-who">${avatarHtml(n.who_name || '', 'sm')}<b>${esc(n.who_name || '名前なし')}</b><span>${noteDt(n.at)}</span></div><div class="ns-b">${n.kind === 'q' ? '<span class="ns-qb">質問</span>' : ''}${esc(n.body)}</div>${n.kind === 'q' ? (n.answer ? `<div class="ns-a"><b>${esc(n.answered_by || '')}</b> ${esc(n.answer)}</div>` : (((n.to || []).includes(state.name) || isAdmin) ? '<button class="ns-ans" type="button">回答</button>' : `<div class="ns-wait">未回答　宛先 ${esc((n.to || []).join('、'))}</div>`)) : ''}${repliesHtml(n)}${replyBtn(n)}<div class="ns-m"><b class="ns-who">${esc(n.who_name || '名前なし')}</b><span>${new Date(n.at).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' })} ${new Date(n.at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}</span>${editedMark(n)}${n.who_name === state.name ? '<button class="ns-ed" type="button">編集</button>' : ''}${(n.who_name === state.name || isAdmin) ? '<button class="ns-del" type="button">削除</button>' : ''}</div></div>`).join('') : '<div class="ns-empty">付箋なし</div>'}</div></div>`;
  document.body.appendChild(sh);
  const close = () => sh.remove();
  $('.ns-bg', sh).addEventListener('click', close); $('.ns-x', sh).addEventListener('click', close);
  sh.querySelectorAll('.ns-it').forEach((el) => {
    const n = vw.notes.find((x) => x.id === el.dataset.id);
    el.addEventListener('click', async (e) => {
      if (await replyClick(e, 'doc', n, () => openNoteSheet(n.id))) return;
      if (e.target.closest('.ns-ans')) {
        const ans = await dialog({ title: '回答', message: n.body.slice(0, 40), input: '', ok: '送信' }); if (!ans) return;
        try { const r = await api('/api/cosense/notes/answer', { method: 'POST', json: { id: n.id, body: ans } }); n.answer = r.answer; n.answered_by = r.answered_by; n.answered_at = r.answered_at; openNoteSheet(n.id); qPoll(); } catch (er) { toast(er.message, 4000); }
        return;
      }
      if (e.target.closest('.ns-ed')) {
        const nb = await dialog({ title: '', message: n.quote.replace(/\s+/g, ' ').slice(0, 40), input: n.body, ok: '保存', max: 1000 }); if (!nb || nb === n.body) return;
        try { const r = await api('/api/cosense/notes', { method: 'PUT', json: { id: n.id, body: nb } }); n.body = r.body; n.edited_at = r.edited_at; openNoteSheet(n.id); } catch (er) { toast(er.message, 4000); }
        return;
      }
      const del = e.target.closest('.ns-del');
      if (del) {
        if (!del.classList.contains('arm')) { del.classList.add('arm'); del.textContent = '削除を確定'; return; }
        try { await api('/api/cosense/notes?id=' + encodeURIComponent(n.id), { method: 'DELETE' }); vw.notes = vw.notes.filter((x) => x.id !== n.id); paintNotes(); openNoteSheet(); } catch (er) { toast(er.message, 4000); }
        return;
      }
      if (n.title !== vTitle()) { close(); await vw.box?._switch?.(n.title === vw.it.host_id ? null : n.title); }
      else close();
      setTimeout(() => { const r = noteRange(n); if (!r) { toast('この文は見つかりません'); return; } r.startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 120);
    });
  });
}
async function renameTab() {
  if (!doc.it) return;
  if (!doc.tab) {
    const cur = doc.main.name || doc.it.host_id;
    const nm = await dialog({ title: 'タブ名', input: cur, ok: '変更' }); if (!nm || nm === cur) return;
    try { await api('/api/cosense/tabmeta', { method: 'POST', json: { item_id: doc.it.id, title: '__main', name: nm } }); doc.main.name = nm; paintTabs(); paintMainHead(); store.set('tabs.' + doc.it.id, JSON.stringify({ tabs: doc.tabs, main: doc.main })); } catch (e) { toast(e.message, 4000); }
    return;
  }
  const t = doc.tabs.find((x) => x.title === doc.tab); if (!t) return;
  const nm = await dialog({ title: 'タブ名', input: t.name, ok: '変更' }); if (!nm || nm === t.name) return;
  try { await api('/api/cosense/tabmeta', { method: 'POST', json: { item_id: doc.it.id, title: t.title, name: nm } }); t.name = nm; paintTabs(); store.set('tabs.' + doc.it.id, JSON.stringify({ tabs: doc.tabs, main: doc.main })); } catch (e) { toast(e.message, 4000); }
}
let hideArm = null;
async function hideTab(b) {
  if (!doc.it) return;
  const cur = doc.tab || '__main';
  if (cur === '__main' && !doc.tabs.length) { toast('最後のタブは非表示にできません', 3000); return; }
  if (hideArm !== cur) { hideArm = cur; b.textContent = '非表示を確定'; setTimeout(() => { if (hideArm === cur) { hideArm = null; paintTabs(); } }, 4000); return; }
  hideArm = null;
  try { await api('/api/cosense/tabmeta', { method: 'POST', json: { item_id: doc.it.id, title: cur, hide: true } }); } catch (e) { toast(e.message, 4000); return; }
  if (cur === '__main') { doc.main.hidden = true; store.set('tabs.' + doc.it.id, JSON.stringify({ tabs: doc.tabs, main: doc.main })); await switchTab(doc.tabs[0].title); paintTabs(); return; }
  doc.tabs = doc.tabs.filter((x) => x.title !== cur); store.set('tabs.' + doc.it.id, JSON.stringify({ tabs: doc.tabs, main: doc.main }));
  await switchTab(doc.main.hidden ? (doc.tabs[0] && doc.tabs[0].title) || null : null);
}
async function addTab() {
  if (!doc.it) return;
  const name = await dialog({ title: 'タブ追加', input: '', ok: '追加' });
  const nm = String(name || '').replace(/[\/／\r\n]/g, ' ').trim(); if (!nm) return;
  if (doc.dirty) await docSave();
  const it = doc.it, title = it.host_id + '／' + nm;
  if (!doc.tabs.some((t) => t.title === title)) {
    try { await api('/api/cosense/page', { method: 'PUT', json: { title, text: '', item_id: it.id, tab: true } }); } catch (e) { toast(e.message, 4000); return; }
    doc.tabs.push({ title, name: nm });
  }
  await switchTab(title);
}
async function closeDoc(o = {}) {
  if (!o.fromPop) { try { ignorePop++; history.back(); } catch {} }
  if (doc.dirty) await docSave();
  const p = $('#docPanel'); if (p) p.hidden = true;
  document.body.classList.remove('doc-open'); doc.it = null;
  $('#vStage .docview')?._reload?.();
}
// 本物の Cosense 側で書き換えられたら、開いている文書にも反映する（自分が編集中でないとき）
let docSyncBusy = false;
async function docSync() {
  if (docSyncBusy || !doc.it || doc.dirty || doc.saving || document.hidden) return;
  const it = doc.it, ed = $('#docEd'); if (!ed || ed.contentEditable !== 'true') return;
  docSyncBusy = true;
  try {
    const tb = doc.tab;
    const d = await api('/api/cosense/page?title=' + encodeURIComponent(tb || it.host_id) + '&item_id=' + encodeURIComponent(it.id) + (tb ? '&tab=1' : ''));
    if (doc.it !== it || doc.tab !== tb || doc.dirty || doc.saving) return;
    const lines = d.lines?.length ? d.lines : [tb || it.host_id];
    const tmp = document.createElement('div'); tmp.innerHTML = docToHtml(lines);
    const remote = docToLines(tmp).join('\n');
    if (remote === doc.last) return;
    const sel = getSelection(), off = sel && sel.rangeCount && ed.contains(sel.anchorNode) ? (() => { const r = sel.getRangeAt(0).cloneRange(); r.selectNodeContents(ed); r.setEnd(sel.anchorNode, sel.anchorOffset); return r.toString().length; })() : null;
    ed.innerHTML = docToHtml(lines); doc.last = docToLines(ed).join('\n'); if (!tb && !doc.tabs.length) csSetPreview(it.id, doc.last);
    if (off != null) { const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let n, left = off; while ((n = w.nextNode())) { if (left <= n.length) { const r = document.createRange(); r.setStart(n, left); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); break; } left -= n.length; } }
  } catch {} finally { docSyncBusy = false; }
}
setInterval(docSync, 4000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) docSync(); });
window.addEventListener('beforeunload', (e) => { if (doc.dirty) { docSave(); e.preventDefault(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && doc.dirty) docSave(); });


// Cosense ドキュメントのカードに中身を出す（まだ無いものは、そっと読みに行く）
const csPrevQ = new Set();
function csNeedPreview(it) {
  if (!state.config.cosenseReady || csPrevQ.has(it.id) || !it.host_id) return;
  csPrevQ.add(it.id);
  setTimeout(async () => {
    try { const d = await api('/api/cosense/page?title=' + encodeURIComponent(it.host_id) + '&item_id=' + encodeURIComponent(it.id)); csSetPreview(it.id, d.preview ?? (d.lines || []).slice(1).join('\n'), true); } catch {}
  }, 300);
}
function csPlain(text) {
  return String(text).split('\n').slice(0, 13).map((l) => l.replace(/\[(?:[*\/\-_!#%&+'.{}~|>]+)\s+([^\]]*)\]/g, '$1').replace(/\[(https?:\/\/\S+)\s+([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\s+(https?:\/\/\S+)\]/g, '$1').replace(/\[https?:\/\/[^\]]+\]/g, '').replace(/\[([^\]]+)\]/g, '$1').replace(/\s+$/, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 600);
}
function csSetPreview(id, text, fromLines) {
  const pv = csPlain(text);
  if (!pv.trim() && state.items.some((i) => i.id === id && (i.preview || '').trim())) return;   // 空の本文で、タブの中身のサムネイルを消さない
  for (const arr of [state.items, state.pinned]) for (const i of arr || []) if (i.id === id) i.preview = pv;
  const card = $('#list')?.querySelector(`.card[data-id="${CSS.escape(id)}"] .cs-paper`);
  if (card) { const t = card.querySelector('b')?.outerHTML || ''; card.innerHTML = t + esc(pv).split('\n').map((l) => `<span>${l || '&nbsp;'}</span>`).join(''); }
}

// 新しい版が出ていたら、開いたときにすぐ入れ替える（2回開き直さなくていいように）
async function checkVersion() {
  try {
    const r = await fetch('/api/version', { cache: 'no-store' }); const d = await r.json();
    const num = (v) => String(v).split('.').map((x) => +x || 0), newer = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
    if (!d.version || !newer(d.version, VERSION)) return;
    const key = 'vd.reloadedFor';
    // 1回目は普通に読み直し、それでも古いままなら、置いてある古い画面を使わない形で開き直す（最大2回）
    const tried = Number(sessionStorage.getItem(key + ':' + d.version) || 0);
    if (tried >= 2) return;
    sessionStorage.setItem(key + ':' + d.version, String(tried + 1));
    if (doc.dirty) await docSave();
    try { for (const k of await caches.keys()) await caches.delete(k); } catch {}
    await Promise.all(['/', '/index.html', '/app.js', '/style.css', '/sw.js'].map((u) => fetch(u, { cache: 'reload' }).catch(() => {})));
    try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update(); } catch {}
    if (tried === 0) location.reload();
    else { try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.unregister(); } catch {} location.replace('/?r=' + Date.now() + location.hash); }
  } catch {}
}
checkVersion();
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
window.addEventListener('pageshow', () => checkVersion());
window.addEventListener('focus', () => checkVersion());
setInterval(() => { if (!document.hidden && !doc.dirty && $('#sheetWrap').hidden && $('#viewer').hidden) checkVersion(); }, 3 * 60 * 1000);

// ---------- Pages・Numbers・Keynote の自動書き出し（Mac）をつなぐ ----------
async function macSyncSheet() {
  let d;
  try { d = await api('/api/sync/setup'); } catch (e) { toast(e.message); return; }
  const ok = d.last && Date.now() - d.last.at < 30 * 60 * 1000;
  openSheet(`
    <h2>Pages の連携</h2>
    <div class="set-row"><span>状態</span><span class="${ok ? 'ok-text' : 'danger-text'}">${ok ? 'つながっています' : d.last ? '止まっています' : 'まだつながっていません'}</span></div>
    <ol class="steps">
      <li>下の「コマンドをコピー」を押す</li>
      <li>Mac の「ターミナル」を開く</li>
      <li>⌘V で貼り付けて Enter を押す</li>
      <li>「Pages を制御しようとしています」と出たら「OK」を押す</li>
    </ol>
    <div class="stack" style="gap:8px"><button class="btn primary wide" id="msCopy">コマンドをコピー</button></div>`,
  (sheet) => $('#msCopy', sheet).addEventListener('click', async (e) => {
    const b = e.currentTarget; b.blur();
    try { await navigator.clipboard.writeText(d.command); b.textContent = 'コピーしました'; setTimeout(() => { if (b.isConnected) b.textContent = 'コマンドをコピー'; }, 2500); }
    catch { toast('コピーできませんでした'); }
  }));
}

// Cosense（連携しているプロジェクト）のページのリンクは、リンクではなく Cosense ドキュメントとして置く
function csTitleFromUrl(u) {
  try {
    const x = new URL(u);
    if (!/(^|\.)scrapbox\.io$/.test(x.hostname) || !state.config.cosenseProject) return null;
    const parts = x.pathname.split('/').filter(Boolean);
    if (parts.length < 2 || parts[0] !== state.config.cosenseProject) return null;
    let raw = parts.slice(1).join('/');
    raw = raw.replace(/%[0-9A-Fa-f]?$/, '');
    for (let i = 0; i < 4; i++) { try { return decodeURIComponent(raw).replace(/_/g, ' ').trim() || null; } catch { raw = raw.replace(/%[0-9A-Fa-f]{2}$/, ''); } }
    return null;
  } catch { return null; }
}

// 文字の飾りのメニュー（サイズ・色・マーカー・フォント・配置）
const DD_MENU = {
  size: [['.', '小'], ['', '標準'], ['**', '大'], ['***', '特大'], ['****', '最大']],
  color: [['', '黒'], ['!', '赤'], ['#', '青'], ['%', '緑'], ['&', 'オレンジ'], ['+', '紫'], ["'", 'グレー']],
  mark: [['~', '黄色'], ['', 'なし']],
  font: [['', 'ゴシック'], ['{', '明朝'], ['}', '等幅']],
  align: [['', '左'], ['|', '中央'], ['>', '右']],
};
function ddMenu(anchor, cat) {
  const sel = getSelection(), range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
  openPopover(anchor, DD_MENU[cat].map(([v, label]) => `<button class="menu-item dd-opt" data-v="${esc(v)}"><span class="dd-prev dd" data-cat="${cat}" data-v="${esc(v)}">${cat === 'color' ? '●' : cat === 'mark' ? 'あ' : cat === 'align' ? '' : 'Aa'}</span><span>${label}</span></button>`).join(''),
  (pop) => {
    pop.addEventListener('pointerdown', (e) => e.preventDefault());
    pop.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      closePopover();
      const ed = $('#docEd'); ed.focus();
      if (range) { sel.removeAllRanges(); sel.addRange(range); }
      applyDD(cat, b.dataset.v);
    });
  });
}
function applyDD(cat, v) {
  docSnap(true);
  const ed = $('#docEd'), sel = getSelection();
  if (!sel.rangeCount) return;
  const wrapRange = (rg) => {
    sel.removeAllRanges(); sel.addRange(rg);
    document.execCommand('styleWithCSS', false, false);
    document.execCommand('foreColor', false, '#010203');
    for (const f of [...ed.querySelectorAll('font[color="#010203"]')]) {
      const sp = document.createElement('span'); sp.className = 'dd'; sp.dataset.cat = cat; sp.dataset.v = v;
      while (f.firstChild) sp.appendChild(f.firstChild);
      f.replaceWith(sp);
      for (const inner of [...sp.querySelectorAll(`.dd[data-cat="${cat}"]`)]) inner.replaceWith(...inner.childNodes);
    }
  };
  if (cat === 'align') {
    // 配置は行ごと
    for (const l of selLines()) { if (v) l.dataset.al = v; else delete l.dataset.al; }
  } else {
    if (sel.getRangeAt(0).collapsed) { toast('文字を選んでから押してください'); return; }
    wrapRange(sel.getRangeAt(0).cloneRange());
  }
  docDirty();
}


// ---------- ⌘Z（Ctrl+Z）で元に戻す ----------
const undoStack = [];
function pushUndo(label, fn) { undoStack.push({ label, fn }); if (undoStack.length > 40) undoStack.shift(); }
let undoBusy = false;
async function runUndo() {
  if (undoBusy) return;
  const u = undoStack.pop();
  if (!u) { toast('元に戻せる操作はありません'); return; }
  undoBusy = true;
  try { await u.fn(); toast(`${u.label}を元に戻しました`); load(true); }
  catch (e) { toast(e.offline ? 'オフラインのため元に戻せませんでした' : e.message); }
  finally { undoBusy = false; }
}
document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || e.altKey) return;
  const t = e.target;
  if (t.closest?.('#docEd')) return;
  if (t.closest?.('input, textarea, [contenteditable="true"]')) return;
  if (e.shiftKey) return;
  e.preventDefault(); runUndo();
});

// 文書の中の ⌘Z・⌘⇧Z（飾り・字下げ・見出しも含めて戻せるように、文書の状態を覚えておく）
const dHist = { back: [], fwd: [], lastAt: 0 };
function caretOffset(ed) {
  const sel = getSelection(); if (!sel.rangeCount || !ed.contains(sel.anchorNode)) return 0;
  const r = document.createRange(); r.setStart(ed, 0); r.setEnd(sel.anchorNode, sel.anchorOffset);
  return r.toString().length;
}
function setCaret(ed, off) {
  const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let n, left = off;
  while ((n = w.nextNode())) { if (left <= n.nodeValue.length) { const r = document.createRange(); r.setStart(n, left); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return; } left -= n.nodeValue.length; }
}
function docSnap(force) {
  const ed = $('#docEd'); if (!ed || ed.contentEditable !== 'true') return;
  const now = Date.now();
  if (!force && now - dHist.lastAt < 800) { dHist.lastAt = now; return; }
  dHist.lastAt = now;
  const html = ed.innerHTML;
  if (dHist.back.length && dHist.back[dHist.back.length - 1].html === html) return;
  dHist.back.push({ html, c: caretOffset(ed) }); if (dHist.back.length > 200) dHist.back.shift();
  dHist.fwd = [];
}
function docUndo(redo) {
  const ed = $('#docEd'); const from = redo ? dHist.fwd : dHist.back, to = redo ? dHist.back : dHist.fwd;
  const st = from.pop(); if (!st) return;
  to.push({ html: ed.innerHTML, c: caretOffset(ed) });
  ed.innerHTML = st.html; ed.focus(); setCaret(ed, st.c);
  dHist.lastAt = 0;
  docDirty();
}
document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || !e.target.closest?.('#docEd')) return;
  e.preventDefault(); docUndo(e.shiftKey);
}, true);
document.addEventListener('beforeinput', (e) => { if (e.target.closest?.('#docEd') && e.inputType !== 'historyUndo' && e.inputType !== 'historyRedo') docSnap(/delete|Paragraph|Paste|format/.test(e.inputType)); }, true);


// ---------- 読むだけの画面の拡大（Cosense ドキュメントなど）：指2本・トラックパッドで大きさを変える ----------
function scrollZoom(scroller, inner, apply, min = 0.6, max = 5) {
  let scale = 1, pz = null, td = 0, wt = null, wr = 1;
  const start = (fx, fy) => { const r = scroller.getBoundingClientRect(); pz = { fx: fx - r.left, fy: fy - r.top, cx: scroller.scrollLeft + fx - r.left, cy: scroller.scrollTop + fy - r.top, r: 1 }; inner.style.transformOrigin = `${pz.cx}px ${pz.cy}px`; };
  const move = (ratio) => { const ns = Math.max(min, Math.min(max, scale * ratio)); pz.r = ns / scale; inner.style.transform = `scale(${pz.r})`; };
  const end = () => {
    if (!pz) return; const p = pz; pz = null; scale *= p.r;
    inner.style.transform = ''; apply(scale);
    scroller.scrollLeft = p.cx * p.r - p.fx; scroller.scrollTop = p.cy * p.r - p.fy;
    $('#viewer').classList.toggle('zoomed', scale > 1.01);
  };
  scroller.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { const [a, b] = e.touches; td = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); start((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2); e.stopPropagation(); } }, { passive: true });
  scroller.addEventListener('touchmove', (e) => { if (pz && e.touches.length === 2) { e.preventDefault(); e.stopPropagation(); const [a, b] = e.touches; move(Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / td); } }, { passive: false });
  scroller.addEventListener('touchend', (e) => { if (pz && e.touches.length < 2) end(); });
  scroller.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); if (!pz) { start(e.clientX, e.clientY); wr = 1; } wr *= Math.exp(-e.deltaY * 0.01); move(wr); clearTimeout(wt); wt = setTimeout(end, 180); }, { passive: false });
  scroller.addEventListener('gesturestart', (e) => { e.preventDefault(); e.stopPropagation(); start(e.clientX, e.clientY); });
  scroller.addEventListener('gesturechange', (e) => { e.preventDefault(); e.stopPropagation(); if (pz) move(e.scale); });
  scroller.addEventListener('gestureend', (e) => { e.preventDefault(); e.stopPropagation(); end(); });
  scroller.addEventListener('dblclick', () => { if (scale !== 1) { scale = 1; apply(1); $('#viewer').classList.remove('zoomed'); } });
  const zr = () => { if (!scroller.isConnected) { document.removeEventListener('zoom-reset', zr); return; } if (scale !== 1) { scale = 1; apply(1); } };
  document.addEventListener('zoom-reset', zr);
}
async function renderDocView(box, it) {
  const body = box.querySelector('.dv-body'), scroller = box.querySelector('.dv-scroll'), inner = box.querySelector('.dv-inner'), h1 = box.querySelector('.doc-h');
  scrollZoom(scroller, inner, (sc) => { inner.style.zoom = sc; });
  notesSetup(); { const f = $('#noteFab'); if (f) f.hidden = true; }
  Object.assign(vw, { it, tab: null, tabs: [], main: { name: '', hidden: false }, notes: [], author: null, body, box });
  try { const c = JSON.parse(store.get('tabs.' + it.id) || 'null'); if (c) { vw.tabs = c.tabs || []; vw.main = c.main || vw.main; } } catch {}
  box.classList.add('has-bar');
  const bar = document.createElement('div'); bar.className = 'dv-tabs'; box.appendChild(bar);
  const fix = () => { if (vw.tab && !vw.tabs.some((t) => t.title === vw.tab)) vw.tab = null; if (!vw.tab && vw.main.hidden && vw.tabs.length) vw.tab = vw.tabs[0].title; };
  let last = '';
  const paintBar = () => {
    fix();
    const ents = (vw.main.hidden ? [] : [{ t: null, n: vw.main.name || '本文' }]).concat(vw.tabs.map((t) => ({ t: t.title, n: t.name })));
    const keep = bar.querySelector('.dvt-list')?.scrollLeft || 0;
    bar.innerHTML = `<div class="dvt-list">${ents.length > 1 ? ents.map((e) => `<button type="button" data-tab="${esc(e.t || '')}" class="${(vw.tab || null) === e.t ? 'on' : ''}">${esc(e.n)}</button>`).join('') : ''}</div><button class="doc-nbtn" id="vwNotes" type="button">付箋<b id="vwNCount"></b></button>`;
    const ls = bar.querySelector('.dvt-list'), on = ls.querySelector('.on');
    ls.scrollLeft = keep;
    if (on) { const l = on.offsetLeft, r = l + on.offsetWidth; if (l < ls.scrollLeft) ls.scrollLeft = l - 8; else if (r > ls.scrollLeft + ls.clientWidth) ls.scrollLeft = r - ls.clientWidth + 8; }
    paintNotes();
  };
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; b.blur();
    if (b.id === 'vwNotes') openNoteSheet(); else if (b.dataset.tab !== undefined) sw(b.dataset.tab || null);
  });
  body.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) { noteHit(e); return; }
    e.preventDefault();
    if (a.dataset.cs !== undefined) { const t = [...state.items, ...state.pinned].find((x) => x.host === 'cosense' && x.host_id === a.dataset.cs); if (t) openViewer(t); else toast('このページは X-FILE に入っていません'); }
    else window.open(a.href, '_blank', 'noopener');
  });
  const loadTabList = async () => {
    const tl = await api('/api/cosense/tabs?item_id=' + encodeURIComponent(it.id)).catch(() => null);
    if (!tl || !box.isConnected) return;
    const k = JSON.stringify([tl.tabs, tl.main]);
    store.set('tabs.' + it.id, JSON.stringify({ tabs: tl.tabs || [], main: tl.main || vw.main }));
    if (k !== JSON.stringify([vw.tabs, vw.main])) { const was = vw.tab; vw.tabs = tl.tabs || []; vw.main = tl.main || vw.main; paintBar(); if (was !== vw.tab) { last = ''; } }
  };
  const load1 = async () => {
    fix(); const tt = vw.tab;
    const d = await api('/api/cosense/page?title=' + encodeURIComponent(tt || it.host_id) + '&item_id=' + encodeURIComponent(it.id) + (tt ? '&tab=1' : ''));
    if (!box.isConnected || vw.tab !== tt) return;
    const key = (tt || '') + '|' + JSON.stringify(d.lines || []);
    if (key !== last) {
      last = key;
      const top = scroller.scrollTop;
      if (tt) { h1.hidden = true; body.innerHTML = d.lines?.length ? docToHtml(d.lines) : ''; }
      else { h1.hidden = false; h1.textContent = vw.main.name || it.host_id; body.innerHTML = d.exists === false ? '' : docToHtml(d.lines?.length ? d.lines : [it.host_id]); }
      scroller.scrollTop = top; paintHl();
    }
    if (d.preview !== undefined || !tt) csSetPreview(it.id, d.preview ?? (d.lines || []).slice(1).join('\n'));
  };
  const sw = async (title) => {
    if ((title || null) === (vw.tab || null)) return;
    vw.tab = title; last = ''; paintBar(); scroller.scrollTop = 0;
    try { await load1(); } catch (e) { body.innerHTML = `<div class="empty"><h2>読み込めませんでした</h2><p>${esc(e.message)}</p></div>`; }
  };
  box._switch = sw;
  paintBar();
  try { await loadTabList(); await load1(); } catch (e) { body.innerHTML = `<div class="empty"><h2>読み込めませんでした</h2><p>${esc(e.message)}</p></div>`; return; }
  loadNotes(it);
  // ほかの人が書いたら、読んでいる位置のまま中身が変わる
  const poll = async () => { if (!box.isConnected) return; if (!document.hidden && !(doc.it && doc.it.id === it.id)) { try { await loadTabList(); await load1(); loadNotes(it); } catch {} } setTimeout(poll, 8000); };
  setTimeout(poll, 8000);
  box._reload = () => { last = ''; loadTabList().then(() => load1()).catch(() => {}); };
}


// 文書も指2本（トラックパッドのピンチ）で大きさを変える。拡大中は上の帯を隠して、画像と同じ見せ方にする
let dzoom = 1;
function docZoom(z, fx, fy) {
  const p = $('#docPanel'); if (!p) return;
  const sc = p.querySelector('.doc-scroll'), pg = p.querySelector('.doc-page');
  z = Math.max(0.6, Math.min(3, z));
  const r = sc.getBoundingClientRect();
  const ox = (fx ?? r.left + r.width / 2) - r.left, oy = (fy ?? r.top + r.height / 2) - r.top;
  const cx = (sc.scrollLeft + ox) / dzoom, cy = (sc.scrollTop + oy) / dzoom;
  dzoom = z; pg.style.zoom = z;
  sc.scrollLeft = cx * z - ox; sc.scrollTop = cy * z - oy;
  p.classList.toggle('zoomed', z > 1.01);
}
function docZoomSetup(p) {
  const sc = p.querySelector('.doc-scroll');
  let t0 = null;
  sc.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { const [a, b] = e.touches; t0 = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: dzoom }; } }, { passive: true });
  sc.addEventListener('touchmove', (e) => { if (t0 && e.touches.length === 2) { e.preventDefault(); const [a, b] = e.touches; docZoom(t0.z * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / t0.d, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2); } }, { passive: false });
  sc.addEventListener('touchend', (e) => { if (e.touches.length < 2) t0 = null; });
  sc.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); docZoom(dzoom * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY); }, { passive: false });
  let g0 = null;
  sc.addEventListener('gesturestart', (e) => { e.preventDefault(); e.stopPropagation(); g0 = dzoom; });
  sc.addEventListener('gesturechange', (e) => { e.preventDefault(); e.stopPropagation(); if (g0) docZoom(g0 * e.scale, e.clientX, e.clientY); });
  sc.addEventListener('gestureend', (e) => { e.preventDefault(); e.stopPropagation(); g0 = null; });
  sc.addEventListener('dblclick', (e) => { if (dzoom !== 1 && !e.target.closest('#docEd')) docZoom(1); });
}


// ---------- スマホの動画の全画面：YouTube アプリのように、くるっと横向きに。スマホを傾けた向きにもついていく ----------
let vrot = 0, tiltOn = false;
// 横向きのときは、画面の切り欠き（ノッチ）の部分を使わない。YouTube の中が切り欠きの分だけずれたり、端が削れたりしないように
function fitNotch() {
  const m = document.querySelector('meta[name="viewport"]'); if (!m) return;
  const land = innerWidth > innerHeight && matchMedia('(pointer: coarse)').matches;
  const want = m.content.replace(/viewport-fit=\w+/, 'viewport-fit=' + (land ? 'auto' : 'cover'));
  if (want !== m.content) m.content = want;
}
addEventListener('resize', fitNotch); addEventListener('orientationchange', () => setTimeout(fitNotch, 50)); fitNotch();
const curRot = () => ($('#viewer').classList.contains('rotv') && innerHeight > innerWidth && !$('#vStage .slide.cur .vp[data-portrait]') ? vrot : 0);
function applyRot(animate) {
  const vpEl = $('#vStage .slide.cur .vp'); if (!vpEl) return;
  const v = $('#viewer'), on = v.classList.contains('fs') && v.classList.contains('rotv');
  if (!on) {
    if (!vpEl.classList.contains('vpfs')) return;
    vpEl.style.transition = animate ? 'transform .38s cubic-bezier(.2,.8,.2,1), width .38s, height .38s' : 'none';
    vpEl.style.transform = 'translate(-50%, -50%) rotate(0deg)';
    setTimeout(() => { vpEl.classList.remove('vpfs'); vpEl.style.cssText = ''; }, animate ? 380 : 0);
    return;
  }
  const W = innerWidth, H = innerHeight, rot = curRot();
  vpEl.classList.add('vpfs');
  let w, h;
  // 縦のまま全画面にしたときは、画面いっぱいに広げて操作ボタンを画面の下に置く（真ん中の再生ボタンと再生バーが重ならないように）
  if (rot) { w = H; h = W; } else if (W > H) { h = H; w = Math.min(W, H * (vpEl.dataset.portrait ? 9 / 16 : 16 / 9)); } else { w = W; h = H; }
  vpEl.style.transition = animate ? 'transform .42s cubic-bezier(.2,.8,.2,1), width .42s cubic-bezier(.2,.8,.2,1), height .42s cubic-bezier(.2,.8,.2,1)' : 'none';
  vpEl.style.width = w + 'px'; vpEl.style.height = h + 'px';
  // 親が動いている（transform）と「画面の真ん中」がずれるので、親の位置を引いて画面の真ん中に置く
  let cb = vpEl.parentElement;
  while (cb && cb !== document.body) { const cs = getComputedStyle(cb); if (cs.transform !== 'none' || /transform|filter/.test(cs.willChange) || cs.filter !== 'none' || cs.contain.includes('paint')) break; cb = cb.parentElement; }
  const cr = cb && cb !== document.body ? cb.getBoundingClientRect() : { left: 0, top: 0 };
  vpEl.style.left = (W / 2 - cr.left) + 'px'; vpEl.style.top = (H / 2 - cr.top) + 'px';
  vpEl.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
}
// スマホの傾き（縦・左に倒す・右に倒す）を読んで、動画の向きを合わせる。iPhone は最初の1回だけ許可を聞かれる
function onTilt(e) {
  const v = $('#viewer'); if (!v.classList.contains('fs') || !v.classList.contains('rotv') || innerWidth > innerHeight) return;
  const g = e.gamma ?? 0, b = e.beta ?? 0;
  let next = vrot;
  if (Math.abs(b) > 55 && Math.abs(g) < 30) next = 0;          // まっすぐ縦に持っている
  else if (g < -55) next = 90;                                 // 左に倒した
  else if (g > 55) next = -90;                                 // 右に倒した
  if (next !== vrot) { vrot = next; applyRot(true); }
}
function watchTilt() {
  if (tiltOn) return;
  const start = () => { tiltOn = true; window.addEventListener('deviceorientation', onTilt); };
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') DeviceOrientationEvent.requestPermission().then((r) => { if (r === 'granted') start(); }).catch(() => {});
    else start();
  } catch {}
}
// 向きのロックをしていない人：横にしたら横いっぱいに、縦に戻したら全画面を終わる（YouTube アプリと同じ）。ロックしている人は横向きのまま
let wasLand = innerWidth > innerHeight;
window.addEventListener('resize', () => {
  const land = innerWidth > innerHeight, v = $('#viewer');
  if (wasLand && !land && v.classList.contains('fs') && v.classList.contains('rotv')) { wasLand = land; toggleFullscreen(); return; }
  wasLand = land;
  applyRot(true);
});


// iPhone で、LINE などから戻ったときに下のバーや「新規」が画面の途中に浮くことがある（端末側が画面の高さを間違える）。
// 実際に見えている範囲に合わせて位置を直す。文字を打っている間は下のバーを隠す
function fixBars() {
  const vv = window.visualViewport; if (!vv) return;
  const typing = document.activeElement?.matches?.('input, textarea, [contenteditable="true"]');
  const kb = typing && vv.height < window.innerHeight * 0.8;
  document.body.classList.toggle('kb-open', !!kb);
  // 下のバーと「新規」は、スクロールしても引っぱっても、いつも画面の同じ位置に置く（ずらさない）
  fixShift(typing);
}
// iPhone が、キーボードを閉じたあとや他のアプリから戻ったあとに、画面全体を上へずらしたままにすることがある（帯が途中に浮き、上のバーが消える）。
// 見つけたら、まず iPhone に正しい位置へ戻させ、戻らなければ、ずれた分だけ帯を下げて正しい場所に見せる
let shiftAt = 0, shiftLog = 0;
function fixShift(typing) {
  const vv = window.visualViewport, root = document.documentElement; if (!vv) return;
  const off = typing || vv.scale > 1.01 || document.hidden ? 0 : Math.round(vv.offsetTop);
  const short = !typing && navigator.standalone && innerWidth < innerHeight && vv.height < screen.height * 0.8;
  if ((off > 2 || short) && Date.now() - shiftAt > 250) {
    shiftAt = Date.now(); const y = window.scrollY; window.scrollTo(0, y + 1); window.scrollTo(0, y);
    if (!shiftLog) { shiftLog = 1; logError('vv-shift', JSON.stringify({ off, vh: vv.height, pt: vv.pageTop, ih: innerHeight, sh: screen.height, y, ae: document.activeElement?.tagName })); }
    setTimeout(fixBars, 120);
  }
  const now = off > 2 ? Math.round(vv.offsetTop) : 0;
  if ((root._vy || 0) !== now) { root._vy = now; root.style.setProperty('--vvy', now + 'px'); document.body.classList.toggle('vv-off', now > 0); }
}
setInterval(() => { if (!document.hidden) fixBars(); }, 1500);
if (window.visualViewport) { visualViewport.addEventListener('resize', fixBars); visualViewport.addEventListener('scroll', fixBars); }
['pageshow', 'focus', 'orientationchange'].forEach((ev) => window.addEventListener(ev, () => { fixBars(); setTimeout(fixBars, 300); }));
document.addEventListener('visibilitychange', () => { if (!document.hidden) { fixBars(); setTimeout(fixBars, 300); setTimeout(fixBars, 1000); } });
// キーボードを閉じたのに画面の高さの知らせが来ないことがあるので、入力欄から離れたときと画面に触れたときにも確かめる（下のバーが消えたままにならないように）
document.addEventListener('focusin', () => setTimeout(fixBars, 350));
document.addEventListener('focusout', () => { setTimeout(fixBars, 50); setTimeout(fixBars, 400); });
document.addEventListener('touchstart', () => { if (document.body.classList.contains('kb-open')) setTimeout(fixBars, 0); }, { passive: true, capture: true });
fixBars();


// 拡大を元に戻すボタン（全画面ボタンの横。拡大しているときだけ出る）
document.addEventListener('zoom-reset', () => { zoomReset(); $('#viewer').classList.remove('zoomed'); });
$('#vZoomReset')?.addEventListener('click', (e) => { e.stopPropagation(); e.currentTarget.blur(); document.dispatchEvent(new Event('zoom-reset')); });
if (location.hostname === 'localhost') window.__t = { mountRecord, stopMedia, AP_HTML, state, openViewer, api, actDays, pushSheet };

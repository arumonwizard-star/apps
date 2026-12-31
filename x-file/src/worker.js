// X-FILE — サーバー側（Cloudflare Workers）
// 画面（public/）以外の /api/* と /oauth/* をここで処理します。

const enc = new TextEncoder();

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
const fail = (message, status = 400) => json({ error: message }, status);

function b64url(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}
function safeEqual(a, b) {
  const x = enc.encode(String(a)), y = enc.encode(String(b));
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// ---- 認証 ----
// 管理者：管理者のパスワードでログイン（トークンは「admin.署名」。管理者のパスワードを変えると管理者はログアウト）
// メンバー：招待のパスワード＋名前で1回ログインすると、その人専用のトークン「m.ID.秘密」が発行される。
//   招待のパスワードを変えても、すでに入っている人はログアウトされない。外したい人は管理者が個別に外す。
// 管理者パスワードをアプリから変えたときは、その記録（ハッシュ）を元にする（変えると、ほかの管理者の端末はログアウト）
async function adminToken(env) {
  const custom = await getSetting(env, 'admin_pass');
  return `admin.${await hmac(env.TOKEN_SECRET, custom ? `admin2:${custom}` : `admin:${env.ADMIN_PASSCODE}`)}`;
}
// ---- パスワード（PBKDF2 でハッシュにして保存。元の文字は残さない） ----
async function passHash(password, saltB64) {
  const salt = saltB64 ? b64uDec(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 20000 }, key, 256);
  return { hash: b64url(bits), salt: b64url(salt) };
}
async function passCheck(password, stored) {
  if (!stored?.hash || !stored?.salt) return false;
  return safeEqual((await passHash(password, stored.salt)).hash, stored.hash);
}
const normPass = (s) => String(s || '').normalize('NFKC').trim();
async function checkInvite(env, pass) {
  const custom = await getSetting(env, 'invite_pass');
  if (custom) return passCheck(pass, sj(custom, null));
  return !!env.PASSCODE && safeEqual(pass, env.PASSCODE);
}
async function checkAdmin(env, pass) {
  const custom = await getSetting(env, 'admin_pass');
  if (custom) return passCheck(pass, sj(custom, null));
  return !!env.ADMIN_PASSCODE && safeEqual(pass, env.ADMIN_PASSCODE);
}
// 審査担当者用：アップロードまで試せるが、メンバー管理・YouTube 連携などの管理者操作はできない
async function reviewToken(env) {
  return `rev.${await hmac(env.TOKEN_SECRET, `reviewer:${env.REVIEW_PASSCODE}`)}`;
}
// Mac の自動書き出し用：Pages の PDF を送るだけの鍵（管理者のパスワードを変えると無効になる）
async function syncToken(env) {
  return `sync.${await hmac(env.TOKEN_SECRET, `sync:${env.ADMIN_PASSCODE}`)}`;
}
const randomSecret = () => b64url(crypto.getRandomValues(new Uint8Array(24)));
// 端末の種類（台数を数えるため。同じ端末で何度ログインしても1台）
function devLabel(ua) {
  ua = String(ua || '');
  return /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Macintosh|Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux|CrOS/.test(ua) ? 'PC' : null;
}
// 名前を、過去の記録・付箋・タスク・ほかの端末まで全部つけかえる。1回のまとまりで行うので、途中で半端に終わらない
async function renameAll(env, from, to, merge) {
  const D = env.DB, st = [], add = (sql, ...a) => st.push(D.prepare(sql).bind(...a));
  const { results: tb } = await D.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'").all();
  const def = new Map(tb.map((r) => [r.name, String(r.sql || '')])), has = (t, c) => def.has(t) && new RegExp(`\\b${c}\\b`).test(def.get(t));
  const COLS = { items: ['added_by', 'owner', 'pdf_req_by'], comments: ['who_name'], activity: ['who_name', 'owner'], album_items: ['added_by'], albums: ['created_by'], trash: ['deleted_by'], access_requests: ['name', 'done_by'], members: ['name'], push_subs: ['name'], doc_notes: ['who_name', 'answered_by'], folder_memos: ['by_name'], folder_replies: ['who_name'], pins: ['who_name'], note_replies: ['who_name'], diary: ['who_name'], tasks: ['from_name', 'done_by'], cal_events: ['from_name'], wishes: ['who_name'], groups: ['created_by'] };
  for (const [t, cs] of Object.entries(COLS)) for (const c of cs) if (has(t, c)) add(`UPDATE ${t} SET ${c} = ? WHERE ${c} = ?`, to, from);
  // 名前の一覧（JSON）
  const swap = (v) => { const a = sj(v, null); return Array.isArray(a) && a.includes(from) ? JSON.stringify([...new Set(a.map((x) => (x === from ? to : x)))]) : null; };
  for (const [t, c] of [['items', 'shared'], ['items', 'vis_names'], ['doc_notes', 'to_names'], ['tasks', 'to_names'], ['cal_events', 'to_names'], ['groups', 'members']]) {
    if (!has(t, c)) continue;
    const { results } = await D.prepare(`SELECT id, ${c} AS v FROM ${t} WHERE instr(${c}, ?) > 0`).bind(from).all();
    for (const r of results) { const v = swap(r.v); if (v) add(`UPDATE ${t} SET ${c} = ? WHERE id = ?`, v, r.id); }
  }
  if (has('tasks', 'done_names')) {
    const { results } = await D.prepare('SELECT id, done_names FROM tasks WHERE instr(done_names, ?) > 0').bind(from).all();
    for (const r of results) { const o = sj(r.done_names, null); if (!o || !Object.hasOwn(o, from)) continue; if (!Object.hasOwn(o, to)) o[to] = o[from]; delete o[from]; add('UPDATE tasks SET done_names = ? WHERE id = ?', JSON.stringify(o), r.id); }
  }
  // ゴミ箱の中身
  if (def.has('trash_items')) {
    const { results } = await D.prepare('SELECT item_id, data FROM trash_items WHERE instr(data, ?) > 0').bind(from).all();
    for (const r of results) { const o = sj(r.data, null); if (!o) continue; let ch = false; for (const k of ['added_by', 'owner', 'pdf_req_by']) if (o[k] === from) { o[k] = to; ch = true; } for (const k of ['shared', 'vis_names']) { const v = swap(o[k]); if (v) { o[k] = v; ch = true; } } if (ch) add('UPDATE trash_items SET data = ? WHERE item_id = ?', JSON.stringify(o), r.item_id); }
  }
  for (const [t, c] of [['reactions', 'who_name'], ['views', 'who'], ['bookmarks', 'who_name'], ['users', 'name']]) if (def.has(t)) { add(`UPDATE OR IGNORE ${t} SET ${c} = ? WHERE ${c} = ?`, to, from); add(`DELETE FROM ${t} WHERE ${c} = ?`, from); }
  if (def.has('presence')) add('DELETE FROM presence WHERE name = ?', from);
  // 写真：ある方を残す。両方にあれば、あとから設定した方
  const { results: av } = await D.prepare('SELECT name, updated_at FROM avatars WHERE name IN (?, ?)').bind(from, to).all();
  const af = av.find((r) => r.name === from), at = av.find((r) => r.name === to);
  if (af && (!at || af.updated_at > at.updated_at)) { add('DELETE FROM avatars WHERE name = ?', to); add('UPDATE avatars SET name = ? WHERE name = ?', to, from); } else if (af) add('DELETE FROM avatars WHERE name = ?', from);
  // 見られる範囲：名前の変更では引き継ぐ。統合では残す名前の設定のまま
  if (def.has('limited')) { if (!merge) add('INSERT OR IGNORE INTO limited (name, at) SELECT ?, at FROM limited WHERE name = ?', to, from); add('DELETE FROM limited WHERE name = ?', from); }
  // 設定
  for (const k of ['theme:', 'npref:', 'seen:', 'tseen:', 'news:']) { add('UPDATE OR IGNORE settings SET key = ? WHERE key = ?', k + to, k + from); add('DELETE FROM settings WHERE key = ?', k + from); }
  const { results: la } = await D.prepare("SELECT key, value FROM settings WHERE substr(key, 1, 3) = 'la.' AND instr(value, ?) > 0").bind(from).all();
  for (const r of la) { const o = sj(r.value, null); if (!o || typeof o !== 'object') continue; let ch = false; for (const k of Object.keys(o)) if (o[k] === from) { o[k] = to; ch = true; } if (ch) add('UPDATE settings SET value = ? WHERE key = ?', JSON.stringify(o), r.key); }
  const put = (k, v) => add('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, JSON.stringify(v));
  const rd = async (k, d) => sj((await D.prepare('SELECT value FROM settings WHERE key = ?').bind(k).first())?.value, d) || d;
  const an = await rd('admin_names', []); if (an.includes(from)) put('admin_names', [...new Set(an.map((x) => (x === from ? to : x)))]);
  const al = await rd('name_alias', {}); for (const k of Object.keys(al)) if (al[k] === from) al[k] = to; delete al[to]; al[from] = to; put('name_alias', al);   // 古い名前で入っても、この人になる
  await D.batch(st);
  SET_CACHE.clear(); globalThis.__adminNames = null;
}
async function nameTaken(env, name) {
  if (/^(名無し|システム|Mac（自動）)$/.test(name)) return true;
  return !!(await env.DB.prepare('SELECT 1 AS x FROM users WHERE name = ? UNION SELECT 1 FROM members WHERE name = ?').bind(name, name).first());
}
async function isAdminName(env, name) {
  const c = globalThis.__adminNames;
  if (!c || Date.now() - c.at > 60e3) globalThis.__adminNames = { at: Date.now(), list: sj(await getSetting(env, 'admin_names'), []) || [] };
  if (!globalThis.__adminNames.list.includes(name)) {
    if (Date.now() - globalThis.__adminNames.at < 5e3) return false;
    globalThis.__adminNames = { at: Date.now(), list: sj(await getSetting(env, 'admin_names'), []) || [] };   // 名前を変えた直後のため、読み直す
    if (!globalThis.__adminNames.list.includes(name)) return false;
  }
  return !!(await env.DB.prepare('SELECT 1 FROM users WHERE name = ?').bind(name).first());
}
async function verifyToken(env, token, ua = null) {
  if (!token) return null;
  if (token.startsWith('admin.')) return safeEqual(token, await adminToken(env)) ? { role: 'admin', memberId: null, name: null } : null;
  if (token.startsWith('sync.')) return safeEqual(token, await syncToken(env)) ? { role: 'sync', memberId: null, name: 'Mac（自動）' } : null;
  if (token.startsWith('rev.')) return env.REVIEW_PASSCODE && safeEqual(token, await reviewToken(env)) ? { role: 'reviewer', memberId: null, name: null } : null;
  const mm = token.match(/^m\.([\w-]+)\.([\w-]+)$/);
  if (!mm) return null;
  const row = await env.DB.prepare('SELECT id, name, secret_hash, last_seen, dev FROM members WHERE id = ?').bind(mm[1]).first();
  if (!row || !safeEqual(row.secret_hash, await hmac(env.TOKEN_SECRET, 'member:' + mm[2]))) return null;
  // 最後に使った時刻は10分ごとに記録（「〇分前」を出すため）。端末の種類もここで覚える
  if (Date.now() - (row.last_seen || 0) > 600e3 || (!row.dev && devLabel(ua))) await env.DB.prepare('UPDATE members SET last_seen = ?, dev = COALESCE(dev, ?) WHERE id = ?').bind(Date.now(), devLabel(ua), row.id).run();
  // 管理者の名前（自分のパスワードを決めている人だけ）でログインした端末は、管理者として動く
  if (await isAdminName(env, row.name)) return { role: 'admin', memberId: row.id, name: row.name };
  return { role: 'member', memberId: row.id, name: row.name };
}
function headerName(req) {
  try { return decodeURIComponent(req.headers.get('x-user-name') || '').slice(0, 40).trim(); }
  catch { return ''; }
}

// ---- YouTube ----
function parseYouTubeId(input) {
  if (!input) return null;
  const s = String(input).trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/|v\/))([\w-]{11})/);
  return m ? m[1] : null;
}
async function youtubeTitle(id) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`);
    if (!r.ok) return null;
    return (await r.json()).title || null;
  } catch { return null; }
}
// 設定は、同じ処理の中で何度も読むので、数秒だけ覚えておく（データベースへの往復を減らす）
const SET_CACHE = new Map();
async function getSetting(env, key) {
  const c = SET_CACHE.get(key);
  if (c && Date.now() - c.at < 6000) return c.v;
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first();
  const v = row ? row.value : null;
  if (!/^(probe_|cs_apply)/.test(key)) SET_CACHE.set(key, { v, at: Date.now() });
  return v;
}
async function setSetting(env, key, value) {
  SET_CACHE.delete(key);
  await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(key, value).run();
  SET_CACHE.delete(key);
}
// 連携した YouTube アカウント（複数可）と「デフォルト」アカウント
async function getAccounts(env) {
  let list = [];
  try { list = JSON.parse((await getSetting(env, 'yt_accounts')) || '[]'); } catch {}
  const legacy = await getSetting(env, 'yt_refresh_token');
  if (!list.length && legacy) list = [{ id: 'legacy', email: '（以前に連携したアカウント）', refresh_token: legacy, added_at: Date.now() }];
  let def = await getSetting(env, 'yt_default');
  if (!list.some((a) => a.id === def)) def = list[0]?.id || null;
  return { list, def };
}
async function saveAccounts(env, list, def) {
  await setSetting(env, 'yt_accounts', JSON.stringify(list));
  await setSetting(env, 'yt_default', def || '');
}
function maskEmail(e) {
  const m = String(e).match(/^(.{1,3})[^@]*(@.*)$/);
  return m ? m[1] + '***' + m[2] : e;
}
// 表示名：チャンネル名（取れないときはメールアドレスを伏せたもの）
const accLabel = (a) => (a && (a.channel_title || maskEmail(a.email))) || null;
// つないだアカウントの YouTube チャンネル名を取ってくる
async function fetchChannel(accessToken) {
  try {
    const r = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { authorization: `Bearer ${accessToken}` } });
    const c = (await r.json()).items?.[0];
    return c ? { channel_id: c.id, channel_title: c.snippet?.title || null } : {};
  } catch { return {}; }
}
async function sha256Hex(s) {
  const b = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const normEmail = (s) => String(s || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();

// YT_DIRECT_UPLOAD: "true" = 全員、"admin" = 管理者だけ（審査前の動作確認・録画用）、それ以外 = オフ
async function directUploadReady(env, role) {
  const mode = env.YT_DIRECT_UPLOAD;
  if (mode !== 'true' && !(mode === 'admin' && (role === 'admin' || role === 'reviewer'))) return false;
  return (await getAccounts(env)).list.length > 0;
}
async function googleAccessToken(env, account) {
  const refresh = account?.refresh_token;
  if (!refresh) throw new Error('YouTube がまだ連携されていません');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: refresh, grant_type: 'refresh_token',
    }),
  });
  const data = await r.json();
  if (!r.ok) throw new Error('Google の認証に失敗しました: ' + (data.error_description || data.error));
  return data.access_token;
}

// アプリで動画の名前を変えたら、YouTube のタイトルも変える
// 結果: updated（変更した）/ none（連携アカウントなし）/ not_owner（連携アカウントの動画ではない）/ scope（権限が足りない）/ error
async function syncYoutubeTitle(env, item, title) {
  const { list } = await getAccounts(env);
  if (!list.length) return 'none';
  const ytTitle = title.replace(/</g, '＜').replace(/>/g, '＞').slice(0, 100);
  const candidates = item.yt_account ? list.filter((a) => a.id === item.yt_account) : list;
  let sawScope = false;
  for (const acc of candidates) {
    try {
      const token = await googleAccessToken(env, acc);
      const auth = { authorization: `Bearer ${token}` };
      const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(item.youtube_id)}`, { headers: auth });
      if (r.status === 401 || r.status === 403) { sawScope = true; continue; }
      const v = (await r.json()).items?.[0];
      if (!v) continue;
      // categoryId などを消さないよう、今の内容にタイトルだけ差し替えて送る
      const snippet = { title: ytTitle, categoryId: v.snippet.categoryId, description: v.snippet.description, tags: v.snippet.tags, defaultLanguage: v.snippet.defaultLanguage };
      const u = await fetch('https://www.googleapis.com/youtube/v3/videos?part=snippet', {
        method: 'PUT', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ id: item.youtube_id, snippet }),
      });
      if (u.ok) {
        if (!item.yt_account) await env.DB.prepare('UPDATE items SET yt_account = ? WHERE id = ?').bind(acc.id, item.id).run();
        return 'updated';
      }
      const err = (await u.json().catch(() => ({}))).error;
      if (u.status === 403 && /insufficient|scope/i.test(JSON.stringify(err || ''))) sawScope = true;
    } catch { /* 次のアカウントを試す */ }
  }
  return sawScope ? 'scope' : 'not_owner';
}

// 画像の保存先：Gyazo のトークンがあれば Gyazo、なければ ImgBB
// マイドライブの画像は、持ち主それぞれの Gyazo アカウントに置く（ハイパードライブだけ共通のアカウント）
const gzTok = async (env, owner) => (owner ? (await getSetting(env, 'gyz:' + owner)) || null : env.GYAZO_ACCESS_TOKEN || null);
const imageHost = (env) => (env.GYAZO_ACCESS_TOKEN ? 'gyazo' : env.IMGBB_API_KEY ? 'imgbb' : null);

// 一覧用の小さいサムネイル（Gyazo が作る縮小画像）。400px 版が取れればそれ、だめなら 200px 版
async function bestGyazoThumb(thumb) {
  if (!thumb) return null;
  const big = thumb.replace(/\/thumb\/\d+\//, '/thumb/400/');
  if (big !== thumb) { const r = await fetch(big, { method: 'HEAD' }).catch(() => null); if (r?.ok) return big; }
  return thumb;
}
// 前に上げた画像のサムネイルを、小さい版に入れ替える（1回で最大 n 枚）
async function backfillThumbs(env, n = 12) {
  if (!env.GYAZO_ACCESS_TOKEN) return 0;
  const { results } = await env.DB.prepare("SELECT id, host_id FROM items WHERE type = 'image' AND host = 'gyazo' AND host_id IS NOT NULL AND thumb_url = image_url LIMIT ?").bind(n).all();
  let done = 0;
  for (const it of results) {
    const r = await fetch(`https://api.gyazo.com/api/images/${encodeURIComponent(it.host_id)}`, { headers: { authorization: `Bearer ${env.GYAZO_ACCESS_TOKEN}` } }).catch(() => null);
    if (!r?.ok) continue;
    const t = await bestGyazoThumb((await r.json().catch(() => ({}))).thumb_url);
    if (t) { await env.DB.prepare('UPDATE items SET thumb_url = ? WHERE id = ?').bind(t, it.id).run(); done++; }
  }
  return done;
}

// アプリで消した画像は Gyazo からも消す（一覧から URL を辿れなくなるため）
// 複製したものは元と同じ保存先（Gyazo・ドライブ・audio.com）を指すので、ほかに使っているものがあれば消さない・名前を変えない
async function sharedRef(env, row) {
  if (row.type === 'image' && row.image_url) return !!(await env.DB.prepare('SELECT 1 FROM items WHERE image_url = ? AND id != ? UNION ALL SELECT 1 FROM trash_items WHERE item_id != ? AND data LIKE ? LIMIT 1').bind(row.image_url, row.id, row.id, '%' + row.image_url + '%').first());
  if (row.host_id && (row.host === 'gdrive' || row.host === 'audiocom')) return !!(await env.DB.prepare('SELECT 1 FROM items WHERE host = ? AND host_id = ? AND id != ? UNION ALL SELECT 1 FROM trash_items WHERE item_id != ? AND data LIKE ? LIMIT 1').bind(row.host, row.host_id, row.id, row.id, '%"host_id":"' + row.host_id + '"%').first());
  return false;
}

async function deleteHostedImages(env, rows) {
  const results = [];
  for (const r of rows.filter((x) => x.type === 'image' && x.host === 'gyazo' && x.host_id)) if (!(await sharedRef(env, r))) results.push(r);
  let failed = 0;
  await Promise.all(results.map(async (r) => {
    const tok = (await gzTok(env, r.owner || null)) || env.GYAZO_ACCESS_TOKEN; if (!tok) return;
    const x = await fetch(`https://api.gyazo.com/api/images/${encodeURIComponent(r.host_id)}`, { method: 'DELETE', headers: { authorization: `Bearer ${tok}` } }).catch(() => null);
    if (!x || (!x.ok && x.status !== 404 && x.status !== 403)) failed++;
  }));
  return failed;
}

// アプリで消したファイルは Google ドライブのゴミ箱に入れる（30日間は元に戻せる）
async function trashDriveFiles(env, rows) {
  let trashed = 0;
  const files = [];
  for (const r of rows.filter((x) => x.type === 'file' && x.host === 'gdrive' && x.host_id)) if (!(await sharedRef(env, r))) files.push(r);
  files.push(...rows.filter((r) => r.orig_id).map((r) => ({ host_id: r.orig_id })));
  if (!files.length) return { trashed, failed: 0 };
  const d = await getDrive(env);
  if (!d?.refresh_token) return { trashed, failed: 0 };
  const token = await googleAccessToken(env, d).catch(() => null);
  if (!token) return { trashed, failed: files.length };
  for (const f of files.slice(0, 20)) {
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.host_id)}?fields=id`, {
      method: 'PATCH', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ trashed: true }),
    }).catch(() => null);
    if (r && (r.ok || r.status === 404)) trashed++;
  }
  return { trashed, failed: files.length - trashed };
}

// 動作記録（最新 500 件だけ残す）
async function writeLog(env, who, level, msg, detail) {
  try {
    await env.DB.prepare('INSERT INTO logs (at, who, level, msg, detail) VALUES (?, ?, ?, ?, ?)')
      .bind(Date.now(), String(who || '').slice(0, 40), level, String(msg || '').slice(0, 200), String(detail || '').slice(0, 3000)).run();
    if (Math.random() < 0.05) await env.DB.prepare('DELETE FROM logs WHERE id <= (SELECT MAX(id) - 500 FROM logs)').run();
  } catch {}
}

// アプリで消した動画は YouTube からも消す（連携チャンネルの動画のみ。ほかのフォルダにも同じ動画があれば残す）
async function deleteYoutubeVideos(env, rows, who) {
  const out = { deleted: 0, kept: 0, notOwner: 0, failed: 0 };
  const vids = rows.filter((r) => r.type === 'video' && r.youtube_id);
  const ids = rows.map((r) => r.id);
  if (!vids.length) return out;
  const { list } = await getAccounts(env);
  if (!list.length) { out.notOwner = vids.length; return out; }
  const idSet = new Set(ids), tokens = new Map();
  const tokenFor = async (a) => { if (!tokens.has(a.id)) tokens.set(a.id, await googleAccessToken(env, a).catch(() => null)); return tokens.get(a.id); };
  for (const v of vids.slice(0, 20)) {   // 1回で消すのは 20 本まで（Cloudflare の通信回数の上限のため）
    const { results: others } = await env.DB.prepare("SELECT id FROM items WHERE type = 'video' AND youtube_id = ?").bind(v.youtube_id).all();
    if (others.some((o) => !idSet.has(o.id))) { out.kept++; continue; }
    const inTrash = await env.DB.prepare("SELECT 1 FROM trash_items WHERE yt = ? AND trash_id NOT IN (SELECT trash_id FROM trash_items WHERE item_id = ?) LIMIT 1").bind(v.youtube_id, v.id).first().catch(() => null);
    if (inTrash) { out.kept++; continue; }
    const cands = v.yt_account ? list.filter((a) => a.id === v.yt_account) : list;
    let done = false;
    for (const a of cands) {
      const t = await tokenFor(a); if (!t) continue;
      const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?id=${encodeURIComponent(v.youtube_id)}`, { method: 'DELETE', headers: { authorization: `Bearer ${t}` } });
      if (r.status === 204 || r.status === 404) { done = true; break; }
      if (r.status !== 403) await writeLog(env, who, 'server', 'youtube-delete ' + r.status, (await r.text()).slice(0, 400));
    }
    if (done) out.deleted++; else out.notOwner++;
  }
  return out;
}

// ---- audio.com（音源の保存先。限定公開で上げて、URL をアプリに残す） ----
const AC = 'https://api.audio.com';
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function audioAccount(env) { return sj(await getSetting(env, 'audio_account'), null); }
async function audioToken(env) {
  const a = await audioAccount(env);
  if (!a?.refresh_token) throw new Error('音源の保存先がまだ連携されていません');
  if (a.access_token && a.exp > Date.now() + 60e3) return a.access_token;
  const c = sj(await getSetting(env, 'audio_client'), {});
  const r = await fetch(AC + '/auth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: a.refresh_token, client_id: c.client_id || '', ...(c.client_secret ? { client_secret: c.client_secret } : {}) }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) { await writeLog(env, 'system', 'server', 'audio-refresh ' + r.status, JSON.stringify(d).slice(0, 300)); throw new Error('音源の保存先の認証が切れました（管理者が連携し直してください）'); }
  await setSetting(env, 'audio_account', JSON.stringify({ ...a, access_token: d.access_token, refresh_token: d.refresh_token || a.refresh_token, exp: Date.now() + (Number(d.expires_in) || 3600) * 1000 }));
  return d.access_token;
}
async function acFetch(env, path, opts = {}) {
  const t = await audioToken(env);
  return fetch(AC + path, { ...opts, headers: { authorization: `Bearer ${t}`, accept: 'application/json', ...(opts.body && typeof opts.body === 'string' ? { 'content-type': 'application/json' } : {}), ...(opts.headers || {}) } });
}
async function deleteAudioCom(env, rows) {
  const list = [];
  for (const r of rows.filter((x) => x.type === 'file' && x.host === 'audiocom' && x.host_id)) if (!(await sharedRef(env, r))) list.push(r);
  let failed = 0;
  for (const r of list.slice(0, 20)) { const x = await acFetch(env, '/v1/audio/delete?id=' + encodeURIComponent(r.host_id), { method: 'POST' }).catch(() => null); if (!x || (!x.ok && x.status !== 404)) failed++; }
  return failed;
}

// 長さ・解像度・容量（わかっているものだけ。すでに入っている値は上書きしない）
async function setMeta(env, id, b) {
  const n = (v) => { v = Number(v); return Number.isFinite(v) && v > 0 ? v : null; };
  const d = n(b.duration), w = n(b.width), h = n(b.height), z = n(b.size);
  if (!d && !w && !h && !z) return;
  await env.DB.prepare('UPDATE items SET duration = COALESCE(duration, ?), width = COALESCE(width, ?), height = COALESCE(height, ?), size = COALESCE(size, ?) WHERE id = ?')
    .bind(d, w ? Math.round(w) : null, h ? Math.round(h) : null, z ? Math.round(z) : null, id).run();
}

// 動画・音源の元のファイル（圧縮されていないもの）を Google ドライブに残して、ダウンロードに使う
async function attachOrig(env, itemId, did, who) {
  if (!itemId || !/^[\w-]{10,}$/.test(String(did || ''))) return;
  const pr = await driveFetch(env, `drive/v3/files/${encodeURIComponent(did)}/permissions?fields=id`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'anyone' }),
  }).catch(() => null);
  if (!pr || !pr.ok) await writeLog(env, who, 'server', 'orig-permission ' + (pr?.status || 'x'), pr ? (await pr.text()).slice(0, 300) : '');
  await env.DB.prepare('UPDATE items SET orig_id = ? WHERE id = ?').bind(did, itemId).run();
}

// ---- Cosense にバックアップ（アプリが動かなくなっても、素材の URL と詳細を見られるように） ----
const jstDay = (ms) => { if (!ms) return '—'; const d = new Date(ms + 9 * 3600e3); return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`; };
const humanSize = (n) => !n ? null : n >= 1073741824 ? (n / 1073741824).toFixed(1) + 'GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB';
const humanDur = (sec) => { if (!sec) return null; sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, x = sec % 60; return h ? `${h}時間${m}分${x}秒` : m ? `${m}分${x}秒` : `${x}秒`; };
function itemUrl(it) {
  if (it.type === 'video') return it.youtube_id ? `https://youtu.be/${it.youtube_id}` : null;
  if (it.type === 'image') return it.image_url || it.page_url;
  if (it.host === 'audiocom') return it.page_url;
  return it.page_url || it.image_url;
}
// ---- Google ドライブに毎日バックアップ（アプリが動かなくなっても、中身を全部取り出せるように） ----
// 「X-FILE バックアップ」フォルダ1つに、①ブラウザで開ける一覧（HTML）②全部のデータ（JSON、毎回上書き）③Mac から届いた PDF を置く
const BK_SAFE_SETTINGS = /^(about|about_at|admin_names)$/;   // 背景とカラー（人ごとの見た目）は入れない
async function bkUpload(env, { name, mime, body, id, parent }) {
  const meta = id ? {} : { name, parents: [parent] };
  const enc = new TextEncoder(), bd = 'xfile' + crypto.randomUUID().replace(/-/g, '');
  const head = enc.encode(`--${bd}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\ncontent-type: ${mime}\r\n\r\n`);
  const data = typeof body === 'string' ? enc.encode(body) : new Uint8Array(body), tail = enc.encode(`\r\n--${bd}--`);
  const all = new Uint8Array(head.length + data.length + tail.length); all.set(head, 0); all.set(data, head.length); all.set(tail, head.length + data.length);
  const r = await driveFetch(env, `upload/drive/v3/files${id ? '/' + id : ''}?uploadType=multipart&fields=id`, { method: id ? 'PATCH' : 'POST', headers: { 'content-type': `multipart/related; boundary=${bd}` }, body: all });
  if (r.status === 404 && id) return bkUpload(env, { name, mime, body, parent });   // 消されていたら作り直す
  if (!r.ok) throw new Error(`ドライブに書き込めませんでした（${r.status}）`);
  return (await r.json()).id;
}
async function bkFolder(env, name, parent, known) {
  if (known) { const r = await driveFetch(env, `drive/v3/files/${known}?fields=id,trashed`); if (r.ok && !(await r.json()).trashed) return known; }
  const r = await driveFetch(env, 'drive/v3/files?fields=id', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', ...(parent ? { parents: [parent] } : {}) }) });
  if (!r.ok) throw new Error(`ドライブにフォルダを作れませんでした（${r.status}）`);
  return (await r.json()).id;
}
function bkHtml(d) {
  const e = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const kids = new Map(); for (const it of d.items) { const k = it.parent_id || (it.owner ? 'me:' + it.owner : 'root'); if (!kids.has(k)) kids.set(k, []); kids.get(k).push(it); }
  const cm = new Map(); for (const c of d.comments) { if (!cm.has(c.item_id)) cm.set(c.item_id, []); cm.get(c.item_id).push(c); }
  const kind = (it) => it.type === 'folder' ? 'フォルダ' : it.type === 'video' ? '動画' : it.type === 'image' ? '画像' : it.host === 'audiocom' ? '音源' : it.host === 'cosense' ? 'Cosense' : 'ファイル';
  const row = (it) => {
    const u = itemUrl(it), meta = [kind(it), it.added_by, jstDay(it.created_at), humanSize(it.size), humanDur(it.duration)].filter(Boolean).join('・');
    const cs = (cm.get(it.id) || []).map((c) => `<div class="c">${e(c.who_name)}：${e(c.body)}</div>`).join('');
    return `<li>${u ? `<a href="${e(u)}" target="_blank" rel="noopener">${e(it.name)}</a>` : e(it.name)} <span class="m">${e(meta)}</span>${cs}</li>`;
  };
  const tree = (k, depth = 0) => {
    const list = (kids.get(k) || []).sort((a, b) => (a.type === 'folder') === (b.type === 'folder') ? String(a.name).localeCompare(b.name, 'ja') : a.type === 'folder' ? -1 : 1);
    if (!list.length || depth > 30) return '';
    return `<ul>${list.map((it) => it.type === 'folder' ? `<li class="f"><details${depth < 1 ? ' open' : ''}><summary>📁 ${e(it.name)} <span class="m">${e([it.added_by, jstDay(it.created_at)].filter(Boolean).join('・'))}</span></summary>${tree(it.id, depth + 1)}</details></li>` : row(it)).join('')}</ul>`;
  };
  const owners = [...new Set(d.items.filter((i) => i.owner && !i.parent_id).map((i) => i.owner))];
  const byId = new Map(d.items.map((i) => [i.id, i]));
  const albums = d.albums.map((a) => `<details><summary>🖼 ${e(a.name)} <span class="m">${d.album_items.filter((x) => x.album_id === a.id).length}件</span></summary><ul>${d.album_items.filter((x) => x.album_id === a.id).map((x) => byId.get(x.item_id)).filter(Boolean).map(row).join('')}</ul></details>`).join('');
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>X-FILE バックアップ ${e(jstDay(d.made_at))}</title>
<style>body{font:15px/1.6 -apple-system,"Hiragino Sans",sans-serif;margin:0;padding:20px;background:#111;color:#eee}a{color:#9bd0ff}h1{font-size:20px}h2{font-size:17px;margin:28px 0 8px;border-bottom:1px solid #333;padding-bottom:4px}ul{list-style:none;padding-left:18px;margin:4px 0}li{margin:3px 0}summary{cursor:pointer;font-weight:700}.m{color:#888;font-size:12px;font-weight:400}.c{color:#bbb;font-size:13px;padding-left:12px;border-left:2px solid #333;margin:2px 0}</style></head><body>
<h1>X-FILE バックアップ</h1><p class="m">${e(new Date(d.made_at + 9 * 3600e3).toISOString().replace('T', ' ').slice(0, 16))} 時点・${d.items.length}件</p>
<h2>ハイパードライブ</h2>${tree('root')}
${owners.map((o) => `<h2>マイドライブ（${e(o)}）</h2>${tree('me:' + o)}`).join('')}
<h2>アルバム</h2>${albums || '<p class="m">なし</p>'}
</body></html>`;
}
// 過去のバックアップを「X-FILE バックアップ」1つのフォルダにまとめる（日付ごとのファイル・PDF 用のフォルダ・重複したフォルダをなくす）
async function bkConsolidate(env, folder, b) {
  const list = async (q) => { const r = await driveFetch(env, 'drive/v3/files?pageSize=1000&fields=files(id)&q=' + encodeURIComponent(q)); return r.ok ? (await r.json()).files.map((f) => f.id) : []; };
  const trash = (id) => driveFetch(env, `drive/v3/files/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ trashed: true }) }).catch(() => {});
  const move = (id, from) => driveFetch(env, `drive/v3/files/${id}?addParents=${folder}&removeParents=${from}`, { method: 'PATCH' }).catch(() => {});
  // ほかのフォルダ（PDF 用・重複）の中身を、このフォルダへ移す
  const others = new Set((await list("name='X-FILE バックアップ' and mimeType='application/vnd.google-apps.folder' and trashed=false")).filter((x) => x !== folder));
  if (b.pdf_folder && b.pdf_folder !== folder) others.add(b.pdf_folder);
  for (const o of others) {
    for (const id of await list(`'${o}' in parents and trashed=false`)) await move(id, o);
    await trash(o);
  }
  // 日付ごとのデータは、最新のデータ（ドライブの「版の履歴」で戻せる）にまとめる
  for (const id of Object.values(b.days || {})) await trash(id);
}
async function driveBackup(env, force = false) {
  const b = sj(await getSetting(env, 'backup'), {}) || {};
  if (!force && b.at && Date.now() - b.at < 20 * 3600e3) return { skipped: true };
  const save = (x) => setSetting(env, 'backup', JSON.stringify({ ...b, ...x }));
  try {
    const all = async (sql) => (await env.DB.prepare(sql).all()).results;
    const d = {
      app: 'X-FILE', made_at: Date.now(),
      items: await all('SELECT * FROM items'), albums: await all('SELECT * FROM albums'), album_items: await all('SELECT * FROM album_items'),
      comments: await all('SELECT * FROM comments'), reactions: await all('SELECT * FROM reactions'), bookmarks: await all('SELECT * FROM bookmarks'),
      views: await all('SELECT * FROM views'), groups: await all('SELECT * FROM groups'), limited: await all('SELECT * FROM limited'),
      access_requests: await all('SELECT * FROM access_requests'), trash: await all('SELECT * FROM trash'), trash_items: await all('SELECT * FROM trash_items'),
      activity: await all('SELECT * FROM activity ORDER BY id DESC LIMIT 20000'), avatars: await all('SELECT * FROM avatars'),
      members: await all('SELECT id, name, created_at, last_seen, dev FROM members'), users: await all('SELECT name, created_at FROM users'),
      settings: (await all('SELECT key, value FROM settings')).filter((x) => BK_SAFE_SETTINGS.test(x.key)), folder_icons: {},
    };
    for (const t of ['doc_notes', 'pins', 'note_replies', 'folder_memos', 'folder_replies', 'diary', 'tasks', 'cal_events', 'wishes']) d[t] = await all('SELECT * FROM ' + t).catch(() => []);
    for (const f of d.items.filter((i) => i.icon)) { const buf = await env.PDFS?.get('ficon:' + f.id, 'arrayBuffer'); if (buf) { let bin = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 8192) bin += String.fromCharCode(...u.subarray(i, i + 8192)); d.folder_icons[f.id] = btoa(bin); } }
    const folder = await bkFolder(env, 'X-FILE バックアップ', null, b.folder);
    const day = jstDay(d.made_at).replace(/\//g, '-');
    const html_id = await bkUpload(env, { name: 'X-FILE 一覧（ブラウザで開く）.html', mime: 'text/html', body: bkHtml(d), id: folder === b.folder ? b.html_id : null, parent: folder });
    const json = JSON.stringify(d);
    const json_id = await bkUpload(env, { name: 'X-FILE データ（最新）.json', mime: 'application/json', body: json, id: folder === b.folder ? b.json_id : null, parent: folder });
    if (!b.flat) await bkConsolidate(env, folder, b).catch((e) => writeLog(env, 'system', 'sync', 'backup-error', 'まとめ直し：' + String(e && e.message || e)));
    // Mac から届いた PDF（変わったものだけ）も、同じフォルダに置く
    const pdfs = (folder === b.folder ? b.pdfs : null) || {};
    for (const it of d.items.filter((i) => i.pdf_at)) {
      const was = pdfs[it.id]; if (was && was.at === it.pdf_at) continue;
      const buf = await env.PDFS?.get('pdf:' + it.id, 'arrayBuffer'); if (!buf) continue;
      const id = await bkUpload(env, { name: String(it.name).replace(/\.pdf$/i, '') + '.pdf', mime: 'application/pdf', body: buf, id: was?.id, parent: folder });
      pdfs[it.id] = { id, at: it.pdf_at };
    }
    await save({ at: Date.now(), error: null, flat: true, folder, html_id, json_id, days: null, pdf_folder: null, pdfs, n: d.items.length });
    return { ok: true, n: d.items.length, folder };
  } catch (e) {
    await save({ error: String(e.message || e), tried_at: Date.now() });
    await writeLog(env, 'system', 'sync', 'backup-error', String(e.message || e));
    return { error: String(e.message || e) };
  }
}
// リンクのサムネイル：ページの og:image などが取れないとき（Amazon など、読みに行くと断られるサイト）は、
// ページを本物のブラウザで開いて画像を取ってくれるサービス（microlink）に頼む。それでもなければ、ページの見た目を撮った画像にする
async function linkThumbFallback(url) {
  // ① SNS のリンク表示用の名乗りで読みに行く（多くのサイトは、この名乗りには題名と画像を返す）
  for (const ua of ['facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'Twitterbot/1.0', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1']) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': ua, 'accept-language': 'ja,en;q=0.8', accept: 'text/html' }, signal: AbortSignal.timeout(6000), redirect: 'follow' });
      if (!r.ok) continue;
      const html = (await r.text()).slice(0, 400000);
      const m = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url|:url)?|twitter:image(?::src)?)["'][^>]*content=["']([^"']+)/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["']/i)
        || html.match(/"image"\s*:\s*(?:\[\s*)?"(https?:[^"]+)"/);
      if (m) return new URL(m[1].replace(/&amp;/g, '&').replace(/\\\//g, '/'), url).toString();
    } catch {}
  }
  // ② ページを本物のブラウザで開いて画像を取ってくれるサービスに頼む（混んでいたら少し待ってやり直す）
  const ask = async (extra) => {
    for (let i = 0; i < 3; i++) {
      const r = await fetch('https://api.microlink.io/?url=' + encodeURIComponent(url) + extra, { signal: AbortSignal.timeout(12000) });
      const j = await r.json().catch(() => null);
      linkThumbFallback.last = `${r.status} ${j?.status || ''} ${j?.code || ''}`;
      if (r.status === 429) { await new Promise((ok) => setTimeout(ok, 2500 * (i + 1))); continue; }
      return j?.status === 'success' ? j.data : null;
    }
    return null;
  };
  try {
    const d = await ask('');
    const img = d?.image?.url;
    if (img && !/sprite|favicon/i.test(img)) return img;
    const sc = await ask('&screenshot=true&meta=false&viewport.width=1200&viewport.height=900');
    if (sc?.screenshot?.url) return sc.screenshot.url;
  } catch (e) { linkThumbFallback.last = 'error ' + (e?.message || e); }
  return null;
}
// サムネイルのないリンクに、あとから少しずつ画像を付ける（1回に3件まで、同じものは1日1回まで）
async function fillLinkThumbs(env) {
  const { results } = await env.DB.prepare("SELECT id, page_url, mime FROM items WHERE host = 'link' AND (thumb_url IS NULL OR thumb_url = '') AND page_url IS NOT NULL ORDER BY created_at DESC LIMIT 20").all();
  let n = 0;
  for (const it of results) {
    if (n >= 3) break;
    if (/^icloud\//.test(it.mime || '')) continue;
    const k = 'lt:' + it.id, last = Number(await getSetting(env, k)) || 0;
    if (Date.now() - last < 86400e3) continue;
    n++; await setSetting(env, k, String(Date.now()));
    const img = await linkThumbFallback(it.page_url);
    if (img) { await env.DB.prepare('UPDATE items SET thumb_url = ? WHERE id = ?').bind(img, it.id).run(); await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(k).run(); }
    else await writeLog(env, 'system', 'sync', 'link-thumb-miss', `${it.page_url} ${linkThumbFallback.last || ''}`);
  }
}
async function buildCosense(env, origin) {
  const { results: items } = await env.DB.prepare('SELECT * FROM items ORDER BY created_at').all();
  const { results: albums } = await env.DB.prepare('SELECT id, name FROM albums').all();
  const albumName = new Map(albums.map((a) => [a.id, a.name]));
  const byId = new Map(items.map((i) => [i.id, i]));
  // 鍵のかかったもの（入っているフォルダの鍵も含む）は載せない
  const locked = (it) => { for (let c = it, i = 0; c && i < 60; c = byId.get(c.parent_id), i++) if (c.vis) return true; return false; };
  const pathOf = (pid) => { const names = []; for (let c = byId.get(pid), i = 0; c && i < 60; c = byId.get(c.parent_id), i++) names.unshift(c.name); return names; };
  const groups = new Map();
  let hidden = 0;
  for (const it of items) {
    if (it.type === 'folder') continue;
    if (locked(it)) { hidden++; continue; }
    const key = it.parent_id && albumName.has(it.parent_id) ? `アルバム ${albumName.get(it.parent_id)}` : ['マイドライブ', ...pathOf(it.parent_id)].join(' ／ ');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }
  const TYPE = { video: '動画', image: '画像', file: 'ファイル' };
  // X-FILE の素材は、Cosense では「X-FILE 素材一覧」の1ページにまとめる（フォルダごとに見出しで分ける）
  const lines = ['X-FILE 素材一覧', `X-FILE（${origin}）に入っている素材の URL と詳細です。アプリが動かなくなったときのための控えで、自動で更新されます。`, `最終更新 ${jstDay(Date.now())}`];
  if (hidden) lines.push(`鍵のかかった ${hidden} 件は載せていません。`);
  const groupTitles = [];
  for (const [key, list] of [...groups.entries()].sort()) {
    groupTitles.push(`X-FILE ${key}`);
    lines.push('', `[*** ${key}]（${list.length}件）`);
    for (const it of list) {
      const url = itemUrl(it);
      const kind = it.host === 'audiocom' ? '音源' : TYPE[it.type] || 'ファイル';
      const meta = [kind, humanSize(it.size), it.added_by && `追加者 ${it.added_by}`, `追加 ${jstDay(it.created_at)}`, `更新 ${jstDay(it.updated_at || it.pdf_at || it.created_at)}`,
        humanDur(it.duration), it.width && it.height && `${it.width}×${it.height}`].filter(Boolean).join('　');
      lines.push(` [[${it.name.replace(/[\[\]]/g, '')}]]　${meta}`);
      if (url) lines.push(`  [${url}]`);
      if (it.type === 'image' && it.image_url && it.image_url !== url) lines.push(`  [${it.image_url}]`);
      if (it.host === 'audiocom' && it.image_url) lines.push(`  音声ファイル [${it.image_url}]`);
    }
  }
  const pages = [{ title: 'X-FILE 素材一覧', lines }];
  pages.groupTitles = groupTitles;
  return pages;
}
// その項目の「画像そのもの」の場所（画像の項目・画像を指すリンク）
function imgSource(it) {
  if (it.type === 'image' && it.image_url) return it.image_url;
  const pu = it.page_url || '';
  try { const u = new URL(pu); if (/\.(jpe?g|png|gif|webp|avif|bmp)$/i.test(u.pathname)) return pu; if (/(^|\.)gyazo\.com$/.test(u.hostname) && it.thumb_url) return String(it.thumb_url).replace(/\/thumb\/\d+/, ''); } catch {}
  return null;
}
const CS_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
// Cosense のログイン確認（うまくいかないときは、返ってきた内容を記録に残す。connect.sid は残さない）
async function csMe(env, cookie) {
  try {
    const r = await fetch('https://scrapbox.io/api/users/me', { headers: { cookie, 'user-agent': CS_UA, accept: 'application/json' } });
    const t = await r.text();
    let j = {}; try { j = JSON.parse(t); } catch {}
    // 書き込みに使うトークンは、今は画面の HTML の中にある
    if (!j.csrfToken && j.isGuest === false) {
      const c0 = sj(await getSetting(env, 'cosense'), {}) || {};
      const hr = await fetch('https://scrapbox.io/' + encodeURIComponent(c0.project || '') + '/', { headers: { cookie, 'user-agent': CS_UA, accept: 'text/html' } }).catch(() => null);
      const h = hr ? await hr.text().catch(() => '') : '';
      if (hr) { const hc = [...hr.headers.keys()].filter((k) => /csrf|token/i.test(k)); const ck = (hr.headers.get('set-cookie') || '').split(/,(?=\s*\w+=)/).map((x) => x.split('=')[0].trim()); const hv = hc.length ? hr.headers.get(hc[0]) : null; if (hv) j.csrfToken = hv; }
      const m = h.match(/_csrf\s*=\s*["']([^"']+)["']/) || h.match(/csrfToken["']?\s*[:=]\s*["']([^"']+)["']/) || h.match(/name=["']csrf-token["']\s+content=["']([^"']+)["']/);
      if (m) j.csrfToken = m[1];
      if (!j.csrfToken) {
        // 別の聞き方も試す（ブラウザから開いたときと同じ情報を付ける）
        for (const extra of [{ referer: 'https://scrapbox.io/' + (c0.project || ''), origin: 'https://scrapbox.io', 'x-requested-with': 'XMLHttpRequest' }, { referer: 'https://scrapbox.io/' + (c0.project || '') + '/', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' }]) {
          const r2 = await fetch('https://scrapbox.io/api/users/me', { headers: { cookie, 'user-agent': CS_UA, accept: 'application/json, text/plain, */*', ...extra } }).catch(() => null);
          const j2 = r2 ? await r2.json().catch(() => ({})) : {};
          if (j2.csrfToken) { j.csrfToken = j2.csrfToken; break; }
        }
      }
      if (!j.csrfToken) { j.csrfToken = ''; j.noCsrf = true; }
      else if (!j.csrfToken) { const i = h.search(/csrf/i); await writeLog(env, 'system', 'server', 'cosense-csrf-missing', JSON.stringify({ len: h.length, ctx: i >= 0 ? h.slice(Math.max(0, i - 60), i + 40).replace(/[A-Za-z0-9_\-]{16,}/g, '***') : 'none' })); }
    }
    if ((!j.csrfToken && !j.noCsrf) || j.isGuest) await writeLog(env, 'system', 'server', 'cosense-me ' + r.status, JSON.stringify({ guest: j.isGuest, keys: Object.keys(j).slice(0, 14) }));
    return j;
  } catch (e) { await writeLog(env, 'system', 'server', 'cosense-me-error', String(e && e.message || e)); return {}; }
}
// 書き込みは、Cosense の画面から送ったのと同じ形にする（よそからの書き込みは断られるため）
const csWriteHeaders = (cookie, me) => ({ cookie, 'user-agent': CS_UA, ...(me.csrfToken ? { 'X-CSRF-TOKEN': me.csrfToken } : {}), accept: 'application/json, text/plain, */*', origin: 'https://scrapbox.io', referer: 'https://scrapbox.io/', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' });
// Cosense のページから、カードに出す中身の抜き出し（記法は外して文字だけ）
function csPreview(lines) {
  return (lines || []).slice(1, 14).map((l) => String(l)
    .replace(/\[(?:[*\/\-_!#%&+'.{}~|>]+)\s+([^\]]*)\]/g, '$1')
    .replace(/\[(https?:\/\/\S+)\s+([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\s+(https?:\/\/\S+)\]/g, '$1')
    .replace(/\[https?:\/\/[^\]]+\]/g, '').replace(/\[([^\]]+)\]/g, '$1').replace(/\s+$/, ''))
    .join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 600);
}
const TITLES_CACHE = new Map();
let notesReady = false;
async function ensureNotes(env) {
  if (notesReady) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS doc_notes (id TEXT PRIMARY KEY, item_id TEXT NOT NULL, title TEXT NOT NULL, quote TEXT NOT NULL, occ INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL, who_id TEXT, who_name TEXT, at INTEGER NOT NULL)').run();
  for (const c of ['edited_at INTEGER', 'kind TEXT', 'answer TEXT', 'answered_by TEXT', 'answered_at INTEGER', 'remind_at INTEGER', 'to_names TEXT']) await env.DB.prepare('ALTER TABLE doc_notes ADD COLUMN ' + c).run().catch(() => {});
  notesReady = true;
}
// 質問付箋：その文を書いた人に届く（通知しない時間は守る。答えるまで、1日1回だけ知らせ直す）
const qTargets = (n, it) => { const t = sj(n.to_names, null); return Array.isArray(t) ? t : (it.added_by ? [it.added_by] : []); };
async function pushQuestion(env, it, note, origin, remind) {
  const names = qTargets(note, it).filter((x) => x !== note.who_name); if (!names.length) return 0;
  const prefs = await allPrefs(env); let sent = 0;
  const msg = { title: remind ? '質問（未回答）' : '質問', body: `${note.who_name}：${String(note.body).slice(0, 80)}（「${String(it.name).slice(0, 30)}」）`, tag: 'q-' + note.id, url: '/#/go/' + it.id, sticky: true };
  for (const nm of names) {
    if (inQuiet(prefOf(prefs, nm).quiet)) continue;   // 通知しない時間は鳴らさない（明けてから）
    const subs = (await env.DB.prepare('SELECT * FROM push_subs WHERE name = ?').bind(nm).all()).results;
    const rs = await Promise.allSettled(subs.slice(0, 10).map((t) => sendPush(env, t, msg, origin || 'https://x-file.app', 'high')));
    if (rs.length) sent++;
  }
  return sent;
}
// ---- タスク。名指しで頼み、終わるまで通知が続く ----
async function ensureTasks(env) {
  if (globalThis.__tasks) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, title TEXT, from_name TEXT, to_names TEXT, project_id TEXT, project_name TEXT, due INTEGER, created_at INTEGER, done_at INTEGER, done_by TEXT, remind_at INTEGER)').run();
  await env.DB.prepare('ALTER TABLE tasks ADD COLUMN due_t INTEGER').run().catch(() => {});
  await env.DB.prepare('ALTER TABLE tasks ADD COLUMN arch INTEGER').run().catch(() => {});
  await env.DB.prepare('ALTER TABLE tasks ADD COLUMN done_names TEXT').run().catch(() => {});   // だれがいつ完了したか {名前: 時刻}。全員そろったら done_at が入る   // 1 = 時刻まで指定
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS cal_events (id TEXT PRIMARY KEY, title TEXT, s_at INTEGER, st INTEGER, e_at INTEGER, et INTEGER, color INTEGER, from_name TEXT, to_names TEXT, project_id TEXT, project_name TEXT, created_at INTEGER, updated_at INTEGER)').run();
  globalThis.__tasks = 1;
}
// 担当ごとの完了
const doneMap = (t) => { const o = sj(t.done_names, null); return o && typeof o === 'object' && !Array.isArray(o) ? o : t.done_at ? Object.fromEntries(sj(t.to_names, []).map((n) => [n, t.done_at])) : {}; };
async function settleTask(env, id, by, now) {   // 全員が完了していれば終わり、まだの人がいれば進行中
  const t = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(id).first(); if (!t) return null;
  const map = doneMap(t), to = sj(t.to_names, []), all = to.length > 0 && to.every((n) => Object.hasOwn(map, n));
  if (all && !t.done_at) { t.done_at = now; t.done_by = by; await env.DB.prepare('UPDATE tasks SET done_at = ?, done_by = ? WHERE id = ?').bind(now, by, id).run(); }
  if (!all && t.done_at) { t.done_at = null; t.done_by = null; t.arch = null; await env.DB.prepare('UPDATE tasks SET done_at = NULL, done_by = NULL, arch = NULL, remind_at = ? WHERE id = ?').bind(now, id).run(); }
  return { done_at: t.done_at, done_by: t.done_by, done_names: map };
}
// 日付と時刻（日本時間）→ ミリ秒。t = 時刻の指定があるか
const jstMs = (d, t) => { const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); if (!a) return null; const h = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return { ms: Date.UTC(+a[1], +a[2] - 1, +a[3], h ? +h[1] : 0, h ? +h[2] : 0) - 9 * 3600e3, t: h ? 1 : 0 }; };
const jst0 = (ms) => Math.floor((ms + 9 * 3600e3) / 86400e3) * 86400e3 - 9 * 3600e3;
const taskEnd = (t) => (t.due_t ? t.due : t.due + 86400e3);   // 時刻の指定がなければ、その日の終わりまで
// 通知の間隔：ふだん 24 時間、期限の前の日から 3 時間、期限を過ぎたら 2 時間
function taskGap(t, now) {
  if (t.due) { if (now >= taskEnd(t)) return 2 * 3600e3; if (now >= jst0(t.due) - 86400e3) return 3 * 3600e3; }
  return 24 * 3600e3;
}
// タスクと予定に共通の入力（内容・人・プロジェクト）
async function planFields(env, b) {
  const clean = (s) => String(s || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  const title = clean(b.title).slice(0, 200); if (!title) return { error: '内容を入力してください' };
  const to = [...new Set((Array.isArray(b.to) ? b.to : []).map((x) => clean(x).slice(0, 40)).filter(Boolean))].slice(0, 30);
  let pid = null, pname = null;
  if (b.project) { const pi = await env.DB.prepare('SELECT id, name FROM items WHERE id = ? AND proj = 1').bind(String(b.project)).first(); if (pi) { pid = pi.id; pname = pi.name; } }
  return { title, to, pid, pname };
}
async function pushTask(env, t, remind, origin) {
  const did = doneMap(t), names = sj(t.to_names, []).filter((n) => !Object.hasOwn(did, n));   // もう完了した人には送らない
  if (!names.length) return 0;
  const prefs = await allPrefs(env); let sent = 0; const now = Date.now();
  const over = t.due && now >= taskEnd(t);
  const dd = t.due ? new Date(t.due + 9 * 3600e3) : null;
  const dueTx = dd ? `　期限 ${dd.getUTCMonth() + 1}/${dd.getUTCDate()}${t.due_t ? ` ${dd.getUTCHours()}:${String(dd.getUTCMinutes()).padStart(2, '0')}` : ''}${over ? '（過ぎています）' : ''}` : '';
  const msg = { title: over ? 'タスク（期限切れ）' : remind ? 'タスク（未完了）' : 'タスク', body: `${t.from_name}：${String(t.title).slice(0, 80)}${dueTx}`, tag: 'task-' + t.id, url: '/#/tasks/' + t.id, sticky: true };
  for (const nm of names) {
    if (inQuiet(prefOf(prefs, nm).quiet)) continue;
    const subs = (await env.DB.prepare('SELECT * FROM push_subs WHERE name = ?').bind(nm).all()).results;
    const rs = await Promise.allSettled(subs.slice(0, 10).map((s) => sendPush(env, s, msg, origin || 'https://x-file.app', 'high')));
    if (rs.length) sent++;
  }
  return sent;
}
async function taskRemind(env) {
  await ensureTasks(env);
  const now = Date.now();
  const { results } = await env.DB.prepare('SELECT * FROM tasks WHERE done_at IS NULL LIMIT 200').all();
  for (const t of results) {
    if (now - (t.remind_at || 0) < taskGap(t, now) - 5 * 60e3) continue;
    const sent = await pushTask(env, t, true, null).catch(() => 0);
    if (sent) await env.DB.prepare('UPDATE tasks SET remind_at = ? WHERE id = ?').bind(now, t.id).run();
  }
}
async function qRemind(env) {
  await ensureNotes(env);
  const now = Date.now();
  const { results } = await env.DB.prepare("SELECT n.*, i.name AS iname, i.added_by AS iby, i.id AS iid FROM doc_notes n JOIN items i ON i.id = n.item_id WHERE n.kind = 'q' AND n.answer IS NULL AND IFNULL(n.remind_at, 0) < ? LIMIT 30").bind(now - 20 * 3600e3).all();
  for (const n of results) {
    const sent = await pushQuestion(env, { id: n.iid, name: n.iname, added_by: n.iby }, n, null, !!n.remind_at).catch(() => 0);
    if (sent) await env.DB.prepare('UPDATE doc_notes SET remind_at = ? WHERE id = ?').bind(now, n.id).run();
  }
}
// 行ごとの「最後に書いた人」を覚える（その文を書いた人に質問を届けるため）
const laKey = (itemId, title, hostId) => 'la.' + itemId + '.' + (title === hostId ? 'm' : title);
async function recordLineAuthors(env, item, title, lines, who, oldText) {
  const key = laKey(item.id, title, item.host_id); let prev = sj(await getSetting(env, key), null);
  if (!prev) { prev = {}; for (const l of String(oldText || '').split('\n').slice(1)) { const t = l.trim(); if (t) prev[t] = ''; } }   // 以前から書いてあった行は、書いた人が分からない
  const next = {}; for (const l of lines.slice(1)) { const t = l.trim(); if (!t) continue; next[t] = Object.prototype.hasOwnProperty.call(prev, t) ? prev[t] : who; }
  await setSetting(env, key, JSON.stringify(next).slice(0, 400000));
}
async function lineAuthorsFor(env, item, title, quote, asker) {
  const map = sj(await getSetting(env, laKey(item.id, title, item.host_id)), {}) || {}, out = [];
  for (const [t, nm] of Object.entries(map)) if (nm && nm !== asker && t.length >= 2 && (quote.includes(t) || t.includes(quote)) && !out.includes(nm)) out.push(nm);
  return out;
}
// PDF が新しく届いたとき、それまで最新だった版を「旧台本」フォルダに PDF として残す
async function archiveOldPdf(env, item, oldBuf, newBuf, docAt) {
  const sha = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
  if (oldBuf.byteLength === newBuf.byteLength && (await sha(oldBuf)) === (await sha(newBuf))) return;
  const par = item.parent_id || null, own = item.owner || null;
  let folder = await env.DB.prepare("SELECT id FROM items WHERE type = 'folder' AND name = '旧台本' AND IFNULL(parent_id, '') = IFNULL(?, '') AND IFNULL(owner, '') = IFNULL(?, '') LIMIT 1").bind(par, own).first();
  if (!folder) {
    const f = { id: newId(), parent_id: par, type: 'folder', name: '旧台本', added_by: 'Mac（自動）', created_at: Date.now(), owner: own, vis: item.vis ?? null, vis_group: item.vis_group ?? null, vis_names: item.vis_names ?? null, shared: item.shared ?? null };
    const cols = Object.keys(f);
    await env.DB.prepare(`INSERT INTO items (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => f[c])).run();
    folder = { id: f.id };
  }
  const when = docAt || item.pdf_at || Date.now(), d = new Date(when + 9 * 3600 * 1000), z = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())}`;
  const copy = { ...item, id: newId(), parent_id: folder.id, name: cleanName(String(item.name) + ' ' + stamp, 200), mime: 'application/pdf', page_url: null, thumb_url: null, src_title: null, pdf_req_at: null, pdf_req_by: null, pinned_at: null, created_at: when, updated_at: null, size: oldBuf.byteLength, preview: null, pos: null };
  const cols = Object.keys(copy).filter((k) => !['n_comments', 'reacts', 'plays'].includes(k));
  await env.DB.prepare(`INSERT INTO items (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => copy[c] ?? null)).run();
  await env.PDFS.put('pdf:' + copy.id, oldBuf, { metadata: { at: item.pdf_at, size: oldBuf.byteLength, doc: when } });
}
// タブのある文書は、サムネイルに全部のタブの中身を並べる
async function csComposePreview(env, it) {
  const ord = sj(await getSetting(env, 'tabord.' + it.id), []) || [], meta = sj(await getSetting(env, 'tabmeta.' + it.id), {}) || {}, prev = sj(await getSetting(env, 'tabprev.' + it.id), {}) || {};
  const hid = meta.hidden || [], titles = [...ord, ...Object.keys(prev).filter((x) => !ord.includes(x))].filter((x) => !hid.includes(x));
  const parts = titles.map((t) => String(prev[t] || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 3).join('\n')).filter(Boolean);
  return parts.length ? parts.join('\n').slice(0, 2600) : null;
}
async function csSetTabPrev(env, it, title, lines) {
  const key = 'tabprev.' + it.id, prev = sj(await getSetting(env, key), {}) || {};
  prev[title] = csPreview(lines).slice(0, 260); await setSetting(env, key, JSON.stringify(prev));
}
async function csRefreshOne(env, c, r, titles) {
  const h = { cookie: 'connect.sid=' + c.sid, 'user-agent': CS_UA, accept: 'text/plain' }, pj = encodeURIComponent(c.project);
  const lines = async (t) => { const x = await fetch('https://scrapbox.io/api/pages/' + pj + '/' + encodeURIComponent(t) + '/text', { headers: h }).catch(() => null); return x && x.ok ? (await x.text()).replace(/\r/g, '').split('\n') : null; };
  const pre = r.host_id + '／', tabs = (titles || []).filter((x) => x.startsWith(pre) && x.length > pre.length);
  const main = await lines(r.host_id);
  for (const t of tabs) { const l = await lines(t); if (l) await csSetTabPrev(env, r, t, l); }
  let pv = main ? csPreview(main) : null;
  if (tabs.length) { const cp = await csComposePreview(env, r); if (cp) pv = pv && pv.trim() ? pv.slice(0, 260) + '\n' + cp : cp; }
  if (pv != null) await env.DB.prepare('UPDATE items SET preview = ? WHERE id = ?').bind(pv, r.id).run();
}
async function csRefreshPreviews(env) {
  const c = sj(await getSetting(env, 'cosense'), null);
  if (!c?.project || !c?.sid) return;
  const tr = await fetch('https://scrapbox.io/api/pages/' + encodeURIComponent(c.project) + '/search/titles', { headers: { cookie: 'connect.sid=' + c.sid, 'user-agent': CS_UA, accept: 'application/json' } }).catch(() => null);
  const titles = tr && tr.ok ? (await tr.json()).map((x) => x.title) : [];
  const { results } = await env.DB.prepare("SELECT id, host_id FROM items WHERE host = 'cosense' LIMIT 80").all();
  for (const r of results) await csRefreshOne(env, c, r, titles).catch(() => {});
}
// Cosense の見た目の設定（settings ページの style.css）に、X-FILE の文字の飾りを書き足す（今ある中身は消さない）
const CS_STYLE_VER = 1;
const CS_STYLE = [
  'code:style.css',
  ' /* X-FILE の文字の飾り（色・マーカー・フォント・配置） */',
  ' .deco-\\! { color: #d93025; }', ' .deco-\\# { color: #1a73e8; }', ' .deco-\\% { color: #188038; }',
  ' .deco-\\& { color: #e8710a; }', ' .deco-\\+ { color: #9334e6; }', " .deco-\\' { color: #80868b; }",
  ' .deco-\\~ { background: #fff475; color: #1f1f1f; }',
  ' .deco-\\{ { font-family: "Hiragino Mincho ProN", "Yu Mincho", serif; }',
  ' .deco-\\} { font-family: ui-monospace, Menlo, monospace; }',
  ' .deco-\\. { font-size: .82em; }',
  ' .line:has(.deco-\\|) { text-align: center; }',
  ' .line:has(.deco-\\>) { text-align: right; }',
];
async function csEnsureStyle(env) {
  const c = sj(await getSetting(env, 'cosense'), null);
  if (!c?.project || !c?.sid || c.styleVer === CS_STYLE_VER) return;
  const cookie = 'connect.sid=' + c.sid, proj = encodeURIComponent(c.project);
  const d = await fetch(`https://scrapbox.io/api/pages/${proj}/settings`, { headers: { cookie, 'user-agent': CS_UA, accept: 'application/json' } }).then((x) => x.ok ? x.json() : null).catch(() => null);
  if (!d) return;
  const lines = d.persistent === false ? ['settings'] : (d.lines || []).map((l) => l.text);
  if (!lines.some((l) => l.includes('X-FILE の文字の飾り'))) {
    const out = [...lines];
    if (out.length && out[out.length - 1].trim()) out.push('');
    out.push(...CS_STYLE);
    const me = await csMe(env, cookie);
    if ((!me.csrfToken && !me.noCsrf) || me.isGuest) return;
    const fd = new FormData();
    fd.append('import-file', new Blob([JSON.stringify({ pages: [{ title: d.title || 'settings', lines: out }] })], { type: 'application/octet-stream' }), 'import.json');
    const r = await fetch(`https://scrapbox.io/api/page-data/import/${proj}.json`, { method: 'POST', body: fd, headers: csWriteHeaders(cookie, me) });
    if (!r.ok) { await writeLog(env, 'system', 'server', 'cosense-style ' + r.status, (await r.text()).slice(0, 300)); return; }
    await writeLog(env, 'system', 'server', 'cosense-style', 'added');
  }
  await setSetting(env, 'cosense', JSON.stringify({ ...c, styleVer: CS_STYLE_VER }));
}
// 用意してあるページを、Cosense に書き込む（一度だけ。終わったら用意を消す）
// Cosense のページを削除する（画面と同じ WebSocket の方法）。成功したら true
async function csDeletePages(env, cs, titles, log = []) {
  if (!titles.length) return 0;
  const pj = encodeURIComponent(cs.project), cookie = 'connect.sid=' + cs.sid, H = { cookie, 'user-agent': CS_UA, accept: 'application/json' };
  const me = await fetch('https://scrapbox.io/api/users/me', { headers: H }).then((r) => r.json()).catch(() => ({}));
  const pr = await fetch('https://scrapbox.io/api/projects/' + pj, { headers: H }).then((r) => r.json()).catch(() => ({}));
  const tl = await fetch('https://scrapbox.io/api/pages/' + pj + '/search/titles', { headers: H }).then((r) => r.json()).catch(() => []);
  const ids = new Map(tl.map((x) => [x.title, x.id]));
  const resp = await fetch('https://scrapbox.io/socket.io/?EIO=4&transport=websocket', { headers: { Upgrade: 'websocket', cookie, 'user-agent': CS_UA, origin: 'https://scrapbox.io' } });
  const ws = resp.webSocket; if (!ws) { log.push('ws none ' + resp.status); return 0; }
  ws.accept();
  let seq = 0; const acks = new Map(); let ready; const up = new Promise((r) => { ready = r; });
  ws.addEventListener('message', (ev) => {
    const m = String(ev.data); if (log.length < 14) log.push('<< ' + m.slice(0, 160));
    if (m[0] === '0') ws.send('40');
    else if (m === '2') ws.send('3');
    else if (m.startsWith('40')) ready(true);
    else if (m.startsWith('43')) { const mm = m.match(/^43(\d+)([\s\S]*)$/); if (mm && acks.has(mm[1])) acks.get(mm[1])(mm[2]); }
    else if (m.startsWith('44')) { log.push('err ' + m.slice(0, 200)); ready(false); }
  });
  ws.addEventListener('close', () => ready(false));
  const ok = await Promise.race([up, new Promise((r) => setTimeout(() => r(false), 8000))]);
  if (!ok) { log.push('ws not ready'); try { ws.close(); } catch {} return 0; }
  const req = (method, data) => new Promise((res) => { const id = String(++seq); if (log.length < 14) log.push('>> ' + method); acks.set(id, res); ws.send('42' + id + JSON.stringify(['socket.io-request', { method, data }])); setTimeout(() => res('timeout'), 8000); });
  let n = 0;
  for (const t of titles) {
    const pageId = ids.get(t); if (!pageId) continue;
    const cm = await fetch('https://scrapbox.io/api/commits/' + pj + '/' + pageId, { headers: H }).then((r) => r.json()).catch(() => ({}));
    const parentId = cm.commits && cm.commits[0] && cm.commits[0].id;
    const j = await req('room:join', { pageId, projectId: pr.id, projectUpdatesStream: false });
    const r = await req('commit', { kind: 'page', projectId: pr.id, pageId, parentId: parentId || null, userId: me.id, changes: [{ deleted: true }], cursor: null, freeze: true });
    log.push(t.slice(0, 30) + ' join=' + String(j).slice(0, 80) + ' commit=' + String(r).slice(0, 160)); if (/"?ok"?|commitId|"id"/.test(String(r)) && r !== 'timeout') n++;
  }
  try { ws.close(); } catch {}
  return n;
}
async function csProbeOnce(env) {
  { const cs = sj(await getSetting(env, 'cosense'), null);
    if (cs?.sid && (cs.blanked || []).length && !(await getSetting(env, 'probe_cs14'))) {
      await setSetting(env, 'probe_cs14', '1');
      const log = []; let n = 0; try { n = await csDeletePages(env, cs, ['X-FILE アルバム Tシャツデザイン案'], log); } catch (e) { log.push('error ' + (e && e.message || e)); }
      const tl = await fetch('https://scrapbox.io/api/pages/' + encodeURIComponent(cs.project) + '/search/titles', { headers: { cookie: 'connect.sid=' + cs.sid, 'user-agent': CS_UA, accept: 'application/json' } }).then((r) => r.json()).catch(() => []);
      log.push('deleted=' + n + ' still listed=' + tl.some((x) => x.title === 'X-FILE アルバム Tシャツデザイン案'));
      await writeLog(env, 'system', 'server', 'cosense-probe13', log.join('\n').slice(0, 3000));
    } }
  { const cs = sj(await getSetting(env, 'cosense'), null);
    if (cs?.sid && (cs.blanked || []).length && !(await getSetting(env, 'probe_cs12'))) {
      await setSetting(env, 'probe_cs12', '1');
      const pj = encodeURIComponent(cs.project), H = { cookie: 'connect.sid=' + cs.sid, 'user-agent': CS_UA, accept: 'application/json' }, out = [];
      for (const t of [cs.blanked[0], 'X-FILE 素材一覧']) { const r = await fetch('https://scrapbox.io/api/pages/' + pj + '/' + encodeURIComponent(t) + '/text', { headers: H }); const tx = await r.text(); out.push(t + ' ' + r.status + ' len=' + tx.length + ' ' + JSON.stringify(tx.slice(0, 120))); }
      const tr = await fetch('https://scrapbox.io/api/pages/' + pj + '?limit=1000&sort=updated', { headers: H }); const tj = tr.ok ? await tr.json() : {};
      const ps = tj.pages || []; out.push('list ' + tr.status + ' count=' + tj.count + ' got=' + ps.length + ' keys=' + Object.keys(ps[0] || {}).join(','));
      out.push('X-FILE: ' + JSON.stringify(ps.filter((x) => /^X-FILE /.test(x.title)).map((x) => [x.title.slice(0, 26), x.lines, x.charsCount, x.descriptions && x.descriptions.length])).slice(0, 1500));
      await writeLog(env, 'system', 'server', 'cosense-probe12', out.join('\n').slice(0, 3000));
    } }
  // 11: 素材の古いページが、空になって一覧から消えたかを確かめる（一度だけ。同期のあとに動く）
  { const cs = sj(await getSetting(env, 'cosense'), null);
    if (cs?.sid && (cs.blanked || []).length && !(await getSetting(env, 'probe_cs11'))) {
      await setSetting(env, 'probe_cs11', '1');
      const pj = encodeURIComponent(cs.project), H = { cookie: 'connect.sid=' + cs.sid, 'user-agent': CS_UA, accept: 'application/json' }, out = [];
      const tr = await fetch('https://scrapbox.io/api/pages/' + pj + '/search/titles', { headers: H }); const tl = tr.ok ? await tr.json() : [];
      out.push('titles ' + tr.status + ' total=' + tl.length + ' X-FILE=' + JSON.stringify(tl.filter((x) => /^X-FILE /.test(x.title)).map((x) => x.title)));
      const t0 = cs.blanked[0], r0 = await fetch('https://scrapbox.io/api/pages/' + pj + '/' + encodeURIComponent(t0), { headers: H }); const j0 = await r0.json().catch(() => ({}));
      out.push('blank page ' + t0 + ' ' + r0.status + ' lines=' + (j0.lines || []).length + ' persistent=' + j0.persistent);
      const r1 = await fetch('https://scrapbox.io/api/pages/' + pj + '/' + encodeURIComponent('X-FILE 素材一覧'), { headers: H }); const j1 = await r1.json().catch(() => ({}));
      out.push('index ' + r1.status + ' lines=' + (j1.lines || []).length);
      await writeLog(env, 'system', 'server', 'cosense-probe11', out.join('\n').slice(0, 3000));
    } }
  if (!(await getSetting(env, 'probe_cs10'))) {
    await setSetting(env, 'probe_cs10', '1');
    const c10 = sj(await getSetting(env, 'cosense'), null);
    if (c10?.sid) {
      const out = [], pj = encodeURIComponent(c10.project), H = { cookie: 'connect.sid=' + c10.sid, 'user-agent': CS_UA, accept: 'application/json' };
      const tr = await fetch('https://scrapbox.io/api/pages/' + pj + '/search/titles', { headers: H }); const tl = tr.ok ? await tr.json() : [];
      out.push('titles ' + tr.status + ' sample=' + JSON.stringify(tl[0]).slice(0, 200));
      const hit = tl.find((x) => x.title === '暗転骸骨キャラメモ') || tl.find((x) => x.title.startsWith('暗転骸骨キャラメモ／'));
      out.push('hit=' + JSON.stringify(hit).slice(0, 200));
      const pr = await fetch('https://scrapbox.io/api/projects/' + pj, { headers: H }); out.push('project ' + pr.status + ' ' + (await pr.text()).slice(0, 400));
      if (hit?.id) {
        const cr = await fetch('https://scrapbox.io/api/commits/' + pj + '/' + hit.id, { headers: H }); const ct = await cr.text();
        out.push('commits ' + cr.status + ' len=' + ct.length + ' ' + ct.slice(0, 900));
        const sr2 = await fetch('https://scrapbox.io/api/page-snapshots/' + pj + '/' + hit.id, { headers: H }); out.push('snap ' + sr2.status + ' ' + (await sr2.text()).slice(0, 300));
      }
      await writeLog(env, 'system', 'server', 'cosense-probe10', out.join('\n').slice(0, 3000));
    }
  }
  if (!(await getSetting(env, 'probe_cs9'))) {
    await setSetting(env, 'probe_cs9', '1');
    const c9 = sj(await getSetting(env, 'cosense'), null);
    if (c9?.sid) {
      const out = [], pj = encodeURIComponent(c9.project), H = { cookie: 'connect.sid=' + c9.sid, 'user-agent': CS_UA, accept: 'application/json' };
      for (const t of ['暗転骸骨キャラメモ／みのり', '暗転骸骨キャラメモ／成瀬', '暗転骸骨キャラメモ']) for (const q of ['', '?followRename=true']) {
        const r = await fetch('https://scrapbox.io/api/pages/' + pj + '/' + encodeURIComponent(t) + q, { headers: H }); const tx = await r.text();
        let info = ''; try { const j = JSON.parse(tx); info = 'keys=' + Object.keys(j).join(',') + ' users=' + JSON.stringify((j.collaborators || j.users || []).map((u) => ({ id: u.id, n: u.name, d: u.displayName }))) + ' line0=' + JSON.stringify(j.lines?.slice(0, 3)?.map((l) => ({ u: l.userId, c: l.created, up: l.updated }))); } catch { info = tx.slice(0, 80); }
        out.push(t.slice(10) + q + ' ' + r.status + ' ' + info.slice(0, 500));
      }
      await writeLog(env, 'system', 'server', 'cosense-probe9', out.join('\n').slice(0, 3000));
    }
  }
  if (!(await getSetting(env, 'probe_cs8'))) {
    await setSetting(env, 'probe_cs8', '1');
    const c7 = sj(await getSetting(env, 'cosense'), null);
    if (c7?.sid) {
      const tr = await fetch('https://scrapbox.io/api/pages/' + encodeURIComponent(c7.project) + '/search/titles', { headers: { cookie: 'connect.sid=' + c7.sid, 'user-agent': CS_UA, accept: 'application/json' } });
      const titles = tr.ok ? (await tr.json()).map((x) => x.title) : [];
      const rows = (await env.DB.prepare("SELECT id, host_id FROM items WHERE host = 'cosense'").all()).results.filter((r) => titles.some((t) => t.startsWith(r.host_id + '／')));
      for (const r of rows) await csRefreshOne(env, c7, r, titles);
      await writeLog(env, 'system', 'server', 'cosense-probe7', 'refreshed ' + rows.length);
    }
  }
  if (!(await getSetting(env, 'probe_cs6'))) {
    await setSetting(env, 'probe_cs6', '1');
    const c1 = sj(await getSetting(env, 'cosense'), null);
    if (c1?.sid) {
      const h1 = { cookie: 'connect.sid=' + c1.sid, 'user-agent': CS_UA, accept: 'text/plain' }, pj1 = encodeURIComponent(c1.project);
      const tx = async (n) => (await (await fetch('https://scrapbox.io/api/pages/' + pj1 + '/' + encodeURIComponent('暗転骸骨キャラメモ／' + n) + '/text', { headers: h1 })).text()).split('\n').slice(1);
      const a = await tx('成瀬'), b = await tx('成瀬ヒロヤ'), sb = new Set(b), sa = new Set(a);
      await writeLog(env, 'system', 'server', 'cosense-probe6', '成瀬だけにある:\n' + a.filter((l) => !sb.has(l)).join('\n').slice(0, 1200) + '\n---ヒロヤだけにある:\n' + b.filter((l) => !sa.has(l)).join('\n').slice(0, 1200));
    }
  }
  if (!(await getSetting(env, 'probe_cs5'))) {
    await setSetting(env, 'probe_cs5', '1');
    const c0 = sj(await getSetting(env, 'cosense'), null);
    if (c0?.sid) {
      const out = [], h = { cookie: 'connect.sid=' + c0.sid, 'user-agent': CS_UA, accept: 'text/plain' }, pj = encodeURIComponent(c0.project);
      const tr = await fetch('https://scrapbox.io/api/pages/' + pj + '/search/titles', { headers: { ...h, accept: 'application/json' } }); const tl = tr.ok ? await tr.json() : [];
      const ts = tl.map((x) => x.title).filter((x) => x.startsWith('暗転骸骨キャラメモ'));
      out.push('titles ' + ts.length + ' ' + ts.join(' | '));
      for (const t of ts) {
        const r = await fetch('https://scrapbox.io/api/pages/' + pj + '/' + encodeURIComponent(t) + '/text', { headers: h }); const tx = r.ok ? await r.text() : ''; const ln = tx.split('\n');
        const seen = new Map(); for (const l of ln) if (l.trim().length > 6) seen.set(l, (seen.get(l) || 0) + 1);
        out.push(t.slice(10) + ' st=' + r.status + ' lines=' + ln.length + ' len=' + tx.length + ' dup=' + [...seen].filter(([, n]) => n > 1).length + ' first=' + ln.slice(0, 3).join('/').slice(0, 80));
      }
      await writeLog(env, 'system', 'server', 'cosense-probe5', out.join('\n'));
    }
  }
  const raw = await getSetting(env, 'cs_apply'); if (!raw) return;
  await env.DB.prepare("DELETE FROM settings WHERE key = 'cs_apply'").run();
  const c = sj(await getSetting(env, 'cosense'), null); if (!c?.sid) return;
  const cookie = 'connect.sid=' + c.sid, me = await csMe(env, cookie);
  if ((!me.csrfToken && !me.noCsrf) || me.isGuest) { await writeLog(env, 'system', 'server', 'cosense-apply', 'login'); return; }
  const fd = new FormData(); fd.append('import-file', new Blob([raw], { type: 'application/octet-stream' }), 'import.json');
  const r = await fetch(`https://scrapbox.io/api/page-data/import/${encodeURIComponent(c.project)}.json`, { method: 'POST', body: fd, headers: csWriteHeaders(cookie, me) });
  await writeLog(env, 'system', 'server', 'cosense-apply', r.status + ' ' + (await r.text()).slice(0, 200));
  if (r.ok) await env.DB.prepare("UPDATE items SET preview = '' WHERE host = 'cosense' AND host_id = ?").bind(JSON.parse(raw).pages.at(-1).title).run();
}
async function cosenseSync(env, origin, force = false) {
  const c = sj(await getSetting(env, 'cosense'), null);
  if (!c?.project || !c?.sid) return { skipped: 'not-set' };
  if (c.backup === false) return { skipped: 'off' };
  const pages = await buildCosense(env, origin || c.origin || '');
  // 以前は、フォルダごとに別のページを作っていた。その古いページは、中身を空にして一覧から消す（1回だけ）
  const blanked = new Set(c.blanked || []);
  const listed = await fetch('https://scrapbox.io/api/pages/' + encodeURIComponent(c.project) + '/search/titles', { headers: { cookie: 'connect.sid=' + c.sid, 'user-agent': CS_UA, accept: 'application/json' } }).then((r) => r.json()).catch(() => []);
  const oldTitles = [...new Set([...(c.titles || []), ...(pages.groupTitles || []), ...(Array.isArray(listed) ? listed.map((x) => x.title).filter((t) => /^X-FILE (マイドライブ|アルバム)/.test(t)) : [])])].filter((t) => !blanked.has(t));
  const blankPages = oldTitles.map((t) => ({ title: t, lines: [t] }));
  const body = JSON.stringify({ pages: [...pages, ...blankPages] });
  const hash = await hmac('cosense', body.replace(/最終更新 [\d/]+/, ''));
  if (!force && hash === c.hash) return { skipped: 'same' };
  const cookie = 'connect.sid=' + c.sid;
  const me = await csMe(env, cookie);
  const save = async (x) => setSetting(env, 'cosense', JSON.stringify({ ...c, ...x }));
  if ((!me.csrfToken && !me.noCsrf) || me.isGuest) { await save({ error: 'ログインが切れています（connect.sid を入れ直してください）', tried_at: Date.now() }); return { error: 'login' }; }
  const fd = new FormData();
  fd.append('import-file', new Blob([body], { type: 'application/octet-stream' }), 'import.json');
  const r = await fetch(`https://scrapbox.io/api/page-data/import/${encodeURIComponent(c.project)}.json`, { method: 'POST', body: fd, headers: csWriteHeaders(cookie, me) });
  if (!r.ok) { const t = (await r.text()).slice(0, 300); await save({ error: `書き込めませんでした（${r.status}）`, tried_at: Date.now() }); await writeLog(env, 'system', 'server', 'cosense ' + r.status, t); return { error: r.status }; }
  await save({ hash, error: null, synced_at: Date.now(), pages: pages.length, tried_at: Date.now(), blanked: [...blanked, ...oldTitles], titles: [] });
  return { ok: true, pages: pages.length };
}

// ---- 付箋への返信（文書の付箋・場所つき付箋で共通） ----
async function ensureReplies(env) {
  if (globalThis.__nrep) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS note_replies (id TEXT PRIMARY KEY, kind TEXT, note_id TEXT, at INTEGER, edited_at INTEGER, who_id TEXT, who_name TEXT, body TEXT)').run();
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS note_replies_n ON note_replies (note_id)').run();
  globalThis.__nrep = 1;
}
async function repliesFor(env, kind, ids) {
  const out = {}; if (!ids.length) return out;
  await ensureReplies(env);
  for (let i = 0; i < ids.length; i += 80) {
    const ch = ids.slice(i, i + 80);
    const { results } = await env.DB.prepare(`SELECT id, note_id, at, edited_at, who_id, who_name, body FROM note_replies WHERE kind = ? AND note_id IN (${ch.map(() => '?').join(',')}) ORDER BY at`).bind(kind, ...ch).all();
    for (const r of results) (out[r.note_id] ||= []).push(r);
  }
  return out;
}

// ---- ゴミ箱（消したものは 30 日間ここに残り、元に戻せる。過ぎたら本当に消す） ----
const TRASH_DAYS = 30;
async function moveToTrash(env, item, who) {
  const ids = item.type === 'folder' ? await descendants(env, item.id) : [item.id];
  const rows = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const { results } = await env.DB.prepare(`SELECT * FROM items WHERE id IN (${chunk.map(() => '?').join(',')})`).bind(...chunk).all();
    rows.push(...results);
  }
  const now = Date.now(), tid = item.id;
  const st = [env.DB.prepare('INSERT OR REPLACE INTO trash (id, name, type, n, deleted_by, deleted_at) VALUES (?, ?, ?, ?, ?, ?)').bind(tid, item.name, item.type, rows.length, who, now)];
  for (const r of rows) st.push(env.DB.prepare('INSERT OR REPLACE INTO trash_items (item_id, trash_id, yt, data) VALUES (?, ?, ?, ?)').bind(r.id, tid, r.type === 'video' ? r.youtube_id : null, JSON.stringify(r)));
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    st.push(env.DB.prepare(`DELETE FROM items WHERE id IN (${chunk.map(() => '?').join(',')})`).bind(...chunk));
  }
  for (let i = 0; i < st.length; i += 80) await env.DB.batch(st.slice(i, i + 80));
  return rows.length;
}
async function purgeOld(env) {
  const { results } = await env.DB.prepare('SELECT id, name, type, n FROM trash WHERE deleted_at < ? ORDER BY deleted_at LIMIT 3').bind(Date.now() - TRASH_DAYS * 86400e3).all();
  for (const t of results) {
    await purgeTrash(env, t.id, 'system');
    await act(env, SYSTEM, 'purge', t, `ゴミ箱に入れてから ${TRASH_DAYS} 日たったため`);
  }
}
async function trashRows(env, tid) {
  const { results } = await env.DB.prepare('SELECT data FROM trash_items WHERE trash_id = ?').bind(tid).all();
  return results.map((r) => sj(r.data, null)).filter(Boolean);
}
async function restoreTrash(env, tid) {
  const rows = await trashRows(env, tid);
  if (!rows.length) return null;
  const top = rows.find((r) => r.id === tid) || rows[0];
  // 元の場所がもう無いときは、マイドライブに戻す
  if (top.parent_id) {
    const ok = await env.DB.prepare('SELECT id FROM items WHERE id = ? UNION SELECT id FROM albums WHERE id = ?').bind(top.parent_id, top.parent_id).first();
    if (!ok) top.parent_id = null;
  }
  const st = rows.map((r) => {
    const cols = Object.keys(r);
    return env.DB.prepare(`INSERT OR IGNORE INTO items (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => r[c] ?? null));
  });
  st.push(env.DB.prepare('DELETE FROM trash_items WHERE trash_id = ?').bind(tid));
  st.push(env.DB.prepare('DELETE FROM trash WHERE id = ?').bind(tid));
  for (let i = 0; i < st.length; i += 80) await env.DB.batch(st.slice(i, i + 80));
  return top;
}
// 外の置き場（Gyazo・YouTube・ドライブ・audio）の元データを消す。失敗したら、あとで成功するまで自動でやり直す
async function purgeExternal(env, rows, who, tries = 0) {
  const sf = async (name, f, d) => { try { return await f(); } catch (e) { await writeLog(env, who, 'server', 'purge-' + name, String(e && e.message || e).slice(0, 300)).catch(() => {}); return d; } };
  const gz = await sf('images', () => deleteHostedImages(env, rows), 1);
  const yt = await sf('youtube', () => deleteYoutubeVideos(env, rows, who), { failed: 1 });
  const dr = await sf('drive', () => trashDriveFiles(env, rows), { failed: 1 });
  const au = await sf('audio', () => deleteAudioCom(env, rows), 1);
  const failed = (gz || 0) + (yt?.failed || 0) + (dr?.failed || 0) + (au || 0);
  if (failed && tries < 8) {
    const q = sj(await getSetting(env, 'purge_q'), []) || [];
    q.push({ rows: rows.filter((r) => r.type === 'image' || r.type === 'video' || r.host === 'gdrive' || r.host === 'audiocom' || r.orig_id).map((r) => ({ id: r.id, image_url: r.image_url, type: r.type, host: r.host, host_id: r.host_id, owner: r.owner, youtube_id: r.youtube_id, yt_account: r.yt_account, orig_id: r.orig_id })), tries: tries + 1 });
    await setSetting(env, 'purge_q', JSON.stringify(q.slice(-40)));
  }
  return { youtube: yt, drive: dr };
}
async function drainPurgeQ(env) {
  const q = sj(await getSetting(env, 'purge_q'), []) || [];
  if (!q.length) return;
  await setSetting(env, 'purge_q', JSON.stringify(q.slice(2)));
  for (const e of q.slice(0, 2)) await purgeExternal(env, e.rows, 'system', e.tries).catch(() => {});
}
async function purgeTrash(env, tid, who, bg = null) {
  const rows = await trashRows(env, tid);
  const ids = rows.map((r) => r.id);
  const st = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50), ph = chunk.map(() => '?').join(',');
    for (const t of ['comments', 'reactions', 'album_items', 'bookmarks', 'views']) st.push(env.DB.prepare(`DELETE FROM ${t} WHERE item_id IN (${ph})`).bind(...chunk));
  }
  st.push(env.DB.prepare('DELETE FROM trash_items WHERE trash_id = ?').bind(tid));
  st.push(env.DB.prepare('DELETE FROM trash WHERE id = ?').bind(tid));
  for (let i = 0; i < st.length; i += 80) await env.DB.batch(st.slice(i, i + 80));
  if (env.PDFS) await Promise.all(ids.slice(0, 30).map((i) => env.PDFS.delete('pdf:' + i).catch(() => {})));
  // 画面にはすぐ返す。外の元データは裏で消す（共有している参照の確認のため、アプリ側を消す前の状態を使う）
  const ext = purgeExternal(env, rows, who).catch(() => {});
  if (bg) bg.push(ext); else await ext;
  return { n: ids.length };
}

// 定期実行（10分ごと）：YouTube や Gyazo の側で消されたものを、アプリからも消す
async function syncDeletions(env) {
  await drainPurgeQ(env).catch(() => {});
  let sub = 0;   // 通信の回数（無料プランは1回の実行で 50 回まで）
  // 動画：50本ずつ YouTube に「まだあるか」を聞く
  const { list, def } = await getAccounts(env);
  const acc = list.find((a) => a.id === def) || list[0];
  if (acc) {
    const token = await googleAccessToken(env, acc).catch(() => null); sub++;
    const { results } = await env.DB.prepare("SELECT DISTINCT youtube_id FROM items WHERE type = 'video'").all();
    const ytIds = results.map((r) => r.youtube_id).filter(Boolean);
    const gone = [];
    for (let i = 0; token && i < ytIds.length && sub < 30; i += 50) {
      const chunk = ytIds.slice(i, i + 50);
      const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=id&id=${chunk.join(',')}`, { headers: { authorization: `Bearer ${token}` } }); sub++;
      if (!r.ok) break;   // うまく聞けなかったときは何も消さない
      const found = new Set(((await r.json()).items || []).map((x) => x.id));
      gone.push(...chunk.filter((y) => !found.has(y)));
    }
    for (const y of gone) {
      const { results: rows } = await env.DB.prepare("SELECT id, type, name FROM items WHERE type = 'video' AND youtube_id = ?").bind(y).all();
      await env.DB.prepare("DELETE FROM items WHERE type = 'video' AND youtube_id = ?").bind(y).run();
      for (const it of rows) await act(env, SYSTEM, 'delete', it, 'YouTube 側で削除されていたため');
      await writeLog(env, 'system', 'sync', 'youtube-gone', y);
    }
  }
  // 画像：サムネイルの入れ替え（前に上げた分）
  if (sub < 20) sub += 2 * (await backfillThumbs(env, 8).catch(() => 0)) + 1;
  // 画像：Gyazo の画像が消えていないか、毎回 15 枚ずつ順番に確かめる
  const cur = Number(await getSetting(env, 'img_cursor')) || 0;
  const { results: imgs } = await env.DB.prepare("SELECT rowid AS rid, id, type, name, image_url FROM items WHERE type = 'image' AND host = 'gyazo' AND rowid > ? ORDER BY rowid LIMIT 15").bind(cur).all();
  for (const im of imgs) {
    if (sub >= 48) break;
    const r = await fetch(im.image_url, { method: 'HEAD' }).catch(() => null); sub++;
    if (r && (r.status === 404 || r.status === 410)) {
      await env.DB.prepare('DELETE FROM items WHERE id = ?').bind(im.id).run();
      await act(env, SYSTEM, 'delete', im, 'Gyazo 側で削除されていたため');
      await writeLog(env, 'system', 'sync', 'gyazo-gone', im.image_url);
    }
  }
  await setSetting(env, 'img_cursor', String(imgs.length < 15 ? 0 : imgs[imgs.length - 1].rid));
  // ファイル：Google ドライブで消された（ゴミ箱に入れた）ものを、毎回 10 件ずつ確かめる
  const drive = await getDrive(env);
  if (drive?.refresh_token && sub < 36) {
    const dcur = Number(await getSetting(env, 'drive_cursor')) || 0;
    const { results: files } = await env.DB.prepare("SELECT rowid AS rid, id, type, name, host_id FROM items WHERE type = 'file' AND host = 'gdrive' AND rowid > ? ORDER BY rowid LIMIT 10").bind(dcur).all();
    if (files.length) {
      const token = await googleAccessToken(env, drive).catch(() => null); sub++;
      for (const f of files) {
        if (!token || sub >= 48) break;
        const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.host_id)}?fields=id,trashed`, { headers: { authorization: `Bearer ${token}` } }).catch(() => null); sub++;
        const gone = r && (r.status === 404 || (r.ok && (await r.json()).trashed));
        if (gone) {
          await env.DB.prepare('DELETE FROM items WHERE id = ?').bind(f.id).run();
          await act(env, SYSTEM, 'delete', f, 'Google ドライブ側で削除されていたため');
        }
      }
    }
    await setSetting(env, 'drive_cursor', String(files.length < 10 ? 0 : files[files.length - 1].rid));
  }
}

// ---- 履歴（追加・削除・変更を、誰がいつやったか。消さずに残す） ----
async function act(env, who, action, item, detail = null) {
  let owner = item?.owner;
  if (owner === undefined && item?.id) owner = (await env.DB.prepare('SELECT owner FROM items WHERE id = ?').bind(item.id).first().catch(() => null))?.owner;
  owner = owner || null;
  try {
    await env.DB.prepare('INSERT INTO activity (at, who_id, who_name, action, item_id, item_type, item_name, detail, owner) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(Date.now(), who.id || null, String(who.name || '').slice(0, 40), action, item?.id || null, item?.type || null,
        item?.name ? String(item.name).slice(0, 140) : null, detail ? String(detail).slice(0, 300) : null, owner).run();
  } catch (e) { await writeLog(env, who.name, 'server', 'activity-failed', String(e && e.message || e)); }
  // 通知（追加・コメント・アルバムに入れた・自分の投稿へのリアクション）
  if (who.bg && action === 'join') who.bg.push(notifyAdmins(env, `${who.name} さんがはじめて入りました`, '/#/members', who.origin).catch(() => {}));
  if (who.bg && (action === 'share' || !owner && ['add', 'comment', 'album', 'react', 'pdf'].includes(action)) && item?.id) who.bg.push(notifyAll(env, who, action, item, detail).catch((e) => writeLog(env, who.name, 'server', 'push-failed', String(e && e.message || e))));
}

// ---------- プッシュ通知（Web Push：VAPID ＋ aes128gcm 暗号化） ----------
const APP_LAUNCH = /(^|\.)(spotify\.com|spotify\.link|music\.apple\.com|apps\.apple\.com)$/i;
const TYPE_JA = { folder: 'フォルダ', video: '動画', image: '画像', file: 'ファイル', album: 'アルバム' };
const u8 = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const b64uDec = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), (c) => c.charCodeAt(0));
async function getVapid(env) {
  let v = null;
  try { v = JSON.parse((await getSetting(env, 'vapid')) || 'null'); } catch {}
  if (!v) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    v = { pub: b64url(await crypto.subtle.exportKey('raw', kp.publicKey)), jwk: await crypto.subtle.exportKey('jwk', kp.privateKey) };
    await setSetting(env, 'vapid', JSON.stringify(v));
  }
  return v;
}
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
async function encryptPush(sub, payload) {
  const uaPub = b64uDec(sub.p256dh), authSecret = b64uDec(sub.auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(authSecret, secret, u8(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, u8(payload, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]);   // 4096
  return u8(salt, rs, new Uint8Array([65]), asPub, ct);
}
async function vapidAuth(env, endpoint, origin) {
  const v = await getVapid(env);
  const key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const h = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const p = b64url(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: origin })));
  const sig = b64url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(h + '.' + p)));
  return `vapid t=${h}.${p}.${sig}, k=${v.pub}`;
}
async function sendPush(env, sub, msg, origin, urgency = 'normal') {
  const body = await encryptPush(sub, enc.encode(JSON.stringify(msg)));
  const r = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { TTL: '86400', Urgency: urgency, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: await vapidAuth(env, sub.endpoint, origin) },
    body,
  });
  if (r.status === 404 || r.status === 410) await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(sub.endpoint).run();
  else if (!r.ok) await writeLog(env, sub.name, 'server', 'push ' + r.status, (await r.text().catch(() => '')).slice(0, 300));
  return r.status;
}
// ---- 通知の設定（人ごと） ----
// add / comment：all（すべて）・mine（自分が追加したものだけ）・off、ほかは on / off。quiet は通知しない時間（日本時間、時）
const NPREF_DEF = { add: 'all', comment: 'all', album: 'on', react: 'on', share: 'on', pdf: 'on', quiet: { on: true, from: 1, to: 7 } };
const normPref = (p) => { const o = { ...NPREF_DEF, ...(p || {}) }; o.quiet = { ...NPREF_DEF.quiet, ...((p || {}).quiet || {}) }; return o; };
async function allPrefs(env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings WHERE key LIKE 'npref:%'").all();
  const { results: fs } = await env.DB.prepare("SELECT id, parent_id, added_by FROM items WHERE type = 'folder'").all();
  FOLDERS_FOR_PREF = new Map(fs.map((f) => [f.id, f]));
  return new Map(results.map((r) => [r.key.slice(6), normPref(sj(r.value, {}))]));
}
const prefOf = (prefs, name) => prefs.get(name) || normPref(null);
// その人が、この動きの通知を受け取りたいか
function wantsPush(pref, action, item, name) {
  if (action === 'add') return pref.add === 'all' || (pref.add === 'mine' && inMyFolder(item, name));
  if (action === 'comment') return pref.comment === 'all' || (pref.comment === 'mine' && item?.added_by === name);
  if (action === 'album') return pref.album !== 'off';
  if (action === 'react') return pref.react !== 'off';
  if (action === 'share') return pref.share !== 'off';
  if (action === 'pdf') return pref.pdf !== 'off';
  return true;
}
// 自分が作ったフォルダ（とその中のフォルダ）に追加されたか
let FOLDERS_FOR_PREF = null;
function inMyFolder(item, name) {
  const fs = FOLDERS_FOR_PREF; if (!fs) return item.owner === name;
  for (let c = item.parent_id, i = 0; c && i < 60; i++) { const f = fs.get(c); if (!f) break; if (f.added_by === name) return true; c = f.parent_id; }
  return item.owner === name;
}
const inQuiet = (q, h = jstHour()) => !!q?.on && q.from !== q.to && (q.from < q.to ? h >= q.from && h < q.to : h >= q.from || h < q.to);
// 通知しない時間のあいだは鳴らさずに覚えておき、時間が明けたら1人1通にまとめて知らせる
async function holdQuiet(env, names) { for (const n of new Set(names)) await setSetting(env, 'npend:' + n, String(Date.now())); }
async function quietDigest(env) {
  const { results: pend } = await env.DB.prepare("SELECT key, value FROM settings WHERE key LIKE 'npend:%'").all();
  if (!pend.length) return;
  const prefs = await allPrefs(env), now = Date.now(), h = jstHour(now);
  const origin = sj(await getSetting(env, 'cosense'), {})?.origin || 'https://x-file.xfile-drive.workers.dev';
  const data = await accessData(env);
  const T = { video: '動画', image: '画像', file: 'ファイル', folder: 'フォルダ', album: 'アルバム' };
  for (const p of pend) {
    const name = p.key.slice(6), pref = prefOf(prefs, name);
    if (inQuiet(pref.quiet, h)) continue;   // まだ通知しない時間
    await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(p.key).run();
    // 通知しない時間の始まりから今までの動き
    const d = new Date(now + 9 * 3600e3); d.setUTCMinutes(0, 0, 0); d.setUTCHours(pref.quiet.from);
    let from = d.getTime() - 9 * 3600e3; if (from > now) from -= 86400e3;
    const { results: acts } = await env.DB.prepare("SELECT * FROM activity WHERE at >= ? AND action IN ('add', 'comment', 'album', 'react', 'pdf', 'share') AND IFNULL(who_name, '') != ? ORDER BY at").bind(from, name).all();
    const { results: subs } = await env.DB.prepare('SELECT * FROM push_subs WHERE name = ?').bind(name).all();
    if (!acts.length || !subs.length) continue;
    const items = new Map();
    for (const a of acts) if (a.item_id && !items.has(a.item_id)) items.set(a.item_id, await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(a.item_id).first());
    const ac = makeAccess(data, name, subs[0].role);
    const mine = acts.filter((a) => { const it = items.get(a.item_id); if (a.action === 'react' && it?.added_by !== name) return false; if (a.action === 'share' && !(sj(a.detail, []) || []).includes(name)) return false; return (!it || ac.canOpen(it)) && wantsPush(pref, a.action, it, name); });
    if (!mine.length) continue;
    const line = (a) => {
      const what = `${T[a.item_type] || ''}「${String(a.item_name || '').slice(0, 24)}」`;
      if (a.action === 'add') return `${a.who_name}さんが${what}を追加`;
      if (a.action === 'comment') return `${a.who_name}さんが${what}にコメント：${String(a.detail || '').slice(0, 30)}`;
      if (a.action === 'album') return `${a.who_name}さんが${what}をアルバム「${a.detail || ''}」に追加`;
      if (a.action === 'react') return `${a.who_name}さんが${what}に${a.detail || ''}`;
      if (a.action === 'share') return `${a.who_name}さんが${what}を共有`;
      return `${what}が更新`;
    };
    const lines = mine.slice(0, 15).map(line);
    if (mine.length > 15) lines.push(`ほか ${mine.length - 15} 件`);
    for (const s of subs) await sendPush(env, s, { title: `X-FILE　通知しない時間の ${mine.length} 件`, body: lines.join('\n'), tag: 'quiet', url: '/#/' }, origin).catch(() => {});
  }
}

const jstHour = (ms = Date.now()) => new Date(ms + 9 * 3600e3).getUTCHours();
// 管理者だけに知らせる（はじめて入った人・見る権限のリクエスト）
async function notifyAdmins(env, body, url = '/#/', origin = 'https://x-file.xfile-drive.workers.dev') {
  const { results } = await env.DB.prepare("SELECT * FROM push_subs WHERE role = 'admin'").all();
  await Promise.allSettled(results.map((s) => sendPush(env, s, { title: 'X-FILE', body, tag: 'admin-' + Date.now(), url }, origin)));
}
// 劇団員（劇団員以外の人を除くメンバー）と管理者に知らせる
async function notifyTroupe(env, body, url, origin, except = null) {
  const { results } = await env.DB.prepare('SELECT * FROM push_subs WHERE name NOT IN (SELECT name FROM limited) AND IFNULL(name, \'\') != ?').bind(except || '').all();
  await Promise.allSettled(results.map((s) => sendPush(env, s, { title: 'X-FILE', body, tag: 'req-' + Date.now(), url }, origin)));
}
// 決まった人に知らせる
async function notifyName(env, name, body, url, origin = 'https://x-file.xfile-drive.workers.dev') {
  const { results } = await env.DB.prepare('SELECT * FROM push_subs WHERE name = ?').bind(name).all();
  await Promise.allSettled(results.map((s) => sendPush(env, s, { title: 'X-FILE', body, tag: 'req-' + Date.now(), url }, origin)));
}
// 追加は少し待ってから送る。同じ人が続けて追加していたら、最後の1件から15秒たったところで1つの通知にまとめる
// 追加の通知は、20分ごとにまとめて送る（追加した人ごとに1件）。10分おきの定時処理から呼ばれる
async function addDigest(env) {
  const now = Date.now(), key = 'push_add_win';
  const win = Number(await getSetting(env, key)) || now - 20 * 60e3;
  if (now - win < 19 * 60e3) return;
  await setSetting(env, key, String(now));
  const { results: rows } = await env.DB.prepare("SELECT who_name, item_id FROM activity WHERE action = 'add' AND at > ? AND at <= ? ORDER BY at DESC LIMIT 600").bind(win, now).all();
  const by = new Map();
  for (const r of rows) { if (!by.has(r.who_name)) by.set(r.who_name, []); by.get(r.who_name).push(r.item_id); }
  for (const [name, ids] of by) await addDigestFor(env, { name, origin: 'https://x-file.xfile-drive.workers.dev' }, ids);
}
async function addDigestFor(env, who, ids) {
  const acts = ids.map((item_id) => ({ item_id }));
  if (!acts.length) return;
  const items = (await Promise.all([...new Set(acts.map((a) => a.item_id))].map((id) => env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(id).first()))).filter(Boolean);
  if (!items.length) return;
  let targets = (await env.DB.prepare('SELECT * FROM push_subs WHERE name != ?').bind(who.name).all()).results;
  const data = await accessData(env), prefs = await allPrefs(env), held = [];
  const sends = [];
  for (const t of targets.slice(0, 40)) {
    const ac = makeAccess(data, t.name, t.role), pref = prefOf(prefs, t.name);
    const vis = items.filter((it) => ac.canOpen(it) && wantsPush(pref, 'add', it, t.name)); if (!vis.length) continue;
    if (inQuiet(pref.quiet)) { held.push(t.name); continue; }
    const types = new Set(vis.map((i) => i.type));
    const what = types.size === 1 ? (TYPE_JA[vis[0].type] || '') : '';
    const body = vis.length === 1 ? `${who.name} さんが${TYPE_JA[vis[0].type] || ''}「${String(vis[0].name || '').slice(0, 40)}」を追加しました` : `${who.name} さんが${what}${vis.length}件を追加しました`;
    const url = vis.length === 1 ? '/#/go/' + vis[0].id : (vis[0].parent_id ? '/#/f/' + vis[0].parent_id : '/');
    sends.push(sendPush(env, t, { title: 'X-FILE', body, tag: 'add-' + who.name, url }, who.origin || 'https://x-file.app'));
  }
  if (held.length) await holdQuiet(env, held);
  await Promise.allSettled(sends);
}
async function notifyAll(env, who, action, item, detail) {
  if (action === 'add') return;   // 追加の通知は、20分ごとのまとめ（addDigest）で送る
  let targets;
  if (action === 'react') {
    // リアクションは、その項目を追加した人にだけ
    const it = await env.DB.prepare('SELECT added_by FROM items WHERE id = ?').bind(item.id).first();
    if (!it?.added_by || it.added_by === who.name) return;
    targets = (await env.DB.prepare('SELECT * FROM push_subs WHERE name = ?').bind(it.added_by).all()).results;
  } else if (action === 'pdf') targets = (await env.DB.prepare('SELECT * FROM push_subs').all()).results;
  else if (action === 'share') { const names = sj(detail, []) || []; if (!names.length) return; targets = (await env.DB.prepare(`SELECT * FROM push_subs WHERE name IN (${names.map(() => '?').join(',')})`).bind(...names).all()).results; }
  else targets = (await env.DB.prepare('SELECT * FROM push_subs WHERE name != ?').bind(who.name).all()).results;
  if (!targets.length) return;
  // 鍵がかかっているものは、見られる人にだけ知らせる
  const full = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(item.id).first();
  if (full) {
    const data = await accessData(env);
    const ok = new Map();
    targets = targets.filter((t) => { const k = t.name + '|' + (t.role || ''); if (!ok.has(k)) ok.set(k, makeAccess(data, t.name, t.role).canOpen(full)); return ok.get(k); });
    if (!targets.length) return;
  }
  // 人ごとの通知の設定：受け取らない種類は外す。通知しない時間の人は、あとでまとめて送る
  {
    const prefs = await allPrefs(env), held = [];
    targets = targets.filter((t) => { const pref = prefOf(prefs, t.name); if (!wantsPush(pref, action, full || item, t.name)) return false; if (inQuiet(pref.quiet)) { held.push(t.name); return false; } return true; });
    if (held.length) await holdQuiet(env, held);
    if (!targets.length) return;
  }
  const what = `${TYPE_JA[item.type] || ''}「${String(item.name || '').slice(0, 40)}」`;
  let body, tag = 'x-' + item.id;
  if (action === 'add') {
    // 続けてたくさん追加したときは1つの通知にまとめる
    const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM activity WHERE action = 'add' AND who_name = ? AND at > ?").bind(who.name, Date.now() - 3 * 60e3).first())?.n || 1;
    body = n > 1 ? `${who.name} さんが ${n} 件追加しました（最新：${what}）` : `${who.name} さんが${what}を追加しました`;
    tag = 'add-' + who.name;
  } else if (action === 'comment') body = `${who.name} さんが${what}にコメント：${String(detail || '').slice(0, 80)}`;
  else if (action === 'album') body = `${who.name} さんが${what}をアルバム「${detail}」に入れました`;
  else if (action === 'share') { body = `${who.name} さんが${what}を共有しました`; tag = 'share-' + item.id; }
  else if (action === 'pdf') { body = `『${String(item.name || '').replace(/^『(.*)』$/, '$1')}』が更新されました`; tag = 'pdf-' + item.id; }
  else body = `${who.name} さんがあなたの${what}に ${detail} しました`;
  const msg = { title: 'X-FILE', body, tag, url: '/#/go/' + item.id + (action === 'comment' || action === 'react' ? '/' + action : '') };
  await Promise.allSettled(targets.slice(0, 40).map((s) => sendPush(env, s, msg, who.origin || 'https://x-file.app')));
}
const SYSTEM = { id: 'system', name: 'システム' };
const ONLINE_MS = 75 * 1000;   // この時間内に開いていた人を「オンライン」とする

// ---- Google ドライブ（PDF などのファイルの保存先。管理者の Google アカウント） ----
async function getDrive(env) {
  try { return JSON.parse((await getSetting(env, 'drive_account')) || 'null'); } catch { return null; }
}
async function driveFetch(env, path, opts = {}) {
  const d = await getDrive(env);
  if (!d?.refresh_token) throw new Error('Google ドライブがまだ連携されていません');
  const token = await googleAccessToken(env, d);
  return fetch('https://www.googleapis.com/' + path, { ...opts, headers: { authorization: `Bearer ${token}`, ...(opts.headers || {}) } });
}
const driveDownload = (id) => `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
const extOf = (n) => (String(n).match(/(\.[A-Za-z0-9]{1,8})$/) || [])[1] || '';

// ---- DB ヘルパー ----
// 名前が似ているか（1〜2文字の打ち間違い、または片方がもう片方を含む）
function nameNear(a, b) {
  const nz = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[\s!?！？・･.。、,]/g, '').replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
  a = nz(a); b = nz(b);
  if (!a || !b) return false; if (a === b) return true;
  const S = [...a].length <= [...b].length ? [...a] : [...b], L = S.join('') === a ? [...b] : [...a];
  if (S.length < 2) return false;
  if (L.join('').includes(S.join(''))) return true;
  if (S.length >= 3) { let k = 0; for (const c of L) if (c === S[k]) k++; if (k === S.length) return true; }   // 間に字が足されただけ（例：鈴木楓 と 鈴木愛夏楓）
  const x = [...a], y = [...b]; if (Math.abs(x.length - y.length) > 2) return false;
  let prev = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) { const cur = [i]; for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); prev = cur; }
  return prev[y.length] <= (Math.min(x.length, y.length) >= 4 ? 2 : 1);
}
const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);
const cleanName = (s, max = 120) => String(s || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);

// ---------- 鍵（公開範囲） ----------
const sj = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
async function accessData(env) {
  // 3つの問い合わせを、1回の往復でまとめて行う
  const [g, f, l] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM groups'),
    env.DB.prepare("SELECT id, parent_id, name, added_by, vis, vis_group, vis_names, owner, shared, proj FROM items WHERE type = 'folder'"),
    env.DB.prepare('SELECT name FROM limited'),
  ]).catch(async () => [await env.DB.prepare('SELECT * FROM groups').all(), await env.DB.prepare("SELECT id, parent_id, name, added_by, vis, vis_group, vis_names, owner, shared, proj FROM items WHERE type = 'folder'").all(), { results: [] }]);
  const gs = g.results, fs = f.results, lm = l.results || [];
  return { groups: new Map(gs.map((x) => [x.id, { ...x, members: sj(x.members, []) }])), folders: new Map(fs.map((x) => [x.id, x])), limited: new Set(lm.map((r) => r.name)) };
}
function visLabel(it, groups) {
  if (!it?.vis) return null;
  if (it.vis === 'me') return `${it.added_by || '追加した人'}のみ`;
  if (it.vis === 'group') { const g = groups.get(it.vis_group); return g ? `${g.name}のみ` : 'グループのみ'; }
  const names = [...new Set([it.added_by, ...sj(it.vis_names, [])].filter(Boolean))];
  return names.length <= 3 ? `${names.join('・')}のみ` : `${names.length}人のみ`;
}
function canSee(it, who, groups, role) {
  if (!it?.vis || it.added_by === who || role === 'admin') return true;   // 管理者はすべて見られる
  if (it.vis === 'group') return !!groups.get(it.vis_group)?.members.includes(who);
  if (it.vis === 'people') return sj(it.vis_names, []).includes(who);
  return false;
}
// その人から見た「鍵の状態」を調べる道具（フォルダの鍵は中身にも効く）
function makeAccess(data, who, role = null) {
  const memo = new Map();
  // 共有：自分あてに共有されたフォルダ（やもの）から下は見られる。それより上は見えない
  const sharedTo = (it) => !!it?.shared && (sj(it.shared, []) || []).includes(who);
  const lim = role !== 'admin' && !!data.limited?.has(who);   // 共有されたものだけ見られる人
  const blockOf = (pid) => {
    // 劇団員以外の人は、ハイパードライブのいちばん上には入れない（見えない場所に追加してしまわないように）
    if (!pid) return lim ? { name: '', vis: 'me' } : null;
    if (memo.has(pid)) return memo.get(pid);
    let cur = pid, found = null, ownerBlock = null;
    for (let i = 0; cur && i < 60; i++) {
      const f = data.folders.get(cur); if (!f) break;
      if (sharedTo(f)) { ownerBlock = null; break; }
      if (f.vis && !canSee(f, who, data.groups, role)) { found = f; break; }
      if (f.owner && f.owner !== who && !ownerBlock) ownerBlock = f;
      cur = f.parent_id;
    }
    found = found || ownerBlock;
    // 共有されたものだけ見られる人：共有されたフォルダの下でなければ入れない
    if (!found && lim && !(() => { for (let c = pid, i = 0; c && i < 60; i++) { const f = data.folders.get(c); if (!f) break; if (sharedTo(f)) return true; c = f.parent_id; } return false; })()) found = { name: '', vis: 'me' };
    memo.set(pid, found);
    return found;
  };
  const granted = (it) => sharedTo(it) || (!!it?.parent_id && !blockOf(it.parent_id) && (() => { for (let c = it.parent_id, i = 0; c && i < 60; i++) { const f = data.folders.get(c); if (!f) break; if (sharedTo(f)) return true; c = f.parent_id; } return false; })());
  // マイドライブのものは本人と、共有された人だけ（管理者も見えない）
  const mine = (it) => (lim ? granted(it) : !it?.owner || it.owner === who || granted(it));
  const HIDE = ['image_url', 'thumb_url', 'youtube_id', 'orig_id', 'page_url', 'host_id', 'delete_url', 'yt_account', 'width', 'height', 'size', 'pdf_at', 'latest_child', 'vis_names', 'reacts', 'n_comments', 'plays', 'orig_name', 'icon', 'preview'];
  const canOpen = (it) => mine(it) && (sharedTo(it) || (canSee(it, who, data.groups, role) && !blockOf(it.parent_id)));
  const present = (it) => {
    if (!it) return it;
    const block = sharedTo(it) ? null : !canSee(it, who, data.groups, role) ? it : blockOf(it.parent_id);
    const out = { ...it };
    if (it.vis) out.vis_label = visLabel(it, data.groups);
    if (block) {
      out.locked = true; out.vis_label = visLabel(block, data.groups);
      if (block !== it) out.locked_by = block.name;
      for (const k of HIDE) delete out[k];
    }
    return out;
  };
  return { who, lim, canOpen, present, blockOf, groups: data.groups, mine, sharedTo, folder: (id) => data.folders.get(id) };
}
// 履歴：その人が見られるもの・関係あるものだけにする（消したものはゴミ箱の記録で判断）
async function visibleActs(env, rows, ac, role) {
  const ids = [...new Set(rows.map((e) => e.item_id).filter(Boolean))];
  const items = new Map(), gone = new Map();
  for (let k = 0; k < ids.length; k += 80) {
    const ch = ids.slice(k, k + 80), ph = ch.map(() => '?').join(',');
    for (const r of (await env.DB.prepare(`SELECT * FROM items WHERE id IN (${ph})`).bind(...ch).all()).results) items.set(r.id, r);
    const left = ch.filter((id) => !items.has(id));
    if (left.length) for (const r of (await env.DB.prepare(`SELECT item_id, data FROM trash_items WHERE item_id IN (${left.map(() => '?').join(',')})`).bind(...left).all()).results) gone.set(r.item_id, sj(r.data, null));
  }
  return rows.filter((e) => {
    if (e.action === 'join') return role === 'admin';
    if (!e.item_id) return !ac.lim && (!e.owner || e.owner === ac.who);
    const it = items.get(e.item_id) || gone.get(e.item_id);
    if (it) return ac.canOpen(it);
    if (e.item_type === 'album') return !ac.lim;   // アルバムの記録
    return e.who_name === ac.who;   // 完全に消えたものは自分の操作だけ
  });
}
// 新しい順に、見られるものだけを limit 件まで集める
async function actPage(env, ac, role, sql, binds, before, limit) {
  const out = [];
  let cur = before;
  for (let i = 0; i < 8 && out.length < limit; i++) {
    const { results } = await env.DB.prepare(sql).bind(cur, ...binds, limit * 2).all();
    if (!results.length) break;
    out.push(...await visibleActs(env, results, ac, role));
    cur = results[results.length - 1].id;
    if (results.length < limit * 2) break;
  }
  return out.slice(0, limit);
}
// アップロードなどで指定された鍵
function visFrom(get, groups) {
  const v = String(get('vis') || '');
  if (v === 'me') return { vis: 'me', vis_group: null, vis_names: null };
  if (v === 'group') { const g = String(get('vis_group') || ''); return groups.has(g) ? { vis: 'group', vis_group: g, vis_names: null } : { vis: 'me', vis_group: null, vis_names: null }; }
  if (v === 'people') {
    let names = get('vis_names'); if (typeof names === 'string') names = sj(names, []);
    names = (Array.isArray(names) ? names : []).map((n) => cleanName(n, 40)).filter(Boolean).slice(0, 50);
    return { vis: 'people', vis_group: null, vis_names: JSON.stringify(names) };
  }
  return null;
}
// マイドライブ：parent_id が 'me' なら自分のマイドライブのいちばん上。フォルダの中なら、そのフォルダの持ち主を受け継ぐ
async function applyOwner(env, item, get, who) {
  let owner = null;
  if (String(get('parent_id') ?? '') === 'me') owner = who;
  else if (item.parent_id) owner = (await env.DB.prepare('SELECT owner FROM items WHERE id = ?').bind(item.parent_id).first())?.owner || null;
  if (owner) { await env.DB.prepare('UPDATE items SET owner = ? WHERE id = ?').bind(owner, item.id).run(); item.owner = owner; }
}
async function applyVis(env, id, v) {
  if (v) await env.DB.prepare('UPDATE items SET vis = ?, vis_group = ?, vis_names = ? WHERE id = ?').bind(v.vis, v.vis_group, v.vis_names, id).run();
}

// 追加先：アルバムの中に直接入れるときは、アルバムの ID を置き場所にする（マイドライブには出ない）
async function resolveDest(env, parentRaw, albumRaw, access = null) {
  if (access?.blockOf(normParent(parentRaw))) return { error: '鍵のかかったフォルダには追加できません' };
  if (albumRaw) {
    const album = await env.DB.prepare('SELECT id, name FROM albums WHERE id = ?').bind(String(albumRaw)).first();
    if (!album) return { error: 'アルバムが見つかりません' };
    return { parent: album.id, album };
  }
  const parent = normParent(parentRaw);
  if (!(await folderExists(env, parent))) return { error: 'フォルダが見つかりません' };
  return { parent, album: null };
}
async function addToAlbum(env, album, item, who) {
  if (!album) return;
  await env.DB.prepare('INSERT OR IGNORE INTO album_items (album_id, item_id, added_by, added_at) VALUES (?, ?, ?, ?)').bind(album.id, item.id, who, Date.now()).run();
}
async function folderExists(env, id) {
  if (id === null) return true;
  const row = await env.DB.prepare("SELECT id FROM items WHERE id = ? AND type = 'folder'").bind(id).first();
  return !!row;
}
async function breadcrumb(env, id) {
  const path = [];
  let cur = id;
  for (let i = 0; cur && i < 50; i++) {
    const row = await env.DB.prepare('SELECT id, name, parent_id FROM items WHERE id = ?').bind(cur).first();
    if (!row) break;
    path.unshift({ id: row.id, name: row.name });
    cur = row.parent_id;
  }
  return path;
}
async function descendants(env, id) {
  const all = [id];
  let frontier = [id];
  while (frontier.length) {
    const ph = frontier.map(() => '?').join(',');
    const { results } = await env.DB.prepare(`SELECT id FROM items WHERE parent_id IN (${ph})`).bind(...frontier).all();
    frontier = results.map((r) => r.id);
    all.push(...frontier);
  }
  return all;
}
// 一覧に出す「コメント数」と「リアクションの数（絵文字:数,...）」
async function nextPos(env, parent) {
  const r = await env.DB.prepare("SELECT MAX(pos) AS m FROM items WHERE type = 'folder' AND parent_id IS ?").bind(parent).first();
  return (r?.m ?? -1) + 1;
}
const SOCIAL_COLS = "(SELECT COUNT(*) FROM comments c WHERE c.item_id = i.id) AS n_comments, (SELECT SUM(v2.n) FROM views v2 WHERE v2.item_id = i.id) AS plays, (SELECT GROUP_CONCAT(e || ':' || n) FROM (SELECT emoji AS e, COUNT(*) AS n FROM reactions r WHERE r.item_id = i.id GROUP BY emoji)) AS reacts";
const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '🫪', '🤔', '👽', '🙏'];
async function socialOf(env, id) {
  const { results: comments } = await env.DB.prepare('SELECT id, at, who_id, who_name, body FROM comments WHERE item_id = ? ORDER BY at ASC LIMIT 500').bind(id).all();
  const { results: reactions } = await env.DB.prepare('SELECT emoji, who_name FROM reactions WHERE item_id = ? ORDER BY at ASC').bind(id).all();
  const { results: views } = await env.DB.prepare('SELECT who, last_at, n FROM views WHERE item_id = ? ORDER BY last_at DESC LIMIT 60').bind(id).all().catch(() => ({ results: [] }));
  return { comments, reactions, views };
}
const normParent = (p) => (p === undefined || p === null || p === '' || p === 'root' || p === 'me' || p === 'shared' ? null : String(p));

// ---- ルーティング ----
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith('/oauth/')) return await oauth(req, env, url);
      if (url.pathname.startsWith('/s/')) return await sharePage(env, url);
      if (url.pathname.startsWith('/api/')) {
        // 通知の送信などは、返事を返したあとに裏で行う
        const bg = [];
        const res = await api(req, env, url, bg);
        if (bg.length) ctx?.waitUntil(Promise.allSettled(bg));
        return res;
      }
      // 画面の入口：読み込むファイルに版の番号をつけて、古い画面が残らないようにする
      if (url.pathname === '/' || url.pathname === '/index.html') {
        const r = await env.ASSETS.fetch(new Request(url.origin + '/index.html'));
        if (!globalThis.__appVer) { const t = await env.ASSETS.fetch(new Request(url.origin + '/app.js')).then((x) => x.text()).catch(() => ''); globalThis.__appVer = (t.match(/const VERSION = '([^']+)'/) || [])[1] || null; }
        const v = encodeURIComponent(globalThis.__appVer || Date.now());
        const html = (await r.text()).replace(/(src|href)="\/(app\.js|style\.css|guide\/guide\.js)"/g, `$1="/$2?v=${v}"`);
        return new Response(html, { status: r.status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
      }
      return env.ASSETS.fetch(req);
    } catch (e) {
      return fail(e.message || 'サーバーエラー', 500);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(syncDeletions(env).catch((e) => writeLog(env, 'system', 'sync', 'sync-error', String(e && e.message || e))));
    ctx.waitUntil(purgeOld(env).catch((e) => writeLog(env, 'system', 'sync', 'trash-error', String(e && e.message || e))));
    ctx.waitUntil(fillLinkThumbs(env).catch(() => {}));
    ctx.waitUntil(quietDigest(env).catch((e) => writeLog(env, 'system', 'sync', 'quiet-error', String(e && e.message || e))));
    ctx.waitUntil(qRemind(env).catch(() => {}));
    ctx.waitUntil(taskRemind(env).catch(() => {}));
    ctx.waitUntil(addDigest(env).catch((e) => writeLog(env, 'system', 'sync', 'add-digest-error', String(e && e.message || e))));
    ctx.waitUntil(csProbeOnce(env).catch((e) => writeLog(env, 'system', 'server', 'cosense-probe-error', String(e && e.message || e))));
    // Cosense は1日1回（朝4時台）
    if (jstHour() === 4 && new Date().getUTCMinutes() < 10) ctx.waitUntil(csRefreshPreviews(env).catch(() => {}));
    ctx.waitUntil(csEnsureStyle(env).catch((e) => writeLog(env, 'system', 'server', 'cosense-style-error', String(e && e.message || e))));
    if (!(await getSetting(env, 'cs_once_one_page2'))) { await setSetting(env, 'cs_once_one_page2', '1'); ctx.waitUntil(cosenseSync(env, 'https://x-file.xfile-drive.workers.dev', true).then((r) => writeLog(env, 'system', 'sync', 'cosense-one-page', JSON.stringify(r))).catch((e) => writeLog(env, 'system', 'sync', 'cosense-error', String(e && e.message || e)))); }
    if (jstHour() === 4) ctx.waitUntil(cosenseSync(env).catch((e) => writeLog(env, 'system', 'sync', 'cosense-error', String(e && e.message || e))));
    if (jstHour() === 4 && new Date().getUTCMinutes() >= 20) ctx.waitUntil(driveBackup(env).catch((e) => writeLog(env, 'system', 'sync', 'backup-error', String(e && e.message || e))));
  },
};

async function api(req, env, url, bg = []) {
  const p = url.pathname;
  const m = req.method;

  if (p === '/api/login' && m === 'POST') {
    const body = await req.json().catch(() => ({}));
    const passcode = normPass(body.passcode);
    if (await checkAdmin(env, passcode)) return json({ token: await adminToken(env), role: 'admin' });
    if (env.REVIEW_PASSCODE && safeEqual(passcode, env.REVIEW_PASSCODE)) return json({ token: await reviewToken(env), role: 'reviewer' });
    let name = cleanName(String(body.name || '').normalize('NFKC'), 40);
    if (!name) return fail('名前を入力してください');
    { const al = sj(await getSetting(env, 'name_alias'), {}) || {}; if (Object.hasOwn(al, name)) name = al[name]; }   // 統合した名前で入ったら、統合先の人になる
    // 自分のパスワードを決めている人は、それでしか入れない。まだの人は招待パスワードで入れる
    // 名前は、空白・大文字小文字・ひらがな／カタカナの違いを無視して、すでにある名前に合わせる
    const nkey = (x) => String(x).normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
    let user = await env.DB.prepare('SELECT * FROM users WHERE name = ?').bind(name).first();
    if (!user) { const { results: us } = await env.DB.prepare('SELECT * FROM users').all(); user = us.find((u) => nkey(u.name) === nkey(name)) || null; if (user) name = user.name; }
    const fl = async (why) => { await writeLog(env, name, 'server', 'login-fail', JSON.stringify({ why, len: name.length, hex: [...name].slice(0, 12).map((c) => c.codePointAt(0).toString(16)).join(','), passLen: passcode.length, ua: String(req.headers.get('user-agent') || '').slice(0, 90) })); };
    let needPassword = false;
    if (user) {
      if (!(await passCheck(passcode, { hash: user.pass_hash, salt: user.salt }))) { await fl('wrong-own-password'); return fail('パスワードが違います', 401); }
    } else {
      if (!(await checkInvite(env, passcode))) { await fl('wrong-invite-or-unknown-name'); return fail('招待のパスワードが違います', 401); }
      needPassword = true;
    }
    // はじめての人は、共有されたものしか見られない状態から始まる（管理者がメンバー画面で「全体」にする）
    const first = needPassword && !(await env.DB.prepare('SELECT 1 FROM members WHERE name = ?').bind(name).first());
    // はじめての名前が、今いる人の名前とよく似ていたら、打ち間違いかもしれないので聞き返す
    if (first && !body.newName) {
      const { results: ns } = await env.DB.prepare('SELECT DISTINCT name FROM members').all();
      const names = ns.map((r) => r.name).filter((n) => n && n !== name && n !== '名無し' && nameNear(n, name));
      if (names.length) return json({ similar: names[0], names });
    }
    if (first) await env.DB.prepare('INSERT OR IGNORE INTO limited (name, at) VALUES (?, ?)').bind(name, Date.now()).run();
    const id = newId(), secret = randomSecret();
    await env.DB.prepare('INSERT INTO members (id, name, secret_hash, created_at, last_seen) VALUES (?, ?, ?, ?, ?)')
      .bind(id, name, await hmac(env.TOKEN_SECRET, 'member:' + secret), Date.now(), Date.now()).run();
    if (first) await act(env, { id: 'member', name, bg, origin: url.origin }, 'join', null);
    return json({ token: `m.${id}.${secret}`, role: 'member', name, needPassword, limited: first });
  }

  // 今公開している画面の版（開いたときに古ければ、すぐ新しくする）
  if (p === '/api/version' && m === 'GET') {
    if (!globalThis.__appVer) { const t = await env.ASSETS.fetch(new Request(url.origin + '/app.js')).then((r) => r.text()).catch(() => ''); globalThis.__appVer = (t.match(/const VERSION = '([^']+)'/) || [])[1] || null; }
    return json({ version: globalThis.__appVer });
  }
  // フォルダのアイコン画像（画像タグから読むので、鍵の代わりに作成時のキーで確認）
  { const mm = p.match(/^\/api\/folder-icon\/([\w-]+)$/);
    if (mm && m === 'GET') {
      const row = await env.DB.prepare("SELECT icon FROM items WHERE id = ? AND type = 'folder'").bind(mm[1]).first();
      if (!row?.icon || !safeEqual(url.searchParams.get('k') || '', row.icon)) return new Response('not found', { status: 404 });
      const obj = await env.PDFS.get('ficon:' + mm[1], 'arrayBuffer');
      if (!obj) return new Response('not found', { status: 404 });
      const png = new Uint8Array(obj, 0, 4)[1] === 0x50;
      return new Response(obj, { headers: { 'content-type': png ? 'image/png' : 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' } });
    } }
  // ---- 見る権限のリクエスト ----
async function requestAccess(env, name, it, origin, bg) {
  if ((sj(it.shared || '[]', []) || []).includes(name)) return 'granted';
  if (await env.DB.prepare("SELECT 1 FROM access_requests WHERE name = ? AND item_id = ? AND status = 'pending'").bind(name, it.id).first()) return 'pending';
  await env.DB.prepare("INSERT INTO access_requests (id, name, item_id, at, status) VALUES (?, ?, ?, ?, 'pending')").bind(newId(), name, it.id, Date.now()).run();
  const p = notifyTroupe(env, `閲覧リクエスト：${name}「${String(it.name).slice(0, 40)}」`, '/#/requests', origin, name).catch(() => {});
  if (bg) bg.push(p); else await p;
  return 'requested';
}
// ---- リンクから入る：名前だけで、そのフォルダ（もの）から下だけを見られる人として入る ----
  if (p === '/api/guest' && m === 'POST') {
    const body = await req.json().catch(() => ({}));
    const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(String(body.id || '')).first();
    if (!it || it.owner) return fail('見つかりません', 404);
    for (let cur = it, i = 0; cur && i < 60; i++) {
      if (cur.vis) return fail('🔒 鍵がかかっているので開けません', 403);
      cur = cur.parent_id ? await env.DB.prepare('SELECT vis, parent_id FROM items WHERE id = ?').bind(cur.parent_id).first() : null;
    }
    // リンクから入っても、すぐには見られない。管理者に見る権限をリクエストして、承認されたら見られる
    const grant = (name) => requestAccess(env, name, it, url.origin, bg);
    const cur = await verifyToken(env, (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''));
    if (cur) {
      // もう入っている人：共有されたものだけ見られる人なら、このリンクの分を足す
      if (cur.role === 'member' && await env.DB.prepare('SELECT 1 FROM limited WHERE name = ?').bind(cur.name).first()) return json({ ok: true, status: await grant(cur.name) });
      return json({ ok: true });
    }
    const name = cleanName(String(body.name || '').normalize('NFKC'), 40);
    if (!name) return fail('名前を入力してください');
    if (await env.DB.prepare('SELECT 1 FROM members WHERE name = ? UNION SELECT 1 FROM users WHERE name = ?').bind(name, name).first()) return fail('その名前はもう使われています');
    await env.DB.prepare('INSERT OR IGNORE INTO limited (name, at) VALUES (?, ?)').bind(name, Date.now()).run();
    const id = newId(), secret = randomSecret();
    await env.DB.prepare('INSERT INTO members (id, name, secret_hash, created_at, last_seen) VALUES (?, ?, ?, ?, ?)')
      .bind(id, name, await hmac(env.TOKEN_SECRET, 'member:' + secret), Date.now(), Date.now()).run();
    await act(env, { id: 'member', name, bg, origin: url.origin }, 'join', null);
    await grant(name);
    return json({ token: `m.${id}.${secret}`, role: 'member', name, limited: true, requested: true });
  }
  // ---- 画像が端末から直接読めないとき（相手のサイトが直リンクを断る・ログインが要る・回線で止められる等）、ここを通して見せる ----
  { const ip = p.match(/^\/api\/imgp\/([\w-]+)$/);
    if (ip && m === 'GET') {
      const exp = Number(url.searchParams.get('e')) || 0, sig = url.searchParams.get('s') || '';
      if (exp < Date.now() || !safeEqual(sig, (await hmac(env.TOKEN_SECRET, 'img:' + ip[1] + ':' + exp)).slice(0, 32))) return new Response('expired', { status: 403 });
      const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(ip[1]).first();
      const src = it && imgSource(it);
      if (!src) return new Response('not found', { status: 404 });
      const ck = new Request(url.origin + '/__imgp/' + it.id + '/' + encodeURIComponent(src).slice(0, 300));
      const hit = await caches.default.match(ck).catch(() => null);
      if (hit) return hit;
      const u = new URL(src, url.origin), h = { 'user-agent': CS_UA, accept: 'image/avif,image/webp,image/*,*/*;q=0.8' };
      if (/(^|\.)(scrapbox\.io|cosen\.se)$/.test(u.hostname)) { const c = sj(await getSetting(env, 'cosense'), null); if (c?.sid) h.cookie = 'connect.sid=' + c.sid; }
      let r = await fetch(u.toString(), { headers: { ...h, referer: u.origin + '/' } }).catch(() => null);
      if (!r || !r.ok) r = await fetch(u.toString(), { headers: h }).catch(() => null);
      const ct = r && (r.headers.get('content-type') || '').split(';')[0];
      if (!r || !r.ok || !/^image\//.test(ct || 'image/')) { bg.push(writeLog(env, 'system', 'server', 'img-proxy ' + (r ? r.status : 'net'), JSON.stringify({ id: it.id, src: src.slice(0, 300), ct })).catch(() => {})); return new Response('image unavailable', { status: 502 }); }
      const buf = await r.arrayBuffer();
      bg.push(caches.default.put(ck, new Response(buf, { headers: { 'content-type': ct || 'image/jpeg', 'cache-control': 'public, max-age=86400' } })).catch(() => {}));
      return new Response(buf, { headers: { 'content-type': ct || 'image/jpeg', 'cache-control': 'private, max-age=86400' } });
    } }
  // ---- ドライブの音源を再生する（audio タグはヘッダーを送れないので、短い時間だけ使える鍵つきの URL で渡す）----
  { const sm = p.match(/^\/api\/stream\/([\w-]+)$/);
    if (sm && m === 'GET') {
      const exp = Number(url.searchParams.get('e')) || 0, sig = url.searchParams.get('s') || '';
      if (exp < Date.now() || !safeEqual(sig, (await hmac(env.TOKEN_SECRET, 'stream:' + sm[1] + ':' + exp)).slice(0, 32))) return new Response('expired', { status: 403 });
      const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(sm[1]).first();
      if (!it || it.host !== 'gdrive' || !it.host_id) return new Response('not found', { status: 404 });
      if (url.searchParams.get('t')) {
        // 1ページ目の大きな絵（PDF を全部読み込む前に、すぐ見せるため）。一度作ったら1日とっておく
        const ck = new Request(url.origin + '/__dthumb/' + it.id + '/' + (it.size || 0));
        const hit = await caches.default.match(ck).catch(() => null);
        if (hit) return hit;
        const meta = await (await driveFetch(env, `drive/v3/files/${encodeURIComponent(it.host_id)}?fields=thumbnailLink`)).json().catch(() => ({}));
        if (!meta.thumbnailLink) return new Response('no thumb', { status: 404 });
        const big = meta.thumbnailLink.replace(/=s\d+$/, '=s2000');
        const d = await getDrive(env), tok = await googleAccessToken(env, d);
        const tr = await fetch(big, { headers: { authorization: `Bearer ${tok}` } });
        if (!tr.ok) return new Response('no thumb', { status: 404 });
        const buf = await tr.arrayBuffer(), ct = tr.headers.get('content-type') || 'image/jpeg';
        bg.push(caches.default.put(ck, new Response(buf, { headers: { 'content-type': ct, 'cache-control': 'public, max-age=86400' } })).catch(() => {}));
        return new Response(buf, { headers: { 'content-type': ct, 'cache-control': 'private, max-age=86400' } });
      }
      const h = {}; if (req.headers.get('range')) h.range = req.headers.get('range');
      const r = await driveFetch(env, `drive/v3/files/${encodeURIComponent(it.host_id)}?alt=media`, { headers: h });
      const out = new Headers();
      for (const k of ['content-type', 'content-length', 'content-range', 'accept-ranges']) if (r.headers.get(k)) out.set(k, r.headers.get(k));
      if (!out.get('accept-ranges')) out.set('accept-ranges', 'bytes');
      if (!out.get('content-length') && r.status === 200 && it.size) out.set('content-length', String(it.size));   // 大きさが分かると、PDF は必要なところだけ読み込める
      if (it.mime && /^(audio|video)\//.test(it.mime)) out.set('content-type', it.mime);
      out.set('cache-control', 'private, max-age=3600');
      return new Response(r.body, { status: r.status, headers: out });
    } }
  const auth = await verifyToken(env, (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), req.headers.get('user-agent'));
  if (!auth) return fail('ログインしてください', 401);
  const role = auth.role;
  // 「誰が追加したか」：メンバーは登録した名前、管理者は端末で設定した名前
  let who = auth.name || headerName(req) || '名無し';
  if (!auth.name && role === 'admin') { const al = sj(await getSetting(env, 'name_alias'), {}) || {}; if (Object.hasOwn(al, who)) who = al[who]; }
  const actor = { id: auth.memberId || auth.role, name: who, bg, origin: url.origin };
  // 共有されたものだけ見られる人（リンクから入った人）：履歴・アルバム・メンバーなどは見せない
  const limited = role === 'member' && !!(await env.DB.prepare('SELECT 1 FROM limited WHERE name = ?').bind(who).first().catch(() => null));
  if (limited && /^\/api\/(albums|groups|people|admin|sync|trash|pinned|cosense\/pages|recent)/.test(p)) {
    if (m !== 'GET') return fail('できません', 403);
    return json({ entries: [], online: [], people: [], albums: [], groups: [], names: [], items: [], latest: 0, now: Date.now() });
  }
  let _acc = null;
  const access = async () => (_acc ||= makeAccess(await accessData(env), who, role));
  // 自分には見えない（鍵付き・他人のマイドライブの）プロジェクト。タスク・予定・日記に名前や中身が出ないようにする
  const hiddenProj = async () => { const [a, r] = await Promise.all([access(), env.DB.prepare('SELECT * FROM items WHERE proj = 1').all()]); return { all: r.results, no: new Set(r.results.filter((x) => !a.canOpen(x)).map((x) => x.id)) }; };
  // Mac の自動書き出しは /api/sync/ だけ使える
  if (role === 'sync' && !p.startsWith('/api/sync/')) return fail('使えません', 403);
  if (p.startsWith('/api/sync/') && p !== '/api/sync/setup' && role !== 'sync' && role !== 'admin') return fail('使えません', 403);

  // ---- Pages などの PDF（Mac が自動で書き出して送ってくる） ----
  if (p === '/api/sync/pages' && m === 'GET') {
    const { results } = await env.DB.prepare("SELECT id, name, src_title, mime, pdf_at, page_url, pdf_req_at FROM items WHERE type = 'file' AND host = 'link' AND mime LIKE 'icloud/%'").all();
    // name：Mac で探す書類名（iCloud での名前。X-FILE で名前を変えても探せるように）
    // 「更新」が押されたときだけ Mac が書き出す（自動で何度も届いて通知が多くならないように）
    return json({ cfg: { interval: 6, quiet: 0, list: 6, script: 8, mode: 'request' }, items: results.map((r) => ({ id: r.id, name: r.src_title || r.name, kind: String(r.mime).split(';')[0].split('/')[1], pdf_at: r.pdf_at, url: r.page_url, req: r.pdf_req_at || 0 })) });
  }
  // 書類が見つからないとき：iCloud で名前が変わっていないか確かめて、新しい名前を返す
  const syncTitle = p.match(/^\/api\/sync\/title\/([\w-]+)$/);
  if (syncTitle && m === 'GET') {
    const it = await env.DB.prepare("SELECT id, page_url, src_title FROM items WHERE id = ? AND host = 'link'").bind(syncTitle[1]).first();
    if (!it) return fail('見つかりません', 404);
    let title = null;
    try {
      const r = await fetch(it.page_url, { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Safari/605.1.15' }, signal: AbortSignal.timeout(6000) });
      const html = (await r.text()).slice(0, 100000);
      title = cleanName(((html.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)/i) || [])[1] || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'"), 200) || null;
    } catch {}
    if (title && title !== it.src_title) await env.DB.prepare('UPDATE items SET src_title = ? WHERE id = ?').bind(title, it.id).run();
    return json({ title: title || it.src_title });
  }
  const syncPdf = p.match(/^\/api\/sync\/pdf\/([\w-]+)$/);
  if (syncPdf && m === 'PUT') {
    const it = await env.DB.prepare("SELECT id, type, name FROM items WHERE id = ? AND host = 'link'").bind(syncPdf[1]).first();
    if (!it) return fail('見つかりません', 404);
    const buf = await req.arrayBuffer();
    if (buf.byteLength < 100 || buf.byteLength > 24 * 1024 * 1024) return fail('PDF の大きさが合いません');
    if (new TextDecoder().decode(new Uint8Array(buf, 0, 5)) !== '%PDF-') return fail('PDF ではありません');
    const now = Date.now();
    try {
      const full = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(it.id).first();
      const old = full?.pdf_at ? await env.PDFS.getWithMetadata('pdf:' + it.id, 'arrayBuffer') : null;
      // 「いつまでに書かれた台本か」＝書類を最後に編集した日（Mac が前回の PDF を作ったときの書類の更新日時）
      const prevDoc = Number(req.headers.get('x-prev-mtime') || 0) * 1000 || old?.metadata?.doc || null;
      if (old?.value) await archiveOldPdf(env, full, old.value, buf, prevDoc);
    } catch (e) { await writeLog(env, 'system', 'server', 'pdf-archive-error', String(e && e.message || e)); }
    await env.PDFS.put('pdf:' + it.id, buf, { metadata: { at: now, size: buf.byteLength, doc: Number(req.headers.get('x-doc-mtime') || 0) * 1000 || null } });
    await env.DB.prepare('UPDATE items SET pdf_at = ?, size = ?, updated_at = ? WHERE id = ?').bind(now, buf.byteLength, now, it.id).run();
    await act(env, { ...actor, name: 'Mac（自動）', id: 'sync' }, 'pdf', it, '最新版の PDF');
    return json({ ok: true, at: now });
  }
  // 台本などの PDF を最新にしてほしい、という依頼（だれかが「更新」を押す）
  { const mm = p.match(/^\/api\/items\/([\w-]+)\/pdf-request$/);
    if (mm && (m === 'POST' || m === 'DELETE')) {
      const it = await env.DB.prepare("SELECT * FROM items WHERE id = ? AND mime LIKE 'icloud/%'").bind(mm[1]).first();
      if (!it) return fail('この書類は更新できません', 404);
      if (!(await access()).canOpen(it)) return fail('🔒 鍵がかかっています', 403);
      if (m === 'DELETE') { await env.DB.prepare('UPDATE items SET pdf_req_at = NULL WHERE id = ?').bind(it.id).run(); return json({ ok: true }); }
      const now = Date.now();
      await env.DB.prepare('UPDATE items SET pdf_req_at = ?, pdf_req_by = ? WHERE id = ?').bind(now, who, it.id).run();
      return json({ req: now, pdf_at: it.pdf_at });
    } }
  if (p === '/api/sync/setup' && m === 'GET') {
    const last = await env.DB.prepare("SELECT at, msg FROM logs WHERE who = 'mac-sync' ORDER BY id DESC LIMIT 1").first();
    return json({ command: `curl -fsSL ${url.origin}/macsync/install.sh | bash -s ${await syncToken(env)}`, last });
  }
  if (p === '/api/sync/log' && m === 'POST') {
    const b = await req.json().catch(() => ({}));
    await writeLog(env, 'mac-sync', b.level || 'info', b.msg, b.detail);
    return json({ ok: true });
  }
  if (p === '/api/admin/sync-token' && m === 'GET') {
    if (role !== 'admin') return fail('管理者だけ', 403);
    return json({ token: await syncToken(env) });
  }

  if (p === '/api/log' && m === 'POST') {
    const b = await req.json().catch(() => ({}));
    await writeLog(env, who, 'client', b.msg, JSON.stringify({ detail: b.detail, ua: b.ua, v: b.v }));
    return json({ ok: true });
  }

  if (p === '/api/me/avatar' && m === 'GET') {
    const r = await env.DB.prepare('SELECT data, orig, crop FROM avatars WHERE name = ?').bind(who).first();
    return json({ data: r?.data || null, orig: r?.orig || null, crop: sj(r?.crop, null) });
  }
  if (p === '/api/me' && m === 'PATCH') {
    const body = await req.json().catch(() => ({}));
    if (body.avatar !== undefined) {
      // アイコンは端末で 128px の JPEG にしてから送られてくる（表示名ごとに保存）
      if (body.avatar === null) await env.DB.prepare('DELETE FROM avatars WHERE name = ?').bind(who).run();
      else {
        const a = String(body.avatar);
        if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(a) || a.length > 120000) return fail('アイコン画像を読み取れませんでした');
        // 元の写真（あとで大きさを直せるように）と、切り抜きの位置も残す
        const o = typeof body.orig === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(body.orig) && body.orig.length < 1200000 ? body.orig : null;
        const crop = body.crop && typeof body.crop === 'object' ? JSON.stringify({ z: Number(body.crop.z) || 1, cx: Number(body.crop.cx) || 0, cy: Number(body.crop.cy) || 0 }) : null;
        await env.DB.prepare('INSERT INTO avatars (name, data, updated_at, orig, crop) VALUES (?, ?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, orig = COALESCE(excluded.orig, avatars.orig), crop = excluded.crop').bind(who, a, Date.now(), o, crop).run();
      }
      await act(env, actor, 'profile', null, body.avatar === null ? 'アイコンを削除しました' : 'アイコンを変えました');
      return json({ ok: true });
    }
    const name = cleanName(String(body.name || '').normalize('NFKC'), 40);
    if (!name) return fail('名前を入力してください');
    if (name !== who && who !== '名無し' && (auth.memberId || role === 'admin')) {
      if (await nameTaken(env, name)) return fail('その名前は使用中です');
      await renameAll(env, who, name, false);
      await act(env, { ...actor, name }, 'profile', null, `表示名を「${who}」から変えました`);
    }
    return json({ name });
  }

  // ---- パスワード ----
  // 自分のパスワードを決める・変える（もう決めている人は、今のパスワードが必要）
  if (p === '/api/me/password' && m === 'POST') {
    if (!auth.memberId) return fail('メンバーとしてログインしているときに使えます');
    const b = await req.json().catch(() => ({}));
    const pw = normPass(b.password);
    if (pw.length < 4) return fail('パスワードは 4 文字以上にしてください');
    if (await checkInvite(env, pw)) return fail('招待のパスワードとは別のものにしてください');
    const user = await env.DB.prepare('SELECT * FROM users WHERE name = ?').bind(who).first();
    if (user && !(await passCheck(normPass(b.current), { hash: user.pass_hash, salt: user.salt }))) return fail('今のパスワードが違います', 403);
    const h = await passHash(pw);
    await env.DB.prepare('INSERT INTO users (name, pass_hash, salt, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET pass_hash = excluded.pass_hash, salt = excluded.salt, updated_at = excluded.updated_at').bind(who, h.hash, h.salt, Date.now(), Date.now()).run();
    return json({ ok: true });
  }
  // 管理者：招待パスワード・管理者パスワードを変える
  if (p === '/api/admin/passwords' && m === 'POST') {
    if (role !== 'admin') return fail('管理者だけが変えられます', 403);
    const b = await req.json().catch(() => ({}));
    const pw = normPass(b.password);
    if (pw.length < 4) return fail('パスワードは 4 文字以上にしてください');
    if (b.kind === 'invite') {
      if (await checkAdmin(env, pw)) return fail('管理者パスワードとは別のものにしてください');
      await setSetting(env, 'invite_pass', JSON.stringify(await passHash(pw)));
      return json({ ok: true });
    }
    if (b.kind === 'admin') {
      if (await checkInvite(env, pw)) return fail('招待パスワードとは別のものにしてください');
      await setSetting(env, 'admin_pass', JSON.stringify(await passHash(pw)));
      return json({ ok: true, token: await adminToken(env) });   // 新しい管理者の鍵（ほかの管理者の端末はログアウト）
    }
    return fail('種類が違います');
  }
  // 管理者：パスワードを忘れた人をリセット（招待パスワードで入り直せるようになる）
  const ures = p.match(/^\/api\/admin\/users\/(.+)$/);
  if (ures && m === 'DELETE') {
    if (role !== 'admin') return fail('管理者だけができます', 403);
    await env.DB.prepare('DELETE FROM users WHERE name = ?').bind(decodeURIComponent(ures[1])).run();
    return json({ ok: true });
  }

  // みんなのアイコン（表示名 → 画像）
  if (p === '/api/people' && m === 'GET') {
    const { results } = await env.DB.prepare('SELECT name, data, updated_at FROM avatars').all();
    return json({ avatars: Object.fromEntries(results.map((r) => [r.name, r.data])) });
  }

  // 新しい動きがあるか（数秒おきに聞かれる）。since より新しい履歴を返す
  if (p === '/api/feed' && m === 'GET') {
    const latest = (await env.DB.prepare('SELECT MAX(id) AS id FROM activity').first())?.id || 0;
    // here=1：開いている印を残して、いまオンラインの人を返す
    let online;
    if (url.searchParams.get('here')) {
      const now = Date.now();
      const place = String(url.searchParams.get('place') || '').replace(/[^\w:.-]/g, '').slice(0, 80) || null;
      await env.DB.prepare('INSERT INTO presence (name, last_at, role, place) VALUES (?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET last_at = excluded.last_at, role = excluded.role, place = excluded.place').bind(who, now, role, place).run();
    }
    // オンラインの人は毎回返す（読むだけなので軽い）
    online = (await env.DB.prepare('SELECT name, last_at, place FROM presence WHERE last_at > ? ORDER BY last_at DESC').bind(Date.now() - ONLINE_MS).all()).results;
    const since = url.searchParams.get('since');
    if (since === null || since === '') return json({ latest, entries: [], online });
    const { results } = await env.DB.prepare('SELECT * FROM activity WHERE id > ? ORDER BY id DESC LIMIT 50').bind(Number(since) || 0).all();
    return json({ latest, entries: await visibleActs(env, results, await access(), role), online });
  }
  // みんなの最終アクセス（オンラインかどうか）
  if (p === '/api/presence' && m === 'GET') {
    const now = Date.now();
    const { results } = await env.DB.prepare('SELECT name, last_at FROM presence WHERE last_at > ? ORDER BY last_at DESC').bind(now - 60 * 86400e3).all();
    return json({ now, online_ms: ONLINE_MS, people: results });
  }
  // 履歴の一覧（新しい順に 60 件ずつ）
  // 管理者は履歴を1件ずつ消せる
  const actDel = p.match(/^\/api\/activity\/(\d+)$/);
  if (actDel && m === 'DELETE') {
    if (role !== 'admin') return fail('管理者だけができます', 403);
    await env.DB.prepare('DELETE FROM activity WHERE id = ?').bind(Number(actDel[1])).run();
    return json({ ok: true });
  }
  if (p === '/api/activity' && m === 'GET') {
    const before = Number(url.searchParams.get('before')) || 9e15;
    const q = (url.searchParams.get('q') || '').normalize('NFKC').trim().slice(0, 80);
    const limit = Math.min(400, Math.max(20, Number(url.searchParams.get('limit')) || 60));
    if (!q) {
      return json({ entries: await actPage(env, await access(), role, 'SELECT * FROM activity WHERE id < ? ORDER BY id DESC LIMIT ?', [], before, limit) });
    }
    // 履歴の検索：だれが・何を・どうした（削除・追加など）で探す。言葉はスペースで区切ると全部ふくむものだけ
    const ACT_WORDS = { 削除: ['delete', 'purge', 'unicon'], 消: ['delete', 'purge'], ゴミ箱: ['delete', 'restore', 'purge'], 完全: ['purge'], 戻: ['restore'], 復元: ['restore'], 追加: ['add', 'album'], 作: ['add'], 移動: ['move'], 名前: ['rename'], 変更: ['rename', 'lock', 'icon', 'profile'], 公開範囲: ['lock'], 鍵: ['lock'], ピン: ['pin', 'unpin'], コメント: ['comment'], リアクション: ['react'], アルバム: ['album', 'unalbum'], 編集: ['edit'], アイコン: ['icon', 'unicon'], 並べ替え: ['order'], 更新: ['pdf'] };
    const terms = q.split(/\s+/).filter(Boolean).slice(0, 5);
    const conds = [], binds = [];
    for (const t of terms) {
      const acts = Object.entries(ACT_WORDS).filter(([k]) => t.includes(k) || k.includes(t)).flatMap(([, v]) => v);
      const types = Object.entries({ フォルダ: 'folder', 画像: 'image', 写真: 'image', 動画: 'video', ファイル: 'file', 音源: 'file', アルバム: 'album' }).filter(([k]) => t.includes(k)).map(([, v]) => v);
      const like = '%' + t.replace(/[%_]/g, '') + '%';
      conds.push(`(who_name LIKE ? OR item_name LIKE ? OR detail LIKE ?${acts.length ? ` OR action IN (${acts.map(() => '?').join(',')})` : ''}${types.length ? ` OR item_type IN (${types.map(() => '?').join(',')})` : ''})`);
      binds.push(like, like, like, ...acts, ...types);
    }
    return json({ entries: await actPage(env, await access(), role, `SELECT * FROM activity WHERE id < ? AND ${conds.join(' AND ')} ORDER BY id DESC LIMIT ?`, binds, before, limit) });
  }

  // 管理者：メンバーの一覧と、外す
  if (p === '/api/admin/members' && m === 'GET') {
    if (role !== 'admin') return fail('管理者だけが見られます', 403);
    // 1つの名前（アカウント）を1人として数える。端末の数は devices に入れる
    const { results } = await env.DB.prepare('SELECT m.name, COUNT(DISTINCT CASE WHEN m.last_seen > ? THEN m.dev END) AS devices, MIN(m.created_at) AS created_at, MAX(m.last_seen) AS last_seen, (SELECT 1 FROM users u WHERE u.name = m.name) AS has_pw, (SELECT 1 FROM limited l WHERE l.name = m.name) AS limited FROM members m GROUP BY m.name ORDER BY MAX(m.last_seen) DESC').bind(Date.now() - 60 * 86400e3).all();
    return json({ members: results });
  }
  // 見られる範囲：全体か、共有されたものだけか
  const limName = p.match(/^\/api\/admin\/limited\/(.+)$/);
  if (limName && m === 'PUT') {
    if (role !== 'admin') return fail('管理者だけができます', 403);
    const n = decodeURIComponent(limName[1]), on = !!(await req.json().catch(() => ({}))).limited;
    if (on) await env.DB.prepare('INSERT OR IGNORE INTO limited (name, at) VALUES (?, ?)').bind(n, Date.now()).run();
    else await env.DB.prepare('DELETE FROM limited WHERE name = ?').bind(n).run();
    return json({ ok: true });
  }
  // 打ち間違いでできた名前を、正しい名前にまとめる（追加したもの・コメント・履歴なども全部つけかえる）
  if (p === '/api/admin/rename' && m === 'POST') {
    if (role !== 'admin') return fail('管理者だけができます', 403);
    const b = await req.json().catch(() => ({})), from = String(b.from || ''), to = cleanName(String(b.to || '').normalize('NFKC'), 40);
    if (!from || !to) return fail('名前を入力してください');
    if (from === to) return json({ ok: true, name: to });
    if (await nameTaken(env, to)) return fail('その名前は使用中です');
    await renameAll(env, from, to, false);
    await writeLog(env, who || 'admin', 'admin', 'rename', `${from} → ${to}`);
    return json({ ok: true, name: to });
  }
  if (p === '/api/admin/merge-name' && m === 'POST') {
    if (role !== 'admin') return fail('管理者だけができます', 403);
    const b = await req.json().catch(() => ({}));
    const from = String(b.from || ''), to = String(b.to || '');
    if (!from || !to || from === to) return fail('名前を選んでください');
    await renameAll(env, from, to, true);
    await writeLog(env, who || 'admin', 'admin', 'merge-name', `${from} → ${to}`);
    return json({ ok: true });
  }
  const memName = p.match(/^\/api\/admin\/member-name\/(.+)$/);
  if (memName && m === 'DELETE') {
    if (role !== 'admin') return fail('管理者だけができます', 403);
    const r = await env.DB.prepare('DELETE FROM members WHERE name = ?').bind(decodeURIComponent(memName[1])).run();
    return json({ ok: true, devices: r.meta?.changes || 0 });
  }
  const memDel = p.match(/^\/api\/admin\/members\/([\w-]+)$/);
  if (memDel && m === 'DELETE') {
    if (role !== 'admin') return fail('管理者だけができます', 403);
    await env.DB.prepare('DELETE FROM members WHERE id = ?').bind(memDel[1]).run();
    return json({ ok: true });
  }

  // ---- 見る権限のリクエスト（劇団員以外の人 → 管理者が承認） ----
  { const am = p.match(/^\/api\/access\/([\w-]+)$/);
    if (am && m === 'GET') {
      // リンクの項目が見られるか。見られないときはリクエストできるか
      const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(am[1]).first();
      if (!it) return fail('見つかりません', 404);
      const ac = await access();
      const can = ac.canOpen(it);
      const pending = !can && !!(await env.DB.prepare("SELECT 1 FROM access_requests WHERE name = ? AND item_id = ? AND status = 'pending'").bind(who, it.id).first());
      return json({ can, pending, name: !it.vis && !it.owner ? it.name : null, type: it.type });
    }
    if (am && m === 'POST') {
      const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(am[1]).first();
      if (!it || it.owner) return fail('見つかりません', 404);
      return json({ status: await requestAccess(env, who, it, url.origin, bg) });
    } }
  if (p === '/api/access-requests' && m === 'GET') {
    if (limited || role === 'reviewer') return fail('劇団員だけが見られます', 403);
    const { results } = await env.DB.prepare("SELECT r.id, r.name, r.item_id, r.at, i.name AS item_name, i.type AS item_type FROM access_requests r LEFT JOIN items i ON i.id = r.item_id WHERE r.status = 'pending' ORDER BY r.at DESC").all();
    return json({ requests: results });
  }
  { const rm = p.match(/^\/api\/access-requests\/([\w-]+)$/);
    if (rm && m === 'POST') {
      if (limited || role === 'reviewer') return fail('劇団員だけができます', 403);
      const r = await env.DB.prepare("SELECT * FROM access_requests WHERE id = ? AND status = 'pending'").bind(rm[1]).first();
      if (!r) return fail('もう処理されています', 404);
      const ok = !!(await req.json().catch(() => ({}))).ok;
      await env.DB.prepare('UPDATE access_requests SET status = ?, done_at = ?, done_by = ? WHERE id = ?').bind(ok ? 'ok' : 'no', Date.now(), who, r.id).run();
      const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(r.item_id).first();
      if (ok && it) {
        const names = sj(it.shared || '[]', []) || [];
        if (!names.includes(r.name)) { names.push(r.name); await env.DB.prepare('UPDATE items SET shared = ? WHERE id = ?').bind(JSON.stringify(names), it.id).run(); }
        await act(env, actor, 'share', { ...it, owner: null }, JSON.stringify([r.name]));
        bg.push(notifyName(env, r.name, `閲覧を承認：「${String(it.name).slice(0, 40)}」`, '/#/go/' + it.id, url.origin).catch(() => {}));
      }
      return json({ ok: true });
    } }
  // ---- 案内のセリフ（管理者が案内を動かしながら書き換える。空にすると元のセリフに戻る） ----
  if (p === '/api/guide-text' && m === 'GET') return json({ texts: sj(await getSetting(env, 'guide_text'), {}) || {} });
  if (p === '/api/guide-text' && m === 'PUT') {
    if (role !== 'admin') return fail('管理者だけができます', 403);
    const b = await req.json().catch(() => ({}));
    const key = String(b.key || '').slice(0, 40), text = String(b.text || '').trim().slice(0, 400);
    if (!/^[a-z]+:\d+$/.test(key)) return fail('できません');
    const t = sj(await getSetting(env, 'guide_text'), {}) || {};
    if (text) t[key] = text; else delete t[key];
    await setSetting(env, 'guide_text', JSON.stringify(t));
    return json({ texts: t });
  }
  if (p === '/api/config' && m === 'GET') {
    const { list, def } = await getAccounts(env);
    // チャンネル名がまだ分からないアカウントは、ここで一度だけ取りにいく
    if (list.some((a) => !a.channel_title && a.refresh_token)) {
      for (const a of list) if (!a.channel_title && a.refresh_token) { try { Object.assign(a, await fetchChannel(await googleAccessToken(env, a))); } catch {} }
      if (list.every((a) => a.id !== 'legacy')) await saveAccounts(env, list, def);
    }
    const defAcc = list.find((a) => a.id === def);
    const [directUpload, hasPassword, drive, audio, cs] = await Promise.all([
      directUploadReady(env, role),
      auth.memberId ? env.DB.prepare('SELECT 1 AS x FROM users WHERE name = ?').bind(who).first().then((r) => !!r) : Promise.resolve(null),
      getDrive(env), audioAccount(env), getSetting(env, 'cosense').then((x) => sj(x, null)),
    ]);
    const out = {
      role,
      limited,
      news: await getSetting(env, 'news:' + who),   // 見終わった「追加された機能」の番号
      name: auth.name || (role === 'admin' && who !== '名無し' && who !== headerName(req) ? who : null),
      directUpload,
      directUploadEnabled: env.YT_DIRECT_UPLOAD === 'true' || (env.YT_DIRECT_UPLOAD === 'admin' && (role === 'admin' || role === 'reviewer')),
      imageHost: imageHost(env),
      uid: actor.id,
      hasPassword,
      driveConnected: !!drive?.refresh_token,
      audioConnected: !!audio?.refresh_token,
      cosenseReady: !!(cs?.project && cs?.sid),
      cosenseProject: cs?.project || null,
      youtubeConnected: list.length > 0,
      // 表示はチャンネル名。「変更」で打ち込んだチャンネル名・メールアドレスは端末側でハッシュを照合する
      defaultAccount: accLabel(defAcc),
      accountHashes: await Promise.all(list.flatMap((a) => [a.email, a.channel_title].filter(Boolean).map((v) => sha256Hex(normEmail(v))))),
    };
    if (role === 'admin') out.driveEmail = (await getDrive(env))?.email || null;
    if (role === 'admin') out.accounts = list.map((a) => ({ id: a.id, email: a.email, channel: a.channel_title || null, default: a.id === def }));
    return json(out);
  }

  if (p === '/api/admin/youtube/default' && m === 'POST') {
    if (role !== 'admin') return fail('管理者だけが変更できます', 403);
    const { id } = await req.json();
    const { list } = await getAccounts(env);
    if (!list.some((a) => a.id === id)) return fail('そのアカウントは見つかりません', 404);
    await saveAccounts(env, list, id);
    return json({ ok: true });
  }
  const accDel = p.match(/^\/api\/admin\/youtube\/accounts\/([\w.-]+)$/);
  if (accDel && m === 'DELETE') {
    if (role !== 'admin') return fail('管理者だけが変更できます', 403);
    const { list, def } = await getAccounts(env);
    const rest = list.filter((a) => a.id !== accDel[1]);
    await saveAccounts(env, rest, rest.some((a) => a.id === def) ? def : rest[0]?.id);
    if (accDel[1] === 'legacy') await setSetting(env, 'yt_refresh_token', '');
    return json({ ok: true });
  }

  if (p === '/api/admin/thumbs' && m === 'POST') {
    if (role !== 'admin') return fail('管理者だけが実行できます', 403);
    const done = await backfillThumbs(env, 20);
    const left = (await env.DB.prepare("SELECT COUNT(*) AS n FROM items WHERE type = 'image' AND host = 'gyazo' AND thumb_url = image_url").first())?.n || 0;
    return json({ done, left });
  }

  if (p === '/api/admin/drive' && m === 'DELETE') {
    if (role !== 'admin') return fail('管理者だけが変更できます', 403);
    await setSetting(env, 'drive_account', '');
    return json({ ok: true });
  }

  if (p === '/api/items' && m === 'GET') {
    const rawParent = url.searchParams.get('parent');
    const parent = normParent(rawParent);
    const ac = await access();
    if (parent && !ac.folder(parent)) return fail('フォルダが見つかりません', 404);   // フォルダの一覧は、鍵の判定のために読み込み済み
    const blk = parent ? ac.blockOf(parent) : null;
    const pf = parent ? ac.folder(parent) : null;
    const pOwner = pf?.owner || null;
    if (pf && !ac.mine(pf)) return json({ error: '🔒 見られません', locked: true }, 403);
    // 自分あてに共有されたもの（いちばん上のものだけ）。共有されたものだけ見られる人はハイパードライブに、ほかの人はマイドライブに出す
    const sharedTops = async () => {
      const { results } = await env.DB.prepare(`SELECT i.*, ${SOCIAL_COLS} FROM items i WHERE i.shared LIKE ? AND IFNULL(i.owner, '') != ? ORDER BY i.created_at DESC`).bind('%' + JSON.stringify(who) + '%', who).all();
      return results.filter((i) => ac.sharedTo(i) && (ac.lim || i.owner || i.vis || ac.blockOf(i.parent_id)) && !(i.parent_id && ac.folder(i.parent_id) && ac.canOpen(ac.folder(i.parent_id))));
    };
    if (!parent && (ac.lim || rawParent === 'shared')) return json({ items: (await sharedTops()).map(ac.present), path: [], space: ac.lim ? null : 'me' });
    // いちばん上：ハイパードライブは持ち主なしのもの、マイドライブは自分のものだけ。フォルダの中は持ち主が同じなのでそのまま
    const spaceSql = parent ? 'AND ? IS NOT NULL' : rawParent === 'me' ? 'AND i.owner = ?' : 'AND i.owner IS NULL AND ? IS NOT NULL';
    if (blk) return json({ error: `🔒 ${visLabel(blk, ac.groups)}のフォルダです`, locked: true }, 403);
    // フォルダには「中にほかの人が最後に追加した日時」をつける（新着の目印用）
    const { results } = await env.DB.prepare(`SELECT i.*, CASE WHEN i.type = 'folder' THEN (SELECT MAX(c.created_at) FROM items c WHERE c.parent_id = i.id AND IFNULL(c.added_by, '') != ?) END AS latest_child, ${SOCIAL_COLS} FROM items i WHERE i.parent_id IS ? ${spaceSql} ORDER BY i.created_at DESC`).bind(who, parent, who).all();
    // 共有で入った人には、共有されたところより上は見せない
    const crumbs = (id) => { const o = []; for (let c = id, i = 0; c && i < 50; i++) { const f = ac.folder(c); if (!f) break; o.unshift({ id: f.id, name: f.name }); c = f.parent_id; } return o; };
    let path = parent ? crumbs(parent) : [], cut = false;
    if (parent && (ac.lim || (pOwner ? pOwner !== who : role !== 'admin'))) {
      let k = -1; path.forEach((x, j) => { const f = ac.folder(x.id); if (f && !ac.canOpen(f)) k = j; });
      if (k >= 0) { path = path.slice(k + 1); cut = true; }
    }
    // 大元のプロジェクト：この中の「全員」は、プロジェクトのメンバー全員のこと
    let project = null;
    if (parent) {
      let top = null; for (let c = parent, i = 0; c && i < 60; i++) { const f = ac.folder(c); if (!f) break; top = f; c = f.parent_id; }
      if (top?.proj) {
        const members = top.vis === 'people' ? [...new Set([top.added_by, ...sj(top.vis_names, [])].filter(Boolean))] : top.vis === 'group' ? (ac.groups.get(top.vis_group)?.members || []) : top.vis === 'me' ? [top.added_by].filter(Boolean) : null;
        project = { id: top.id, name: top.name, members };
      }
    }
    const space = ac.lim ? null : parent ? (cut || pOwner ? 'me' : null) : rawParent === 'me' ? 'me' : null;
    const extra = !parent && rawParent === 'me' ? await sharedTops() : [];
    return json({ items: [...results, ...extra].map(ac.present), path, space, project });
  }

  if (p === '/api/search' && m === 'GET') {
    const q = cleanName(url.searchParams.get('q'), 60);
    if (!q) return json({ items: [] });
    const like = '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
    const { results } = await env.DB.prepare(`SELECT i.*, ${SOCIAL_COLS} FROM items i WHERE i.name LIKE ? ESCAPE '\\' AND (i.owner IS NULL OR i.owner = ? OR i.shared IS NOT NULL OR i.owner IN (SELECT owner FROM items WHERE shared IS NOT NULL)) ORDER BY i.created_at DESC LIMIT 100`).bind(like, who).all();
    const sac = await access();
    return json({ items: results.filter(sac.mine).map(sac.present) });
  }

  if (p === '/api/pinned' && m === 'GET') {
    const { results } = await env.DB.prepare(`SELECT i.*, ${SOCIAL_COLS} FROM items i WHERE i.pinned_at IS NOT NULL AND (i.owner IS NULL OR i.owner = ?) ORDER BY i.pinned_at DESC`).bind(who).all();
    return json({ items: results.map((await access()).present) });
  }

  if (p === '/api/folders' && m === 'GET') {
    const { results } = await env.DB.prepare("SELECT id, name, parent_id, vis, vis_group, vis_names, added_by, owner, shared, color FROM items WHERE type = 'folder' ORDER BY name").all();
    const ac = await access();
    return json({ folders: results.filter((f) => (ac.lim ? ac.mine(f) : !f.owner || f.owner === who)).map((f) => ({ id: f.id, name: f.name, parent_id: f.parent_id, locked: !ac.canOpen(f), me: !!f.owner })) });
  }

  // フォルダの並び順（ドラッグで並べ替えた順をそのまま保存）
  if (p === '/api/folders/order' && m === 'POST') {
    const body = await req.json().catch(() => ({}));
    const ids = (Array.isArray(body.ids) ? body.ids : []).slice(0, 500).map(String);
    const parent = normParent(body.parent_id);
    if (!ids.length) return fail('並び順がありません');
    await env.DB.batch(ids.map((id, i) => env.DB.prepare("UPDATE items SET pos = ? WHERE id = ? AND type = 'folder' AND parent_id IS ?").bind(i, id, parent)));
    const pf = parent ? await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(parent).first() : null;
    return json({ ok: true });   // 並べ替えは履歴に残さない
  }
  // フォルダのアイコン画像（公演のフライヤーなど）
  { const mm = p.match(/^\/api\/items\/([\w-]+)\/icon$/);
    if (mm && (m === 'PUT' || m === 'DELETE')) {
      const row = await env.DB.prepare("SELECT id FROM items WHERE id = ? AND type = 'folder'").bind(mm[1]).first();
      if (!row) return fail('フォルダが見つかりません', 404);
      const fitem = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(mm[1]).first();
      if (m === 'DELETE') { await env.PDFS.delete('ficon:' + mm[1]); await env.DB.prepare('UPDATE items SET icon = NULL WHERE id = ?').bind(mm[1]).run(); await act(env, actor, 'unicon', fitem); return json({ icon: null }); }
      const buf = await req.arrayBuffer();
      if (!buf.byteLength || buf.byteLength > 2 * 1024 * 1024) return fail('画像が大きすぎます');
      const key = randomSecret().slice(0, 24);
      await env.PDFS.put('ficon:' + mm[1], buf);
      await env.DB.prepare('UPDATE items SET icon = ? WHERE id = ?').bind(key, mm[1]).run();
      await act(env, actor, 'icon', fitem);
      return json({ icon: key });
    } }
  if (p === '/api/folders' && m === 'POST') {
    const body = await req.json();
    const name = cleanName(body.name, 80);
    const parent = normParent(body.parent_id);
    if (!name) return fail('フォルダ名を入力してください');
    if (!(await folderExists(env, parent))) return fail('親フォルダが見つかりません', 404);
    const ac = await access();
    if (ac.blockOf(parent)) return fail('鍵のかかったフォルダには追加できません', 403);
    const item = { id: newId(), parent_id: parent, type: 'folder', name, added_by: who, created_at: Date.now() };
    item.pos = await nextPos(env, parent);
    await env.DB.prepare('INSERT INTO items (id, parent_id, type, name, added_by, created_at, pos) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(item.id, item.parent_id, item.type, item.name, item.added_by, item.created_at, item.pos).run();
    const vf = visFrom((k) => body[k], ac.groups); await applyVis(env, item.id, vf); Object.assign(item, vf || {}); await applyOwner(env, item, (k) => body[k], who);
    // いちばん上（ハイパードライブ）のフォルダは「プロジェクト」
    if (!parent && !item.owner) { await env.DB.prepare('UPDATE items SET proj = 1 WHERE id = ?').bind(item.id).run(); item.proj = 1; }
    await act(env, actor, 'add', item);
    return json({ item });
  }

  if (p === '/api/videos' && m === 'POST') {
    const body = await req.json();
    const ytId = parseYouTubeId(body.url);
    if (!ytId) return fail('YouTube のリンクとして読み取れませんでした');
    const ac = await access();
    const dest = await resolveDest(env, body.parent_id, body.album_id, ac);
    if (dest.error) return fail(dest.error, 404);
    const parent = dest.parent;
    const dup = await env.DB.prepare("SELECT id FROM items WHERE type = 'video' AND youtube_id = ? AND parent_id IS ?").bind(ytId, parent).first();
    if (dup) return fail('この動画はもうこのフォルダにあります', 409);
    const name = cleanName(body.title) || (await youtubeTitle(ytId)) || 'YouTube 動画';
    const { list: accs } = await getAccounts(env);
    const ytAccount = accs.some((a) => a.id === body.account_id) ? body.account_id : null;
    const item = {
      id: newId(), parent_id: parent, type: 'video', name, youtube_id: ytId, yt_account: ytAccount,
      thumb_url: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`, added_by: who, created_at: Date.now(),
    };
    await env.DB.prepare('INSERT INTO items (id, parent_id, type, name, youtube_id, yt_account, thumb_url, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(item.id, item.parent_id, item.type, item.name, item.youtube_id, item.yt_account, item.thumb_url, item.added_by, item.created_at).run();
    { const vf = visFrom((k) => body[k], ac.groups); await applyVis(env, item.id, vf); Object.assign(item, vf || {}); await applyOwner(env, item, (k) => body[k], who); }
    await addToAlbum(env, dest.album, item, who);
    await setMeta(env, item.id, body);
    if (body.orig_drive_id) await attachOrig(env, item.id, body.orig_drive_id, who);
    await act(env, actor, 'add', item, dest.album ? `アルバム「${dest.album.name}」` : null);
    return json({ item });
  }

  if (p === '/api/images' && m === 'POST') {
    const host = imageHost(env);
    if (!host) return fail('画像の保存先が設定されていません', 500);
    const form = await req.formData();
    const file = form.get('file');
    if (!file || typeof file === 'string') return fail('画像が選ばれていません');
    if (!/^image\//.test(file.type) && !/\.(jpe?g|jfif|png|gif|webp|heic|heif|avif|bmp|tiff?)$/i.test(file.name || '')) { await writeLog(env, who, 'server', 'image-rejected', JSON.stringify({ type: file.type, size: file.size, name: file.name })); return fail('画像ファイルを選んでください'); }
    if (file.size > 40 * 1024 * 1024) return fail('画像は 40MB までです');
    const ac = await access();
    const dest = await resolveDest(env, form.get('parent_id'), form.get('album_id'), ac);
    if (dest.error) return fail(dest.error, 404);
    const parent = dest.parent;
    const name = cleanName(form.get('name')) || cleanName(file.name) || '画像';

    let saved;
    const ownerName = String(form.get('parent_id') ?? '') === 'me' ? who : (parent && !dest.album ? (await env.DB.prepare('SELECT owner FROM items WHERE id = ?').bind(parent).first())?.owner : null) || null;
    const gzT = host === 'gyazo' ? await gzTok(env, ownerName) : null;
    if (host === 'gyazo' && ownerName && !gzT) return fail('Gyazo の連携が必要です', 409);
    if (host === 'gyazo') {
      // Gyazo に上げて、返ってきた URL をこのアプリが覚えておく（無料プランは一覧に直近10枚しか出ないため）
      const up = new FormData();
      up.append('access_token', gzT);
      up.append('imagedata', file, file.name || 'image');
      up.append('app', 'X-FILE');
      up.append('desc', name);
      // 一時的な不調（通信の失敗・5xx）は、1回だけ送り直す
      let r = null, d = null;
      for (let a = 0; a < 2; a++) {
        try { const u2 = new FormData(); for (const [k, v] of up.entries()) u2.append(k, v); r = await fetch('https://upload.gyazo.com/api/upload', { method: 'POST', body: u2 }); d = await r.json().catch(() => null); if (r.status < 500) break; }
        catch (e) { r = null; d = { message: String(e && e.message || e) }; }
        if (a === 0) await new Promise((x) => setTimeout(x, 800));
      }
      if (!r) { await writeLog(env, who, 'server', 'gyazo-upload net', JSON.stringify({ type: file.type, size: file.size, name: file.name, body: JSON.stringify(d).slice(0, 300) })); return fail('Gyazo につながりませんでした。もう一度送ります', 502); }
      if (!r.ok) await writeLog(env, who, 'server', 'gyazo-upload ' + r.status, JSON.stringify({ type: file.type, size: file.size, name: file.name, body: JSON.stringify(d).slice(0, 500) }));
      if (r.status === 429) return fail('Gyazo のアップロード回数の上限に達しました。しばらくたってから送ります', 503);
      if (!r.ok || !d?.url) return fail('Gyazo へのアップロードに失敗しました（' + r.status + '）' + (d?.message ? '：' + d.message : ''), 502);
      saved = { image_url: d.url, thumb_url: (await bestGyazoThumb(d.thumb_url)) || d.url, page_url: d.permalink_url || null, host_id: d.image_id || null, delete_url: null, width: null, height: null };
    } else {
      const up = new FormData();
      up.append('image', file, file.name || 'image');
      const r = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.IMGBB_API_KEY)}`, { method: 'POST', body: up });
      const data = await r.json().catch(() => null);
      if (!r.ok || !data || !data.success) return fail('ImgBB へのアップロードに失敗しました' + (data?.error?.message ? '：' + data.error.message : ''), 502);
      const d = data.data;
      saved = { image_url: d.url, thumb_url: d.medium?.url || d.thumb?.url || d.url, page_url: d.url_viewer || null, host_id: d.id || null, delete_url: d.delete_url || null, width: Number(d.width) || null, height: Number(d.height) || null };
    }
    const num = (k) => { const v = Number(form.get(k)); return Number.isFinite(v) && v > 0 ? Math.round(v) : null; };
    const item = { id: newId(), parent_id: parent, type: 'image', name, host, ...saved, added_by: who, created_at: Date.now() };
    item.width = item.width || num('width'); item.height = item.height || num('height');
    await env.DB.prepare('INSERT INTO items (id, parent_id, type, name, image_url, thumb_url, delete_url, page_url, host, host_id, width, height, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(item.id, item.parent_id, item.type, item.name, item.image_url, item.thumb_url, item.delete_url, item.page_url, item.host, item.host_id, item.width, item.height, item.added_by, item.created_at).run();
    await env.DB.prepare('UPDATE items SET size = ?, orig_name = ? WHERE id = ?').bind(num('size') || file.size || null, cleanName(form.get('orig_name') || file.name || '', 200) || null, item.id).run();
    { const vf = visFrom((k) => form.get(k), ac.groups); await applyVis(env, item.id, vf); Object.assign(item, vf || {}); await applyOwner(env, item, (k) => form.get(k), who); }
    await addToAlbum(env, dest.album, item, who);
    await act(env, actor, 'add', item, dest.album ? `アルバム「${dest.album.name}」` : null);
    return json({ item });
  }

  // 審査通過後：ブラウザから YouTube へ直接アップロードするための「アップロード窓口」を発行
  if (p === '/api/youtube/upload-session' && m === 'POST') {
    if (!(await directUploadReady(env, role))) return fail('直接アップロードはまだ有効になっていません', 403);
    const body = await req.json();
    const privacy = ['private', 'unlisted', 'public'].includes(body.privacy) ? body.privacy : 'unlisted';
    const title = cleanName(body.title, 100) || '無題の動画';
    const { list, def } = await getAccounts(env);
    let account;
    if (body.account) {
      const want = normEmail(body.account);
      account = list.find((a) => normEmail(a.channel_title || '') === want) || list.find((a) => normEmail(a.email) === want);
      if (!account) return fail('そのチャンネルは連携されていません。管理者に追加してもらってください', 404);
    } else account = list.find((a) => a.id === def);
    const access = await googleAccessToken(env, account);
    const r = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${access}`,
        'content-type': 'application/json; charset=UTF-8',
        'x-upload-content-length': String(body.size || ''),
        'x-upload-content-type': body.type || 'video/*',
        origin: url.origin, // ブラウザから直接送れるようにするため
      },
      body: JSON.stringify({
        snippet: { title, description: cleanName(body.description, 4900), categoryId: '22' },
        status: { privacyStatus: privacy, selfDeclaredMadeForKids: false },
      }),
    });
    if (!r.ok) return fail('YouTube のアップロード準備に失敗しました（' + r.status + '）: ' + (await r.text()).slice(0, 300), 502);
    return json({ uploadUrl: r.headers.get('location'), accountId: account.id, account: accLabel(account) });
  }

  // ファイル（PDF など）：ブラウザから Google ドライブへ直接送るための窓口
  if (p === '/api/files/upload-session' && m === 'POST') {
    const drive = await getDrive(env);
    if (!drive?.refresh_token) return fail('Google ドライブがまだ連携されていません', 403);
    const body = await req.json();
    const name = cleanName(body.name, 200) || 'ファイル';
    const r = await driveFetch(env, 'upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size', {
      method: 'POST',
      headers: {
        'content-type': 'application/json; charset=UTF-8',
        'x-upload-content-length': String(body.size || ''),
        'x-upload-content-type': body.type || 'application/octet-stream',
        origin: url.origin,
      },
      body: JSON.stringify({ name, ...(drive.folder_id ? { parents: [drive.folder_id] } : {}), description: 'X-FILE' }),
    });
    if (!r.ok) {
      const t = (await r.text()).slice(0, 400);
      await writeLog(env, who, 'server', 'drive-session ' + r.status, t);
      return fail('Google ドライブへのアップロード準備に失敗しました（' + r.status + '）' + (/has not been used|disabled/i.test(t) ? '：Google Drive API が有効になっていません' : ''), 502);
    }
    return json({ uploadUrl: r.headers.get('location') });
  }
  // 追加する前に、元の名前が同じ素材がすでにあるか調べる
  if (p === '/api/dupcheck' && m === 'POST') {
    const body = await req.json().catch(() => ({}));
    const key = (n) => String(n || '').normalize('NFKC').replace(/\.[A-Za-z0-9]{1,5}$/, '').trim().toLowerCase();
    const names = (Array.isArray(body.names) ? body.names : []).slice(0, 500).map(String);
    const { results } = await env.DB.prepare("SELECT COALESCE(orig_name, name) AS n FROM items WHERE type != 'folder'").all();
    const have = new Set(results.map((r) => key(r.n)));
    return json({ dups: names.filter((n) => key(n) && have.has(key(n))) });
  }
  // ドライブに上がったファイルを登録（だれでもリンクで見られるようにしてから）
  if (p === '/api/files' && m === 'POST') {
    const body = await req.json();
    const did = String(body.drive_id || '');
    if (!/^[\w-]{10,}$/.test(did)) return fail('ファイルが見つかりません');
    const ac = await access();
    const dest = await resolveDest(env, body.parent_id, body.album_id, ac);
    if (dest.error) return fail(dest.error, 404);
    const parent = dest.parent;
    const dup = await env.DB.prepare("SELECT id FROM items WHERE type = 'file' AND host_id = ?").bind(did).first();
    if (dup) return json({ item: dup, dup: true });
    const g = await driveFetch(env, `drive/v3/files/${encodeURIComponent(did)}?fields=id,name,mimeType,size,webViewLink`);
    if (!g.ok) return fail('Google ドライブのファイルを確認できませんでした（' + g.status + '）', 502);
    const f = await g.json();
    const pr = await driveFetch(env, `drive/v3/files/${encodeURIComponent(did)}/permissions?fields=id`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'anyone' }),
    });
    if (!pr.ok) await writeLog(env, who, 'server', 'drive-permission ' + pr.status, (await pr.text()).slice(0, 300));
    const name = cleanName(body.name, 200) || cleanName(f.name, 200) || 'ファイル';
    const item = {
      id: newId(), parent_id: parent, type: 'file', name, host: 'gdrive', host_id: f.id,
      page_url: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`, image_url: driveDownload(f.id),
      mime: f.mimeType || null, size: Number(f.size) || null, added_by: who, created_at: Date.now(),
    };
    await env.DB.prepare('INSERT INTO items (id, parent_id, type, name, host, host_id, page_url, image_url, mime, size, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(item.id, item.parent_id, item.type, item.name, item.host, item.host_id, item.page_url, item.image_url, item.mime, item.size, item.added_by, item.created_at).run();
    await env.DB.prepare('UPDATE items SET orig_name = ? WHERE id = ?').bind(cleanName(body.orig_name || f.name || '', 200) || null, item.id).run();
    { const vf = visFrom((k) => body[k], ac.groups); await applyVis(env, item.id, vf); Object.assign(item, vf || {}); await applyOwner(env, item, (k) => body[k], who); }
    await addToAlbum(env, dest.album, item, who);
    await act(env, actor, 'add', item, dest.album ? `アルバム「${dest.album.name}」` : null);
    return json({ item });
  }


  // Google ドキュメント・スプレッドシート・スライドを新しく作る（リンクを知っている人はだれでも編集できる）
  if (p === '/api/gdocs' && m === 'POST') {
    const drive = await getDrive(env);
    if (!drive?.refresh_token) return fail('Google ドライブがまだ連携されていません', 403);
    const body = await req.json().catch(() => ({}));
    const K = { doc: ['document', 'document', 'docx', '無題のドキュメント'], sheet: ['spreadsheet', 'spreadsheets', 'xlsx', '無題のスプレッドシート'], slide: ['presentation', 'presentation', 'pptx', '無題のプレゼンテーション'] }[body.kind];
    if (!K) return fail('種類が違います');
    const ac = await access();
    const dest = await resolveDest(env, body.parent_id, body.album_id, ac);
    if (dest.error) return fail(dest.error, 404);
    const name = cleanName(body.name, 200) || K[3];
    const r = await driveFetch(env, 'drive/v3/files?fields=id,name,mimeType', {
      method: 'POST', headers: { 'content-type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.' + K[0], ...(drive.folder_id ? { parents: [drive.folder_id] } : {}), description: 'X-FILE' }),
    });
    if (!r.ok) { const t = (await r.text()).slice(0, 400); await writeLog(env, who, 'server', 'gdocs-create ' + r.status, t); return fail('Google ドライブに作れませんでした（' + r.status + '）', 502); }
    const f = await r.json();
    const pr = await driveFetch(env, `drive/v3/files/${encodeURIComponent(f.id)}/permissions?fields=id`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'writer', type: 'anyone' }),
    });
    if (!pr.ok) await writeLog(env, who, 'server', 'gdocs-permission ' + pr.status, (await pr.text()).slice(0, 300));
    const base = `https://docs.google.com/${K[1]}/d/${f.id}`;
    const item = {
      id: newId(), parent_id: dest.parent, type: 'file', name, host: 'gdrive', host_id: f.id,
      page_url: base + '/edit', image_url: base + '/export?format=' + K[2], mime: f.mimeType, size: null, added_by: who, created_at: Date.now(),
    };
    await env.DB.prepare('INSERT INTO items (id, parent_id, type, name, host, host_id, page_url, image_url, mime, size, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(item.id, item.parent_id, item.type, item.name, item.host, item.host_id, item.page_url, item.image_url, item.mime, item.size, item.added_by, item.created_at).run();
    { const vf = visFrom((k) => body[k], ac.groups); await applyVis(env, item.id, vf); Object.assign(item, vf || {}); await applyOwner(env, item, (k) => body[k], who); }
    await addToAlbum(env, dest.album, item, who);
    await act(env, actor, 'add', item, dest.album ? `アルバム「${dest.album.name}」` : null);
    return json({ item });
  }

  // 自分の見た目（背景と色）。名前ごとに保存して、ほかの端末でも同じにする
  // ---- タスク：劇団員は全員分、劇団員以外は自分に関係する分だけ見える ----
  if (p === '/api/tasks') {
    if (role !== 'admin' && role !== 'member') return fail('使えません', 403);
    await ensureTasks(env);
    const now = Date.now();
    if (m === 'GET') {
      // だれが誰に何を頼んでいるか、全員分を返す
      const { results } = await env.DB.prepare('SELECT * FROM tasks WHERE done_at IS NULL OR done_at > ? ORDER BY done_at IS NOT NULL, IFNULL(due, 9e15), created_at DESC LIMIT 400').bind(now - 90 * 86400e3).all();
      const ev = await env.DB.prepare('SELECT * FROM cal_events WHERE e_at > ? ORDER BY s_at LIMIT 1500').bind(now - 400 * 86400e3).all();
      const hp = await hiddenProj(), rel = (t) => t.from_name === who || t.to_names.includes(who), ok = (t) => rel(t) || (!limited && !hp.no.has(t.project_id));
      return json({
        tasks: (results || []).map((t) => ({ ...t, to_names: sj(t.to_names, []), done_names: doneMap(t) })).filter(ok),
        events: limited ? [] : (ev.results || []).map((t) => ({ ...t, start: t.s_at, end: t.e_at, to_names: sj(t.to_names, []) })).filter(ok),
        projects: limited ? [] : hp.all.filter((x) => !x.parent_id && !hp.no.has(x.id)).map((x) => ({ id: x.id, name: x.name })).sort((a, b) => a.name.localeCompare(b.name, 'ja')),
        me: who, seen: sj(await getSetting(env, 'tseen:' + who), {}) || {},
      });
    }
    if (m === 'POST') {
      if (limited) return fail('依頼は劇団員だけができます', 403);
      const b = await req.json().catch(() => ({}));
      const f = await planFields(env, b); if (f.error) return fail(f.error);
      if (!f.to.length) return fail('宛先を選んでください');
      const due = jstMs(b.due, b.time);
      const t = { id: newId(), title: f.title, from_name: who, to_names: JSON.stringify(f.to), project_id: f.pid, project_name: f.pname, due: due ? due.ms : null, due_t: due ? due.t : 0, created_at: now, done_at: null, done_by: null, remind_at: now };
      await env.DB.prepare('INSERT INTO tasks (id, title, from_name, to_names, project_id, project_name, due, due_t, created_at, remind_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(t.id, t.title, t.from_name, t.to_names, t.project_id, t.project_name, t.due, t.due_t, now, now).run();
      bg.push(pushTask(env, t, false, url.origin).catch(() => {}));
      return json({ ok: true, id: t.id });
    }
    if (m === 'PUT') {
      const b = await req.json().catch(() => ({}));
      if (Array.isArray(b.seen)) {   // 画面の下の帯を「見た」記録（アカウントごと。次の通知の時刻まで帯を出さない）
        const cur = sj(await getSetting(env, 'tseen:' + who), {}) || {}; for (const k of Object.keys(cur)) if (k[0] !== '_' && now - cur[k] > 40 * 86400e3) delete cur[k];
        for (const id of b.seen.slice(0, 200)) if (/^[\w-]{1,40}$/.test(String(id))) cur[id] = now;
        await setSetting(env, 'tseen:' + who, JSON.stringify(cur)); return json({ ok: true, seen: cur });
      }
      const t = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(String(b.id || '')).first(); if (!t) return fail('見つかりません', 404);
      if (t.from_name !== who && !sj(t.to_names, []).includes(who)) return fail('操作できません', 403);
      if (b.title !== undefined) {   // 内容の編集（頼んだ人だけ）
        if (t.from_name !== who) return fail('頼んだ人だけ編集できます', 403);
        const f = await planFields(env, b); if (f.error) return fail(f.error);
        if (!f.to.length) return fail('宛先を選んでください');
        const due = jstMs(b.due, b.time), was = sj(t.to_names, []), add = f.to.filter((n) => !was.includes(n));
        await env.DB.prepare('UPDATE tasks SET title = ?, to_names = ?, project_id = ?, project_name = ?, due = ?, due_t = ? WHERE id = ?').bind(f.title, JSON.stringify(f.to), f.pid, f.pname, due ? due.ms : null, due ? due.t : 0, t.id).run();
        await settleTask(env, t.id, who, now);   // 担当を足した・減らしたとき、終わりかどうかを決め直す
        if (add.length) bg.push(pushTask(env, { ...t, title: f.title, to_names: JSON.stringify(add), due: due ? due.ms : null, due_t: due ? due.t : 0 }, false, url.origin).catch(() => {}));
        return json({ ok: true, id: t.id });
      }
      if (b.arch !== undefined) {   // 終わったものだけ、すぐアーカイブへ
        if (!t.done_at) return fail('完了したタスクだけアーカイブできます');
        await env.DB.prepare('UPDATE tasks SET arch = ? WHERE id = ?').bind(b.arch ? 1 : null, t.id).run(); return json({ ok: true });
      }
      // 完了：押せるのは頼まれた人だけ。自分の分だけ変わり、全員そろったら終わる
      if (!sj(t.to_names, []).includes(who)) return fail('担当の人だけ完了にできます', 403);
      await env.DB.prepare('UPDATE tasks SET done_names = json_patch(COALESCE(done_names, ?), json_object(?, ?)) WHERE id = ?').bind(JSON.stringify(doneMap(t)), who, b.done ? now : null, t.id).run();
      return json({ ok: true, ...(await settleTask(env, t.id, who, now)) });
    }
    if (m === 'DELETE') {
      const t = await env.DB.prepare('SELECT from_name FROM tasks WHERE id = ?').bind(String(url.searchParams.get('id') || '')).first();
      if (!t) return json({ ok: true });
      if (t.from_name !== who) return fail('頼んだ人だけ消せます', 403);
      await env.DB.prepare('DELETE FROM tasks WHERE id = ?').bind(String(url.searchParams.get('id'))).run();
      return json({ ok: true });
    }
  }

  // ---- 機能リクエスト：だれでも送れる。劇団員は全員分、劇団員以外は自分の分だけ見える。返事は管理者 ----
  if (p === '/api/wishes') {
    if (role !== 'admin' && role !== 'member') return fail('使えません', 403);
    if (!globalThis.__wish) { await env.DB.prepare('CREATE TABLE IF NOT EXISTS wishes (id TEXT PRIMARY KEY, who_name TEXT, body TEXT, at INTEGER, status INTEGER DEFAULT 0, reply TEXT, replied_at INTEGER)').run(); globalThis.__wish = 1; }
    const now = Date.now(), clean = (s, n) => String(s || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
    const quiet = async (n) => inQuiet(prefOf(await allPrefs(env), n).quiet);
    if (m === 'GET') {
      const { results } = limited ? await env.DB.prepare('SELECT * FROM wishes WHERE who_name = ? ORDER BY at DESC LIMIT 200').bind(who).all() : await env.DB.prepare('SELECT * FROM wishes ORDER BY at DESC LIMIT 500').all();
      return json({ wishes: results || [], me: who });
    }
    const b = m === 'DELETE' ? {} : await req.json().catch(() => ({}));
    if (m === 'POST') {
      const body = clean(b.body, 1000); if (!body) return fail('内容を入力してください');
      const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM wishes WHERE who_name = ? AND at > ?').bind(who, now - 3600e3).first();
      if ((n?.n || 0) >= 20) return fail('続けて送りすぎています。時間をおいてください', 429);
      const id = newId(); await env.DB.prepare('INSERT INTO wishes (id, who_name, body, at, status) VALUES (?, ?, ?, ?, 0)').bind(id, who, body, now).run();
      bg.push((async () => { for (const a of sj(await getSetting(env, 'admin_names'), []) || []) if (a !== who && !(await quiet(a))) await notifyName(env, a, `機能リクエスト　${who}：${body.slice(0, 80)}`, '/#/wish', url.origin); })().catch(() => {}));
      return json({ ok: true, id });
    }
    const id = String((m === 'DELETE' ? url.searchParams.get('id') : b.id) || ''), x = await env.DB.prepare('SELECT * FROM wishes WHERE id = ?').bind(id).first(); if (!x) return fail('見つかりません', 404);
    if (m === 'DELETE') {
      if (role !== 'admin' && x.who_name !== who) return fail('送った人だけ消せます', 403);
      await env.DB.prepare('DELETE FROM wishes WHERE id = ?').bind(id).run(); return json({ ok: true });
    }
    if (m === 'PUT') {
      if (role !== 'admin') return fail('管理者だけができます', 403);
      const st = Math.min(3, Math.max(0, parseInt(b.status, 10) || 0)), rp = clean(b.reply, 1000);
      await env.DB.prepare('UPDATE wishes SET status = ?, reply = ?, replied_at = ? WHERE id = ?').bind(st, rp || null, now, id).run();
      if (x.who_name !== who && (st !== x.status || rp !== (x.reply || ''))) bg.push((async () => { if (!(await quiet(x.who_name))) await notifyName(env, x.who_name, `機能リクエスト「${x.body.slice(0, 30)}」${['受付', '検討中', '対応済み', '見送り'][st]}${rp ? `：${rp.slice(0, 80)}` : ''}`, '/#/wish', url.origin); })().catch(() => {}));
      return json({ ok: true });
    }
  }

  // ---- カレンダーの予定（劇団員）：本番・印刷・場当たりなど。読むのは /api/tasks でまとめて ----
  if (p === '/api/cal') {
    if (limited || (role !== 'admin' && role !== 'member')) return fail('使えません', 403);
    await ensureTasks(env);
    const now = Date.now();
    if (m === 'DELETE') {
      const id = String(url.searchParams.get('id') || ''), x = await env.DB.prepare('SELECT from_name FROM cal_events WHERE id = ?').bind(id).first(); if (!x) return json({ ok: true });
      if (x.from_name !== who && role !== 'admin') return fail('作った人だけ消せます', 403);
      await env.DB.prepare('DELETE FROM cal_events WHERE id = ?').bind(id).run(); return json({ ok: true });
    }
    if (m === 'POST' || m === 'PUT') {
      const b = await req.json().catch(() => ({})), f = await planFields(env, b); if (f.error) return fail(f.error);
      const s = jstMs(b.start, b.stime); if (!s) return fail('開始の日付を選んでください');
      const e = jstMs(b.end || b.start, b.etime) || s; if (!b.end && !b.etime) { e.ms = s.ms; e.t = 0; }
      if (e.t || s.t ? (e.t ? e.ms < s.ms : jst0(e.ms) < jst0(s.ms)) : e.ms < s.ms) return fail('終了が開始より前になっています');
      const color = Math.min(5, Math.max(0, parseInt(b.color, 10) || 0));
      if (m === 'PUT') {
        if (!await env.DB.prepare('SELECT 1 AS x FROM cal_events WHERE id = ?').bind(String(b.id || '')).first()) return fail('見つかりません', 404);
        await env.DB.prepare('UPDATE cal_events SET title = ?, s_at = ?, st = ?, e_at = ?, et = ?, color = ?, to_names = ?, project_id = ?, project_name = ?, updated_at = ? WHERE id = ?').bind(f.title, s.ms, s.t, e.ms, e.t, color, JSON.stringify(f.to), f.pid, f.pname, now, String(b.id || '')).run();
        return json({ ok: true, id: b.id });
      }
      const id = newId();
      await env.DB.prepare('INSERT INTO cal_events (id, title, s_at, st, e_at, et, color, from_name, to_names, project_id, project_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, f.title, s.ms, s.t, e.ms, e.t, color, who, JSON.stringify(f.to), f.pid, f.pname, now, now).run();
      return json({ ok: true, id });
    }
  }

  // ---- 日記（劇団員）。アイコンの上の短い吹き出し。24時間で消え、載せるプロジェクトを選ぶ ----
  if (p === '/api/diary' || p === '/api/diary/mine') {
    if (limited || (role !== 'admin' && role !== 'member')) return fail('使えません', 403);
    if (!globalThis.__diary) {
      await env.DB.prepare('CREATE TABLE IF NOT EXISTS diary (id TEXT PRIMARY KEY, who_id TEXT, who_name TEXT, body TEXT, at INTEGER, expires INTEGER, projects TEXT)').run();
      await env.DB.prepare('CREATE INDEX IF NOT EXISTS diary_exp ON diary (expires)').run();
      globalThis.__diary = 1;
    }
    const now = Date.now();
    if (m === 'GET' && p === '/api/diary') {
      const pid = String(url.searchParams.get('project') || '').replace(/[^a-z0-9]/gi, '');
      if (!pid || (await hiddenProj()).no.has(pid)) return json({ entries: [] });
      const { results } = await env.DB.prepare('SELECT id, who_id, who_name, body, at, expires FROM diary WHERE expires > ? AND projects LIKE ? ORDER BY at DESC LIMIT 50').bind(now, `%"${pid}"%`).all();
      return json({ entries: results || [] });
    }
    if (m === 'GET') {
      const { results } = await env.DB.prepare('SELECT id, body, at, expires, projects FROM diary WHERE who_name = ? ORDER BY at DESC LIMIT 30').bind(who).all();
      const hp = await hiddenProj(), pr = { results: hp.all.filter((x) => !x.parent_id && !hp.no.has(x.id)).map((x) => ({ id: x.id, name: x.name })).sort((a, b) => a.name.localeCompare(b.name, 'ja')) };
      return json({ entries: (results || []).map((r) => ({ ...r, projects: sj(r.projects, []) })), projects: pr.results || [] });
    }
    if (m === 'POST') {
      const b = await req.json().catch(() => ({}));
      const body = String(b.body || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, 500);
      const projects = [...new Set((Array.isArray(b.projects) ? b.projects : []).map((x) => String(x).replace(/[^a-z0-9]/gi, '')).filter(Boolean))].slice(0, 30);
      if (!body) return fail('内容を入力してください');
      if (!projects.length) return fail('載せるプロジェクトを選んでください');
      await env.DB.prepare('UPDATE diary SET expires = ? WHERE who_name = ? AND expires > ?').bind(now, who, now).run();   // いまの1件は新しいものに置き換わる
      const id = newId();
      await env.DB.prepare('INSERT INTO diary (id, who_id, who_name, body, at, expires, projects) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, actor.id, who, body, now, now + 24 * 3600e3, JSON.stringify(projects)).run();
      return json({ ok: true, id });
    }
    if (m === 'DELETE') {
      const id = String(url.searchParams.get('id') || '');
      await env.DB.prepare('UPDATE diary SET expires = ? WHERE id = ? AND who_name = ?').bind(now, id, who).run();
      return json({ ok: true });
    }
  }

  if (p === '/api/me/news' && m === 'POST') {
    const b = await req.json().catch(() => ({})); await setSetting(env, 'news:' + who, String(b.id || '').replace(/[^\w-]/g, '').slice(0, 20)); return json({ ok: true });
  }
  // 新着マークの「見た」記録：端末でなくアカウントごと（各端末の記録を合わせて持つ）
  if (p === '/api/me/seen' && (m === 'GET' || m === 'PUT')) {
    const cut = Date.now() - 15 * 86400e3, cap = 4000;
    const cur = sj(await getSetting(env, 'seen:' + who), {}) || {};
    const pickMap = (o) => { const r = {}; if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { const n = Number(v); if (n > cut && k.length < 80) r[k] = n; } return r; };
    const merge = (a, b) => { const r = { ...pickMap(a) }; for (const [k, v] of Object.entries(pickMap(b))) if (!(r[k] >= v)) r[k] = v; const ks = Object.keys(r); if (ks.length > cap) ks.sort((x, y) => r[y] - r[x]).slice(cap).forEach((k) => delete r[k]); return r; };
    if (m === 'PUT') {
      const b = await req.json().catch(() => ({}));
      const next = { items: merge(cur.items, b.items), folders: merge(cur.folders, b.folders), shown: merge(cur.shown, b.shown), base: Number(cur.base) || Number(b.base) || Date.now() };
      await setSetting(env, 'seen:' + who, JSON.stringify(next));
      return json({ ok: true, ...next });
    }
    return json({ items: pickMap(cur.items), folders: pickMap(cur.folders), shown: pickMap(cur.shown), base: Number(cur.base) || 0 });
  }
  if (p === '/api/me/theme' && (m === 'GET' || m === 'PUT')) {
    if (m === 'GET') {
      // 背景の画像が入っていて大きいので、端末に同じものがあれば送らない
      const raw = await getSetting(env, 'theme:' + who);
      const v = raw ? [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(raw)))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('') : '0';
      if (url.searchParams.get('v') === v) return json({ same: true, v });
      return json({ theme: sj(raw, null), v });
    }
    const body = await req.json().catch(() => ({}));
    const t = body.theme;
    if (!t) { await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind('theme:' + who).run(); return json({ ok: true }); }
    const hex = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v) : null);
    // 背景の画像は PC とスマホで別々（色は共通）
    const bgOf = (o) => {
      if (!o || typeof o !== 'object') return null;
      const img = typeof o.image === 'string' && /^data:image\/(jpeg|webp|png);base64,/.test(o.image) && o.image.length < 700000 ? o.image : null;
      if (!img) return null;
      const pos = o.pos && typeof o.pos === 'object' ? { z: Number(o.pos.z) || 1, cx: Number(o.pos.cx) || 0, cy: Number(o.pos.cy) || 0 } : null;
      return { image: img, dim: Math.max(0, Math.min(90, Number(o.dim) || 0)), pos, iw: pos ? Number(o.iw) || null : null, ih: pos ? Number(o.ih) || null : null };
    };
    const clean = { bg: hex(t.bg), accent: hex(t.accent), pc: bgOf(t.pc), sp: bgOf(t.sp), density: Number.isFinite(Number(t.density)) && t.density !== null && t.density !== '' ? Math.max(0.5, Math.min(2.5, Number(t.density))) : (['s', 'm', 'l'].includes(t.density) ? t.density : null), haptic: typeof t.haptic === 'boolean' ? t.haptic : null, cc: typeof t.cc === 'boolean' ? t.cc : null };
    if (!t.pc && !t.sp && t.image) { const o = bgOf(t); clean.pc = o; clean.sp = o; }
    await setSetting(env, 'theme:' + who, JSON.stringify(clean));
    return json({ ok: true, theme: clean });
  }


  // ---- 音源（audio.com に限定公開で保存） ----
  if (p === '/api/admin/audio' && (m === 'GET' || m === 'DELETE')) {
    if (role !== 'admin') return fail('管理者だけができます', 403);
    if (m === 'DELETE') { await env.DB.prepare("DELETE FROM settings WHERE key = 'audio_account'").run(); return json({ ok: true }); }
    const a = await audioAccount(env);
    return json({ connected: !!a?.refresh_token, username: a?.username || null });
  }
  if (p === '/api/audios/upload-session' && m === 'POST') {
    const body = await req.json().catch(() => ({}));
    const name = cleanName(body.name, 200) || 'audio';
    const r = await acFetch(env, '/v1/audio/create', { method: 'POST', body: JSON.stringify({
      name, mime: String(body.mime || 'audio/mpeg'), size: Number(body.size) || 0, category: 'other', is_listed: false, is_downloadable: true,
      title: name.replace(/\.[A-Za-z0-9]{1,5}$/, ''),
    }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { await writeLog(env, who, 'server', 'audio-create ' + r.status, JSON.stringify(d).slice(0, 400)); return fail('音源の保存先に登録できませんでした（' + (d.errors ? Object.values(d.errors).join(' ') : r.status) + '）', 502); }
    const sig = await hmac(env.TOKEN_SECRET, 'acput:' + d.url);
    return json({ url: d.url, success: d.success, fail: d.fail, audio_id: d.audio?.id, sig });
  }
  // 端末から直接送れなかったとき（CORS など）は、ここを通して送る
  if (p === '/api/audios/put' && m === 'PUT') {
    const u = url.searchParams.get('u') || '';
    if (!safeEqual(url.searchParams.get('sig') || '', await hmac(env.TOKEN_SECRET, 'acput:' + u))) return fail('送り先が違います', 403);
    const r = await fetch(u, { method: 'PUT', body: req.body, headers: { 'content-type': req.headers.get('content-type') || 'application/octet-stream', 'content-length': req.headers.get('content-length') || '' } });
    if (!r.ok) { await writeLog(env, who, 'server', 'audio-put ' + r.status, (await r.text()).slice(0, 300)); return fail('送れませんでした（' + r.status + '）', 502); }
    return json({ ok: true });
  }
  if (p === '/api/audios' && m === 'POST') {
    const body = await req.json().catch(() => ({}));
    const aid = String(body.audio_id || '');
    if (!/^[\w-]{3,}$/.test(aid)) return fail('音源が見つかりません');
    const ac = await access();
    const dest = await resolveDest(env, body.parent_id, body.album_id, ac);
    if (dest.error) return fail(dest.error, 404);
    if (body.success) {
      const sr = await fetch(String(body.success), { method: 'POST', headers: { authorization: `Bearer ${await audioToken(env)}` } }).catch(() => null);
      if (!sr || !sr.ok) await writeLog(env, who, 'server', 'audio-success ' + (sr?.status || 'x'), sr ? (await sr.text()).slice(0, 300) : '');
    }
    const dup = await env.DB.prepare("SELECT id FROM items WHERE host = 'audiocom' AND host_id = ?").bind(aid).first();
    if (dup) return json({ item: dup, dup: true });
    const v = await acFetch(env, '/v1/audio/view?id=' + encodeURIComponent(aid)).then((r) => r.json()).catch(() => ({}));
    const acc = await audioAccount(env);
    const user = v.username || acc?.username || '';
    if (user && !acc?.username) await setSetting(env, 'audio_account', JSON.stringify({ ...acc, username: user }));
    const name = cleanName(body.name, 200) || cleanName(v.title, 200) || '音源';
    const item = {
      id: newId(), parent_id: dest.parent, type: 'file', name, host: 'audiocom', host_id: aid,
      page_url: user && v.slug ? `https://audio.com/${user}/audio/${v.slug}` : 'https://audio.com/',
      image_url: v.play?.url || null, thumb_url: v.image || null, mime: String(body.mime || 'audio/mpeg').slice(0, 60), size: Number(body.size) || null, added_by: who, created_at: Date.now(),
    };
    if (!body.duration && v.play?.duration) body.duration = v.play.duration / 1000;
    await env.DB.prepare('INSERT INTO items (id, parent_id, type, name, host, host_id, page_url, image_url, thumb_url, mime, size, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(item.id, item.parent_id, item.type, item.name, item.host, item.host_id, item.page_url, item.image_url, item.thumb_url, item.mime, item.size, item.added_by, item.created_at).run();
    await env.DB.prepare('UPDATE items SET orig_name = ? WHERE id = ?').bind(cleanName(body.orig_name || body.name || '', 200) || null, item.id).run();
    { const vf = visFrom((k) => body[k], ac.groups); await applyVis(env, item.id, vf); Object.assign(item, vf || {}); await applyOwner(env, item, (k) => body[k], who); }
    await addToAlbum(env, dest.album, item, who);
    if (body.orig_drive_id) await attachOrig(env, item.id, body.orig_drive_id, who);
    await setMeta(env, item.id, body);
    await act(env, actor, 'add', item, dest.album ? `アルバム「${dest.album.name}」` : null);
    return json({ item });
  }
  // 再生用の URL（変換が終わるまでは空なので、そのときは聞き直す）
  const asrc = p.match(/^\/api\/audio-src\/([\w-]+)$/);
  if (asrc && m === 'GET') {
    const it = await env.DB.prepare("SELECT * FROM items WHERE id = ? AND host = 'audiocom'").bind(asrc[1]).first();
    if (!it) return fail('見つかりません', 404);
    if (!(await access()).canOpen(it)) return fail('🔒 鍵がかかっています', 403);
    let src = it.image_url;
    if (!src || url.searchParams.get('fresh')) {
      const v = await acFetch(env, '/v1/audio/view?id=' + encodeURIComponent(it.host_id)).then((r) => r.json()).catch(() => ({}));
      src = v.play?.url || null;
      const page = v.username && v.slug ? `https://audio.com/${v.username}/audio/${v.slug}` : it.page_url;
      if (src || page !== it.page_url || (v.image && v.image !== it.thumb_url)) await env.DB.prepare('UPDATE items SET image_url = ?, page_url = ?, thumb_url = COALESCE(?, thumb_url) WHERE id = ?').bind(src, page, v.image || null, it.id).run();
    }
    return json({ src, page_url: it.page_url });
  }

  // リンク（iCloud の Pages・Numbers・Keynote の共有リンクや、ふつうのウェブページ）
  if (p === '/api/links' && m === 'POST') {
    const body = await req.json().catch(() => ({}));
    let u;
    try { u = new URL(String(body.url || '').trim()); } catch { return fail('リンクとして読み取れませんでした'); }
    if (!/^https?:$/.test(u.protocol)) return fail('http から始まるリンクを入れてください');
    const ac = await access();
    const dest = await resolveDest(env, body.parent_id, body.album_id, ac);
    if (dest.error) return fail(dest.error, 404);
    let name = cleanName(body.name, 200), thumb = null, embed = false;
    const ic = u.hostname.endsWith('icloud.com') && u.pathname.match(/^\/(pages|numbers|keynote)\//);
    if (!name && ic && u.hash.length > 1) { try { name = cleanName(decodeURIComponent(u.hash.slice(1)).replace(/_/g, ' '), 200); } catch {} }
    {
      // ページを読みに行って、アプリの中に埋め込めるか（X-Frame-Options / frame-ancestors）と、題名・画像を調べる（5秒まで）
      try {
        const r = await fetch(u.toString(), { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Safari/605.1.15' }, signal: AbortSignal.timeout(5000), redirect: 'follow' });
        const xfo = r.headers.get('x-frame-options'), csp = r.headers.get('content-security-policy') || '';
        const fa = (csp.match(/frame-ancestors([^;]*)/i) || [])[1];
        embed = r.ok && !xfo && (fa === undefined || /\*/.test(fa));
        if (APP_LAUNCH.test(u.hostname)) embed = false;   // 開くと別アプリが勝手に起動するページは埋め込まない
        await writeLog(env, who, 'server', 'link-check', JSON.stringify({ host: u.hostname, status: r.status, xfo, fa: fa ?? null, embed }));

        const html = (await r.text()).slice(0, 200000);
        const meta = (k) => (html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']+)`, 'i')) || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${k}["']`, 'i')) || [])[1];
        const dec = (x) => String(x || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
        if (!name) name = cleanName(dec(meta('og:title') || (ic ? '' : (html.match(/<title[^>]*>([^<]+)/i) || [])[1])), 200);
        const img = meta('og:image') || meta('og:image:url') || meta('og:image:secure_url') || meta('twitter:image') || meta('twitter:image:src') || meta('thumbnail')
          || (html.match(/<link[^>]+rel=["']image_src["'][^>]*href=["']([^"']+)/i) || [])[1]
          || (html.match(/"image"\s*:\s*(?:\[\s*)?"(https?:[^"]+)"/) || [])[1]
          || (html.match(/"image"\s*:\s*\{[^}]*"url"\s*:\s*"(https?:[^"]+)"/) || [])[1];
        if (img) { try { thumb = new URL(dec(img).replace(/\\\//g, '/'), u).toString(); } catch {} }
        // iCloud の書類：1ページ目の縦長サムネイル（最新の内容で作られる）
        if (ic && thumb) { try { const t = new URL(thumb); const tok = t.searchParams.get('short_token'); if (tok) thumb = `${t.origin}${t.pathname}?short_token=${encodeURIComponent(tok)}&maxWidth=600`; } catch {} }
      } catch {}
    }
    if (!thumb && !ic) thumb = await linkThumbFallback(u.toString());   // ページから画像が取れなかったら、別の方法で取ってくる
    if (!name) name = ic ? { pages: 'Pages の書類', numbers: 'Numbers の書類', keynote: 'Keynote の書類' }[ic[1]] : u.hostname;
    const item = {
      id: newId(), parent_id: dest.parent, type: 'file', name, host: 'link', host_id: ic ? ic[1] : u.hostname,
      page_url: u.toString(), image_url: u.toString(), thumb_url: thumb, mime: (ic ? 'icloud/' + ic[1] : 'text/html') + (embed ? ';embed' : ''), added_by: who, created_at: Date.now(),
    };
    await env.DB.prepare('INSERT INTO items (id, parent_id, type, name, host, host_id, page_url, image_url, thumb_url, mime, added_by, created_at, src_title) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(item.id, item.parent_id, item.type, item.name, item.host, item.host_id, item.page_url, item.image_url, item.thumb_url, item.mime, item.added_by, item.created_at, ic ? name : null).run();
    { const vf = visFrom((k) => body[k], ac.groups); await applyVis(env, item.id, vf); Object.assign(item, vf || {}); await applyOwner(env, item, (k) => body[k], who); }
    await addToAlbum(env, dest.album, item, who);
    await act(env, actor, 'add', item, dest.album ? `アルバム「${dest.album.name}」` : null);
    return json({ item });
  }

  // Pages などの最新 PDF
  const pdfm = p.match(/^\/api\/pdf\/([\w-]+)$/);
  if (pdfm && m === 'GET') {
    const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(pdfm[1]).first();
    if (it && !(await access()).canOpen(it)) return fail('🔒 鍵がかかっています', 403);
    // lite：スマホ用に大きすぎる画像だけ縮めたもの（元の PDF はそのまま残してある）。今の版のものがあるときだけ使う
    let data = null, lite = false;
    if (it && url.searchParams.get('lite')) { const l = await env.PDFS.getWithMetadata('pdfl:' + it.id, 'arrayBuffer').catch(() => null); if (l?.value && l.metadata?.at === it.pdf_at) { data = l.value; lite = true; } }
    if (it && !data) data = await env.PDFS.get('pdf:' + it.id, 'arrayBuffer');
    if (!data) return fail('PDF はまだありません', 404);
    const fname = String(it.name).replace(/[\\/:*?"<>|]/g, '_') + '.pdf';
    return new Response(data, { headers: { 'content-type': 'application/pdf', 'content-disposition': `${url.searchParams.get('dl') ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(fname)}`, 'cache-control': 'private, max-age=60', ...(lite ? { 'x-lite': '1' } : {}) } });
  }
  { const lm = p.match(/^\/api\/pdf\/([\w-]+)\/lite$/);   // 管理者の端末が縮めたものを、ほかの人にも使えるように置く
    if (lm && m === 'PUT') {
      if (role !== 'admin') return fail('できません', 403);
      const it = await env.DB.prepare('SELECT id, pdf_at FROM items WHERE id = ?').bind(lm[1]).first(), buf = await req.arrayBuffer();
      if (!it || Number(url.searchParams.get('at')) !== it.pdf_at) return fail('版が違います', 409);
      if (buf.byteLength < 100 || buf.byteLength > 24 * 1024 * 1024 || new TextDecoder().decode(new Uint8Array(buf, 0, 5)) !== '%PDF-') return fail('PDF ではありません');
      await env.PDFS.put('pdfl:' + it.id, buf, { metadata: { at: it.pdf_at } }); return json({ ok: true });
    } }

  // 画像を自分のところを通して見せるための、短い時間だけ使える鍵つき URL
  { const iu = p.match(/^\/api\/img-url\/([\w-]+)$/);
    if (iu && m === 'GET') {
      const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(iu[1]).first();
      if (!it || !imgSource(it)) return fail('見つかりません', 404);
      if (!(await access()).canOpen(it)) return fail('🔒 鍵がかかっています', 403);
      const exp = Date.now() + 6 * 3600e3, sig = (await hmac(env.TOKEN_SECRET, 'img:' + it.id + ':' + exp)).slice(0, 32);
      return json({ src: `/api/imgp/${it.id}?e=${exp}&s=${sig}` });
    } }
  // ダウンロード（画像はここを通して、ファイル名つきで返す）
  // 再生用の URL（6時間使える）
  { const su = p.match(/^\/api\/stream-url\/([\w-]+)$/);
    if (su && m === 'GET') {
      const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(su[1]).first();
      if (!it || it.host !== 'gdrive') return fail('見つかりません', 404);
      if (!(await access()).canOpen(it)) return fail('🔒 鍵がかかっています', 403);
      const exp = Date.now() + 6 * 3600e3;
      const sig = (await hmac(env.TOKEN_SECRET, 'stream:' + it.id + ':' + exp)).slice(0, 32);
      return json({ src: `/api/stream/${it.id}?e=${exp}&s=${sig}`, thumb: `/api/stream/${it.id}?e=${exp}&s=${sig}&t=1` });
    } }
  const ytt = p.match(/^\/api\/ythumb\/([\w-]{6,20})$/);
  if (ytt && m === 'GET') {
    // 縦型の動画を見分けるための、サムネイル（同じ場所から出して、画面で読めるようにする）
    const r = await fetch(`https://i.ytimg.com/vi/${ytt[1]}/hqdefault.jpg`);
    if (!r.ok) return fail('サムネイルがありません', 404);
    return new Response(r.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' } });
  }
  const dl = p.match(/^\/api\/download\/([\w-]+)$/);
  if (dl && m === 'GET') {
    const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(dl[1]).first();
    if (!it || !(it.type === 'image' || it.host === 'audiocom' || it.orig_id)) return fail('ダウンロードできません', 404);
    if (!(await access()).canOpen(it)) return fail('🔒 鍵がかかっています', 403);
    if (it.host === 'audiocom') {
      // 音源：再生用（圧縮版）のファイルをそのまま渡す
      let src = it.image_url;
      if (!src) { const v = await acFetch(env, '/v1/audio/view?id=' + encodeURIComponent(it.host_id)).then((r) => r.json()).catch(() => ({})); src = v.play?.url || null; }
      if (!src) return fail('まだ変換中です。少したってから試してください', 409);
      const r = await fetch(src);
      if (!r.ok) return fail('音源を取得できませんでした（' + r.status + '）', 502);
      let type = (r.headers.get('content-type') || '').split(';')[0];
      if (!/^audio\//.test(type)) type = 'audio/mpeg';
      const ext = { 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/ogg': '.ogg', 'audio/wav': '.wav' }[type.split(';')[0]] || '.mp3';
      const fname = (it.name || 'audio').replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[\\/:*?"<>|]/g, '_') + ext;
      return new Response(r.body, { headers: { 'content-type': type, 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fname)}`, 'cache-control': 'private, max-age=300' } });
    }
    if (it.orig_id) {
      // 動画・音源の元のファイル：Google ドライブから、そのまま渡す
      const r = await driveFetch(env, `drive/v3/files/${encodeURIComponent(it.orig_id)}?alt=media&supportsAllDrives=true`).catch(() => null);
      if (!r || !r.ok) return fail('元のファイルを取得できませんでした（' + (r?.status || '接続') + '）', 502);
      let type = (r.headers.get('content-type') || '').split(';')[0] || 'application/octet-stream';
      const ext0 = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a' }[type] || '';
      const fname = (it.name || 'file').replace(/[\\/:*?"<>|]/g, '_') + (extOf(it.name) ? '' : ext0);
      const h = { 'content-type': type, 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fname)}`, 'cache-control': 'private, max-age=300' };
      if (r.headers.get('content-length')) h['content-length'] = r.headers.get('content-length');
      return new Response(r.body, { headers: h });
    }
    const r = await fetch(new URL(it.image_url, url.origin));
    if (!r.ok) return fail('画像を取得できませんでした（' + r.status + '）', 502);
    const type = r.headers.get('content-type') || 'image/jpeg';
    const ext = { 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp' }[type] || '.jpg';
    const fname = (it.name || 'image').replace(/[\\/:*?"<>|]/g, '_') + (extOf(it.name) ? '' : ext);
    return new Response(r.body, { headers: { 'content-type': type, 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fname)}`, 'cache-control': 'private, max-age=300' } });
  }

  // ---- グループ（鍵の「劇団員のみ」など） ----
  if (p === '/api/groups' && m === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM groups ORDER BY created_at').all();
    return json({ groups: results.map((g) => ({ ...g, members: sj(g.members, []) })) });
  }
  if (p === '/api/groups' && m === 'POST') {
    const b = await req.json().catch(() => ({}));
    const name = cleanName(b.name, 30);
    if (!name) return fail('グループ名を入力してください');
    const members = [...new Set([who, ...(Array.isArray(b.members) ? b.members : [])].map((n) => cleanName(n, 40)).filter(Boolean))].slice(0, 100);
    const g = { id: newId(), name, members: JSON.stringify(members), created_by: who, created_at: Date.now() };
    await env.DB.prepare('INSERT INTO groups (id, name, members, created_by, created_at) VALUES (?, ?, ?, ?, ?)').bind(g.id, g.name, g.members, g.created_by, g.created_at).run();
    return json({ group: { ...g, members } });
  }
  const gm = p.match(/^\/api\/groups\/([\w-]+)$/);
  if (gm && (m === 'PATCH' || m === 'DELETE')) {
    const g = await env.DB.prepare('SELECT * FROM groups WHERE id = ?').bind(gm[1]).first();
    if (!g) return fail('グループが見つかりません', 404);
    if (g.created_by !== who && role !== 'admin') return fail('作った人だけが変えられます', 403);
    if (m === 'DELETE') {
      // 消したグループの鍵は「追加した人だけ」にして、見えてしまわないようにする
      await env.DB.prepare("UPDATE items SET vis = 'me', vis_group = NULL WHERE vis = 'group' AND vis_group = ?").bind(g.id).run();
      await env.DB.prepare('DELETE FROM groups WHERE id = ?').bind(g.id).run();
      return json({ ok: true });
    }
    const b = await req.json().catch(() => ({}));
    const name = b.name !== undefined ? cleanName(b.name, 30) : g.name;
    const members = Array.isArray(b.members) ? [...new Set(b.members.map((n) => cleanName(n, 40)).filter(Boolean))].slice(0, 100) : sj(g.members, []);
    if (!name) return fail('グループ名を入力してください');
    await env.DB.prepare('UPDATE groups SET name = ?, members = ? WHERE id = ?').bind(name, JSON.stringify(members), g.id).run();
    return json({ group: { ...g, name, members } });
  }
  // 名前の一覧（鍵で人を選ぶため）
  if (p === '/api/people/names' && m === 'GET') {
    const { results } = await env.DB.prepare("SELECT name FROM members UNION SELECT name FROM presence UNION SELECT name FROM avatars UNION SELECT DISTINCT added_by AS name FROM items WHERE added_by IS NOT NULL").all();
    const { results: lm } = await env.DB.prepare('SELECT name FROM limited').all().catch(() => ({ results: [] }));
    return json({ names: [...new Set(results.map((r) => r.name).filter((n) => n && n !== '名無し' && n !== 'Mac（自動）' && n !== 'システム'))].sort((a, b) => a.localeCompare(b, 'ja')), limited: lm.map((r) => r.name) });
  }

  // ---- 通知（プッシュ通知）の登録 ----
  if (p === '/api/push/key' && m === 'GET') return json({ key: (await getVapid(env)).pub });
  if (p === '/api/push/subscribe' && m === 'POST') {
    const b = await req.json().catch(() => ({}));
    const ep = String(b.endpoint || ''), k = b.keys || {};
    if (!/^https:\/\//.test(ep) || !k.p256dh || !k.auth) return fail('通知の登録に失敗しました');
    await env.DB.prepare('INSERT INTO push_subs (endpoint, name, p256dh, auth, created_at, role) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET name = excluded.name, p256dh = excluded.p256dh, auth = excluded.auth, role = excluded.role').bind(ep, who, String(k.p256dh), String(k.auth), Date.now(), role).run();
    return json({ ok: true });
  }
  if (p === '/api/push/unsubscribe' && m === 'POST') {
    const b = await req.json().catch(() => ({}));
    await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(String(b.endpoint || '')).run();
    return json({ ok: true });
  }
  // 「ここを観て」：見られる人全員に通知。履歴には残さない
  // マイドライブ用の Gyazo 連携（持ち主ごと）
  if (p === '/api/gyazo-token') {
    if (!who) return fail('ログインしてください', 401);
    if (m === 'GET') {
      const pid = url.searchParams.get('parent_id') || '';
      const owner = pid === 'me' ? who : pid ? (await env.DB.prepare('SELECT owner FROM items WHERE id = ?').bind(pid).first())?.owner || null : null;
      return json({ need: !!owner, connected: !!(await getSetting(env, 'gyz:' + who)) });
    }
    if (m === 'PUT') {
      const b = await req.json().catch(() => ({})), tok = String(b.token || '').trim();
      if (!/^[\w\-]{20,}$/.test(tok)) return fail('アクセストークンの形式が違います');
      const r = await fetch('https://api.gyazo.com/api/images?per_page=1', { headers: { authorization: `Bearer ${tok}` } }).catch(() => null);
      if (!r || !r.ok) return fail('この値では Gyazo につながりませんでした', 400);
      await setSetting(env, 'gyz:' + who, tok);
      return json({ ok: true });
    }
    if (m === 'DELETE') { await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind('gyz:' + who).run(); return json({ ok: true }); }
  }
  // 通知ボタン：押したものだけ、見られる人全員に端末の通知をすぐ送る（履歴には書かない）
  if (p === '/api/notify' && m === 'POST') {
    if (!who) return fail('ログインしてください', 401);
    const b = await req.json().catch(() => ({})), full = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(String(b.id || '')).first();
    if (!full) return fail('見つかりません', 404);
    const last = Number(await getSetting(env, 'notify:' + who)) || 0;
    if (Date.now() - last < 5000) return fail('少し待ってください', 429);
    await setSetting(env, 'notify:' + who, String(Date.now()));
    const data = await accessData(env), ok = new Map();
    const { results } = await env.DB.prepare('SELECT * FROM push_subs WHERE name != ?').bind(who).all();
    const only = Array.isArray(b.to) ? new Set(b.to.map(String)) : null;
    const targets = results.filter((t) => { if (only && !only.has(t.name)) return false; const k = t.name + '|' + (t.role || ''); if (!ok.has(k)) ok.set(k, makeAccess(data, t.name, t.role).canOpen(full)); return ok.get(k); });
    const msg = { manual: true, title: 'X-FILE', body: `${who} さんから：${TYPE_JA[full.type] || ''}「${String(full.name || '').slice(0, 40)}」`, tag: 'notify-' + Date.now(), url: '/#/go/' + full.id };
    const st = await Promise.all(targets.slice(0, 60).map((t) => sendPush(env, t, msg, url.origin, 'high').catch(() => 0)));
    return json({ ok: true, n: new Set(targets.map((t) => t.name)).size });
  }
  if (p === '/api/call' && m === 'POST') {
    if (!who) return fail('ログインしてください', 401);
    const b = await req.json().catch(() => ({})), full = await env.DB.prepare('SELECT id, name, type FROM items WHERE id = ?').bind(String(b.id || '')).first();
    if (!full) return fail('見つかりません', 404);
    const last = Number(await getSetting(env, 'call:' + who)) || 0;
    if (Date.now() - last < 8000) return fail('少し待ってください', 429);
    const now = Date.now(), list = (sj(await getSetting(env, 'calls'), []) || []).filter((c) => now - c.at < 10 * 60e3);
    list.push({ id: now, at: now, who, item: full.id, name: String(full.name || '').slice(0, 60), type: full.type });
    await Promise.all([setSetting(env, 'call:' + who, String(now)), setSetting(env, 'calls', JSON.stringify(list.slice(-20)))]);
    return json({ ok: true });
  }
  // 呼び出しの一覧（端末の通知は使わず、アプリの中だけ。軽いので短い間隔で聞かれる）
  if (p === '/api/calls' && m === 'GET') {
    if (!who) return json({ calls: [] });
    const now = Date.now(), list = (sj(await getSetting(env, 'calls'), []) || []).filter((c) => now - c.at < 3 * 60e3 && c.who !== who);
    const calls = [];
    if (list.length) { const ac = await access(); for (const c of list) { const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(c.item).first(); if (it && ac.canOpen(it)) calls.push(c); } }
    return json({ calls });
  }
  if (p === '/api/npref') {
    if (!who) return fail('ログインしてください', 401);
    if (m === 'GET') return json(normPref(sj(await getSetting(env, 'npref:' + who), {})));
    if (m === 'PUT') {
      const b = await req.json().catch(() => ({})), o = normPref(sj(await getSetting(env, 'npref:' + who), {}));
      for (const k of ['add', 'comment']) if (['all', 'mine', 'off'].includes(b[k])) o[k] = b[k];
      for (const k of ['album', 'react', 'share', 'pdf']) if (['on', 'off'].includes(b[k])) o[k] = b[k];
      if (b.quiet) { const h = (x, d) => Number.isInteger(x) && x >= 0 && x <= 23 ? x : d; o.quiet = { on: !!b.quiet.on, from: h(b.quiet.from, o.quiet.from), to: h(b.quiet.to, o.quiet.to) }; }
      await setSetting(env, 'npref:' + who, JSON.stringify(o));
      return json(o);
    }
  }
  if (p === '/api/push/test' && m === 'POST') {
    const { results } = await env.DB.prepare('SELECT * FROM push_subs WHERE name = ?').bind(who).all();
    const st = await Promise.all(results.map((s) => sendPush(env, s, { manual: true, title: 'X-FILE', body: '通知のテストです。届いていれば成功です 🛸', tag: 'test', url: '/' }, url.origin).catch((e) => String(e.message))));
    return json({ sent: results.length, status: st });
  }

  // ---- ブックマーク（自分の印） ----
  if (p === '/api/bookmarks' && m === 'GET') {
    const { results } = await env.DB.prepare(`SELECT i.*, b.at AS bookmarked_at, ${SOCIAL_COLS} FROM bookmarks b JOIN items i ON i.id = b.item_id WHERE b.who_name = ? ORDER BY b.at DESC`).bind(who).all();
    const bac = await access();
    return json({ items: results.filter(bac.mine).map(bac.present) });
  }
  if (p === '/api/bookmarks/ids' && m === 'GET') {
    const { results } = await env.DB.prepare('SELECT item_id FROM bookmarks WHERE who_name = ?').bind(who).all();
    return json({ ids: results.map((r) => r.item_id) });
  }
  const bm = p.match(/^\/api\/bookmarks\/([\w-]+)$/);
  if (bm && (m === 'PUT' || m === 'DELETE')) {
    if (m === 'PUT') {
      const it = await env.DB.prepare('SELECT id FROM items WHERE id = ?').bind(bm[1]).first();
      if (!it) return fail('見つかりません', 404);
      await env.DB.prepare('INSERT OR IGNORE INTO bookmarks (who_name, item_id, at) VALUES (?, ?, ?)').bind(who, it.id, Date.now()).run();
    } else await env.DB.prepare('DELETE FROM bookmarks WHERE who_name = ? AND item_id = ?').bind(who, bm[1]).run();
    return json({ ok: true, on: m === 'PUT' });
  }

  // ---- アルバム ----
  if (p === '/api/albums' && m === 'GET') {
    const { results } = await env.DB.prepare(`SELECT a.*, (SELECT COUNT(*) FROM album_items ai JOIN items i ON i.id = ai.item_id WHERE ai.album_id = a.id AND i.owner IS NULL) AS n,
      (SELECT i.thumb_url FROM album_items ai JOIN items i ON i.id = ai.item_id WHERE ai.album_id = a.id AND i.thumb_url IS NOT NULL AND i.vis IS NULL AND i.owner IS NULL ORDER BY ai.added_at DESC LIMIT 1) AS cover,
      (SELECT GROUP_CONCAT(u, char(10)) FROM (SELECT i.thumb_url AS u FROM album_items ai JOIN items i ON i.id = ai.item_id WHERE ai.album_id = a.id AND i.thumb_url IS NOT NULL AND i.vis IS NULL AND i.owner IS NULL ORDER BY ai.added_at DESC LIMIT 8)) AS covers,
      (SELECT MAX(ai.added_at) FROM album_items ai WHERE ai.album_id = a.id) AS updated_at,
      (SELECT GROUP_CONCAT(n, char(10)) FROM (SELECT ai.added_by AS n, MAX(ai.added_at) AS t FROM album_items ai WHERE ai.album_id = a.id AND ai.added_by IS NOT NULL GROUP BY ai.added_by ORDER BY t DESC LIMIT 6)) AS adders
      FROM albums a ORDER BY COALESCE((SELECT MAX(ai.added_at) FROM album_items ai WHERE ai.album_id = a.id), a.created_at) DESC`).all();
    return json({ albums: results });
  }
  if (p === '/api/albums' && m === 'POST') {
    const b = await req.json().catch(() => ({}));
    const name = cleanName(b.name, 80);
    if (!name) return fail('アルバム名を入力してください');
    const album = { id: newId(), name, created_by: who, created_at: Date.now() };
    await env.DB.prepare('INSERT INTO albums (id, name, created_by, created_at) VALUES (?, ?, ?, ?)').bind(album.id, album.name, album.created_by, album.created_at).run();
    await act(env, actor, 'add', { ...album, type: 'album' });
    return json({ album });
  }
  const alb = p.match(/^\/api\/albums\/([\w-]+)(?:\/items(?:\/([\w-]+))?)?$/);
  if (alb) {
    const album = await env.DB.prepare('SELECT * FROM albums WHERE id = ?').bind(alb[1]).first();
    if (!album) return fail('アルバムが見つかりません', 404);
    const isItems = p.includes('/items');
    if (!isItems && m === 'GET') {
      const { results } = await env.DB.prepare(`SELECT i.*, ai.added_by AS album_added_by, ai.added_at AS album_added_at, ${SOCIAL_COLS} FROM album_items ai JOIN items i ON i.id = ai.item_id WHERE ai.album_id = ? AND (i.owner IS NULL OR i.owner = ?) ORDER BY ai.added_at DESC`).bind(album.id, who).all();
      return json({ album, items: results.map((await access()).present) });
    }
    if (!isItems && m === 'PATCH') {
      const name = cleanName((await req.json().catch(() => ({}))).name, 80);
      if (!name) return fail('アルバム名を入力してください');
      await env.DB.prepare('UPDATE albums SET name = ? WHERE id = ?').bind(name, album.id).run();
      if (name !== album.name) await act(env, actor, 'rename', { ...album, name, type: 'album' }, album.name);
      return json({ album: { ...album, name } });
    }
    if (!isItems && m === 'DELETE') {
      await env.DB.prepare('DELETE FROM album_items WHERE album_id = ?').bind(album.id).run();
      // アルバムに直接入れたものは、なくならないようにマイドライブに出す
      await env.DB.prepare('UPDATE items SET parent_id = NULL WHERE parent_id = ?').bind(album.id).run();
      await env.DB.prepare('DELETE FROM albums WHERE id = ?').bind(album.id).run();
      await act(env, actor, 'delete', { ...album, type: 'album' }, '中の写真や動画は消えません（アルバムに直接入れたものはマイドライブへ）');
      return json({ ok: true });
    }
    if (isItems && !alb[2] && m === 'POST') {
      const ids = ((await req.json().catch(() => ({}))).item_ids || []).map(String).filter((x) => /^[\w-]+$/.test(x)).slice(0, 100);
      let added = 0;
      for (const iid of ids) {
        const it = await env.DB.prepare("SELECT id, type, name FROM items WHERE id = ? AND type != 'folder'").bind(iid).first();
        if (!it) continue;
        const r = await env.DB.prepare('INSERT OR IGNORE INTO album_items (album_id, item_id, added_by, added_at) VALUES (?, ?, ?, ?)').bind(album.id, it.id, who, Date.now()).run();
        if (r?.meta?.changes) { added++; await act(env, actor, 'album', it, album.name); }
      }
      return json({ added });
    }
    if (isItems && alb[2] && m === 'DELETE') {
      const it = await env.DB.prepare('SELECT id, type, name FROM items WHERE id = ?').bind(alb[2]).first();
      const r = await env.DB.prepare('DELETE FROM album_items WHERE album_id = ? AND item_id = ?').bind(album.id, alb[2]).run();
      if (r?.meta?.changes && it) await act(env, actor, 'unalbum', it, album.name);
      return json({ ok: true });
    }
  }

  // コメント・リアクション
  const soc = p.match(/^\/api\/items\/([\w-]+)\/(social|comments|reactions)$/);
  if (soc) {
    const item = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(soc[1]).first();
    if (!item) return fail('見つかりません', 404);
    if (!(await access()).canOpen(item)) return fail('🔒 鍵がかかっています', 403);
    if (soc[2] === 'social' && m === 'GET') return json(await socialOf(env, item.id));
    if (soc[2] === 'comments' && m === 'POST') {
      const body = String((await req.json().catch(() => ({}))).body || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 1000);
      if (!body) return fail('コメントを入力してください');
      await env.DB.prepare('INSERT INTO comments (id, item_id, at, who_id, who_name, body) VALUES (?, ?, ?, ?, ?, ?)').bind(newId(), item.id, Date.now(), actor.id, who, body).run();
      await act(env, actor, 'comment', item, body.slice(0, 120));
      return json(await socialOf(env, item.id));
    }
    if (soc[2] === 'reactions' && m === 'POST') {
      const emoji = String((await req.json().catch(() => ({}))).emoji || '');
      if (!EMOJIS.includes(emoji)) return fail('そのリアクションは使えません');
      // 付いていれば外す、なければ付ける（2回すばやく押されても失敗しないように）
      const del = await env.DB.prepare('DELETE FROM reactions WHERE item_id = ? AND who_name = ? AND emoji = ?').bind(item.id, who, emoji).run();
      if (!del?.meta?.changes) {
        const ins = await env.DB.prepare('INSERT OR IGNORE INTO reactions (item_id, who_name, emoji, at) VALUES (?, ?, ?, ?)').bind(item.id, who, emoji, Date.now()).run();
        if (ins?.meta?.changes) await act(env, actor, 'react', item, emoji);
      }
      return json(await socialOf(env, item.id));
    }
  }
  const cdel = p.match(/^\/api\/comments\/([\w-]+)$/);
  if (cdel && m === 'DELETE') {
    const c = await env.DB.prepare('SELECT * FROM comments WHERE id = ?').bind(cdel[1]).first();
    if (!c) return json({ ok: true });
    if (role !== 'admin' && c.who_id !== actor.id && c.who_name !== who) return fail('自分のコメントだけ消せます', 403);
    await env.DB.prepare('DELETE FROM comments WHERE id = ?').bind(c.id).run();
    return json(await socialOf(env, c.item_id));
  }


  // ---- 最近使った項目（自分が開いたもの・追加したもの） ----
  if (p === '/api/recent' && m === 'GET') {
    const ac = await access();
    const { results } = await env.DB.prepare(`SELECT i.*, ${SOCIAL_COLS}, MAX(COALESCE(v.use_at, 0), CASE WHEN i.added_by = ? AND NOT EXISTS (SELECT 1 FROM album_items ai WHERE ai.item_id = i.id) THEN COALESCE(i.updated_at, i.created_at) ELSE 0 END) AS used_at
      FROM items i LEFT JOIN views v ON v.item_id = i.id AND v.who = ?
      WHERE i.type != 'folder' AND (v.use_at IS NOT NULL OR (i.added_by = ? AND NOT EXISTS (SELECT 1 FROM album_items ai WHERE ai.item_id = i.id))) ORDER BY used_at DESC LIMIT 80`).bind(who, who, who).all();
    return json({ items: results.filter(ac.mine).slice(0, 60).map((r) => ac.present(r)) });
  }
  // ---- 複製（同じ場所に「〇〇のコピー」を作る。中身は元と同じものを指す） ----
  const dup = p.match(/^\/api\/items\/([\w-]+)\/duplicate$/);
  if (dup && m === 'POST') {
    const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(dup[1]).first();
    if (!it) return fail('見つかりません', 404);
    if (it.type === 'folder') return fail('フォルダは複製できません');
    const ac = await access();
    if (!ac.mine(it) || (!ac.canOpen(it) && role !== 'admin')) return fail('🔒 鍵がかかっています', 403);
    const ext = (String(it.name).match(/(\.[A-Za-z0-9]{1,6})$/) || [])[1] || '';
    const copy = { ...it, id: newId(), name: cleanName((ext ? it.name.slice(0, -ext.length) : it.name) + ' のコピー' + ext, 200), added_by: who, created_at: Date.now(), updated_at: null, pinned_at: null };
    const cols = Object.keys(copy).filter((k) => !['n_comments', 'reacts', 'plays'].includes(k));
    await env.DB.prepare(`INSERT INTO items (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => copy[c] ?? null)).run();
    if (env.PDFS && it.pdf_at) { const b = await env.PDFS.get('pdf:' + it.id, 'arrayBuffer'); if (b) await env.PDFS.put('pdf:' + copy.id, b); }
    await act(env, actor, 'add', copy, '複製');
    return json({ item: ac.present(copy) });
  }

  // フォルダの付箋：そのフォルダを見られる人なら、だれでも書き換えられる。付箋には、コメントと返信がつく
  const mm = p.match(/^\/api\/folders\/([\w-]+)\/memo(\/comments)?$/), cd = p.match(/^\/api\/folder-comments\/([\w-]+)$/);
  if ((mm && (m === 'GET' || m === 'PUT' || (mm[2] && m === 'POST'))) || (cd && (m === 'DELETE' || m === 'PUT'))) {
    const ac = await access();
    if (!globalThis.__fre) {
      await env.DB.prepare('CREATE TABLE IF NOT EXISTS folder_memos (item_id TEXT PRIMARY KEY, body TEXT, by_name TEXT, at INTEGER)').run();
      await env.DB.prepare('CREATE TABLE IF NOT EXISTS folder_replies (id TEXT PRIMARY KEY, item_id TEXT, parent_id TEXT, at INTEGER, who_id TEXT, who_name TEXT, body TEXT)').run();
      await env.DB.prepare('ALTER TABLE folder_replies ADD COLUMN edited_at INTEGER').run().catch(() => {});
      globalThis.__fre = 1;
    }
    if (cd) {
      const c = await env.DB.prepare('SELECT * FROM folder_replies WHERE id = ?').bind(cd[1]).first();
      if (!c) return fail('見つかりません', 404);
      const f = ac.folder(c.item_id); if (!f || !ac.canOpen(f)) return fail('🔒 鍵がかかっています', 403);
      if (m === 'PUT') {
        if (c.who_id !== actor.id) return fail('自分の付箋だけ直せます', 403);
        const b = await req.json().catch(() => ({})); const body = String(b.body || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, 1000); if (!body) return fail('内容を入力してください');
        const at = Date.now(); await env.DB.prepare('UPDATE folder_replies SET body = ?, edited_at = ? WHERE id = ?').bind(body, at, c.id).run();
        return json({ ok: true, body, edited_at: at });
      }
      if (c.who_id !== actor.id && role !== 'admin') return fail('削除できません', 403);
      await env.DB.prepare('DELETE FROM folder_replies WHERE id = ? OR parent_id = ?').bind(c.id, c.id).run();
      return json({ ok: true });
    }
    const f = ac.folder(mm[1]);
    if (!f) return fail('フォルダが見つかりません', 404);
    if (!ac.canOpen(f)) return fail('🔒 鍵がかかっています', 403);
    if (mm[2]) {
      const b = await req.json().catch(() => ({})); const body = String(b.body || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, 1000);
      if (!body) return fail('コメントを入力してください');
      let parent = null;
      if (b.parent_id) { const pr = await env.DB.prepare('SELECT id, parent_id FROM folder_replies WHERE id = ? AND item_id = ?').bind(String(b.parent_id), f.id).first(); if (!pr) return fail('返信先が見つかりません', 404); parent = pr.parent_id || pr.id; }   // 返信は1段だけ
      const row = { id: newId(), at: Date.now() };
      await env.DB.prepare('INSERT INTO folder_replies (id, item_id, parent_id, at, who_id, who_name, body) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(row.id, f.id, parent, row.at, actor.id, who, body).run();
      return json({ comment: { id: row.id, parent_id: parent, at: row.at, who_id: actor.id, who_name: who, body } });
    }
    if (m === 'GET') {
      const [r, cs] = await Promise.all([env.DB.prepare('SELECT body, by_name, at FROM folder_memos WHERE item_id = ?').bind(f.id).first(), env.DB.prepare('SELECT id, parent_id, at, edited_at, who_id, who_name, body FROM folder_replies WHERE item_id = ? ORDER BY at').bind(f.id).all()]);
      return json({ body: r?.body || '', by: r?.by_name || null, at: r?.at || null, comments: cs.results || [] });
    }
    const b = await req.json().catch(() => ({})); const body = String(b.body ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, 5000);
    const at = Date.now();
    await env.DB.prepare('INSERT INTO folder_memos (item_id, body, by_name, at) VALUES (?, ?, ?, ?) ON CONFLICT(item_id) DO UPDATE SET body = excluded.body, by_name = excluded.by_name, at = excluded.at').bind(f.id, body, who, at).run();
    return json({ ok: true, by: who, at });
  }

  // ---- 管理者：Cosense バックアップ ----
  // Cosense をアプリの中で読む・書く（管理者が連携したプロジェクト）
  if (p.startsWith('/api/cosense')) {
    const c = sj(await getSetting(env, 'cosense'), null);
    if (p === '/api/cosense' && m === 'GET') return json({ ready: !!(c?.project && c?.sid), project: c?.project || null });
    if (!c?.project || !c?.sid) return fail('Cosense が連携されていません', 409);
    const cookie = 'connect.sid=' + c.sid, proj = encodeURIComponent(c.project);
    const get = async (path) => { const r = await fetch('https://scrapbox.io/api/pages/' + proj + path, { headers: { cookie, 'user-agent': CS_UA, accept: 'application/json' } }); if (!r.ok) throw new Error('Cosense ' + r.status); return r.json(); };
    // 公開範囲：管理者以外は、自分が見られる Cosense ドキュメントのページだけ読み書きできる
    if (role !== 'admin' && (p === '/api/cosense/pages' || (p === '/api/cosense/page'))) {
      if (p === '/api/cosense/pages') return fail('使えません', 403);
      const b = m === 'PUT' ? await req.clone().json().catch(() => ({})) : {};
      const iid = m === 'PUT' ? b.item_id : url.searchParams.get('item_id');
      const ttl = m === 'PUT' ? String(b.title || '').trim() : (url.searchParams.get('title') || '');
      const it = iid ? await env.DB.prepare("SELECT * FROM items WHERE id = ? AND host = 'cosense'").bind(String(iid)).first() : null;
      if (!it || !(ttl === it.host_id || ttl.startsWith(it.host_id + '／'))) return fail('このページは開けません', 403);
      if (!(await access()).canOpen(it)) return fail('🔒 鍵がかかっています', 403);
    }
    try {
      if (p === '/api/cosense/notes') {
        await ensureNotes(env);
        const b = m === 'POST' || m === 'PUT' ? await req.json().catch(() => ({})) : {};
        const nm = m === 'DELETE' || m === 'PUT' ? await env.DB.prepare('SELECT * FROM doc_notes WHERE id = ?').bind(String(m === 'PUT' ? b.id || '' : url.searchParams.get('id') || '')).first() : null;
        const iid = nm ? nm.item_id : (m === 'POST' ? String(b.item_id || '') : String(url.searchParams.get('item_id') || ''));
        const it = await env.DB.prepare("SELECT * FROM items WHERE id = ? AND host = 'cosense'").bind(iid).first();
        if (!it) return fail('このページは開けません', 403);
        if (!(await access()).canOpen(it)) return fail('🔒 鍵がかかっています', 403);
        if (m === 'GET') { const { results } = await env.DB.prepare('SELECT id, title, quote, occ, body, who_id, who_name, at, edited_at, kind, answer, answered_by, answered_at, to_names FROM doc_notes WHERE item_id = ? ORDER BY at').bind(it.id).all(); const rp = await repliesFor(env, 'doc', (results || []).map((x) => x.id)).catch(() => ({})); return json({ notes: (results || []).map((r) => ({ ...r, replies: rp[r.id] || [], to: r.kind === 'q' ? qTargets(r, it) : null, to_names: undefined })), author: it.added_by || null }); }
        if (m === 'POST') {
          const ttl = String(b.title || ''), quote = String(b.quote || '').slice(0, 600), body = String(b.body || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 1000);
          if (!(ttl === it.host_id || ttl.startsWith(it.host_id + '／')) || !quote || !body) return fail('コメントを追加できません');
          const id = newId(); await env.DB.prepare('INSERT INTO doc_notes (id, item_id, title, quote, occ, body, who_id, who_name, at, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, it.id, ttl, quote, Math.max(0, parseInt(b.occ, 10) || 0), body, actor.id, who, Date.now(), b.kind === 'q' ? 'q' : null).run();
          const note = { id, title: ttl, quote, occ: Math.max(0, parseInt(b.occ, 10) || 0), body, who_id: actor.id, who_name: who, at: Date.now(), kind: b.kind === 'q' ? 'q' : null, answer: null, to: null };
          if (note.kind === 'q') {
            let to = Array.isArray(b.to) ? [...new Set(b.to.map((x) => String(x).slice(0, 40)).filter((x) => x && x !== who))].slice(0, 12) : null;
            if (!to) to = await lineAuthorsFor(env, it, ttl, quote, who);
            if (!Array.isArray(b.to) && !to.length && it.added_by && it.added_by !== who && !(await getSetting(env, laKey(it.id, ttl, it.host_id)) && (await lineAuthorsFor(env, it, ttl, quote, '')).length)) to = [it.added_by];   // 書いた人が分からない文は、文書を追加した人へ（自分が書いた文なら、宛先なし）
            note.to = to; note.to_names = JSON.stringify(to);
            await env.DB.prepare('UPDATE doc_notes SET to_names = ? WHERE id = ?').bind(note.to_names, id).run();
            bg.push((async () => { const n = await pushQuestion(env, it, note, url.origin, false).catch(() => 0); if (n) await env.DB.prepare('UPDATE doc_notes SET remind_at = ? WHERE id = ?').bind(Date.now(), id).run(); })());
          }
          return json({ note });
        }
        if (m === 'PUT') {
          if (!nm) return fail('見つかりません', 404);
          if (nm.who_id !== actor.id) return fail('自分の付箋だけ直せます', 403);
          const body = String(b.body || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 1000); if (!body) return fail('内容を入力してください');
          const at = Date.now(); await env.DB.prepare('UPDATE doc_notes SET body = ?, edited_at = ? WHERE id = ?').bind(body, at, nm.id).run();
          return json({ ok: true, body, edited_at: at });
        }
        if (m === 'DELETE') {
          if (!nm) return fail('見つかりません', 404);
          if (nm.who_id !== actor.id && role !== 'admin') return fail('削除できません', 403);
          await env.DB.prepare('DELETE FROM doc_notes WHERE id = ?').bind(nm.id).run(); await env.DB.prepare("DELETE FROM note_replies WHERE kind = 'doc' AND note_id = ?").bind(nm.id).run().catch(() => {}); return json({ ok: true });
        }
      }
      // 答える（その文書を追加した人、または管理者）
      if (p === '/api/cosense/notes/answer' && m === 'POST') {
        await ensureNotes(env);
        const b = await req.json().catch(() => ({}));
        const nm = await env.DB.prepare('SELECT * FROM doc_notes WHERE id = ?').bind(String(b.id || '')).first();
        const it = nm && await env.DB.prepare("SELECT * FROM items WHERE id = ? AND host = 'cosense'").bind(nm.item_id).first();
        if (!it || nm.kind !== 'q') return fail('見つかりません', 404);
        if (!(await access()).canOpen(it) || (!qTargets(nm, it).includes(who) && role !== 'admin')) return fail('答えられません', 403);
        const ans = String(b.body || '').trim().slice(0, 1000); if (!ans) return fail('回答を入力してください');
        await env.DB.prepare('UPDATE doc_notes SET answer = ?, answered_by = ?, answered_at = ? WHERE id = ?').bind(ans, who, Date.now(), nm.id).run();
        const subs = (await env.DB.prepare('SELECT * FROM push_subs WHERE name = ?').bind(nm.who_name).all()).results;
        bg.push(Promise.allSettled(subs.slice(0, 10).map((t) => sendPush(env, t, { title: '回答', body: `${who}：${ans.slice(0, 80)}`, tag: 'a-' + nm.id, url: '/#/go/' + it.id }, url.origin))));
        return json({ ok: true, answer: ans, answered_by: who, answered_at: Date.now() });
      }
      // 自分宛ての、まだ答えていない質問
      if (p === '/api/cosense/questions' && m === 'GET') {
        await ensureNotes(env);
        const { results } = await env.DB.prepare("SELECT n.id, n.item_id, n.title, n.quote, n.body, n.who_name, n.at, n.to_names, i.added_by AS iby, i.name AS item_name, i.vis, i.vis_group, i.vis_names, i.owner, i.shared FROM doc_notes n JOIN items i ON i.id = n.item_id WHERE n.kind = 'q' AND n.answer IS NULL ORDER BY n.at").all();
        const ac = await access(); const qs = (results || []).filter((r) => ac.canOpen(r) && r.who_name !== who && qTargets(r, { added_by: r.iby }).includes(who));
        return json({ questions: qs.map((r) => ({ id: r.id, item_id: r.item_id, item_name: r.item_name, quote: r.quote, body: r.body, who_name: r.who_name, at: r.at })) });
      }
      // 質問の宛先の候補（その文を書いたと分かっている人）
      if (p === '/api/cosense/authors' && m === 'GET') {
        const it = await env.DB.prepare("SELECT * FROM items WHERE id = ? AND host = 'cosense'").bind(String(url.searchParams.get('item_id') || '')).first();
        if (!it || !(await access()).canOpen(it)) return fail('このページは開けません', 403);
        return json({ names: await lineAuthorsFor(env, it, String(url.searchParams.get('title') || ''), String(url.searchParams.get('quote') || '').slice(0, 600), who) });
      }
      if (p === '/api/cosense/tabs' && m === 'GET') {
        const it = await env.DB.prepare("SELECT * FROM items WHERE id = ? AND host = 'cosense'").bind(String(url.searchParams.get('item_id') || '')).first();
        if (!it) return fail('このページは開けません', 403);
        if (!(await access()).canOpen(it)) return fail('🔒 鍵がかかっています', 403);
        let sr = TITLES_CACHE.get(proj); if (!sr || Date.now() - sr.at > 20000) { const lst = await get('/search/titles'); sr = { at: Date.now(), v: lst }; TITLES_CACHE.set(proj, sr); } sr = sr.v; const pre = it.host_id + '／';
        const meta = sj(await getSetting(env, 'tabmeta.' + it.id), {}) || {}, hid = meta.hidden || [], nms = meta.names || {};
        const have = (Array.isArray(sr) ? sr : []).map((x) => x.title).filter((x) => x.startsWith(pre) && x.length > pre.length && !hid.includes(x));
        // 並びは、決めた順を覚えておく（新しいタブは後ろに足す）
        const ordKey = 'tabord.' + it.id, saved = sj(await getSetting(env, ordKey), []) || [];
        const tabs = [...saved.filter((x) => have.includes(x)), ...have.filter((x) => !saved.includes(x)).sort((a, b) => a.localeCompare(b, 'ja', { numeric: true }))];
        if (JSON.stringify(tabs) !== JSON.stringify(saved)) await setSetting(env, ordKey, JSON.stringify(tabs));
        return json({ tabs: tabs.map((x) => ({ title: x, name: nms[x] || x.slice(pre.length) })), main: { name: nms.__main || '', hidden: hid.includes('__main') } });
      }
      // タブの名前を変える・非表示にする（X-FILE 上だけ。Cosense のページ名と中身は変えない）
      if (p === '/api/cosense/tabmeta' && m === 'POST') {
        const b = await req.json().catch(() => ({}));
        const it = await env.DB.prepare("SELECT * FROM items WHERE id = ? AND host = 'cosense'").bind(String(b.item_id || '')).first();
        const ttl = String(b.title || '');
        if (!it || !(ttl === '__main' || ttl.startsWith(it.host_id + '／'))) return fail('このタブは変えられません', 403);
        if (!(await access()).canOpen(it)) return fail('🔒 鍵がかかっています', 403);
        const key = 'tabmeta.' + it.id, meta = sj(await getSetting(env, key), {}) || {}; meta.names = meta.names || {}; meta.hidden = meta.hidden || [];
        if (b.hide) { if (!meta.hidden.includes(ttl)) meta.hidden.push(ttl); }
        else { const nm = String(b.name || '').replace(/[\r\n]/g, ' ').trim().slice(0, 60); if (!nm) return fail('名前を入力してください'); meta.names[ttl] = nm; }
        await setSetting(env, key, JSON.stringify(meta));
        if (b.hide) { const cp = await csComposePreview(env, it); if (cp != null) await env.DB.prepare('UPDATE items SET preview = ? WHERE id = ?').bind(cp, it.id).run(); }
        return json({ ok: true });
      }
      if (p === '/api/cosense/pages' && m === 'GET') {
        const q = (url.searchParams.get('q') || '').trim(), skip = Math.max(0, parseInt(url.searchParams.get('skip') || '0', 10) || 0);
        if (q) { const d = await get('/search/query?q=' + encodeURIComponent(q)); return json({ pages: (d.pages || []).map((x) => ({ title: x.title, desc: (x.lines || []).slice(0, 2).join(' '), image: x.image || null })), count: (d.pages || []).length }); }
        const d = await get(`?limit=60&skip=${skip}&sort=updated`);
        return json({ pages: (d.pages || []).map((x) => ({ title: x.title, desc: (x.descriptions || []).join(' '), image: x.image || null, updated: (x.updated || 0) * 1000 })), count: d.count || 0 });
      }
      if (p === '/api/cosense/page' && m === 'GET') {
        let t = url.searchParams.get('title') || '';
        const isTab = url.searchParams.get('tab') === '1';
        const iid = isTab ? null : url.searchParams.get('item_id');
        let d = await get('/' + encodeURIComponent(t)).catch(() => null);
        if (!d) {
          // JSON では見つからなくても、本文は /text で読めることがある
          const tr = await fetch('https://scrapbox.io/api/pages/' + proj + '/' + encodeURIComponent(t) + '/text', { headers: { cookie, 'user-agent': CS_UA, accept: 'text/plain' } }).catch(() => null);
          if (tr && tr.ok) { const tx = await tr.text(); d = { lines: tx.replace(/\r/g, '').split('\n').map((x) => ({ text: x })), persistent: true, updated: 0 }; }
        }
        if (!d || d.persistent === false) {
          // 名前が変わった・記号の違いなどで見つからないときは、似た名前のページを探して付け直す
          const nz = (x) => String(x || '').normalize('NFKC').replace(/[\s_]+/g, '').toLowerCase();
          const sr = await get('/search/titles').catch(() => null);
          const names = (Array.isArray(sr) ? sr : []).map((x) => x.title);
          const hit = names.find((x) => nz(x) === nz(t)) || names.find((x) => nz(x).startsWith(nz(t)) || nz(t).startsWith(nz(x)) && nz(x).length >= 4);
          if (hit) {
            d = await get('/' + encodeURIComponent(hit)).catch(() => null);
            if (d && iid) await env.DB.prepare("UPDATE items SET host_id = ?, page_url = ? WHERE id = ? AND host = 'cosense'").bind(hit, `https://scrapbox.io/${proj}/${encodeURIComponent(hit)}`, iid).run();
            if (d) return json({ title: hit, lines: (d.lines || []).map((l) => l.text), exists: true, updated: (d.updated || 0) * 1000 });
          }
          // 空のページとして開くと、書いたときに元の中身を上書きしてしまうので、開かずに理由を返す
          return fail(Array.isArray(sr) ? 'Cosense にこのページがありません' : 'Cosense に接続できません。管理者のログインが切れている可能性があります', 502);
        }
        let pvx = null;
        if (iid && d.lines) {
          const mp = csPreview(d.lines.map((l) => l.text)), cp = await csComposePreview(env, { id: iid });
          pvx = cp ? (mp.trim() ? mp.slice(0, 260) + '\n' + cp : cp) : mp;
          await env.DB.prepare("UPDATE items SET preview = ? WHERE id = ? AND host = 'cosense'").bind(pvx, iid).run();
        }
        return json({ title: d.title, lines: (d.lines || []).map((l) => l.text), exists: d.persistent !== false, updated: (d.updated || 0) * 1000, preview: pvx });
      }
      // 文書として追加：Cosense にページを作り（同じ名前のページがあればそれを使う）、ドライブに置く
      if (p === '/api/cosense/docs' && m === 'POST') {
        const body = await req.json().catch(() => ({}));
        let title = String(body.title || '').replace(/[\r\n]/g, ' ').trim().slice(0, 200);
        if (!title) return fail('文書の名前を入力してください');
        // リンクから追加したときは、新しいページは作らない（途中で切れたリンクは、名前の始まりが同じページを探す）
        if (body.from_link) {
          const ex = await get('/' + encodeURIComponent(title)).catch(() => null);
          if (!ex || ex.persistent === false) {
            const sr = await get('/search/titles').catch(() => null);
            const hit = (Array.isArray(sr) ? sr : []).map((x) => x.title).find((t) => t === title || t.startsWith(title));
            if (!hit) return fail('Cosense にこのページが見つかりません', 404);
            title = hit;
          }
        }
        const parent = normParent(body.parent_id);
        if (!(await folderExists(env, parent))) return fail('フォルダが見つかりません', 404);
        const ac = await access();
        if (ac.blockOf(parent)) return fail('鍵のかかったフォルダには追加できません', 403);
        const d = await get('/' + encodeURIComponent(title)).catch(() => null);
        if (!d || d.persistent === false) {
          const me = await csMe(env, cookie);
          if ((!me.csrfToken && !me.noCsrf) || me.isGuest) return fail('Cosense のログインが切れています', 401);
          const fd = new FormData();
          fd.append('import-file', new Blob([JSON.stringify({ pages: [{ title, lines: [title, ''] }] })], { type: 'application/octet-stream' }), 'import.json');
          const r = await fetch(`https://scrapbox.io/api/page-data/import/${proj}.json`, { method: 'POST', body: fd, headers: csWriteHeaders(cookie, me) });
          if (!r.ok) return fail('Cosense にページを作れませんでした（' + r.status + '）', 502);
        }
        const preview = d && d.persistent !== false && d.lines ? csPreview(d.lines.map((l) => l.text)) : '';
        const item = { preview, id: newId(), parent_id: parent, type: 'file', name: title, host: 'cosense', host_id: title, page_url: `https://scrapbox.io/${proj}/${encodeURIComponent(title)}`, mime: 'text/x-cosense', added_by: who, created_at: Date.now() };
        await env.DB.prepare('INSERT INTO items (id, parent_id, type, name, host, host_id, page_url, mime, added_by, created_at, orig_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(item.id, item.parent_id, item.type, item.name, item.host, item.host_id, item.page_url, item.mime, item.added_by, item.created_at, title).run();
        if (preview) await env.DB.prepare('UPDATE items SET preview = ? WHERE id = ?').bind(preview, item.id).run();
        { const vf = visFrom((k) => body[k], ac.groups); await applyVis(env, item.id, vf); Object.assign(item, vf || {}); await applyOwner(env, item, (k) => body[k], who); }
        await act(env, actor, 'add', item);
        return json({ item: ac.present(item) });
      }
      // 文書に入れる画像（Gyazo に置いて、そのリンクを文書に書く）
      if (p === '/api/cosense/image' && m === 'POST') {
        const form = await req.formData(); const file = form.get('file');
        if (!file || typeof file === 'string') return fail('画像がありません');
        const up = new FormData();
        up.append('access_token', env.GYAZO_ACCESS_TOKEN); up.append('imagedata', file, file.name || 'image'); up.append('app', 'X-FILE');
        const r = await fetch('https://upload.gyazo.com/api/upload', { method: 'POST', body: up });
        const dd = await r.json().catch(() => null);
        if (!r.ok || !dd?.permalink_url) return fail('画像を送れませんでした（' + r.status + '）', 502);
        return json({ url: dd.permalink_url });
      }
      if (p === '/api/cosense/page' && m === 'PUT') {
        const body = await req.json().catch(() => ({}));
        const title = String(body.title || '').replace(/[\r\n]/g, ' ').trim().slice(0, 200);
        if (!title) return fail('ページの名前を入力してください');
        const lines = [title, ...String(body.text || '').replace(/\r/g, '').split('\n')];
        const me = await csMe(env, cookie);
        if ((!me.csrfToken && !me.noCsrf) || me.isGuest) return fail('Cosense のログインが切れています', 401);
        let oldText = '';
        if (body.item_id) { const it0 = await env.DB.prepare("SELECT id, host_id FROM items WHERE id = ? AND host = 'cosense'").bind(String(body.item_id)).first(); if (it0 && !(await getSetting(env, laKey(it0.id, title, it0.host_id)))) { const ot = await fetch(`https://scrapbox.io/api/pages/${proj}/${encodeURIComponent(title)}/text`, { headers: { cookie, 'user-agent': CS_UA } }).catch(() => null); oldText = ot && ot.ok ? await ot.text() : ''; } }
        const fd = new FormData();
        fd.append('import-file', new Blob([JSON.stringify({ pages: [{ title, lines }] })], { type: 'application/octet-stream' }), 'import.json');
        const r = await fetch(`https://scrapbox.io/api/page-data/import/${proj}.json`, { method: 'POST', body: fd, headers: csWriteHeaders(cookie, me) });
        if (!r.ok) { await writeLog(env, who, 'server', 'cosense-write ' + r.status, (await r.text()).slice(0, 300)); return fail('書き込めませんでした（' + r.status + '）', 502); }
        TITLES_CACHE.delete(proj);
        await writeLog(env, who, 'server', 'cosense-write', title);
        if (body.item_id) {
          const itm = await env.DB.prepare("SELECT id, host_id FROM items WHERE id = ? AND host = 'cosense'").bind(String(body.item_id)).first();
          if (itm) {
            await recordLineAuthors(env, itm, title, lines, who, oldText).catch(() => {});
            if (body.tab) await csSetTabPrev(env, itm, title, lines);
            const cp = await csComposePreview(env, itm), mp = csPreview(lines);
            const pv = body.tab ? cp : (cp ? (mp.trim() ? mp.slice(0, 260) + '\n' + cp : cp) : mp);
            if (pv != null) await env.DB.prepare("UPDATE items SET preview = ?, updated_at = ? WHERE id = ?").bind(pv, Date.now(), itm.id).run();
          }
        }
        if (body.item_id && body.log && !body.tab) { const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(String(body.item_id)).first(); if (it) await act(env, actor, 'edit', it); }
        return json({ ok: true, title });
      }
    } catch (e) { return fail(String(e.message || e), 502); }
  }
  if (p === '/api/admin/cosense') {
    if (role !== 'admin') return fail('管理者だけができます', 403);
    const c = sj(await getSetting(env, 'cosense'), {}) || {};
    if (m === 'GET') return json({ project: c.project || '', hasSid: !!c.sid, backup: c.backup !== false, synced_at: c.synced_at || null, error: c.error || null, pages: c.pages || 0 });
    if (m === 'PUT') {
      const b = await req.json().catch(() => ({}));
      const project = String(b.project ?? c.project ?? '').trim().replace(/^https?:\/\/scrapbox\.io\//, '').replace(/\/.*$/, '').slice(0, 80);
      const sid = b.sid ? String(b.sid).trim().replace(/^connect\.sid=/, '') : c.sid;
      const backup = typeof b.backup === 'boolean' ? b.backup : c.backup !== false;
      await setSetting(env, 'cosense', JSON.stringify({ ...c, project, sid, backup, origin: url.origin, hash: null }));
      return json({ ok: true });
    }
    if (m === 'POST') return json(await cosenseSync(env, url.origin, true));
    if (m === 'DELETE') { await env.DB.prepare("DELETE FROM settings WHERE key = 'cosense'").run(); return json({ ok: true }); }
  }
  if (p === '/api/admin/backup') {
    if (role !== 'admin') return fail('管理者だけができます', 403);
    if (m === 'POST') return json(await driveBackup(env, true));
    const b = sj(await getSetting(env, 'backup'), {}) || {};
    return json({ at: b.at || null, error: b.error || null, folder: b.folder || null, n: b.n || 0, pdfs: Object.keys(b.pdfs || {}).length, driveConnected: !!(await getDrive(env))?.refresh_token });
  }
  if (p === '/api/admin/cosense/export' && m === 'GET') {
    if (role !== 'admin') return fail('管理者だけができます', 403);
    const pages = await buildCosense(env, url.origin);
    return new Response(JSON.stringify({ pages }, null, 1), { headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="x-file-backup.json"` } });
  }

  // ---- 付箋への返信 ----
  if (p === '/api/note-replies') {
    await ensureReplies(env);
    const b = m === 'POST' || m === 'PUT' ? await req.json().catch(() => ({})) : {};
    const clean = (s) => String(s || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, 1000);
    let rep = null, kind = String(b.kind || ''), noteId = String(b.note_id || '');
    if (m === 'PUT' || m === 'DELETE') { rep = await env.DB.prepare('SELECT * FROM note_replies WHERE id = ?').bind(String(m === 'PUT' ? b.id || '' : url.searchParams.get('id') || '')).first(); if (!rep) return fail('見つかりません', 404); kind = rep.kind; noteId = rep.note_id; }
    const note = kind === 'doc' ? await env.DB.prepare('SELECT item_id FROM doc_notes WHERE id = ?').bind(noteId).first() : kind === 'pin' ? await env.DB.prepare('SELECT item_id FROM pins WHERE id = ?').bind(noteId).first() : null;
    if (!note) return fail('見つかりません', 404);
    const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(note.item_id).first();
    if (!it) return fail('見つかりません', 404);
    const ac = await access();
    if (!ac.mine(it) || (!ac.canOpen(it) && role !== 'admin')) return fail('🔒 鍵がかかっています', 403);
    if (role === 'reviewer' || !who) return fail('返信できません', 403);
    if (m === 'POST') {
      const body = clean(b.body); if (!body) return fail('内容を入力してください');
      const id = newId(), at = Date.now();
      await env.DB.prepare('INSERT INTO note_replies (id, kind, note_id, at, who_id, who_name, body) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, kind, noteId, at, actor.id, who, body).run();
      await act(env, actor, 'comment', it, `付箋への返信：${body.slice(0, 40)}`).catch(() => {});
      return json({ reply: { id, note_id: noteId, at, edited_at: null, who_id: actor.id, who_name: who, body } });
    }
    if (m === 'PUT') {
      if (rep.who_id !== actor.id) return fail('自分の返信だけ直せます', 403);
      const body = clean(b.body); if (!body) return fail('内容を入力してください');
      const at = Date.now(); await env.DB.prepare('UPDATE note_replies SET body = ?, edited_at = ? WHERE id = ?').bind(body, at, rep.id).run();
      return json({ ok: true, body, edited_at: at });
    }
    if (m === 'DELETE') {
      if (rep.who_id !== actor.id && role !== 'admin') return fail('削除できません', 403);
      await env.DB.prepare('DELETE FROM note_replies WHERE id = ?').bind(rep.id).run(); return json({ ok: true });
    }
  }

  // ---- 画像・PDF の「場所つき付箋」（タップした場所・なぞった範囲に貼る） ----
  if (p === '/api/pins') {
    if (!globalThis.__pins) {
      await env.DB.prepare('CREATE TABLE IF NOT EXISTS pins (id TEXT PRIMARY KEY, item_id TEXT, page INTEGER, x REAL, y REAL, w REAL, h REAL, quote TEXT, body TEXT, who_id TEXT, who_name TEXT, at INTEGER, edited_at INTEGER, ver INTEGER)').run();
      await env.DB.prepare('CREATE INDEX IF NOT EXISTS pins_item ON pins (item_id)').run();
      await env.DB.prepare('ALTER TABLE pins ADD COLUMN mode INTEGER').run().catch(() => {});
      globalThis.__pins = 1;
    }
    const b = m === 'POST' || m === 'PUT' ? await req.json().catch(() => ({})) : {};
    const pin = m === 'PUT' || m === 'DELETE' ? await env.DB.prepare('SELECT * FROM pins WHERE id = ?').bind(String(m === 'PUT' ? b.id || '' : url.searchParams.get('id') || '')).first() : null;
    if ((m === 'PUT' || m === 'DELETE') && !pin) return fail('見つかりません', 404);
    const iid = pin ? pin.item_id : m === 'POST' ? String(b.item_id || '') : String(url.searchParams.get('item_id') || '');
    const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(iid).first();
    if (!it) return fail('見つかりません', 404);
    const ac = await access();
    if (!ac.mine(it) || (!ac.canOpen(it) && role !== 'admin')) return fail('🔒 鍵がかかっています', 403);
    const num = (v) => Math.max(0, Math.min(1, Number(v) || 0));
    const clean = (s, n) => String(s || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
    if (m === 'GET') { const { results } = await env.DB.prepare('SELECT id, page, x, y, w, h, quote, body, who_id, who_name, at, edited_at, ver, mode FROM pins WHERE item_id = ? ORDER BY at').bind(iid).all(); const rp = await repliesFor(env, 'pin', results.map((x) => x.id)); for (const x of results) x.replies = rp[x.id] || []; return json({ pins: results, ver: it.pdf_at || 0 }); }
    if (role === 'reviewer' || !who) return fail('付箋は貼れません', 403);
    if (m === 'POST') {
      const body = clean(b.body, 1000); if (!body) return fail('内容を入力してください');
      const id = newId(), now = Date.now(), ver = Number(b.ver) || it.pdf_at || 0;
      await env.DB.prepare('INSERT INTO pins (id, item_id, page, x, y, w, h, quote, body, who_id, who_name, at, ver, mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)')
        .bind(id, iid, Math.max(0, parseInt(b.page, 10) || 0), num(b.x), num(b.y), num(b.w), num(b.h), clean(b.quote, 600), body, actor.id, who, now, ver).run();
      await act(env, actor, 'comment', it, `付箋：${body.slice(0, 40)}`).catch(() => {});
      return json({ pin: { id, page: Math.max(0, parseInt(b.page, 10) || 0), x: num(b.x), y: num(b.y), w: num(b.w), h: num(b.h), quote: clean(b.quote, 600), body, who_id: actor.id, who_name: who, at: now, edited_at: null, ver, mode: 1 } });
    }
    if (m === 'PUT') {
      if (pin.who_id !== actor.id) return fail('自分の付箋だけ直せます', 403);
      if (b.x != null && b.y != null && b.body == null) {   // 位置の付け直し（画像の映っている範囲に対する割合）
        const x = num(b.x), y = num(b.y); await env.DB.prepare('UPDATE pins SET x = ?, y = ?, mode = 1 WHERE id = ?').bind(x, y, pin.id).run();
        return json({ ok: true, x, y, mode: 1 });
      }
      const body = clean(b.body, 1000); if (!body) return fail('内容を入力してください');
      const at = Date.now(); await env.DB.prepare('UPDATE pins SET body = ?, edited_at = ? WHERE id = ?').bind(body, at, pin.id).run();
      return json({ ok: true, body, edited_at: at });
    }
    if (m === 'DELETE') {
      if (pin.who_id !== actor.id && role !== 'admin') return fail('削除できません', 403);
      await env.DB.prepare('DELETE FROM pins WHERE id = ?').bind(pin.id).run(); await env.DB.prepare("DELETE FROM note_replies WHERE kind = 'pin' AND note_id = ?").bind(pin.id).run().catch(() => {}); return json({ ok: true });
    }
  }

  // ---- 詳細・見た人 ----
  const sub = p.match(/^\/api\/items\/([\w-]+)\/(view|meta|details)$/);
  if (sub) {
    const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(sub[1]).first();
    if (!it) return fail('見つかりません', 404);
    const ac = await access();
    if (!ac.mine(it) || (!ac.canOpen(it) && role !== 'admin')) return fail('🔒 鍵がかかっています', 403);
    if (sub[2] === 'view' && m === 'POST') {
      if (role === 'reviewer' || !who) return json({ ok: true });
      const now = Date.now();
      // アルバムから見たものは「最近」に出さない（use_at はアルバム以外から見たときだけ更新する）
      const use = url.searchParams.get('from') === 'album' ? null : now;
      await env.DB.prepare('INSERT INTO views (item_id, who, first_at, last_at, n, use_at) VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT(item_id, who) DO UPDATE SET last_at = excluded.last_at, n = views.n + 1, use_at = COALESCE(excluded.use_at, views.use_at)').bind(it.id, who, now, now, use).run();
      return json({ ok: true });
    }
    if (sub[2] === 'meta' && m === 'POST') { await setMeta(env, it.id, await req.json().catch(() => ({}))); return json({ ok: true }); }
    if (sub[2] === 'details' && m === 'GET') {
      const { results: views } = await env.DB.prepare('SELECT who, first_at, last_at, n FROM views WHERE item_id = ? ORDER BY last_at DESC LIMIT 200').bind(it.id).all();
      const path = it.parent_id ? await breadcrumb(env, it.parent_id) : [];
      const album = !path.length && it.parent_id ? await env.DB.prepare('SELECT name FROM albums WHERE id = ?').bind(it.parent_id).first() : null;
      const { results: albums } = await env.DB.prepare('SELECT a.name FROM album_items ai JOIN albums a ON a.id = ai.album_id WHERE ai.item_id = ?').bind(it.id).all();
      return json({ item: ac.present(it), views, place: album ? 'アルバム「' + album.name + '」' : [it.owner ? 'マイドライブ' : 'ハイパードライブ', ...path.map((x) => x.name)].join(' › '), albums: albums.map((a) => a.name) });
    }
  }

  // ---- ゴミ箱 ----
  if (p === '/api/trash' && m === 'GET') {
    const ac = await access();
    const { results } = await env.DB.prepare('SELECT t.*, ti.data FROM trash t LEFT JOIN trash_items ti ON ti.item_id = t.id ORDER BY t.deleted_at DESC LIMIT 300').all();
    const now = Date.now();
    const items = results.filter((t) => ac.mine(sj(t.data, null))).map((t) => {
      const top = sj(t.data, null) || { id: t.id, name: t.name, type: t.type };
      const out = ac.present({ ...top });
      out.trash = { by: t.deleted_by, at: t.deleted_at, n: t.n, days_left: Math.max(0, Math.ceil((t.deleted_at + TRASH_DAYS * 86400e3 - now) / 86400e3)), can: role === 'admin' || ac.canOpen(top) };
      return out;
    });
    return json({ items, days: TRASH_DAYS });
  }
  const trm = p.match(/^\/api\/trash\/([\w-]+)(\/restore)?$/);
  if (trm && ((m === 'POST' && trm[2]) || (m === 'DELETE' && !trm[2]))) {
    const t = await env.DB.prepare('SELECT t.*, ti.data FROM trash t LEFT JOIN trash_items ti ON ti.item_id = t.id WHERE t.id = ?').bind(trm[1]).first();
    if (!t) return fail('ゴミ箱に見つかりません', 404);
    const top = sj(t.data, null) || { id: t.id, name: t.name, type: t.type };
    const ac = await access();
    if (role !== 'admin' && (!ac.mine(top) || !ac.canOpen(top))) return fail('🔒 鍵がかかっているので操作できません', 403);
    if (m === 'POST') {
      const r = await restoreTrash(env, t.id);
      if (!r) return fail('元に戻せませんでした', 500);
      await env.DB.prepare("DELETE FROM activity WHERE item_id = ? AND action = 'delete'").bind(r.id).run().catch(() => {});
      return json({ ok: true, item: ac.present(r) });
    }
    const out = await purgeTrash(env, t.id, who, bg);
    await act(env, actor, 'purge', top, out.n > 1 ? `中の ${out.n - 1} 件も` : null);
    return json({ ok: true, ...out });
  }

  // ---- アプリの説明（だれでも読める・管理者が書ける） ----
  if (p === '/api/about' && m === 'GET') {
    return json({ text: (await getSetting(env, 'about')) ?? null, updated: Number(await getSetting(env, 'about_at')) || null });
  }
  if (p === '/api/about' && m === 'PUT') {
    if (role !== 'admin') return fail('管理者だけが書けます', 403);
    const body = await req.json().catch(() => ({}));
    const text = String(body.text ?? '').slice(0, 30000);
    await setSetting(env, 'about', text);
    await setSetting(env, 'about_at', String(Date.now()));
    return json({ ok: true });
  }

  const itemMatch = p.match(/^\/api\/items\/([\w-]+)$/);
  if (itemMatch) {
    const id = itemMatch[1];
    const item = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(id).first();
    if (!item) return fail('見つかりません', 404);

    const ac = await access();
    if (!ac.mine(item)) return fail('見つかりません', 404);
    const opened = ac.canOpen(item);
    if (m === 'GET') {
      const home = item.parent_id ? await env.DB.prepare('SELECT id FROM albums WHERE id = ?').bind(item.parent_id).first() : null;
      return json({ item: ac.present(item), album_home: home?.id || null });
    }
    if (!ac.mine(item) || (!opened && role !== 'admin')) return fail('🔒 鍵がかかっているので変更できません', 403);
    if (m === 'PATCH') {
      const body = await req.json();
      // フォルダの色（#rrggbb）。null で元の色に戻す
      if (body.color !== undefined && item.type === 'folder') {
        const c = body.color === null ? null : /^#[0-9a-f]{6}$/i.test(String(body.color)) ? String(body.color).toLowerCase() : undefined;
        if (c === undefined) return fail('色の指定がおかしいです');
        await env.DB.prepare('UPDATE items SET color = ? WHERE id = ?').bind(c, id).run();
        if (Object.keys(body).length === 1) return json({ ok: true, color: c });
      }
      if (body.vis !== undefined) {
        // 鍵（公開範囲）を変えられるのは、追加した人と管理者だけ
        if (item.added_by !== who && role !== 'admin') return fail('公開範囲は追加した人だけが変えられます', 403);
        const vf = body.vis ? visFrom((k) => body[k], ac.groups) : null;
        await env.DB.prepare('UPDATE items SET vis = ?, vis_group = ?, vis_names = ? WHERE id = ?').bind(vf?.vis || null, vf?.vis_group || null, vf?.vis_names || null, item.id).run();
        await act(env, actor, 'lock', item, vf ? visLabel({ ...item, ...vf }, ac.groups) : '全員');
      }
      if (body.shared !== undefined) {
        // 共有：選んだ人は、このフォルダ（もの）から下だけを見られる。決められるのは持ち主（追加した人）と管理者
        if ((item.owner || item.added_by) !== who && !(role === 'admin' && !item.owner)) return fail('共有は持ち主だけが変えられます', 403);
        const before = sj(item.shared || '[]', []) || [];
        const names = [...new Set((Array.isArray(body.shared) ? body.shared : []).map((n) => cleanName(n, 40)).filter((n) => n && n !== who))].slice(0, 50);
        await env.DB.prepare('UPDATE items SET shared = ? WHERE id = ?').bind(names.length ? JSON.stringify(names) : null, id).run();
        const added = names.filter((n) => !before.includes(n));
        if (added.length) await act(env, actor, 'share', item, JSON.stringify(added));
        else if (before.some((n) => !names.includes(n))) await act(env, actor, 'unshare', item, JSON.stringify(before.filter((n) => !names.includes(n))));
      }
      let youtube = null, drive = null;
      if (body.name !== undefined) {
        const name = cleanName(body.name, item.type === 'folder' ? 80 : (item.type === 'video' ? 100 : item.type === 'file' ? 200 : 120));
        if (!name) return fail('名前を入力してください');
        await env.DB.prepare('UPDATE items SET name = ? WHERE id = ?').bind(name, id).run();
        const shared = name !== item.name && (item.type === 'video' ? !!(await env.DB.prepare("SELECT 1 FROM items WHERE type = 'video' AND youtube_id = ? AND id != ?").bind(item.youtube_id, item.id).first()) : await sharedRef(env, item));
        if (item.type === 'video' && name !== item.name && !shared) youtube = await syncYoutubeTitle(env, item, name);
        if (item.type === 'file' && item.host === 'gdrive' && name !== item.name && !shared) {
          // 拡張子（.pdf など）が消えると開けなくなるので、元の拡張子を残す
          const dname = extOf(name) ? name : name + extOf(item.name);
          const r = await driveFetch(env, `drive/v3/files/${encodeURIComponent(item.host_id)}?fields=id`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: dname }) }).catch(() => null);
          drive = r?.ok ? 'updated' : 'error';
        }
        if (item.host === 'audiocom' && name !== item.name && !shared) await acFetch(env, '/v1/audio/update?id=' + encodeURIComponent(item.host_id), { method: 'PATCH', body: JSON.stringify({ title: name.replace(/\.[A-Za-z0-9]{1,5}$/, '') }) }).catch(() => null);
        if (name !== item.name) await act(env, actor, 'rename', { ...item, name }, item.name);
      }
      if (body.pinned !== undefined) {
        await env.DB.prepare('UPDATE items SET pinned_at = ? WHERE id = ?').bind(body.pinned ? Date.now() : null, id).run();
        // ピン留めは履歴に残さない
      }
      if (body.parent_id !== undefined) {
        const parent = normParent(body.parent_id);
        if (!(await folderExists(env, parent))) return fail('移動先のフォルダが見つかりません', 404);
        if (ac.blockOf(parent)) return fail('鍵のかかったフォルダには移動できません', 403);
        const subs = item.type === 'folder' ? await descendants(env, id) : [id];
        if (item.type === 'folder' && parent && subs.includes(parent)) {
          return fail('フォルダをその中に移動することはできません');
        }
        // ハイパードライブ ⇄ マイドライブ：中身ごと持ち主を付け替える（マイドライブには自分が追加したものだけ）
        const destOwner = parent ? (await env.DB.prepare('SELECT owner FROM items WHERE id = ?').bind(parent).first())?.owner || null : body.parent_id === 'me' ? who : null;
        const prevOwner = item.owner || null;
        if (destOwner !== (item.owner || null)) {
          if (destOwner && destOwner !== who) return fail('移動できません', 403);
          for (let k = 0; k < subs.length; k += 80) {
            const ch = subs.slice(k, k + 80), ph = ch.map(() => '?').join(',');
            if (destOwner && (await env.DB.prepare(`SELECT 1 FROM items WHERE id IN (${ph}) AND IFNULL(added_by, '') != ? LIMIT 1`).bind(...ch, who).first())) return fail('ほかの人が追加したものはマイドライブに入れられません', 403);
          }
          for (let k = 0; k < subs.length; k += 80) {
            const ch = subs.slice(k, k + 80);
            await env.DB.prepare(`UPDATE items SET owner = ? WHERE id IN (${ch.map(() => '?').join(',')})`).bind(destOwner, ...ch).run();
          }
          item.owner = destOwner;
        }
        await env.DB.prepare('UPDATE items SET parent_id = ? WHERE id = ?').bind(parent, id).run();
        if (item.type === 'folder' && (item.parent_id || null) !== parent) await env.DB.prepare('UPDATE items SET pos = ? WHERE id = ?').bind(await nextPos(env, parent), id).run();
        if ((item.parent_id || null) !== parent || prevOwner !== (destOwner || null)) {
          const dest = parent ? (await env.DB.prepare('SELECT name FROM items WHERE id = ?').bind(parent).first())?.name : item.owner ? 'マイドライブ' : 'ハイパードライブ';
          await act(env, actor, 'move', item, dest || '');
        }
      }
      await env.DB.prepare('UPDATE items SET updated_at = ? WHERE id = ?').bind(Date.now(), id).run();
      return json({ item: ac.present(await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(id).first()), youtube, drive });
    }

    if (m === 'DELETE') {
      const n = await moveToTrash(env, item, who);
      await act(env, actor, 'delete', item, n > 1 ? `中の ${n - 1} 件も` : null);
      return json({ deleted: n, trashed: true });
    }
  }

  return fail('Not found', 404);
}

// ---- LINE などに貼る共有リンク：/s/<id> ----
// LINE のプレビュー用に名前と小さい画像を出して、すぐアプリのその項目へ移る。
// 鍵つきのもの（入っているフォルダの鍵も含む）は名前も画像も出さない。
async function sharePage(env, url) {
  const id = (url.pathname.match(/^\/s\/([\w-]{6,40})$/) || [])[1];
  let target = id ? `/#/go/${id}` : '/';
  let title = 'X-FILE', image = `${url.origin}/icon-512.png`, desc = 'X-FILE で開く';
  if (id) {
    const it = await env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(id).first();
    const al = it ? null : await env.DB.prepare('SELECT * FROM albums WHERE id = ?').bind(id).first();
    if (it) {
      let open = !it.vis && !it.owner, cur = it.parent_id;
      for (let i = 0; open && cur && i < 60; i++) {
        const f = await env.DB.prepare('SELECT vis, parent_id FROM items WHERE id = ?').bind(cur).first();
        if (!f) break;
        if (f.vis) open = false;
        cur = f.parent_id;
      }
      if (open) {
        title = it.name;
        desc = ({ folder: 'フォルダ', video: '動画', image: '画像', file: it.host === 'audiocom' ? '音源' : 'ファイル' })[it.type] + '・X-FILE で開く';
        if (it.thumb_url && /^https:/.test(it.thumb_url)) image = it.thumb_url;
      } else { title = 'X-FILE（鍵つき）'; }
    } else if (al) { title = al.name; desc = 'アルバム・X-FILE で開く'; target = `/#/a/${id}`; }
  }
  const e = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const html = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${e(title)}</title><meta property="og:title" content="${e(title)}"><meta property="og:description" content="${e(desc)}">
<meta property="og:image" content="${e(image)}"><meta property="og:type" content="website"><meta property="og:site_name" content="X-FILE">
<meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${e(target)}"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style>body{background:#111317;color:#e9ebf0;font:16px -apple-system,sans-serif;display:grid;place-items:center;height:100vh;margin:0}</style></head>
<body><a href="${e(target)}" style="color:#7b9bff">X-FILE で開く</a><script>location.replace(${JSON.stringify(target)})</script></body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'x-robots-tag': 'noindex' } });
}

// ---- 管理者：YouTube チャンネルとの連携（審査通過後に一度だけ行う） ----
async function oauth(req, env, url) {
  const redirectUri = `${url.origin}/oauth/callback`;
  // audio.com：初回にこのアプリを登録して、PKCE つきで連携する
  if (url.pathname === '/oauth/audio/start') {
    if ((await verifyToken(env, url.searchParams.get('token')))?.role !== 'admin') return new Response('管理者のパスワードでログインしてから開いてください', { status: 403 });
    const redirect = `${url.origin}/oauth/audio/callback`;
    let c = sj(await getSetting(env, 'audio_client'), null);
    if (!c?.client_id || c.redirect !== redirect) {
      const r = await fetch(AC + '/auth/client', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ client_name: 'X-FILE', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: 'public' }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.client_id) { await writeLog(env, 'system', 'server', 'audio-register ' + r.status, JSON.stringify(d).slice(0, 400)); return new Response('音源の保存先にアプリを登録できませんでした（' + r.status + '）', { status: 502 }); }
      c = { client_id: d.client_id, client_secret: d.client_secret || null, redirect };
      await setSetting(env, 'audio_client', JSON.stringify(c));
    }
    const verifier = b64u(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const ts = String(Date.now());
    await setSetting(env, 'audio_pkce', JSON.stringify({ ts, verifier }));
    const state = `${ts}.${await hmac(env.TOKEN_SECRET, 'audio:' + ts)}`;
    const auth = new URL(AC + '/auth/authorize');
    auth.search = new URLSearchParams({ response_type: 'code', client_id: c.client_id, redirect_uri: redirect, scope: 'public', state, code_challenge: challenge, code_challenge_method: 'S256' });
    return Response.redirect(auth.toString(), 302);
  }
  if (url.pathname === '/oauth/audio/callback') {
    const back = (msg, st = 200) => new Response('<meta charset="utf-8"><meta name="viewport" content="width=device-width"><p style="font:16px sans-serif;padding:24px">' + msg + '</p><p style="padding:0 24px"><a href="/">アプリに戻る</a></p>', { status: st, headers: { 'content-type': 'text/html; charset=utf-8' } });
    const [ts, sig] = (url.searchParams.get('state') || '').split('.');
    const pk = sj(await getSetting(env, 'audio_pkce'), {});
    if (!ts || !sig || pk.ts !== ts || Date.now() - Number(ts) > 10 * 60e3 || !safeEqual(sig, await hmac(env.TOKEN_SECRET, 'audio:' + ts))) return back('連携の有効期限が切れました。やり直してください。', 400);
    if (url.searchParams.get('error')) return back('連携がキャンセルされました。', 400);
    const c = sj(await getSetting(env, 'audio_client'), {});
    const r = await fetch(AC + '/auth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: url.searchParams.get('code') || '', redirect_uri: c.redirect, client_id: c.client_id, code_verifier: pk.verifier, ...(c.client_secret ? { client_secret: c.client_secret } : {}) }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.access_token) { await writeLog(env, 'system', 'server', 'audio-token ' + r.status, JSON.stringify(d).slice(0, 400)); return back('連携に失敗しました（' + r.status + '）', 400); }
    await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind('audio_pkce').run();
    // ユーザー名（音源のページの URL に使う）を、自分の音源の一覧から読む
    let username = '';
    try { const lr = await fetch(AC + '/v1/audio/list?per-page=1', { headers: { authorization: `Bearer ${d.access_token}` } }); const lj = await lr.json(); username = (Array.isArray(lj) ? lj : lj.items || lj.data || [])[0]?.username || ''; } catch {}
    await setSetting(env, 'audio_account', JSON.stringify({ refresh_token: d.refresh_token || null, access_token: d.access_token, exp: Date.now() + (Number(d.expires_in) || 3600) * 1000, username, added_at: Date.now() }));
    if (!d.refresh_token) await writeLog(env, 'system', 'server', 'audio-no-refresh', 'refresh_token がありません');
    return back('音源の保存先（audio.com）を連携しました。アプリに戻ってください。');
  }
  if (url.pathname === '/oauth/start') {
    if ((await verifyToken(env, url.searchParams.get('token')))?.role !== 'admin') return new Response('管理者のパスワードでログインしてから開いてください', { status: 403 });
    if (!env.GOOGLE_CLIENT_ID) return new Response('GOOGLE_CLIENT_ID が設定されていません', { status: 500 });
    const ts = String(Date.now());
    const kind = url.searchParams.get('for') === 'drive' ? 'drive' : 'yt';
    const state = `${ts}.${kind}.${await hmac(env.TOKEN_SECRET, 'oauth:' + ts + ':' + kind)}`;
    const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    auth.search = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri, response_type: 'code',
      scope: kind === 'drive' ? 'openid email https://www.googleapis.com/auth/drive.file' : 'openid email https://www.googleapis.com/auth/youtube.force-ssl', access_type: 'offline', prompt: 'consent select_account', state,
    });
    return Response.redirect(auth.toString(), 302);
  }
  if (url.pathname === '/oauth/callback') {
    const [ts, kind, sig] = (url.searchParams.get('state') || '').split('.');
    if (!ts || !sig || !['yt', 'drive'].includes(kind) || Date.now() - Number(ts) > 10 * 60 * 1000 || !safeEqual(sig, await hmac(env.TOKEN_SECRET, 'oauth:' + ts + ':' + kind))) {
      return new Response('連携の有効期限が切れました。やり直してください。', { status: 400 });
    }
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: url.searchParams.get('code') || '', client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri, grant_type: 'authorization_code',
      }),
    });
    const data = await r.json();
    if (!r.ok || !data.refresh_token) return new Response('連携に失敗しました: ' + (data.error_description || data.error || 'refresh_token がありません'), { status: 400 });
    // どの Google アカウントか（メールアドレス）を id_token から読む
    let email = '';
    try { email = JSON.parse(atob(data.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || ''; } catch {}
    if (!email) return new Response('アカウントのメールアドレスを取得できませんでした', { status: 400 });
    const back = (msg) => new Response('<meta charset="utf-8"><meta name="viewport" content="width=device-width"><p style="font:16px sans-serif;padding:24px">' + msg + '</p><p style="padding:0 24px"><a href="/">アプリに戻る</a></p>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (kind === 'drive') {
      // ドライブに「X-FILE」フォルダを作って、その中に保存していく
      const old = await getDrive(env);
      let folderId = old && normEmail(old.email) === normEmail(email) ? old.folder_id : null;
      if (!folderId) {
        const fr = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
          method: 'POST', headers: { authorization: `Bearer ${data.access_token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'X-FILE', mimeType: 'application/vnd.google-apps.folder' }),
        });
        const ft = await fr.json().catch(() => ({}));
        if (!fr.ok) return back('Google ドライブにフォルダを作れませんでした（' + fr.status + '）。Google Cloud で「Google Drive API」が有効になっているか確認してください。');
        folderId = ft.id;
      }
      await setSetting(env, 'drive_account', JSON.stringify({ email, refresh_token: data.refresh_token, folder_id: folderId, added_at: Date.now() }));
      return back('Google ドライブ（' + String(email).replace(/[<>&"]/g, '') + '）を連携しました。ファイルはドライブの「X-FILE」フォルダに入ります。');
    }
    const ch = await fetchChannel(data.access_token);
    const { list, def } = await getAccounts(env);
    // 1つの Google アカウントに複数のチャンネルがあることもあるので、チャンネルごとに1件として扱う
    const same = (a) => (ch.channel_id && a.channel_id ? a.channel_id === ch.channel_id : normEmail(a.email) === normEmail(email));
    const others = list.filter((a) => !same(a) && a.id !== 'legacy');
    const existing = list.find(same);
    const acc = { id: existing?.id || newId(), email, ...ch, refresh_token: data.refresh_token, added_at: Date.now() };
    const next = [...others, acc];
    await saveAccounts(env, next, next.some((a) => a.id === def) ? def : acc.id);
    return new Response('<meta charset="utf-8"><meta name="viewport" content="width=device-width"><p style="font:16px sans-serif;padding:24px">YouTube チャンネル「' + String(ch.channel_title || email).replace(/[<>&"]/g, '') + '」を追加しました。アプリに戻ってください。</p><p style="padding:0 24px"><a href="/">アプリに戻る</a></p>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
  return new Response('Not found', { status: 404 });
}

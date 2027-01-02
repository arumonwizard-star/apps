// Alien Lab（Mac アプリ）
//  画面は ui/index.html（Light Operator と同じもの）。新しい版は GitHub から自動で取り込む。
//  プロジェクトは .alienlab ファイル。ダブルクリックでそのプロジェクトのオペ画面が開く。
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, session, shell, net, screen, clipboard } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { Readable } = require('stream');
const { spawn, execFile, execFileSync } = require('child_process');
const Remote = require('./remote');

const SMOKE = process.argv.includes('--smoke'); // 動作確認用（CI）
const REPO_RAW = 'https://raw.githubusercontent.com/arumonwizard-star/apps/main/light-operator/public/alien/';
const RELEASE = 'https://github.com/arumonwizard-star/apps/releases/download/alien-lab/';
const UI_FILES = ['index.html', 'remote.html', 'cam.html', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const EXT = 'alienlab';

protocol.registerSchemesAsPrivileged([{ scheme: 'alien', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, codeCache: true } }]);
app.setName('Alien Lab');

let BUILD_NO = 0; try { BUILD_NO = +require('./package.json').alienBuild || 0; } catch {}
// 本番中にアプリが休止・間引きされないように（フェードが飛ぶのを防ぐ）
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns'); // スマホカメラと LAN 内で直接つながるように
app.commandLine.appendSwitch('disable-renderer-backgrounding'); app.commandLine.appendSwitch('disable-background-timer-throttling'); app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.whenReady().then(() => { try { require('electron').powerSaveBlocker.start('prevent-app-suspension'); } catch {} });
const IS_MAC = process.platform === 'darwin', IS_WIN = process.platform === 'win32';
const sfs = (w, on) => IS_MAC ? w.setSimpleFullScreen(on) : w.setFullScreen(on);
const isSfs = (w) => IS_MAC ? w.isSimpleFullScreen() : w.isFullScreen();
const USER = () => app.getPath('userData');
const LOGF = () => path.join(USER(), 'alienlab.log');
function log(...a) { const line = `[${new Date().toISOString()}] ${a.join(' ')}\n`; try { fs.appendFileSync(LOGF(), line); } catch {} try { fs.appendFileSync(path.join(os.homedir(), 'Applications/.apps-updater/alienlab.log'), line); } catch {} if (SMOKE) process.stdout.write(line); }

// ---------- 画面（UI）の場所と自動更新 ----------
const verOf = (html) => { const m = /const VERSION = '([\d.]+)'/.exec(html || ''); return m ? m[1] : '0'; };
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
const BUNDLED = path.join(__dirname, 'ui');
const CACHE = () => path.join(USER(), 'ui');
let uiDir = BUNDLED;
function chooseUI() {
  try {
    const b = verOf(fs.readFileSync(path.join(BUNDLED, 'index.html'), 'utf8'));
    const c = verOf(fs.readFileSync(path.join(CACHE(), 'index.html'), 'utf8'));
    if (newer(c, b) && UI_FILES.every((f) => fs.existsSync(path.join(CACHE(), f)))) uiDir = CACHE();
  } catch {}
  log('UI', uiDir === BUNDLED ? 'bundled' : 'cache', verOf(fs.readFileSync(path.join(uiDir, 'index.html'), 'utf8')));
}
const API_RAW = 'https://api.github.com/repos/arumonwizard-star/apps/contents/light-operator/public/alien/';
// 更新をその場で入れ替えるのは「直してすぐ届いた」ときだけ（チャットで直している最中）。
// 時間がたってから届いた更新（ネットにつながっていなかった等）は、次に開いたときに入る
const FRESH_MS = 8 * 60 * 1000; // 画面の更新は直して数十秒で届く。それより遅れたものはその場では入れ替えない
// 通信が途中で止まっても（Wi-Fi を切り替えた等）待ち続けないように、時間を区切る
const tfetch = (u, o = {}, ms = 30000) => { const ac = new AbortController(); setTimeout(() => ac.abort(), ms); return net.fetch(u, { ...o, signal: ac.signal }); };
async function uiCommitTime() { try { const r = await tfetch('https://api.github.com/repos/arumonwizard-star/apps/commits?path=light-operator/public/alien/index.html&per_page=1', { headers: { 'User-Agent': 'AlienLab' }, cache: 'no-store' }); if (!r.ok) return 0; const j = await r.json(); return Date.parse(j[0].commit.committer.date) || 0; } catch { return 0; } }
let uiLiveOK = false;
let uiEtag = '', uiBusy = false, uiBusyT = 0;
// GitHub API は raw と違って配信キャッシュが無く、ETag で変化なしなら 304（無料）。数秒で最新を拾える
// いちばん先に Alien Lab の公開先（Cloudflare）から取る：直して 1 分以内に届き、GitHub のような回数制限や 5 分の配信キャッシュがない
const WEB_UI = 'https://alien-lab.arumonwizard.workers.dev/';
async function getUIFile(f, etag, gh) {
  if (gh) { try { const r = await tfetch(REPO_RAW + encodeURIComponent(f) + '?t=' + Date.now(), { cache: 'no-store' }, 15000); return r.ok ? { r, etag: '' } : null; } catch { return null; } }  // クラウドの配信が止まっているときの予備：GitHub から直接
  try {
    const wp = f === 'index.html' ? '' : f.endsWith('.html') ? f.slice(0, -5) : f;
    const r = await tfetch(WEB_UI + wp + '?t=' + Date.now(), { headers: etag && etag.startsWith('w:') ? { 'If-None-Match': etag.slice(2) } : {}, cache: 'no-store' }, 15000);
    if (r.status === 304) return { same: true };
    const ct = r.headers.get('content-type') || '';
    if (r.ok && (f.endsWith('.html') ? ct.includes('text/html') : !ct.includes('text/html'))) { const e = r.headers.get('etag'); return { r, etag: e ? 'w:' + e : '' }; }
  } catch {}
  if (etag && etag.startsWith('w:')) etag = '';
  const h = { Accept: 'application/vnd.github.raw+json', 'User-Agent': 'AlienLab' }; if (etag) h['If-None-Match'] = etag;
  try { const r = await tfetch(API_RAW + encodeURIComponent(f) + '?ref=main', { headers: h, cache: 'no-store' }); if (r.status === 304) return { same: true }; if (r.ok) return { r, etag: r.headers.get('etag') || '' }; } catch {}
  const r = await tfetch(REPO_RAW + encodeURIComponent(f) + '?t=' + Date.now(), { cache: 'no-store' }); return r.ok ? { r, etag: '' } : null;
}
let uiGhT = 0;
async function updateUI() {
  if (uiBusy && Date.now() - uiBusyT < 90000) return; if (await anyShow()) return; uiBusy = true; uiBusyT = Date.now();
  try {
    const cur = verOf(fs.readFileSync(path.join(uiDir, 'index.html'), 'utf8')); let gh = false;
    let g = await getUIFile('index.html', uiEtag); let html = g && !g.same ? await g.r.text() : ''; let v = html ? verOf(html) : '';
    if (html && html.includes('</html>')) uiEtag = g.etag;
    if (!(html && html.includes('</html>') && newer(v, cur)) && Date.now() - uiGhT > 60000) {  // クラウドに新しい版がないときは、1分に1回 GitHub も見る（クラウドの配信に失敗していても届くように）
      uiGhT = Date.now(); const g2 = await getUIFile('index.html', '', true); const h2 = g2 ? await g2.r.text() : ''; const v2 = h2 ? verOf(h2) : '';
      if (h2.includes('</html>') && newer(v2, cur)) { html = h2; v = v2; gh = true; log('UI を GitHub から', v2); } }
    if (!html || !html.includes('</html>') || !newer(v, cur)) return;
    const tmp = path.join(USER(), 'ui.tmp'); await fsp.rm(tmp, { recursive: true, force: true }); await fsp.mkdir(tmp, { recursive: true });
    await fsp.writeFile(path.join(tmp, 'index.html'), html);
    for (const f of UI_FILES.slice(1)) { const x = await getUIFile(f, '', gh); if (!x || !x.r) return; await fsp.writeFile(path.join(tmp, f), Buffer.from(await x.r.arrayBuffer())); }
    await fsp.rm(CACHE(), { recursive: true, force: true }); await fsp.rename(tmp, CACHE());
    uiDir = CACHE(); const bm = /const BUILT_AT = (\d+)/.exec(html), bt = bm ? +bm[1] : 0; uiLiveOK = bt > 0 && Math.abs(Date.now() - bt) < FRESH_MS; log('UI を更新', v, uiLiveOK ? '（すぐ反映）' : '（次に開いたときに反映）'); if (uiLiveOK) setTimeout(liveTick, 100);
  } catch (e) { log('UI 更新できず', e.message); } finally { uiBusy = false; }
}

// ---------- アプリ本体の自動更新（終了したときに入れ替える） ----------
let pendingApp = null, shellWarned = false, shellBusy = false;
function bundlePath() { return IS_WIN ? path.dirname(app.getPath('exe')) : path.resolve(app.getPath('exe'), '../../..'); }
// 大きい配布ファイルが途中で切れても、続きから取り直す
async function download(url, file) {
  let got = 0; await fsp.writeFile(file, Buffer.alloc(0));
  for (let t = 0; t < 12; t++) {
    try {
      const r = await net.fetch(url, { headers: got ? { Range: `bytes=${got}-` } : {}, cache: 'no-store' });
      if (!(r.ok || r.status === 206)) throw new Error('HTTP ' + r.status);
      if (got && r.status !== 206) { got = 0; await fsp.writeFile(file, Buffer.alloc(0)); }
      const total = got + (+r.headers.get('content-length') || 0);
      const rd = r.body.getReader(); const fh = await fsp.open(file, 'a');
      try { for (;;) { const { done, value } = await rd.read(); if (done) break; await fh.write(value); got += value.length; } } finally { await fh.close(); }
      if (!total || got >= total) return got;
    } catch (e) { log('ダウンロード中断、続きから', got, e.message); await new Promise((r) => setTimeout(r, 1500)); }
  }
  throw new Error('ダウンロードを完了できず');
}
async function anyShow() { for (const d of docs.values()) { if (d.win.isDestroyed()) continue; try { if (await d.win.webContents.executeJavaScript("typeof mode!=='undefined'&&mode==='show'")) return true; } catch {} } return false; }
async function updateShell() {
  try {
    if (await anyShow()) return; // SHOW 中は本体の更新を落とすことも含めて何もしない
    const bp = bundlePath();
    if (!app.isPackaged || bp.includes('/AppTranslocation/') || bp.startsWith('/Volumes/')) { if (!shellWarned) { shellWarned = true; log('本体の自動更新できない場所で起動中（~/Applications か /Applications に置いて開き直してください）', bp); } return; }
    try { fs.accessSync(IS_WIN ? bp : path.dirname(bp), fs.constants.W_OK); } catch { if (!shellWarned) { shellWarned = true; log('本体の置き場所に書き込めず自動更新できない', bp); } return; }
    const r = await tfetch(RELEASE + (IS_WIN ? 'latest-win.json' : 'latest.json'), { cache: 'no-store' }); if (!r.ok) return;
    const j = await r.json(); const jb = +j.build || 0; if (!jb || jb <= BUILD_NO) return;
    if (swapping || shellBusy || (pendingApp && jb <= (pendingApp.build || 0))) return;
    shellBusy = true;
    try {
      const dir = path.join(USER(), 'update-' + (j.build || j.version)); try { await fsp.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} await fsp.mkdir(dir, { recursive: true });
      const zip = path.join(dir, 'app.zip'); await download(RELEASE + (j.file || (IS_WIN ? 'Alien-Lab-win.zip' : 'Alien-Lab.zip')), zip);
      let nb;
      if (IS_WIN) {
        fs.mkdirSync(path.join(dir, 'new'), { recursive: true });
        await new Promise((res, rej) => { const p = spawn('tar.exe', ['-xf', zip, '-C', path.join(dir, 'new')], { windowsHide: true }); p.on('exit', (c) => c === 0 ? res() : rej(new Error('tar ' + c))); p.on('error', rej); });
        nb = path.join(dir, 'new'); if (!fs.existsSync(path.join(nb, 'Alien Lab.exe'))) { log('新しいアプリが壊れているため見送り', j.version); return; }
      } else {
        await new Promise((res, rej) => { const p = spawn('/usr/bin/ditto', ['-x', '-k', zip, path.join(dir, 'new')]); p.on('exit', (c) => c === 0 ? res() : rej(new Error('ditto ' + c))); });
        nb = path.join(dir, 'new', 'Alien Lab.app');
        if (!fs.existsSync(path.join(nb, 'Contents/MacOS'))) return;
        const vr = await new Promise((res) => execFile('/usr/bin/codesign', ['--verify', '--deep', nb], (e) => res(!e)));
        if (!vr) { log('新しいアプリの署名が不正のため見送り', j.version); return; }
      }
      try { await fsp.rm(zip, { force: true }); } catch {}
      const live = false; /* 本体の入れ替えは組み立てに時間がかかるので、その場ではしない（終了したとき・次に開いたときに入る） */ const oldP = pendingApp; pendingApp = { version: j.ver || j.version, build: jb, path: nb, live }; log('新しいアプリを用意', j.ver || j.version, '（次に開いたときに入れ替え）');
      if (oldP) { try { await fsp.rm(IS_WIN ? path.dirname(oldP.path) : path.dirname(path.dirname(oldP.path)), { recursive: true, force: true }); } catch {} }
    } finally { shellBusy = false; }
  } catch (e) { log('アプリ更新を確認できず', e.message); }
}
let relaunchAfter = false, swapping = false, fsNext = null;
function applyShellUpdate() {
  if (!pendingApp || swapping) return; swapping = true;
  const bp = bundlePath(), nb = pendingApp.path, pid = process.pid;
  if (pendingApp.relaunchOnly && !relaunchAfter) { swapping = false; return; }
  if (pendingApp.relaunchOnly) { spawn('/bin/bash', ['-c', `while kill -0 ${pid} 2>/dev/null; do sleep 0.3; done; sleep 0.5; open ${JSON.stringify(bp)}`], { detached: true, stdio: 'ignore' }).unref(); log('終了後に開き直し', pendingApp.version); return; }
  if (IS_WIN) {
    const ps = `$ErrorActionPreference='SilentlyContinue'; while (Get-Process -Id ${pid}) { Start-Sleep -Milliseconds 500 }; Start-Sleep -Seconds 1; robocopy '${nb}' '${bp}' /E /R:10 /W:1 /NFL /NDL /NJH /NJS | Out-Null; ${relaunchAfter ? `Start-Process -FilePath '${path.join(bp, 'Alien Lab.exe')}'` : ''}`;
    spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    log('終了後にアプリを入れ替え', pendingApp.version); return;
  }
  const sh = `while kill -0 ${pid} 2>/dev/null; do sleep 0.5; done
B=${JSON.stringify(bp)}; N=${JSON.stringify(nb)}
rm -rf "$B.new" "$B.old"
/usr/bin/ditto "$N" "$B.new" && /usr/bin/codesign --verify --deep "$B.new" 2>/dev/null && mv "$B" "$B.old" && mv "$B.new" "$B" && rm -rf "$B.old" || { rm -rf "$B.new"; [ -d "$B" ] || mv "$B.old" "$B"; }
xattr -dr com.apple.quarantine "$B" 2>/dev/null
${relaunchAfter ? 'sleep 1; open "$B"' : ''}
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$B" 2>/dev/null; true`;
  spawn('/bin/bash', ['-c', sh], { detached: true, stdio: 'ignore' }).unref();
  log('終了後にアプリを入れ替え', pendingApp.version);
}

// ---------- ⌘Q なしで更新を反映（何も再生していないときだけ） ----------
const SNAP_JS = `(()=>{ try{ if(running.size||pending.length||(typeof mode!=='undefined'&&mode==='show')) return null; const m=[]; for(const [n,v] of media.entries()) if(v&&v.path) m.push([n,v.path]); return JSON.stringify({text:JSON.stringify(projectData()),name:settings.projectName||'',dirty:!!dirty,media:m}); }catch(e){ return null; } })()`;
async function snapDoc(d) { try { const r = await d.win.webContents.executeJavaScript(SNAP_JS); return r ? JSON.parse(r) : null; } catch { return null; } }
let liveBusy = false;
async function liveTick() {
  if (liveBusy || quitting) return; liveBusy = true;
  try {
    const cur = verOf(fs.readFileSync(path.join(uiDir, 'index.html'), 'utf8'));
    const list = [...docs.values()].filter((d) => !d.win.isDestroyed());
    // 1) 画面（UI）だけの更新 … その場で読み直す
    for (const d of list) {
      if (uiLiveOK && d.ver && newer(cur, d.ver)) {
        const st = await snapDoc(d); if (!st) continue;
        d.initial = { ...d.initial, text: st.text, name: st.name || d.initial.name, dirty: st.dirty, media: Object.fromEntries(st.media), sample: false };
        d.ver = null; log('画面を読み直し', cur); d.win.webContents.reloadIgnoringCache();
      }
    }
    // 1.5) 置き場所の本体だけ新しくなっていて、動いているのが古い本体のまま → 開き直すだけ
    if (!pendingApp && !swapping && app.isPackaged && IS_MAC) { try { const pl = fs.readFileSync(path.join(bundlePath(), 'Contents', 'Info.plist'), 'utf8'); const mv = /CFBundleShortVersionString<\/key>\s*<string>([^<]+)</.exec(pl); if (mv && mv[1] !== app.getVersion()) { pendingApp = { version: mv[1], build: 0, path: null, relaunchOnly: true, live: process.uptime() < 40 }; log('置き場所の本体が新しいので開き直す', mv[1], pendingApp.live ? '（今すぐ）' : '（次に開いたとき）'); } } catch {} }
    // 2) アプリ本体の更新 … 全部のウィンドウが静かなときに入れ替えて開き直す
    if (pendingApp && !pendingApp.live) { /* 終了したときに入れ替える */ }
    else if (pendingApp && !list.length && !swapping) { log('ウィンドウなし（ホーム画面のみ）のため本体を入れ替えて開き直し', pendingApp.version); relaunchAfter = true; app.quit(); }
    else if (pendingApp && list.length) {
      const sts = []; for (const d of list) { const st = await snapDoc(d); if (!st) { sts.length = 0; break; } sts.push([d, st]); }
      if (sts.length === list.length) {
        // 未保存のプロジェクトがあるときは入れ替えない（保存したあとに入れ替える）
        for (const [d, st] of sts) { try { fs.mkdirSync(RECOVER(), { recursive: true }); fs.writeFileSync(path.join(RECOVER(), 'swap-' + d.id + '.json'), JSON.stringify({ path: d.path, json: st.text, dirty: !!st.dirty })); } catch {} d.force = true; }
        log('アプリを入れ替えて開き直し', pendingApp.version); relaunchAfter = true; app.quit();
      }
    }
  } catch (e) { log('自動反映できず', e.message); }
  liveBusy = false;
}

// ---------- 素材・画面の配信（alien://app/…） ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.bmp': 'image/bmp',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.aif': 'audio/aiff', '.aiff': 'audio/aiff', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.caf': 'audio/x-caf',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska' };
async function serveFile(file, req) {
  let st; try { st = await fsp.stat(file); } catch { return new Response('not found', { status: 404 }); }
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const range = req.headers.get('range'); const size = st.size;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range); let start = m && m[1] ? +m[1] : 0, end = m && m[2] ? +m[2] : size - 1;
    if (!m[1] && m[2]) { start = Math.max(0, size - +m[2]); end = size - 1; }
    end = Math.min(end, size - 1); if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })), { status: 206, headers: { 'Content-Type': type, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes' } });
  }
  return new Response(Readable.toWeb(fs.createReadStream(file)), { status: 200, headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' } });
}
function registerProtocol() {
  protocol.handle('alien', (req) => {
    const u = new URL(req.url);
    if (u.pathname.startsWith('/media/')) return serveFile(decodeURIComponent(u.pathname.slice(7)), req);
    const f = path.join(uiDir, path.normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, ''));
    if (!f.startsWith(uiDir)) return new Response('forbidden', { status: 403 });
    return serveFile(f, req);
  });
}

// ---------- プロジェクト（ウィンドウ1つ = プロジェクト1つ） ----------
const docs = new Map(); // webContents.id -> {win, path, dirty, initial, id, kids}
let lastActive = null, docSeq = 0;
const STATE = () => path.join(USER(), 'state.json');
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE(), 'utf8')); } catch { return {}; } };
const writeState = (o) => { try { fs.writeFileSync(STATE(), JSON.stringify({ ...readState(), ...o })); } catch {} };
const nameOf = (p) => path.basename(p).replace(/\.alienlab(\.json)?$/i, '').replace(/\.json$/i, '');
const RECOVER = () => path.join(USER(), 'recovery');

async function findMedia(dir, names, depth = 3) {
  const found = {}; const want = new Set(names);
  async function walk(d, k) { if (!want.size || k > depth) return; let es; try { es = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) { if (e.name.startsWith('.')) continue; const p = path.join(d, e.name);
      if (e.isFile() && want.has(e.name)) { found[e.name] = p; want.delete(e.name); } else if (e.isDirectory() && !e.name.endsWith('.app')) await walk(p, k + 1); } }
  await walk(dir, 0); return found;
}
async function resolveMedia(file, data) {
  const dir = path.dirname(file), out = {}, missing = [];
  for (const [name, m] of Object.entries((data && data.media) || {})) {
    const cands = [m && m.rel && path.resolve(dir, m.rel), m && m.path, path.join(dir, name), path.join(dir, 'media', name)].filter(Boolean);
    const hit = cands.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } });
    if (hit) out[name] = hit; else missing.push(name);
  }
  if (missing.length) Object.assign(out, await findMedia(dir, missing));
  return out;
}
function autoFile(p) { try { if (p && fs.statSync(p).isDirectory()) return path.join(p, 'autosave.json'); } catch {} return null; }
async function openPath(file) {
  file = path.resolve(file);
  for (const d of docs.values()) if (d.path === file) { d.win.show(); d.win.focus(); return; }
  let text, legacy = false; try { const st = await fsp.stat(file); if (st.isDirectory()) text = await fsp.readFile(path.join(file, 'project.json'), 'utf8'); else { text = await fsp.readFile(file, 'utf8'); legacy = true; } } catch (e) { log('開けない', file, e.message); return; }
  let restored = false; { const af = autoFile(file); try { if (af && fs.existsSync(af) && fs.statSync(af).mtimeMs > fs.statSync(path.join(file, 'project.json')).mtimeMs) { const t2 = await fsp.readFile(af, 'utf8'); JSON.parse(t2); text = t2; restored = true; log('自動保存から復元', file); } } catch {} }
  let data = null; try { data = JSON.parse(text); } catch {}
  const media = await resolveMedia(file, data);
  stampIcon(file); if (isProjectFolder(file)) stampFolder(path.dirname(file));
  const w = createWindow({ path: file, text, media, name: nameOf(file), dirty: restored });
  // 古い単一ファイルは、開いたらパッケージ（スペースキーで中身が見える形）に変換する
  if (legacy) setTimeout(() => { try { if (!w.isDestroyed()) w.webContents.executeJavaScript('saveProject(false)').catch(() => {}); } catch {} }, 6000);
}
// プロジェクトファイルにだけ「書類」アイコンを直接つける（Finder がアプリのアイコンのままにしないため）
const BK_MARK = ' バックアップ ';
const isBackup = (f) => path.basename(f).includes(BK_MARK);
const isProjectFolder = (f) => !isBackup(f) && path.basename(path.dirname(f)) === nameOf(f);
function stampIcon(file) {
  if (process.platform !== 'darwin' || SMOKE) return;
  const kind = isBackup(file) ? 'backup.icns' : 'alienlab.icns';
  const icns = app.isPackaged ? path.join(process.resourcesPath, kind) : path.join(__dirname, 'build', kind);
  if (!fs.existsSync(icns)) return;
  const js = 'function run(a){ ObjC.import("AppKit"); var i=$.NSImage.alloc.initWithContentsOfFile(a[0]); return $.NSWorkspace.sharedWorkspace.setIconForFileOptions(i,a[1],0); }';
  try { execFile('osascript', ['-l', 'JavaScript', '-e', js, icns, file], { timeout: 8000 }, () => {}); } catch {}
}
function stampFolder(dir) {
  if (process.platform !== 'darwin' || SMOKE) return;
  const icns = app.isPackaged ? path.join(process.resourcesPath, 'folder.icns') : path.join(__dirname, 'build', 'folder.icns');
  if (!fs.existsSync(icns)) return;
  const js = 'function run(a){ ObjC.import("AppKit"); var i=$.NSImage.alloc.initWithContentsOfFile(a[0]); return $.NSWorkspace.sharedWorkspace.setIconForFileOptions(i,a[1],0); }';
  try { execFile('osascript', ['-l', 'JavaScript', '-e', js, icns, dir], { timeout: 8000 }, () => {}); } catch {}
}
// プロジェクトを閉じたら、そのプロジェクトの出力（プロジェクターの黒画面）も必ず消す
function killKids(d) { for (const k of [...d.kids]) { try { if (!k.isDestroyed()) { k.setAlwaysOnTop(false); try { sfs(k, false); } catch {} k.destroy(); } } catch {} } d.kids.clear(); }
function createWindow(initial) {
  closeHome();
  const id = ++docSeq;
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 980, minHeight: 620, show: false, backgroundColor: '#1e1e1e',
    ...(IS_MAC ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 12, y: 8 } } : { autoHideMenuBar: true }),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, spellcheck: false },
  });
  const d = { win, id, path: initial.path || null, dirty: false, initial, kids: new Set() };
  const wcId = win.webContents.id;
  docs.set(wcId, d); lastActive = d;
  if (d.path) { win.setRepresentedFilename(d.path); app.addRecentDocument(d.path); writeState({ last: d.path }); addRecent(d.path); closeHome(); }
  win.webContents.on('will-prevent-unload', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler((det) => { const o = { backgroundColor: '#000000', autoHideMenuBar: true }; const ft = String((det && det.features) || ''); if (/alfs=1/.test(ft)) { const g = (k) => { const m = new RegExp(k + '=(-?\\d+)').exec(ft); return m ? +m[1] : null; }; const x = g('left'), y = g('top'), w = g('width'), h = g('height'); if (x != null && y != null && w && h) { Object.assign(o, { x, y, width: w, height: h, frame: false, hasShadow: false, enableLargerThanScreen: true, fullscreenable: false, roundedCorners: false });  /* 出力窓の角を丸めない（左上などに背景が少し見えていた） */ fsNext = { x, y, w, h }; } } if (det && det.frameName === 'alienlab-textstyle') { o.parent = win; o.backgroundColor = '#262626'; o.minimizable = false; o.fullscreenable = false; } return { action: 'allow', overrideBrowserWindowOptions: o }; });
  win.webContents.on('did-create-window', (child, det) => { child.webContents.on('will-prevent-unload', (e) => e.preventDefault());
    try { const fb = child.getBounds(); log('子ウィンドウ', (det && det.frameName) || '', JSON.stringify(fb), 'fs=' + (fsNext ? 1 : 0)); if (!fsNext && det && /^alienlab-output-/.test(det.frameName || '')) { const dp = screen.getDisplayNearestPoint({ x: fb.x + Math.round(fb.width / 2), y: fb.y + Math.round(fb.height / 2) }); if (dp.id !== screen.getPrimaryDisplay().id) fsNext = { x: dp.bounds.x, y: dp.bounds.y, w: dp.bounds.width, h: dp.bounds.height }; } } catch {}
    if (fsNext) { const fn = fsNext; fsNext = null; try { const disp = screen.getDisplayNearestPoint({ x: fn.x + Math.round(fn.w / 2), y: fn.y + Math.round(fn.h / 2) }); const fit = () => { try { if (child.isDestroyed()) return; child.setAlwaysOnTop(true, 'screen-saver'); child.setBounds(disp.bounds); if (!IS_MAC) { sfs(child, true); child.setBounds(disp.bounds); } child.moveTop(); } catch {} }; fit(); child.once('ready-to-show', fit); setTimeout(fit, 400); setTimeout(fit, 1500); child.show(); } catch (e) { log('出力の全画面化に失敗', e.message); } } d.kids.add(child); child.on('closed', () => d.kids.delete(child)); });
  win.on('focus', () => { lastActive = d; });
  win.once('ready-to-show', () => { if (!SMOKE) win.show(); });
  win.on('close', (e) => {
    if (!(d.dirty && !d.force)) { killKids(d); return; }
    if (d.dirty && !d.force) {
      e.preventDefault();
      const r = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['保存', '保存しない', 'キャンセル'], defaultId: 0, cancelId: 2, message: d.path ? nameOf(d.path) : '無題' });
      if (r === 0) win.webContents.send('al:menu', 'saveThenClose');
      else if (r === 1) { d.force = true; win.close(); }
      else { quitting = false; clearTimeout(quitTimer); }
    }
  });
  win.on('closed', () => { killKids(d); docs.delete(wcId); clearRecovery(d); if (lastActive === d) lastActive = [...docs.values()].filter((x) => !x.win.isDestroyed()).pop() || null; if (!docs.size) for (const w of BrowserWindow.getAllWindows()) { if (w !== homeWin && !w.isDestroyed()) { try { w.setAlwaysOnTop(false); w.destroy(); } catch {} } }
    if (!docs.size && ready && !quitting && !SMOKE) { if (IS_MAC) setTimeout(() => { if (!docs.size && !quitting) showHome(); }, 200); else showHome(); } });
  win.webContents.on('render-process-gone', (e, det) => { log('画面が落ちた', det.reason, det.exitCode);
    // 落ちたら直前の状態（自動保存）から即座に開き直す。窓は閉じない
    if (win.isDestroyed() || det.reason === 'clean-exit') return;
    try { const f = path.join(RECOVER(), d.id + '.json'); if (fs.existsSync(f)) { const j = JSON.parse(fs.readFileSync(f, 'utf8')); if (j.json) d.initial = { ...d.initial, text: j.json, dirty: true, sample: false }; } } catch {}
    d.ver = null; setTimeout(() => { if (!win.isDestroyed()) { log('画面を開き直し（落ちたあと）'); win.webContents.reload(); } }, 200); });
  win.webContents.on('console-message', (e) => { const m = e.message || ''; if (SMOKE || /error|^camcap/i.test(m)) log('console', m); });
  win.webContents.on('did-finish-load', () => win.webContents.executeJavaScript('VERSION').then((v) => { d.ver = v; log('画面の版', v, 'UI元', uiDir === BUNDLED ? 'bundled' : 'cache'); }).catch(() => {}));
  win.loadURL('alien://app/index.html');
  return win;
}
const docOf = (e) => docs.get(e.sender.id);
function clearRecovery(d) { try { fs.rmSync(path.join(RECOVER(), d.id + '.json'), { force: true }); } catch {} }

function withRelative(json, file) {
  const data = JSON.parse(json); const dir = path.dirname(file);
  for (const m of Object.values(data.media || {})) if (m && m.path) m.rel = path.relative(dir, m.path).split(path.sep).join('/');
  return data;
}
// プロジェクトは「パッケージ」（Logic の .logicx と同じ）：project.json と、スペースキー用の画面写真(QuickLook)が入る
async function writeProject(file, text, win) {
  let st = null; try { st = await fsp.stat(file); } catch {}
  let legacyTmp = null;
  if (st && !st.isDirectory()) { legacyTmp = file + '.legacy'; await fsp.rename(file, legacyTmp); }
  try {
    await fsp.mkdir(path.join(file, 'QuickLook'), { recursive: true });
    await writeAtomic(path.join(file, 'project.json'), text);
  } catch (e) { if (legacyTmp) { try { await fsp.rm(file, { recursive: true, force: true }); await fsp.rename(legacyTmp, file); } catch {} } throw e; }
  if (legacyTmp) { try { await fsp.rm(legacyTmp, { force: true }); } catch {} }
  try {
    if (win && !win.isDestroyed() && !SMOKE) {
      const img = await win.webContents.capturePage(); const sz = img.getSize();
      if (sz.width > 10) { await fsp.writeFile(path.join(file, 'QuickLook', 'Preview.png'), img.resize({ width: Math.min(1600, sz.width) }).toPNG()); await fsp.writeFile(path.join(file, 'QuickLook', 'Thumbnail.png'), img.resize({ width: 512 }).toPNG()); }
    }
  } catch (e) { log('プレビュー写真を作れない', e.message); }
}
async function writeAtomic(file, text) { const tmp = file + '.saving'; await fsp.writeFile(tmp, text); await fsp.rename(tmp, file); }
async function doSave(d, json, saveAs, name) {
  let file = d.path;
  if (!file || saveAs) {
    const r = await dialog.showSaveDialog(d.win, { buttonLabel: '保存', nameFieldLabel: '名前', defaultPath: path.join(file ? path.dirname(path.dirname(file)) : app.getPath('documents'), (name || '無題').replace(/[\\/:*?"<>|]/g, '_')), properties: ['createDirectory'] });
    if (r.canceled || !r.filePath) return { ok: false };
    const base = path.basename(r.filePath).replace(/\.alienlab(\.json)?$/i, '');
    let dir = path.dirname(r.filePath);
    if (path.basename(dir) !== base) { dir = path.join(dir, base); } // 名前のフォルダを作り、その中にプロジェクトを入れる（バックアップも同じ場所に並ぶ）
    await fsp.mkdir(dir, { recursive: true });
    stampFolder(dir);
    file = path.join(dir, base + '.' + EXT);
  }
  const data = withRelative(json, file); data.name = nameOf(file);
  await writeProject(file, JSON.stringify(data, null, 1), d.win);
  stampIcon(file);
  d.path = file; d.dirty = false; d.win.setDocumentEdited(false); d.win.setRepresentedFilename(file); app.addRecentDocument(file); writeState({ last: file }); addRecent(file); clearRecovery(d); { const af = autoFile(file); if (af) try { fs.rmSync(af, { force: true }); } catch {} }
  log('保存', file);
  autoBackup(file, data, d.win).catch((err) => log('自動バックアップ失敗', err.message));
  return { ok: true, path: file, name: nameOf(file) };
}
// 保存のたびに、10分以上あいていれば「Backup」フォルダに日時つきで複製を残す（新しい50個を残す）
const lastAutoBk = new Map();
async function autoBackup(file, data, win) {
  if (SMOKE) return;
  const dir = path.join(path.dirname(file), 'Backup'); const now = Date.now();
  if (now - (lastAutoBk.get(file) || 0) < 10 * 60 * 1000) return;
  await fsp.mkdir(dir, { recursive: true });
  let list = []; try { list = (await fsp.readdir(dir)).filter((n) => n.endsWith('.' + EXT)).map((n) => ({ n, t: fs.statSync(path.join(dir, n)).mtimeMs })).sort((a, b) => b.t - a.t); } catch {}
  if (!lastAutoBk.has(file) && list[0] && now - list[0].t < 10 * 60 * 1000) { lastAutoBk.set(file, list[0].t); return; }
  lastAutoBk.set(file, now);
  const st = new Date(); const pad = (x) => String(x).padStart(2, '0'); const nm = nameOf(file);
  const folder = path.join(dir, `${nm}${BK_MARK}${st.getFullYear()}-${pad(st.getMonth() + 1)}-${pad(st.getDate())} ${pad(st.getHours())}${pad(st.getMinutes())}${pad(st.getSeconds())}.${EXT}`);
  const copy = JSON.parse(JSON.stringify(data));
  for (const m of Object.values(copy.media || {})) if (m && m.path) m.rel = path.relative(dir, m.path).split(path.sep).join('/');
  copy.name = nameOf(folder); await writeProject(folder, JSON.stringify(copy, null, 1), win); try { stampIcon(folder); } catch {}
  for (const old of list.slice(49)) { try { fs.rmSync(path.join(dir, old.n), { recursive: true, force: true }); } catch {} }
  log('自動バックアップ', folder);
}

ipcMain.on('al:initial', (e) => { const d = docOf(e); e.returnValue = d ? d.initial : null; });
ipcMain.on('al:version', (e) => { e.returnValue = app.getVersion(); });
ipcMain.handle('al:save', async (e, json, saveAs, name) => { const d = docOf(e); if (!d) return { ok: false }; try { return await doSave(d, json, saveAs, name); } catch (err) { log('保存失敗', err.message); return { ok: false, error: err.message }; } });
ipcMain.handle('al:open', async (e) => {
  const d = docOf(e); const r = await dialog.showOpenDialog(d ? d.win : undefined, { properties: IS_MAC ? ['openFile', 'multiSelections'] : ['openDirectory', 'multiSelections'], filters: [{ name: 'Alien Lab', extensions: [EXT, 'json'] }] });
  if (!r.canceled) for (const f of r.filePaths) await openPath(f);
});
ipcMain.handle('al:new', () => { createWindow({}); });
ipcMain.handle('al:backup', async (e, json, name) => {
  const d = docOf(e); if (!d) return { ok: false };
  try {
    if (!d.path) { const s = await doSave(d, json, false, name); if (!s.ok) return s; }
    const stamp = new Date(); const pad = (n) => String(n).padStart(2, '0');
    const nm = nameOf(d.path), folder = path.join(path.dirname(d.path), `${nm}${BK_MARK}${stamp.getFullYear()}-${pad(stamp.getMonth() + 1)}-${pad(stamp.getDate())} ${pad(stamp.getHours())}${pad(stamp.getMinutes())}${pad(stamp.getSeconds())}.${EXT}`);
    await fsp.mkdir(path.dirname(folder), { recursive: true });
    // 素材は複製しない（容量がかさばるため）。元の場所を指したままにする。バックアップ自体も開けるプロジェクト
    const data = JSON.parse(json); let n = 0;
    for (const m of Object.values(data.media || {})) if (m && m.path) { m.rel = path.relative(path.dirname(folder), m.path).split(path.sep).join('/'); n++; }
    data.name = nameOf(folder); await writeProject(folder, JSON.stringify(data, null, 1), d.win);
    stampIcon(folder);
    // 本体も保存しておく
    await doSave(d, json, false, name);
    log('バックアップ', folder, `素材 ${n}`);
    return { ok: true, path: folder, name: nm };
  } catch (err) { log('バックアップ失敗', err.message); return { ok: false, error: err.message }; }
});
ipcMain.handle('al:folder', async (e) => {
  const d = docOf(e); const r = await dialog.showOpenDialog(d ? d.win : undefined, { properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const out = {}; let count = 0;
  async function walk(dir, k) { if (k > 5 || count > 20000) return; let es; try { es = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const x of es) { if (x.name.startsWith('.')) continue; const p = path.join(dir, x.name); if (x.isFile()) { count++; if (!out[x.name]) out[x.name] = p; } else if (x.isDirectory() && !x.name.endsWith('.app')) await walk(p, k + 1); } }
  await walk(r.filePaths[0], 0); return out;
});
function fitFs(win, b) {
  try { if (!win || win.isDestroyed()) return false;
    const disp = screen.getDisplayNearestPoint({ x: Math.round(b.x + b.w / 2), y: Math.round(b.y + b.h / 2) });
    const fit = () => { try { if (win.isDestroyed()) return; win.setAlwaysOnTop(true, 'screen-saver'); if (IS_MAC) { /* Mac の全画面機能はメイン画面の Dock・メニューバーまで隠すので使わず、窓を画面ぴったりに置く */ if (isSfs(win)) sfs(win, false); win.setBounds(disp.bounds); } else { if (isSfs(win)) sfs(win, false); win.setBounds(disp.bounds); sfs(win, true); win.setBounds(disp.bounds); } win.moveTop(); } catch (err) { log('全画面化に失敗', err.message); } };
    fit(); setTimeout(fit, 500); log('出力窓を全画面化', disp.label || '', JSON.stringify(disp.bounds)); return true;
  } catch (err) { log('fitFs', err.message); return false; }
}
ipcMain.on('al:fsme', (e, b) => { fitFs(BrowserWindow.fromWebContents(e.sender), b); });
ipcMain.handle('al:fsby', (e, key, b) => { const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && String(x.getTitle()).includes(key)); if (!w) { log('出力窓が見つからない', key); return false; } return fitFs(w, b); });
ipcMain.handle('al:displays', () => { const pr = screen.getPrimaryDisplay().id; return screen.getAllDisplays().map((q) => ({ id: q.id, label: q.label || '', x: q.bounds.x, y: q.bounds.y, w: q.bounds.width, h: q.bounds.height, primary: q.id === pr })); });
ipcMain.handle('al:rec', async (e, buf, name) => {
  const d = docOf(e); try { const dir = d && d.path ? path.join(path.dirname(d.path), 'Recordings') : path.join(app.getPath('userData'), 'Recordings'); await fsp.mkdir(dir, { recursive: true });
    const fn = path.join(dir, String(name || 'rec.webm').replace(/[\\/:]/g, '_')); await fsp.writeFile(fn, Buffer.from(buf)); return fn; } catch (err) { log('録音の保存に失敗', err.message); return ''; }
});
ipcMain.on('al:dirty', (e, v) => { const d = docOf(e); if (d) { d.dirty = !!v; d.win.setDocumentEdited(!!v); } });
ipcMain.on('al:recovery', (e, json) => {
  const d = docOf(e); if (!d) return; const f = path.join(RECOVER(), d.id + '.json');
  const af = autoFile(d.path);
  try { if (!json) { fs.rmSync(f, { force: true }); if (af) fs.rmSync(af, { force: true }); return; } fs.mkdirSync(RECOVER(), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ path: d.path, json })); } catch {}
  // 突然落ちたとき用：プロジェクトの中にも自動保存（保存すると消える）
  if (af) { try { fs.writeFileSync(af + '.tmp', json); fs.renameSync(af + '.tmp', af); } catch {} }
});
ipcMain.on('al:close', (e) => { const d = docOf(e); if (d) { d.force = true; d.win.close(); if (quitting) setTimeout(() => app.quit(), 50); } });

// ---------- スマホ連携 ----------
const camWait = new Map(); let camSeq = 0;
const remote = new Remote({ uiDir: () => uiDir, log, certDir: () => USER(), onCmd: (m) => { const d = lastActive; if (d && !d.win.isDestroyed()) d.win.webContents.send('al:rcmd', m); },
  onCamOffer: (o) => new Promise((res, rej) => { const d = lastActive; if (!d || d.win.isDestroyed()) return rej(new Error('no window')); const rid = ++camSeq;
    const t = setTimeout(() => { camWait.delete(rid); rej(new Error('timeout')); }, 10000); camWait.set(rid, (a) => { clearTimeout(t); camWait.delete(rid); a && a.sdp ? res(a) : rej(new Error('no answer')); });
    d.win.webContents.send('al:camOffer', { ...o, rid }); }) });
ipcMain.on('al:camAnswer', (e, rid, a) => { const f = camWait.get(rid); if (f) f(a); });
ipcMain.handle('al:rinfo', async () => { await remote.ready; return remote.info(); });
ipcMain.handle('al:sharing', async () => { try { await shell.openExternal('x-apple.systempreferences:com.apple.Sharing-Settings.extension'); } catch {} return true; });
ipcMain.handle('al:rstate', async (e, body) => { const d = docOf(e); if (d !== lastActive) return { phones: remote.phones() }; return remote.state(body); });
ipcMain.on('al:rframe', (e, buf) => { const d = docOf(e); if (d === lastActive) remote.frame(Buffer.from(buf)); });

// ---------- メニュー ----------
async function copyDiag() {
  let tail = ''; try { tail = fs.readFileSync(LOGF(), 'utf8').split('\n').slice(-150).join('\n'); } catch {}
  let ui = ''; try { const d = lastActive; if (d && !d.win.isDestroyed()) ui = await d.win.webContents.executeJavaScript('JSON.stringify({ver:typeof VERSION!=="undefined"?VERSION:"",cams:(settings.cameras||[]).map(c=>({n:c.name,on:c.online,t:c.type})),outs:(settings.outputs||[]).map(o=>({n:o.name,s:o.screen||""})),screens:typeof SCREENS!=="undefined"?SCREENS:[],cues:(function(){let n=0;try{walkAll(()=>n++)}catch(e){}return n})(),logs:(LOG||[]).slice(-60)})'); } catch (e) { ui = 'UI取得失敗 ' + e.message; }
  const txt = ['=== Alien Lab 診断情報 ===', `本体 ${app.getVersion()} / Electron ${process.versions.electron} / macOS ${os.release()} ${process.arch}`, `場所 ${bundlePath()}`, `ディスプレイ ${JSON.stringify(screen.getAllDisplays().map((q) => ({ l: q.label, b: q.bounds, s: q.scaleFactor })))}`, `UI ${ui}`, '--- ログ(末尾150行) ---', tail].join('\n');
  clipboard.writeText(txt); log('診断情報をコピー');
}
const send = (cmd) => { const w = BrowserWindow.getFocusedWindow(); const d = (w && !w.isDestroyed() && docs.get(w.webContents.id)) || lastActive; if (d && !d.win.isDestroyed()) d.win.webContents.send('al:menu', cmd); };
function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Alien Lab', submenu: [{ role: 'about', label: 'Alien Lab について' }, { type: 'separator' }, { label: '設定…', accelerator: 'CmdOrCtrl+,', click: () => send('settings') }, { type: 'separator' }, { role: 'hide', label: 'Alien Lab を隠す' }, { role: 'hideOthers', label: 'ほかを隠す' }, { role: 'unhide', label: 'すべてを表示' }, { type: 'separator' }, { role: 'quit', label: 'Alien Lab を終了' }] },
    { label: 'ファイル', submenu: [
      { label: '新規', accelerator: 'CmdOrCtrl+N', click: () => { createWindow({}); closeHome(); } },
      { label: '開く…', accelerator: 'CmdOrCtrl+O', click: async () => { const r = await dialog.showOpenDialog({ properties: IS_MAC ? ['openFile', 'multiSelections'] : ['openDirectory', 'multiSelections'], filters: [{ name: 'Alien Lab', extensions: [EXT, 'json'] }] }); if (!r.canceled) for (const f of r.filePaths) await openPath(f); } },
      { role: 'recentDocuments', label: '最近使った項目', submenu: [{ role: 'clearRecentDocuments', label: 'メニューを消去' }] },
      { type: 'separator' },
      { role: 'close', label: '閉じる' },
      { label: '保存', accelerator: 'CmdOrCtrl+S', click: () => send('save') },
      { label: '別名で保存…', accelerator: 'Shift+CmdOrCtrl+S', click: () => send('saveAs') },
      { label: 'バックアップ', accelerator: 'Alt+CmdOrCtrl+B', click: () => send('backup') },
    ] },
    { label: '編集', submenu: [{ role: 'undo', label: '取り消す' }, { role: 'redo', label: 'やり直す' }, { type: 'separator' }, { role: 'cut', label: 'カット' }, { role: 'copy', label: 'コピー' }, { role: 'paste', label: 'ペースト' }, { role: 'selectAll', label: 'すべてを選択' }] },
    { label: '表示', submenu: [{ role: 'togglefullscreen', label: 'フルスクリーン' }, { type: 'separator' }, { role: 'toggleDevTools', label: '開発者ツール' }] },
    { role: 'windowMenu', label: 'ウインドウ' },
    { label: 'ヘルプ', submenu: [{ label: '診断情報をコピー', accelerator: 'Alt+CmdOrCtrl+D', click: () => copyDiag() }] },
  ]));
}

// ---------- 起動 ----------
const pendingOpen = [];
let ready = false, quitting = false, quitTimer = null;
app.on('open-file', (e, file) => { e.preventDefault(); if (ready) openPath(file); else pendingOpen.push(file); });
app.on('activate', () => { if (!docs.size && ready) startDocs(); });
app.on('before-quit', () => {
  quitting = true; clearTimeout(quitTimer);
  for (const d of docs.values()) killKids(d);
  // 何かが閉じるのを邪魔しても、確認待ち（未保存）がなければ数秒で必ず終了する
  quitTimer = setTimeout(() => { if (quitting && ![...docs.values()].some((x) => x.dirty && !x.force)) { log('強制終了（閉じ待ち）'); try { applyShellUpdate(); remote.close(); } catch {} app.exit(0); } }, 4000);
});
app.on('window-all-closed', () => { if (SMOKE || (!IS_MAC && !(homeWin && !homeWin.isDestroyed()))) app.quit(); });
app.on('will-quit', () => { applyShellUpdate(); remote.close(); });


// ---------- ホーム画面（何も開かれていないときだけ） ----------
let homeWin = null;
const addRecent = (p) => { try { const l = (readState().recent || []).filter((x) => x !== p); l.unshift(p); writeState({ recent: l.slice(0, 30) }); } catch {} };
function closeHome() { try { if (homeWin && !homeWin.isDestroyed()) homeWin.close(); } catch {} }
function showHome() {
  if (homeWin && !homeWin.isDestroyed()) { homeWin.show(); homeWin.focus(); return; }
  homeWin = new BrowserWindow({ width: 720, height: 520, minWidth: 560, minHeight: 380, show: false, backgroundColor: '#1e1e1e', title: 'Alien Lab', ...(IS_MAC ? { titleBarStyle: 'hiddenInset' } : { autoHideMenuBar: true }), fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, 'home-preload.js'), contextIsolation: true, sandbox: true, spellcheck: false } });
  homeWin.once('ready-to-show', () => { if (!SMOKE) homeWin.show(); });
  homeWin.on('closed', () => { homeWin = null; });
  homeWin.loadFile(path.join(__dirname, 'home.html'));
}
ipcMain.handle('home:recent', () => {
  const out = []; const seen = new Set(); const st = readState();
  for (const p of [...(st.recent || []), ...(st.last ? [st.last] : [])]) {
    if (seen.has(p)) continue; seen.add(p);
    // 実際に中身（project.json）があるものだけ。ゴミ箱の中や、消したあとに残った空のフォルダは出さない
    if (/\/\.Trash\//.test(p)) continue;
    try { const s = fs.statSync(p); let ok = s.isFile() && s.size > 0; if (s.isDirectory()) { try { ok = fs.statSync(path.join(p, 'project.json')).size > 0; } catch { ok = false; } } if (ok) out.push({ path: p, name: nameOf(p), dir: path.dirname(p).replace(app.getPath('home'), '~'), mtime: s.mtimeMs }); } catch {}
  }
  return out;
});
ipcMain.handle('home:open', async (e, p) => { await openPath(p); });
// 一覧から外す（ファイルは消さない）
ipcMain.handle('home:forget', (e, p) => { const st = readState(); writeState({ recent: (st.recent || []).filter((x) => x !== p), ...(st.last === p ? { last: null } : {}) }); return true; });
ipcMain.handle('home:new', () => { createWindow({}); closeHome(); });
ipcMain.handle('home:dialog', async () => { const r = await dialog.showOpenDialog(homeWin, { properties: IS_MAC ? ['openFile', 'multiSelections'] : ['openDirectory', 'multiSelections'], filters: [{ name: 'Alien Lab', extensions: [EXT, 'json'] }] }); if (!r.canceled) for (const f of r.filePaths) await openPath(f); });
ipcMain.handle('home:version', () => { try { return verOf(fs.readFileSync(path.join(uiDir, 'index.html'), 'utf8')); } catch { return app.getVersion(); } });

async function startDocs() {
  if (pendingOpen.length) { for (const f of pendingOpen.splice(0)) await openPath(f); return; }
  // 落ちたときの続き
  let rec = []; try { rec = fs.readdirSync(RECOVER()).filter((f) => f.endsWith('.json')); } catch {}
  for (const f of rec) {
    try { const r = JSON.parse(fs.readFileSync(path.join(RECOVER(), f), 'utf8')); fs.rmSync(path.join(RECOVER(), f), { force: true });
      let media = {}; try { media = r.path ? await resolveMedia(r.path, JSON.parse(r.json)) : {}; } catch {}
      const w = createWindow({ path: r.path, text: r.json, media, name: r.path ? nameOf(r.path) : '無題', dirty: r.dirty !== false }); log(String(f).startsWith('swap-') ? '更新後に開き直し' : '復旧', r.path || '無題');
    } catch {}
  }
  if (docs.size) return;
  if (SMOKE) { createWindow({ sample: true }); return; }
  showHome(); writeState({ launched: true });
}

// 自動更新できない場所（ダウンロードのまま・ディスクイメージ・書き込めない場所）で開かれたら、
// ~/Applications に自分を置いてそちらで開き直す。入れ直しを人にさせないため。
function relocateIfNeeded() {
  try {
    if (!IS_MAC || !app.isPackaged || SMOKE) return false;
    const bp = bundlePath(), dest = path.join(os.homedir(), 'Applications', 'Alien Lab.app');
    if (bp === dest) return false;
    let writable = true; try { fs.accessSync(path.dirname(bp), fs.constants.W_OK); } catch { writable = false; }
    if (writable && !bp.includes('/AppTranslocation/') && !bp.startsWith('/Volumes/')) return false;
    const buildOf = (b) => { for (const r of ['app.asar', 'app']) { try { return +JSON.parse(fs.readFileSync(path.join(b, 'Contents', 'Resources', r, 'package.json'), 'utf8')).alienBuild || 0; } catch {} } return -1; };
    const db = fs.existsSync(dest) ? buildOf(dest) : -1;
    if (db < BUILD_NO) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const tmp = dest + '.new'; try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
      execFileSync('/usr/bin/ditto', [bp, tmp]);
      try { execFileSync('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', tmp]); } catch {}
      if (fs.existsSync(dest)) { try { fs.rmSync(dest + '.old', { recursive: true, force: true }); } catch {} fs.renameSync(dest, dest + '.old'); }
      fs.renameSync(tmp, dest); try { fs.rmSync(dest + '.old', { recursive: true, force: true }); } catch {}
      log('自動更新できる場所へ移動', bp, '→', dest);
    } else log('自動更新できる場所の本体で開き直し', dest);
    const files = [...process.argv.slice(1), ...(typeof pendingOpen !== 'undefined' ? pendingOpen : [])].filter((a) => /\.alienlab\/?$/i.test(a) && fs.existsSync(a));
    const sh = `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.2; done; sleep 0.3; open ${JSON.stringify(dest)}${files.map((f) => ' ' + JSON.stringify(f)).join('')}`;
    spawn('/bin/bash', ['-c', sh], { detached: true, stdio: 'ignore' }).unref();
    app.exit(0); return true;
  } catch (e) { log('移動できず', e.message); return false; }
}
app.whenReady().then(async () => {
  const bcDisp = () => { for (const w of BrowserWindow.getAllWindows()) { try { w.webContents.send('al:displays'); } catch {} } };
  screen.on('display-added', bcDisp); screen.on('display-removed', bcDisp); screen.on('display-metrics-changed', bcDisp);
  log('起動', app.getVersion(), 'build ' + BUILD_NO, bundlePath(), process.argv.slice(1).join(' '));
  if (relocateIfNeeded()) return;
  // アイコン（アプリ・プロジェクトファイル）が古いまま残るのを防ぐ：版が変わったら Launch Services に登録し直す
  try { if (app.isPackaged && IS_MAC) { const mk = path.join(USER(), 'icon-ver'); let old = ''; try { old = fs.readFileSync(mk, 'utf8'); } catch {} if (old !== app.getVersion()) { const bp = bundlePath(); const ls = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister'; try { fs.utimesSync(bp, new Date(), new Date()); } catch {} execFile(ls, ['-f', '-R', bp], () => { try { fs.writeFileSync(mk, app.getVersion()); } catch {} log('アイコン情報を更新'); try { for (const p of [...(readState().recent || []), readState().last].filter(Boolean)) if (fs.existsSync(p)) { stampIcon(p); if (isProjectFolder(p)) stampFolder(path.dirname(p)); } } catch {} }); } } } catch {}
  chooseUI(); registerProtocol(); buildMenu();
  const ok = new Set(['media', 'midi', 'midiSysex', 'fullscreen', 'local-fonts', 'clipboard-read', 'clipboard-sanitized-write', 'window-management', 'speaker-selection', 'pointerLock', 'keyboardLock']);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(ok.has(perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => ok.has(perm));
  if (process.platform === 'darwin') { try { session.defaultSession.setDevicePermissionHandler(() => true); } catch {} }
  remote.start();
  await Promise.race([updateUI(), new Promise((r) => setTimeout(r, 5000))]); chooseUI(); // 最初のウィンドウから最新の版
  ready = true;
  const argFiles = process.argv.slice(1).filter((a) => /\.(alienlab|json)$/i.test(a) && fs.existsSync(a)); pendingOpen.push(...argFiles);
  await startDocs();
  if (SMOKE) return smokeTest();
  setInterval(updateUI, 8 * 1000); setInterval(liveTick, 3 * 1000); app.on('browser-window-focus', () => { updateUI(); });
  setTimeout(updateShell, 5000); setInterval(updateShell, 30 * 1000);
});

// ---------- CI の動作確認 ----------
function makeWav() { const sr = 44100, n = sr * 3, b = Buffer.alloc(44 + n * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const v = Math.round(Math.sin(i / sr * 2 * Math.PI * 440) * 12000); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); } return b; }
async function smokeTest() {
  const out = (k, v) => process.stdout.write(`SMOKE ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}\n`);
  const d = [...docs.values()][0];
  const wc = d.win.webContents;
  await new Promise((r) => wc.once('did-finish-load', r)).catch(() => {});
  await new Promise((r) => setTimeout(r, 3000));
  try {
    const res = await wc.executeJavaScript(`({ver: VERSION, app: !!window.alienApp, rows: document.querySelectorAll('.row').length, cues: allCount(), title: document.title})`);
    out('page', res);
    const tmp = path.join(app.getPath('temp'), 'smoke-' + Date.now() + '.' + EXT);
    d.path = tmp;
    const s = await wc.executeJavaScript('saveProject(false)');
    out('save', { ok: s, exists: fs.existsSync(path.join(tmp, 'project.json')), bytes: fs.existsSync(path.join(tmp, 'project.json')) ? fs.statSync(path.join(tmp, 'project.json')).size : 0 });
    const media = await wc.executeJavaScript(`(async()=>{ const r=await fetch(APP.mediaURL(${JSON.stringify(path.join(tmp, "project.json"))}),{headers:{Range:'bytes=0-9'}}); return {status:r.status, len:(await r.arrayBuffer()).byteLength}; })()`);
    out('media-range', media);
    out('remote', remote.srv);
    // 素材ファイルの音が Web Audio に流れるか（alien:// が同じ出どころとして扱われるか）
    const wav = path.join(app.getPath('temp'), 'smoke-tone.wav'); fs.writeFileSync(wav, makeWav());
    const audio = await wc.executeJavaScript(`(async()=>{ ac(); registerMedia('smoke-tone.wav', APP.mediaURL(${JSON.stringify(wav)}), 'audio', ${JSON.stringify(wav)});
      const c=mk({type:'audio', number:'99', name:'smoke', file:'smoke-tone.wav'}); curList().cues.push(c); render(); fire(c,false);
      await new Promise(r=>setTimeout(r,1500)); const r=runsOf(c)[0]; const an=r&&r.player&&r.player.ax&&r.player.ax.anL; let peak=0;
      if(an){ const b=new Float32Array(an.fftSize); an.getFloatTimeDomainData(b); for(const x of b) peak=Math.max(peak,Math.abs(x)); }
      const cv=document.createElement('canvas'); cv.width=64; cv.height=36; let blob=null; try{ paintPgm(cv,64,36,1,false); blob=await new Promise(r=>cv.toBlob(r,'image/jpeg')); }catch(e){}
      stopAll(); return {phase:r&&r.phase, t:r&&r.player&&r.player.el&&+r.player.el.currentTime.toFixed(2), peak:+peak.toFixed(3), frame:!!blob}; })()`);
    out('audio', audio);
    // バックアップ → バックアップを開く
    await wc.executeJavaScript('doBackup()'); await new Promise((r) => setTimeout(r, 500));
    const bdir = path.dirname(tmp); let bk = { ok: false };
    try { const f = fs.readdirSync(bdir).filter((x) => x.startsWith(nameOf(tmp) + BK_MARK)).sort().pop(); const folder = path.join(bdir, f);
      const hasMedia = !fs.existsSync(path.join(folder, 'media')) && fs.statSync(folder).isDirectory();
      const pj = folder; const data = JSON.parse(fs.readFileSync(path.join(folder, 'project.json'), 'utf8'));
      const resolved = await resolveMedia(pj, data);
      bk = { ok: hasMedia && resolved['smoke-tone.wav'] === data.media['smoke-tone.wav'].path, rel: data.media['smoke-tone.wav'] && data.media['smoke-tone.wav'].rel };
    } catch (e) { bk.error = e.message; }
    out('backup', bk);
    // 出力ウィンドウ（プロジェクター用）
    await wc.executeJavaScript('openOutputWindow(0)', true); await new Promise((r) => setTimeout(r, 800));
    const outWin = { windows: BrowserWindow.getAllWindows().length, kids: d.kids.size, ok: await wc.executeJavaScript('!!(OUTS[0].win && !OUTS[0].win.closed && OUTS[0].win.document.querySelector(".stagecanvas"))'),
      info: await wc.executeJavaScript('JSON.stringify({w:!!OUTS[0].win, closed:!!(OUTS[0].win&&OUTS[0].win.closed), log:LOG.slice(-3)})') };
    out('output', outWin);
    // スマホ側から操作できるか
    let phone = {};
    if (remote.mode === 'embedded') {
      await wc.executeJavaScript('rmPump()');
      const pr = await new Promise((res) => require('http').get(`http://127.0.0.1:${remote.srv.port}/alien/api/poll?v=-1&lv=-1&id=smoke`, (r) => { let b = ''; r.on('data', (d) => b += d); r.on('end', () => res(JSON.parse(b))); }).on('error', () => res({})));
      const before = await wc.executeJavaScript('playhead');
      await new Promise((res) => { const q = require('http').request(`http://127.0.0.1:${remote.srv.port}/alien/api/cmd`, { method: 'POST' }, (r) => { r.resume(); r.on('end', res); }); q.end(JSON.stringify({ c: 'next' })); });
      await new Promise((r) => setTimeout(r, 400));
      const after = await wc.executeJavaScript('playhead');
      const page = await new Promise((res) => require('http').get(`http://127.0.0.1:${remote.srv.port}/alien`, (r) => { let b = ''; r.on('data', (d) => b += d); r.on('end', () => res(b.includes('class="ctl"'))); }).on('error', () => res(false)));
      phone = { rows: pr.list && pr.list.rows && pr.list.rows.length, moved: before !== after, page };
      out('phone', phone);
    }
    try { await new Promise((r) => setTimeout(r, 1500)); const cp = remote.camPort; const cam = cp ? await new Promise((res) => { const r = require('https').get({ host: '127.0.0.1', port: cp, path: '/cam', rejectUnauthorized: false }, (x) => { let b = ''; x.on('data', (d) => b += d); x.on('end', () => res({ status: x.statusCode, ok: b.includes('alien/cam/offer') })); }); r.on('error', (e) => res({ err: e.message })); }) : { err: 'no port', why: remote.camErr || '' }; out('cam', cam); } catch (e) { out('cam', e.message); }
    out('result', res.app && res.rows > 0 && s && media.status === 206 && audio.frame && outWin.ok && bk.ok && (remote.mode !== 'embedded' || (phone.rows > 0 && phone.moved && phone.page)) ? 'OK' : 'NG');
  } catch (e) { out('error', e.message); out('result', 'NG'); }
  setTimeout(() => app.exit(0), 500);
}

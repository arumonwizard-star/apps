// X-FILE 同期：Pages・Numbers・Keynote の書類が更新されたら PDF にして X-FILE に送る
// （ログイン時に裏で起動し、3 分おきに確認します。Dock には出ません）
const API = 'https://x-file.xfile-drive.workers.dev';
const TOKEN = '__TOKEN__';
const VERSION = '8';
let REQ_MODE = false;   // true：アプリで「更新」が押されたときだけ書き出す
let INTERVAL = 15;        // 1 分おきに、書類が保存されたかだけを Mac の中で確かめる（軽い）
let QUIET = 20;          // 最後の書き込みから 3 分たって、書き込みが止まっていたら PDF にする
let LIST_EVERY = 120;     // X-FILE に入っている書類の一覧は 10 分おきに聞く
const app = Application.currentApplication();
app.includeStandardAdditions = true;
const sh = (c) => app.doShellScript(c);
const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
const HOME = sh('printf %s "$HOME"');
const DIR = HOME + '/Library/Application Support/X-FILE';
const STATE = DIR + '/pages-sync.json';
const AUTH = q('authorization: Bearer ' + TOKEN);

// 動きを X-FILE のサーバーに記録（うまくいかないとき、原因を調べられるように）
function report(level, msg, detail) {
  try {
    const body = JSON.stringify({ level: level, msg: msg, detail: String(detail || '').slice(0, 1500) });
    sh('curl -fsS -m 20 -X POST -H ' + AUTH + ' -H "content-type: application/json" --data-binary ' + q(body) + ' ' + q(API + '/api/sync/log'));
  } catch (e) {}
}
function loadState() { try { return JSON.parse(sh('cat ' + q(STATE))); } catch (e) { return {}; } }
function saveState(s) { sh('mkdir -p ' + q(DIR) + ' && printf %s ' + q(JSON.stringify(s)) + ' > ' + q(STATE)); }

const ROOTS = ['com~apple~Pages/Documents', 'com~apple~Numbers/Documents', 'com~apple~Keynote/Documents', 'com~apple~CloudDocs']
  .map((r) => HOME + '/Library/Mobile Documents/' + r);
const EXT = { pages: 'pages', numbers: 'numbers', keynote: 'key' };
const APPS = { pages: 'Pages', numbers: 'Numbers', keynote: 'Keynote' };
const exists = (p) => { try { sh('test -e ' + q(p)); return true; } catch (e) { return false; } };

// 書類を名前で探す（iCloud にだけあって Mac にまだ無いときは、ダウンロードを始めて次回に回す）
function findDoc(name, kind) {
  const file = name + '.' + EXT[kind];
  const roots = ROOTS.filter(exists);
  if (!roots.length) return { err: 'iCloud Drive のフォルダが見つかりません' };
  let out = '';
  try { out = sh('find ' + roots.map(q).join(' ') + ' -maxdepth 6 \\( -name ' + q(file) + ' -o -name ' + q('.' + file + '.icloud') + ' \\) -print 2>/dev/null | head -1'); } catch (e) {}
  if (!out) {
    // 名前の文字の形（濁点など）が違うときのため、Spotlight でも探す
    try { out = sh('mdfind -name ' + q(file) + ' 2>/dev/null | grep -F ' + q('/Mobile Documents/') + ' | grep -E ' + q('\\.' + EXT[kind] + '$') + ' | head -1'); } catch (e) {}
  }
  if (!out) return { err: 'Mac の iCloud Drive に「' + file + '」が見つかりません' };
  if (/\.icloud$/.test(out)) {
    const real = out.replace(/\/\.([^/]+)\.icloud$/, '/$1');
    try { sh('brctl download ' + q(real)); } catch (e) {}
    return { downloading: real };
  }
  return { path: out };
}
// 更新日時（Pages の書類はフォルダなので、中のいちばん新しいファイルの日時）
function mtimeOf(path) { return sh('find ' + q(path) + ' -type f -exec stat -f %m {} + 2>/dev/null | sort -n | tail -1'); }

function exportPdf(kind, path, out) {
  const A = Application(APPS[kind]);
  const wasRunning = A.running();
  let already = false;
  if (wasRunning) {
    try { already = A.documents().some((d) => { try { return String(d.file()).replace(/\/$/, '') === path.replace(/\/$/, ''); } catch (e) { return false; } }); } catch (e) {}
  }
  let doc = A.open(Path(path));
  if (Array.isArray(doc)) doc = doc[0];
  delay(3);
  if (!doc) doc = A.documents[0];
  A.export(doc, { to: Path(out), as: 'PDF' });
  delay(1);
  if (!already) { try { doc.close({ saving: 'no' }); } catch (e) {} }
  if (!wasRunning) { try { A.quit(); } catch (e) {} }
}

let cache = { at: 0, items: [] };
function syncOnce() {
  const now = Math.floor(Date.now() / 1000);
  if (now - cache.at >= LIST_EVERY || !cache.items.length) {
    try {
      const d = JSON.parse(sh('curl -fsS -m 30 -H ' + AUTH + ' ' + q(API + '/api/sync/pages')));
      cache = { at: now, items: d.items };
      // 間隔などはサーバーの設定に合わせる（入れ直さなくても変えられるように）
      if (d.cfg) { INTERVAL = d.cfg.interval || INTERVAL; QUIET = d.cfg.quiet ?? QUIET; LIST_EVERY = d.cfg.list || LIST_EVERY; REQ_MODE = d.cfg.mode === 'request'; }
      // 新しい版が出ていたら、自分で入れ替える
      if (d.cfg && Number(d.cfg.script) > Number(VERSION)) {
        const st0 = loadState();
        if (!st0.updAt || now - st0.updAt > 3600) { st0.updAt = now; saveState(st0); report('info', 'self-update', 'v' + VERSION + ' → v' + d.cfg.script); sh('nohup bash -c ' + q('sleep 2; curl -fsSL ' + API + '/macsync/install.sh | bash -s ' + TOKEN) + ' >/dev/null 2>&1 &'); }
      }
    }
    catch (e) { if (!cache.items.length) return; }   // オフラインなど。前の一覧で続ける
  }
  const list = cache.items;
  const st = loadState();
  for (const it of list) {
    try {
      let f = findDoc(it.name, it.kind);
      if (f.err) {
        // iCloud で書類の名前が変わったかもしれないので、今の名前を聞いて探し直す
        try { const t = JSON.parse(sh('curl -fsS -m 30 -H ' + AUTH + ' ' + q(API + '/api/sync/title/' + it.id))).title; if (t && t !== it.name) { it.name = t; f = findDoc(t, it.kind); } } catch (e) {}
      }
      if (f.err) { if (st['err:' + it.id] !== f.err) { report('warn', 'not-found', it.name + '：' + f.err); st['err:' + it.id] = f.err; saveState(st); } continue; }
      if (f.downloading) { report('info', 'downloading', it.name); continue; }
      const mt = mtimeOf(f.path);
      if (REQ_MODE) {
        if (!(it.req && it.req > Number(st['done:' + it.id] || 0))) continue;   // 「更新」が押されていない
      } else {
        if (st[it.id] === mt && it.pdf_at) continue;   // 変わっていない
        if (now - Number(mt) < QUIET) continue;        // まだ書いている途中（少し止まってから）
      }
      const out = '/tmp/xfile-' + it.id + '.pdf';
      sh('rm -f ' + q(out));
      exportPdf(it.kind, f.path, out);
      if (!exists(out)) throw new Error('PDF ができませんでした');
      const res = sh('curl -fsS -m 300 -X PUT -H ' + AUTH + ' -H "content-type: application/pdf" -H "x-prev-mtime: ' + (st[it.id] || '') + '" -H "x-doc-mtime: ' + mt + '" --data-binary @' + q(out) + ' ' + q(API + '/api/sync/pdf/' + it.id));
      sh('rm -f ' + q(out));
      st[it.id] = mt; if (it.req) st['done:' + it.id] = it.req; delete st['err:' + it.id]; saveState(st);
      it.pdf_at = Date.now();
      report('info', 'uploaded', it.name + ' ' + res);
    } catch (e) { report('error', 'sync-failed', it.name + '：' + (e.message || e)); }
  }
}

function run() { report('info', 'start', 'v' + VERSION); syncOnce(); }
function idle() { syncOnce(); return INTERVAL; }

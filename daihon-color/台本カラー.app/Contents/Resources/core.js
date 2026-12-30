// 台本カラーの中身：前の版（基準）から変わった文字だけを赤くする
//  ・前からある行で言葉が変わったところ、前からある場面に足した一言 → 赤
//  ・まるごと新しいパート → 黒のまま　・記号だけの違い、名前の付け替え、移動だけの行 → そのまま
var PART = 6;          // これ以上続く新しい行は「新しいパート」
var RED = '{61087, 8836, 3051}';

function graphemes(s) {
  try { return Array.from(new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(s), function (x) { return x.segment; }); }
  catch (e) { return Array.from(s); }
}
var IGN = /[\s。、，．・…‥！？!?〜～~ー\-♪☆★■□●◆⚑‖「」『』（）()“”"'：:]/;
function norm(s, ren) {
  (ren || []).forEach(function (r) { s = s.split(r[0]).join(r[1]); });
  return s.replace(/\s+/g, '');
}
function core(s) { return Array.from(s).filter(function (c) { return !IGN.test(c); }).join(''); }

// 文字どうしの対応（最長共通部分列）。a と b は配列。b の各文字が a に残っているか
function lcsMask(a, b) {
  var n = a.length, m = b.length, W = m + 1, t = new Uint16Array((n + 1) * W), i, j;
  for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--)
    t[i * W + j] = a[i] === b[j] ? t[(i + 1) * W + j + 1] + 1 : Math.max(t[(i + 1) * W + j], t[i * W + j + 1]);
  var keep = new Array(m).fill(false); i = 0; j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { keep[j] = true; i++; j++; }
    else if (t[(i + 1) * W + j] >= t[i * W + j + 1]) i++; else j++;
  }
  return { keep: keep, len: t[0] };
}
// いちばん長い共通の並び：b の中の [始まり, 長さ]
function common(a, b) {
  var r = [0, 0], w = new Array(b.length + 1).fill(0);
  for (var i = 0; i < a.length; i++) for (var j = b.length; j > 0; j--) {
    w[j] = a[i] === b[j - 1] ? w[j - 1] + 1 : 0;
    if (w[j] > r[1]) r = [j - w[j], w[j]];
  }
  return r;
}
function sim(a, b) {
  if (a === b) return 1;
  var x = Array.from(a), y = Array.from(b);
  if (!x.length || !y.length) return 0;
  if (Math.min(x.length, y.length) / Math.max(x.length, y.length) < 0.35) return 0;
  return 2 * lcsMask(x, y).len / (x.length + y.length);
}
// 行の対応。同じ行を軸にして、すき間は似ている行どうしを組にする
function pairLines(O, N) {
  var id = {}, k = 0, f = function (s) { return id[s] === undefined ? (id[s] = ++k) : id[s]; };
  var a = O.map(f), b = N.map(f), n = a.length, m = b.length, W = m + 1, t = new Float32Array((n + 1) * W), i, j;
  var w = O.map(function (s) { return 1 + Math.min(s.length, 30) / 30; });
  for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--)
    t[i * W + j] = Math.max(a[i] === b[j] ? t[(i + 1) * W + j + 1] + w[i] : 0, t[(i + 1) * W + j], t[i * W + j + 1]);
  var P = new Array(m).fill(-1), gaps = []; i = 0; j = 0; var gi = 0, gj = 0;
  while (i < n && j < m) {
    if (a[i] === b[j] && t[i * W + j] === Math.fround(t[(i + 1) * W + j + 1] + w[i])) { if (i > gi || j > gj) gaps.push([gi, i, gj, j]); P[j] = i; i++; j++; gi = i; gj = j; }
    else if (t[(i + 1) * W + j] >= t[i * W + j + 1]) i++; else j++;
  }
  if (gi < n || gj < m) gaps.push([gi, n, gj, m]);
  gaps.forEach(function (g) {
    var p = g[1] - g[0], q = g[3] - g[2]; if (!p || !q || p * q > 60000) return;
    var S = [], T = [], x, y;
    for (x = 0; x <= p; x++) { S.push(new Array(q + 1).fill(0)); T.push(new Array(q + 1).fill(0)); }
    for (x = p - 1; x >= 0; x--) for (y = q - 1; y >= 0; y--) {
      var s = sim(O[g[0] + x], N[g[2] + y]); if (s < 0.55) s = 0; S[x][y] = s;
      T[x][y] = Math.max(s ? T[x + 1][y + 1] + s : 0, T[x + 1][y], T[x][y + 1]);
    }
    x = 0; y = 0;
    while (x < p && y < q) {
      if (S[x][y] && T[x][y] === T[x + 1][y + 1] + S[x][y]) { P[g[2] + y] = g[0] + x; x++; y++; }
      else if (T[x + 1][y] >= T[x][y + 1]) x++; else y++;
    }
  });
  return P;
}
// 赤くする場所：[段落の番号（1から）, 始まり, 終わり（文字、1から）, 段落の文]
function plan(baseText, nowText, ren) {
  var O = baseText.split(/[\r\n\u2028]+/).map(function (s) { return norm(s, ren); }).filter(function (s) { return s; });
  var L = [], paras = nowText.split(/\r\n|[\r\n]/);
  paras.forEach(function (p, pi) {
    var at = 1;
    p.split('\u2028').forEach(function (s) {
      var g = graphemes(s);
      if (norm(s)) L.push({ p: pi + 1, at: at, g: g, n: norm(s, ren) });
      at += g.length + 1;
    });
  });
  var P = pairLines(O, L.map(function (x) { return x.n; }));
  var oc = {}; O.forEach(function (s) { oc[core(s)] = 1; });
  var all = O.map(core).join('\n');
  // 動いただけの言葉（前の版のどこかにそのままある）と、音響・照明の記号だけの違いは塗らない
  function skip(seg) { var c = core(seg); return !c || /^[ＡＭＳＥＦＩＣＯＤＶ]+$/.test(c) || (Array.from(c).length >= 5 && all.indexOf(c) >= 0); }
  // 続きの新しい行をまとめて「新しいパート」か判定
  var part = new Array(L.length).fill(false), i = 0;
  while (i < L.length) {
    if (P[i] >= 0) { i++; continue; }
    var j = i; while (j < L.length && P[j] < 0) j++;
    var prev = i ? P[i - 1] : -1, next = j < L.length ? P[j] : O.length, lost = Math.max(0, next - prev - 1);
    if (j - i >= PART && lost < 2) for (var k = i; k < j; k++) part[k] = true;
    i = j;
  }
  // 新しいパートとト書き1行などを挟んで続く新しい行も、同じパートに入れる
  for (var again = true; again;) {
    again = false;
    for (i = 0; i < L.length; i++) if (P[i] < 0 && !part[i])
      if ((part[i - 1] || part[i - 2] && P[i - 1] >= 0 || part[i + 1] || part[i + 2] && P[i + 1] >= 0)) { part[i] = again = true; }
  }
  var out = [];
  L.forEach(function (x, i) {
    if (part[i]) return;
    var c = core(x.n), mark = new Array(x.g.length).fill(false), k;
    if (!c) return;
    if (P[i] < 0) {
      if (oc[c]) return;
      for (k = 0; k < mark.length; k++) mark[k] = true;
      // 1行を2行に分けたときなど、前後の行にそのままある言葉は塗らない
      var u = i - 1, d = i + 1; while (u >= 0 && P[u] < 0) u--; while (d < L.length && P[d] < 0) d++;
      var at0 = [], ch0 = []; x.g.forEach(function (ch, q) { if (!/^\s+$/.test(ch)) { at0.push(q); ch0.push(ch); } });
      for (var y = u >= 0 ? P[u] : 0; y <= (d < L.length ? P[d] : O.length - 1); y++) {
        var h = common(graphemes(O[y]), ch0);
        if (h[1] >= 5) for (k = h[0]; k < h[0] + h[1]; k++) mark[at0[k]] = false;
      }
    }
    else {
      var o = O[P[i]]; if (o === x.n || core(o) === c) return;
      var a = graphemes(o), idx = [], b = [];
      // 名前の付け替えは、付け替え後の名前を「変わっていない」とみなす
      x.g.forEach(function (ch, q) { if (!/^\s+$/.test(ch)) { idx.push(q); b.push(ch); } });
      var keep = lcsMask(a, b).keep;
      for (k = 0; k < b.length; k++) if (!keep[k]) mark[idx[k]] = true;
      // 間に挟まった短い一致（2文字まで）はつなげて塗る
      for (k = 0; k < idx.length; k++) if (!mark[idx[k]] && k && mark[idx[k - 1]]) {
        var e = k; while (e < idx.length && !mark[idx[e]]) e++;
        if (e < idx.length && e - k <= 2) for (var z = k; z < e; z++) mark[idx[z]] = true;
      }
    }
    for (k = 0; k < mark.length;) {
      if (!mark[k]) { k++; continue; }
      var e2 = k; while (e2 < mark.length && mark[e2]) e2++;
      var seg = x.g.slice(k, e2).join(''), s0 = k, e0 = e2;
      while (s0 < e0 && /^\s+$/.test(x.g[s0])) s0++;
      while (e0 > s0 && /^\s+$/.test(x.g[e0 - 1])) e0--;
      if (!skip(seg)) out.push([x.p, x.at + s0, x.at + e0 - 1, paras[x.p - 1], x.g.slice(s0, e0).join('')]);
      k = e2;
    }
  });
  return out;
}
function esc(s) { return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\t/g, '\\t') + '"'; }
function key(o) { return o[3] + '\u0001' + o[1] + '\u0001' + o[2]; }

function main() {
  var t0 = Date.now(), cfg = {};
  try { cfg = JSON.parse(readFile('config.json')); } catch (e) {}
  var r = appleScript('tell application "Pages"\nif not running then return ""\nif (count of documents) is 0 then return ""\nreturn name of front document\nend tell');
  if (r.error) { log('Pages に接続できません: ' + r.error); return; }
  var name = String(r.value).normalize('NFC').replace(/\.pages$/, ''), c = (cfg.docs || {})[name];
  if (!c) { log('対象外の書類: ' + name); return; }
  var base = readFile(c.base), done = {}, total = 0, skipped = 0;
  if (!base) { log('基準がありません: ' + name); return; }
  try { JSON.parse(readFile(c.base + '.done')).forEach(function (k) { done[k] = 1; }); } catch (e) {}
  for (var pass = 0; pass < 3; pass++) {
    r = appleScript('tell application "Pages" to return body text of front document as text');
    if (r.error) { log('本文が読めません: ' + r.error); return; }
    var t1 = Date.now(), ops = plan(base, r.value, c.rename).filter(function (o) { return !done[key(o)]; });
    log((pass + 1) + '回目 読み取り ' + (t1 - t0) + 'ms 比較 ' + (Date.now() - t1) + 'ms 対象 ' + ops.length + (cfg.dry ? '（試運転）' : ''));
    if (!ops.length) break;
    // 書いている途中に行がずれても別の場所を塗らないよう、段落の文が同じときだけ塗る
    var src = 'set sk to ""\ntell application "Pages"\ntell body text of front document\n';
    ops.forEach(function (o, i) {
      src += 'try\nif (paragraph ' + o[0] + ' as text) starts with ' + esc(o[3].split('\u2028')[0]) + ' and (characters ' + o[1] + ' thru ' + o[2] + ' of paragraph ' + o[0] + ' as text) is ' + esc(o[4]) + ' then\n' +
        (cfg.dry ? 'set zz to 0\n' : 'set color of characters ' + o[1] + ' thru ' + o[2] + ' of paragraph ' + o[0] + ' to ' + RED + '\n') +
        'else\nset sk to sk & "' + i + ',"\nend if\non error m\nset sk to sk & "' + i + ',"\nend try\n';
    });
    src = 'considering case, diacriticals, hyphens, punctuation and white space\n' + src + 'end tell\nend tell\nend considering\nreturn sk';
    var t2 = Date.now(); r = appleScript(src);
    if (r.error) { log('色の変更に失敗: ' + r.error); return; }
    var sk = {}; String(r.value).split(',').forEach(function (x) { if (x) sk[x] = 1; });
    skipped = Object.keys(sk).length; total += ops.length - skipped;
    log('変更 ' + (ops.length - skipped) + ' 保留 ' + skipped + '（' + (Date.now() - t2) + 'ms）' + (skipped ? ' 例: ' + ops[Object.keys(sk)[0]].join(' / ').slice(0, 120) : ''));
    if (cfg.dry) return;
    ops.forEach(function (o, i) { if (!sk[i]) done[key(o)] = 1; });
    writeFile(c.base + '.done', JSON.stringify(Object.keys(done)));
    if (!skipped) break;
  }
  log('完了 ' + total + 'か所 ' + (Date.now() - t0) + 'ms');
}
if (typeof module !== 'undefined') module.exports = { plan: plan, key: key, main: main };

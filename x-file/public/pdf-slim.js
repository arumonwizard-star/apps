// PDF の中の「大きすぎる画像」だけを、画面で見るのに十分な大きさに縮める。
// 例：7cm の絵に 10630×10630 の画像が入っていると、広げたときに 450MB になり、スマホのブラウザが落ちる。
// 元の PDF は変えない（手元で見る分だけ）。画像の入れ物は同じ長さのまま詰め直すので、ほかの部分は 1 バイトも動かない。
// 流しながら縮めるので、縮める作業そのものは数 MB のメモリで済む。
const latin = new TextDecoder('latin1');
const enc = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
const isWs = (b) => b === 32 || b === 10 || b === 13 || b === 9 || b === 0 || b === 12;

function find(u8, str, from, to = u8.length) {   // 文字列を探す
  const n = str.length, a = str.charCodeAt(0);
  for (let i = u8.indexOf(a, from); i >= 0 && i + n <= to; i = u8.indexOf(a, i + 1)) { let k = 1; while (k < n && u8[i + k] === str.charCodeAt(k)) k++; if (k === n) return i; }
  return -1;
}
function objText(u8, num, max = 4000) {   // 「num 0 obj」の中身（文字として）
  const key = `${num} 0 obj`; let i = -1;
  for (let p = find(u8, key, 0); p >= 0; p = find(u8, key, p + 1)) if (p === 0 || isWs(u8[p - 1])) i = p;   // 後ろにあるものが新しい
  if (i < 0) return null;
  return latin.decode(u8.subarray(i + key.length, Math.min(u8.length, i + key.length + max))).split('endobj')[0].split('stream')[0];
}
// 大きな画像の一覧
export function bigImages(u8, limit) {
  const out = []; if (find(u8, '/Encrypt', 0) >= 0) return out;
  for (let p = find(u8, 'stream', 0); p >= 0;) {
    const end0 = p + 6;
    if (p >= 3 && latin.decode(u8.subarray(p - 3, p)) === 'end') { p = find(u8, 'stream', end0); continue; }
    // stream の直前の辞書
    const back = latin.decode(u8.subarray(Math.max(0, p - 1500), p)), oi = back.lastIndexOf(' obj'); let next = end0;
    if (oi >= 0) {
      const head = back.slice(0, oi).match(/(\d+)\s+(\d+)$/), dict = back.slice(oi + 4), g = (re) => (dict.match(re) || [])[1];
      let data = end0; if (u8[data] === 13) data++; if (u8[data] === 10) data++;
      let len = g(/\/Length\s+(\d+)(?!\s+\d+\s+R)/); if (len == null) { const r = g(/\/Length\s+(\d+)\s+\d+\s+R/); if (r) len = (objText(u8, r) || '').trim().match(/^\d+/)?.[0]; }
      len = +len; let e = Number.isFinite(len) ? find(u8, 'endstream', data + len, Math.min(u8.length, data + len + 20)) : -1;
      if (e < 0) { e = find(u8, 'endstream', data); len = e - data; }
      if (e < 0) break;
      next = e + 9;
      if (head && /\/Subtype\s*\/Image/.test(dict)) {
        const w = +g(/\/Width\s+(\d+)/), h = +g(/\/Height\s+(\d+)/);
        if (w * h > limit) { const eo = find(u8, 'endobj', next, Math.min(u8.length, next + 40)); if (eo > 0) out.push({ num: +head[1], gen: +head[2], start: Math.max(0, p - 1500) + oi - head[0].length, end: eo + 6, dict: dict.trim(), data, len, w, h, bpc: +(g(/\/BitsPerComponent\s+(\d+)/) || 8), filter: (dict.match(/\/Filter\s*(\[[^\]]*\]|\/\w+)/) || [])[1] || '', pred: +(g(/\/Predictor\s+(\d+)/) || 1) }); }
      }
    }
    p = find(u8, 'stream', next);
  }
  return out;
}
// 色の数（1=白黒 3=カラー 4=印刷用）。indexed は混ぜられない
function colors(u8, dict) {
  let cs = (dict.match(/\/ColorSpace\s*(\[[^\]]*\]|\/\w+|\d+\s+\d+\s+R)/) || [])[1] || '';
  for (let i = 0; i < 3 && /^\d+\s+\d+\s+R/.test(cs); i++) cs = (objText(u8, parseInt(cs, 10)) || '').trim();
  if (/Indexed/.test(cs)) return { n: 1, mix: false };
  if (/DeviceRGB|CalRGB|Lab/.test(cs)) return { n: 3, mix: true }; if (/DeviceGray|CalGray/.test(cs)) return { n: 1, mix: true }; if (/DeviceCMYK/.test(cs)) return { n: 4, mix: true };
  const icc = cs.match(/ICCBased\s+(\d+)/); if (icc) { const n = +((objText(u8, icc[1]) || '').match(/\/N\s+(\d)/) || [])[1]; if (n) return { n, mix: true }; }
  return null;
}
async function shrinkFlate(u8, im, side) {
  if (im.bpc !== 8 || !/^\[?\s*\/FlateDecode\s*\]?$/.test(im.filter)) return null;
  const c = colors(u8, im.dict); if (!c) return null;
  const { n, mix } = c, k = side / Math.max(im.w, im.h), W = Math.max(1, Math.round(im.w * k)), H = Math.max(1, Math.round(im.h * k)), png = im.pred >= 10; if (im.pred > 1 && !png) return null;
  const row = im.w * n, stride = row + (png ? 1 : 0), out = new Uint8Array(W * H * n), acc = new Uint32Array(W * n);
  // 1 マスにつき、縦横 3 か所ずつ拾って平均する
  const S = mix ? 3 : 1, xs = new Int32Array(W * S), need = new Map();
  for (let x = 0; x < W; x++) for (let s = 0; s < S; s++) xs[x * S + s] = Math.min(im.w - 1, Math.floor((x + (s + 0.5) / S) * im.w / W)) * n;
  for (let y = 0; y < H; y++) for (let s = 0; s < S; s++) { const r = Math.min(im.h - 1, Math.floor((y + (s + 0.5) / S) * im.h / H)); need.set(r, [...(need.get(r) || []), y]); }
  const left = new Uint8Array(H).fill(S), buf = new Uint8Array(stride), prev = png ? new Uint8Array(row) : null; let fill = 0, y0 = 0, seen = 0, pause = 16e6;
  const line = () => {
    let px = buf;
    if (png) {   // PNG 方式の差分を元に戻す
      const f = buf[0], cur = buf.subarray(1);
      if (f === 1) for (let i = n; i < row; i++) cur[i] += cur[i - n];
      else if (f === 2) for (let i = 0; i < row; i++) cur[i] += prev[i];
      else if (f === 3) for (let i = 0; i < row; i++) cur[i] += ((i >= n ? cur[i - n] : 0) + prev[i]) >> 1;
      else if (f === 4) for (let i = 0; i < row; i++) { const a = i >= n ? cur[i - n] : 0, b = prev[i], d = i >= n ? prev[i - n] : 0, q = a + b - d, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - d); cur[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : d; }
      prev.set(cur); px = cur;
    }
    const ys = need.get(y0);
    if (ys) for (const y of ys) {
      for (let x = 0, o = 0; x < W; x++) for (let ch = 0; ch < n; ch++, o++) { let v = 0; for (let s = 0; s < S; s++) v += px[xs[x * S + s] + ch]; acc[o] += v; }
      if (--left[y] === 0) { const q = S * S, b = y * W * n; for (let o = 0; o < W * n; o++) out[b + o] = (acc[o] + (q >> 1)) / q; acc.fill(0); }
    }
    y0++;
  };
  const rd = new Blob([u8.subarray(im.data, im.data + im.len)]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  try {
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      for (let i = 0; i < value.length && y0 < im.h;) { const m = Math.min(stride - fill, value.length - i); buf.set(value.subarray(i, i + m), fill); fill += m; i += m; if (fill === stride) { fill = 0; line(); } }
      seen += value.length; if (seen > pause) { pause = seen + 16e6; await new Promise((ok) => setTimeout(ok, 0)); }   // ときどき休んで、使い終わったメモリを返させる
      if (y0 >= im.h) { rd.cancel().catch(() => {}); break; }
    }
  } catch (e) { if (y0 < im.h) throw e; }   // 末尾の余分なバイトは気にしない
  if (y0 < im.h) return null;
  const z = new Uint8Array(await new Response(new Blob([out]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  return { data: z, W, H, filter: '/FlateDecode' };
}
async function shrinkJpeg(u8, im, side) {
  if (!/^\[?\s*\/DCTDecode\s*\]?$/.test(im.filter) || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return null;
  const d = u8.subarray(im.data, im.data + im.len);
  let n = 0; for (let i = 2; i + 9 < d.length && d[i] === 255;) { const t = d[i + 1], l = d[i + 2] * 256 + d[i + 3]; if (t >= 0xc0 && t <= 0xcf && t !== 0xc4 && t !== 0xc8 && t !== 0xcc) { n = d[i + 9]; break; } i += 2 + l; }
  if (n !== 3) return null;
  const k = side / Math.max(im.w, im.h), W = Math.round(im.w * k), H = Math.round(im.h * k);
  const bm = await createImageBitmap(new Blob([d], { type: 'image/jpeg' }), { resizeWidth: W, resizeHeight: H, resizeQuality: 'high', colorSpaceConversion: 'none', imageOrientation: 'none' });
  const c = new OffscreenCanvas(W, H); c.getContext('2d').drawImage(bm, 0, 0); bm.close();
  const z = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer()); c.width = c.height = 0;
  return { data: z, W, H, filter: '/DCTDecode' };
}
// limit：これより画素の多い画像だけ直す　side：直したあとの長い辺
export async function slimPdf(src, { limit = 9e6, side = 2200 } = {}) {
  const list = bigImages(src, limit); let u8 = src; const done = [], left = [];
  for (const im of list) {
    let r = null; try { r = (await shrinkFlate(src, im, side)) || (await shrinkJpeg(src, im, side)); } catch {}
    if (!r) { left.push(im.w * im.h); continue; }
    const dict = im.dict.replace(/\/Width\s+\d+/, '/Width ' + r.W).replace(/\/Height\s+\d+/, '/Height ' + r.H).replace(/\/Length\s+\d+(\s+\d+\s+R)?/, '/Length ' + r.data.length).replace(/\/DecodeParms\s*(\[[^\]]*\]|<<[^>]*>>)/, '');
    const a = enc(`${im.num} ${im.gen} obj\n${dict}\nstream\n`), b = enc('\nendstream\nendobj'), room = im.end - im.start;
    if (a.length + r.data.length + b.length > room) { left.push(im.w * im.h); continue; }
    if (u8 === src) u8 = src.slice();
    u8.fill(32, im.start, im.end); u8.set(a, im.start); u8.set(r.data, im.start + a.length); u8.set(b, im.start + a.length + r.data.length); u8[im.end - 1] = 10;
    done.push([im.w, im.h, r.W, r.H]);
  }
  return { u8, done, left };
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async (e) => { try { const r = await slimPdf(e.data.u8, e.data.opt); self.postMessage({ u8: r.u8, done: r.done, left: r.left }, [r.u8.buffer]); } catch (x) { self.postMessage({ error: String(x && x.message || x) }); } };
}

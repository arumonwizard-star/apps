// 候補をベイズ推定で絞る頭脳。画面とは切り離してある（tools/test.js から試せる）
(function (root) {
  const ROWS = { あ:'あいうえお',か:'かきくけこ',が:'がぎぐげご',さ:'さしすせそ',ざ:'ざじずぜぞ',た:'たちつてと',だ:'だぢづでど',な:'なにぬねの',は:'はひふへほ',ば:'ばびぶべぼ',ぱ:'ぱぴぷぺぽ',ま:'まみむめも',や:'や ゆ よ',ら:'らりるれろ',わ:'わ   を' };
  const SMALL = { ぁ:'あ',ぃ:'い',ぅ:'う',ぇ:'え',ぉ:'お',っ:'つ',ゃ:'や',ゅ:'ゆ',ょ:'よ',ゎ:'わ' };
  const SOFT = { が:'か',ざ:'さ',だ:'た',ば:'は',ぱ:'は' };
  const row = {}, dan = {}, fold = {};
  for (const r in ROWS) [...ROWS[r]].forEach((c, i) => { if (c !== ' ') { row[c] = r; dan[c] = i; fold[c] = SOFT[r] ? ROWS[SOFT[r]][i] : c; } });
  fold['ん'] = 'ん';
  for (const s in SMALL) { row[s] = row[SMALL[s]]; dan[s] = dan[SMALL[s]]; fold[s] = SMALL[s]; }
  const KANA = Object.keys(fold).filter(c => !SMALL[c]);
  const TAG = { m:'男性',f:'女性',s:'スポーツ',g:'音楽',a:'俳優',w:'お笑い',h:'歴史上',x:'海外',p:'政治・経営',c:'作家・学者' };
  const YES = [.03, .5, .97], YES_FREE = [.02, .5, .98];

  const lists = {};
  function list(mode) {
    if (!lists[mode]) lists[mode] = root.DATA[mode].split(';').map(r => { const [k, y, w, t] = r.split(','); return { k, y, w: +w, t: t || '' }; });
    return lists[mode];
  }

  function features(items, tags) {
    const q = [];
    const add = (kind, v, w, f) => { const c = Uint8Array.from(items, f); if (c.some(x => x)) q.push({ kind, v, w, c }); };
    const info = items.map(({ y }) => {
      const a = [...y], big = a.map(c => SMALL[c] || c), long = new Set();
      a.forEach((c, i) => { if (c === 'ー' && i) long.add('あいうえお'[dan[a[i - 1]]]); });
      const e = a.at(-1), tail = e === 'ー' ? '' : e;
      return { set: new Set(a), soft: new Set(big.map(c => fold[c])), long, first: a[0], tail, tailLong: e === 'ー' ? 'あいうえお'[dan[a.at(-2)]] : '', n: a.length, alt: a.length - a.filter(c => SMALL[c]).length };
    });
    const near = (c, k) => c === k ? 2 : c && fold[c] === fold[k] ? 1 : 0;
    for (const k of KANA) {
      add('文字', k, 1, (_, i) => { const x = info[i]; return x.set.has(k) ? 2 : x.soft.has(fold[k]) || x.long.has(k) ? 1 : 0; });
      add('最初の文字', k, .86, (_, i) => near(info[i].first, k));
      add('最後の文字', k, .8, (_, i) => info[i].tailLong === k ? 1 : near(info[i].tail, k));
    }
    if (tags) for (const t in TAG) add('人物', TAG[t], 1.1, it => it.t.includes(t) ? 2 : 0);
    else if (items.some(i => i.t)) for (const t of 'mf') add('人物', TAG[t], 1.1, it => it.t === 'mf' ? 1 : it.t === t ? 2 : 0);
    return { q, info };
  }

  const cache = {};
  function base(mode) {
    if (cache[mode]) return cache[mode];
    const items = list(mode), { q, info } = features(items, mode === 'yumei');
    const flat = mode === 'sei' ? .75 : mode === 'word' ? .8 : .7;
    const p = norm(Float64Array.from(items, i => Math.pow(i.w, flat)));
    return cache[mode] = { items, q, info, p, yes: YES };
  }
  function norm(p) { let s = 0; for (const x of p) s += x; if (s > 0) for (let i = 0; i < p.length; i++) p[i] /= s; return p; }
  function entropy(p) { let h = 0; for (const x of p) if (x > 1e-12) h -= x * Math.log2(x); return h; }
  const H2 = x => x <= 0 || x >= 1 ? 0 : -x * Math.log2(x) - (1 - x) * Math.log2(1 - x);

  // 自由：一文字ずつ。次の文字の出やすさは手持ちの言葉全体から
  let grams;
  function freeBase(prefix) {
    if (!grams) {
      grams = {};
      for (const m of ['sei', 'mei', 'yumei', 'word', 'food', 'animal', 'country']) for (const { y, w } of list(m)) {
        const s = '^^' + y + '$', v = Math.sqrt(w);
        for (let i = 2; i < s.length; i++) for (const c of [s.slice(i - 2, i), s[i - 1], '']) (grams[c] ||= {})[s[i]] = (grams[c][s[i]] || 0) + v;
      }
    }
    const s = '^^' + prefix, ctx = [s.slice(-2), s.slice(-1), ''], lam = [.6, .28, .12];
    const items = [...KANA, ...'っゃゅょー'].map(k => ({ k, y: k, w: 0, t: '' }));
    items.push({ k: '$', y: '$', w: 0, t: '' });
    const p = new Float64Array(items.length).fill(.0008);
    ctx.forEach((c, j) => { const g = grams[c]; if (!g) return; let t = 0; for (const k in g) t += g[k]; items.forEach((it, i) => p[i] += lam[j] * (g[it.y] || 0) / t); });
    if (!prefix) p[p.length - 1] = 0;
    norm(p);
    const q = [], n = prefix.length + 1, add = (kind, v, w, f) => q.push({ kind, v, w, c: Uint8Array.from(items, f) });
    for (const r in ROWS) add(n + '文字目', r + '行', 1, i => row[i.y] === r ? 2 : 0);
    [...'あいうえお'].forEach((v, d) => add(n + '文字目の母音', v, 1, i => dan[i.y] === d ? 2 : i.y === 'ー' && prefix && dan[prefix.at(-1)] === d ? 1 : 0));
    items.forEach(i => i.y !== '$' && add(n + '文字目', i.y, .97, j => i === j ? 2 : SMALL[j.y] === i.y || SMALL[i.y] === j.y ? 1 : 0));
    if (prefix) add('文字数', String(n - 1), 1, i => i.y === '$' ? 2 : 0);
    return { items, q, info: null, p, yes: YES_FREE };
  }

  class Game {
    constructor(mode) {
      this.mode = mode; this.free = mode === 'free'; this.stack = [];
      this.s = this.fresh('');
    }
    fresh(prefix) {
      const b = this.free ? freeBase(prefix) : base(this.mode);
      const s = { b, prefix, p: b.p, asked: new Set(), h0: entropy(b.p), n: 0, hint: {}, done: null, out: new Set() };
      this.choose(s); return s;
    }
    choose(s) {
      const { b, p } = s; s.guess = null; s.q = null;
      if (s.done) return;
      let top = 0; for (let i = 1; i < p.length; i++) if (p[i] > p[top]) top = i;
      if (!this.free && p[top] >= .66) { s.guess = b.items[top]; s.gi = top; return; }
      let best = null, bs = .02; const [n0, n1, n2] = b.yes, hn = H2(n0);
      b.q.forEach((q, qi) => {
        if (s.asked.has(qi) || (s.hint.len && q.kind === '文字数')) return;
        let a = 0, m = 0; const c = q.c;
        for (let i = 0; i < c.length; i++) if (c[i]) { if (c[i] === 2) a += p[i]; else m += p[i]; }
        const y = a * n2 + m * n1 + (1 - a - m) * n0, gain = H2(y) - m - (1 - m) * hn;
        const v = gain * q.w * (1 + .22 * y);
        if (gain > .012 && v > bs) { bs = v; best = qi; }
      });
      if (best !== null) { s.q = b.q[best]; s.qi = best; }
      else if (!this.free) { s.guess = b.items[top]; s.gi = top; }
    }
    push(n) { this.stack.push(this.s); if (this.stack.length > 80) this.stack.shift(); this.s = n; }
    copy() { const s = this.s; return { ...s, p: Float64Array.from(s.p), asked: new Set(s.asked), hint: { ...s.hint }, out: new Set(s.out), n: s.n + 1 }; }
    answer(yes) {
      if (this.s.done) return;
      let n = this.copy();
      if (n.guess) {
        if (yes) n.done = n.guess;
        else { n.out.add(n.gi); n.p[n.gi] = 0; norm(n.p); }
      } else if (n.q) {
        const L = n.b.yes, c = n.q.c; n.asked.add(n.qi);
        for (let i = 0; i < c.length; i++) n.p[i] *= yes ? L[c[i]] : 1 - L[c[i]];
        norm(n.p);
      } else return;
      if (this.free) {
        let top = 0; for (let i = 1; i < n.p.length; i++) if (n.p[i] > n.p[top]) top = i;
        this.choose(n);
        if (n.p[top] > .9 || !n.q) {
          const y = n.b.items[top].y, c = n.n;
          if (y === '$') { n.done = { k: n.prefix, y: n.prefix }; n.q = null; }
          else { n = this.fresh(n.prefix + y); n.n = c; }
        }
      } else this.choose(n);
      this.push(n);
    }
    skip() { if (!this.s.q) return; const n = this.copy(); n.n--; n.asked.add(n.qi); this.choose(n); if (n.q || n.guess) this.push(n); }
    // 見て分かる手がかり。len: 文字数（6 は 6以上）、head・tail: 口の形（母音 0〜4、5 は ん）
    hint(kind, v) {
      if (this.free || this.s.done) return;
      const n = this.copy(), old = n.hint[kind]; n.n--;
      if (old === v) delete n.hint[kind]; else n.hint[kind] = v;
      const f = (v, x) => {
        if (kind === 'len') { const ok = l => v === 6 ? l >= 6 : l === v; return ok(x.n) ? 1 : ok(x.alt) ? .3 : .004; }
        const c = kind === 'head' ? x.first : x.tail || x.tailLong, m = c === 'ん' ? 5 : dan[c];
        const near = [[1, 3], [2, 4], [2, 5], [1, 5]].some(([a, b]) => (a === v && b === m) || (b === v && a === m));
        return m === v ? 1 : near ? .12 : .01;
      };
      n.b.info.forEach((x, i) => { if (old !== undefined) n.p[i] /= f(old, x); if (n.hint[kind] !== undefined) n.p[i] *= f(v, x); });
      norm(n.p); this.choose(n); this.push(n);
    }
    undo() { if (this.stack.length) this.s = this.stack.pop(); }
    reset() { this.push(this.fresh('')); }
    top(k = 3) {
      const s = this.s;
      if (this.free) {
        if (!s.prefix || s.done) return [];
        const seen = new Map();
        for (const m of ['sei', 'mei', 'yumei', 'word', 'food', 'animal']) { const l = list(m), t = l.reduce((a, i) => a + i.w, 0); for (const i of l) if (i.y.startsWith(s.prefix)) { const e = seen.get(i.y); if (!e || e.p < i.w / t) seen.set(i.y, { ...i, p: i.w / t }); } }
        const r = [...seen.values()].sort((a, b) => b.p - a.p).slice(0, k), z = r.reduce((a, i) => a + i.p, 0);
        return r.map(i => ({ ...i, p: i.p / z }));
      }
      return Array.from(s.p, (p, i) => [p, i]).sort((a, b) => b[0] - a[0]).slice(0, k).filter(x => x[0] > .001).map(([p, i]) => ({ ...s.b.items[i], p }));
    }
    sure() { const s = this.s; if (s.done) return 1; if (this.free) return Math.min(.9, s.prefix.length * .18); return Math.max(0, Math.min(1, 1 - entropy(s.p) / s.h0)); }
  }
  root.Satori = { Game, list, dan };
})(typeof window === 'undefined' ? globalThis : window);

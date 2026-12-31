// 画面に依存しない計算だけを置く（test/logic.mjs から検査する）
export const STEP = 30;
export const WD = "日月火水木金土";
const DAY = 864e5, JST = 9 * 36e5;
export const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);
export const utc = (d) => Date.parse(d + "T00:00:00Z");
export const addDays = (d, n) => ymd(utc(d) + n * DAY);
export const today = () => ymd(Date.now() + JST);
export const wday = (d) => new Date(utc(d)).getUTCDay();
export const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
export const hm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
export const label = (d) => `${md(d)}(${WD[wday(d)]})`;
export const slotKey = (s) => `${s.d}_${s.s}_${s.e}`;
export const need = (m) => (m % 60 ? (m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間半`) : `${m / 60}時間`);

export function people(ev, ans) { // メンバー順、そのあとにメンバー外で答えた人
  const done = ans.map((a) => a.name);
  return { all: [...ev.members, ...done.filter((n) => !ev.members.includes(n))], pending: ev.members.filter((n) => !done.includes(n)) };
}

const finish = (list, max, perDay) => {
  list.sort((a, b) => b.ok.length - a.ok.length || a.maybe.length - b.maybe.length || (b.e - b.s) - (a.e - a.s) || (a.d < b.d ? -1 : a.d > b.d ? 1 : a.s - b.s));
  const n = {};
  return list.filter((x) => (n[x.d] = (n[x.d] || 0) + 1) <= perDay).slice(0, max);
};
// 候補の自動提案。同じ顔ぶれが続くいちばん長い時間だけを拾う。必須の人が×の時間は出さない
export function rank(ev, ans, max = 8) {
  const names = ans.map((a) => a.name), req = names.map((n, i) => (ev.required.includes(n) ? i : -1)).filter((i) => i >= 0);
  const make = (d, s, e, ok, maybe) => ({ d, s, e, ok: ok.map((i) => names[i]), maybe: maybe.map((i) => names[i]), no: names.filter((_, i) => !ok.includes(i)) });
  const out = [];
  if (!ans.length) return out;
  if (ev.mode === "choice") {
    for (const s of ev.slots) {
      const k = slotKey(s), ok = [], maybe = [];
      ans.forEach((a, i) => { const x = +(a.v[k] || 0); if (x) ok.push(i); if (x === 1) maybe.push(i); });
      if (ok.length && req.every((i) => ok.includes(i))) out.push(make(s.d, s.s, s.e, ok, maybe));
    }
    return finish(out, max, 100);
  }
  const a0 = ev.start / STEP, a1 = ev.end / STEP, len = Math.max(1, ev.need / STEP);
  for (const d of ev.dates) {
    const m = [], q = [];
    for (let c = a0; c < a1; c++) {
      let b = 0n, t = 0n;
      ans.forEach((a, i) => { const x = a.v[d]?.[c]; if (x === "1" || x === "2") b |= 1n << BigInt(i); if (x === "1") t |= 1n << BigInt(i); });
      m.push(b); q.push(t);
    }
    for (let i = 0; i < m.length; i++) {
      let S = m[i], T = 0n;
      for (let j = i; j < m.length; j++) {
        S &= m[j]; if (!S) break;
        T |= q[j];
        if (j - i + 1 < len) continue;
        if (j + 1 < m.length && (m[j + 1] & S) === S) continue;
        if (i > 0 && (m[i - 1] & S) === S) continue;
        const has = (B) => names.map((_, k) => k).filter((k) => (B >> BigInt(k)) & 1n);
        const ok = has(S);
        if (req.every((k) => ok.includes(k))) out.push(make(d, (a0 + i) * STEP, (a0 + j + 1) * STEP, ok, has(S & T)));
      }
    }
  }
  return finish(out, max, 2);
}

// 予定（開始・終了のミリ秒）を日本時間の日ごとに分ける
export function split(from, to, t, busy = true) {
  const out = [];
  let a = from + JST; const b = to + JST;
  while (a < b) {
    const d = ymd(a), end = Math.min(b, utc(d) + DAY);
    out.push({ d, s: (a - utc(d)) / 6e4, e: (end - utc(d)) / 6e4, t, busy });
    a = end;
  }
  return out;
}
export const hit = (blocks, d, s, e) => blocks.some((b) => b.busy && b.d === d && b.s < e && b.e > s);

// カレンダーのファイルから、d0〜d1 の予定を取り出す（繰り返し・変更・削除に対応）
export function parseIcs(ICAL, text, d0, d1) {
  const root = new ICAL.Component(ICAL.parse(text));
  const w0 = utc(d0) - JST, w1 = utc(d1) + DAY - JST, out = [];
  const ms = (t) => (t.isDate || t.zone === ICAL.Timezone.localTimezone ? Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second) - JST : t.toUnixTime() * 1000);
  const put = (item, s, e) => {
    const c = item.component, st = String(c.getFirstPropertyValue("status") || "").toUpperCase();
    if (st === "CANCELLED") return;
    let a = ms(s), b = ms(e);
    if (b <= a) return;
    if (b > w0 && a < w1) out.push(...split(Math.max(a, w0), Math.min(b, w1), item.summary || "", String(c.getFirstPropertyValue("transp") || "").toUpperCase() !== "TRANSPARENT"));
  };
  const base = [], ex = {};
  for (const c of root.getAllSubcomponents("vevent")) {
    if (c.hasProperty("recurrence-id")) (ex[c.getFirstPropertyValue("uid")] ||= []).push(c); else base.push(c);
  }
  for (const c of base) {
    try {
      const uid = c.getFirstPropertyValue("uid"), e = new ICAL.Event(c, { exceptions: ex[uid] || [], strictExceptions: false });
      delete ex[uid];
      if (!e.startDate) continue;
      if (!e.isRecurring()) { put(e, e.startDate, e.endDate); continue; }
      const it = e.iterator(); let n, k = 0;
      while ((n = it.next()) && k++ < 20000) {
        if (ms(n) > w1 + 31 * DAY) break;
        if (ms(n) < w0 - 62 * DAY) continue;
        const o = e.getOccurrenceDetails(n); put(o.item, o.startDate, o.endDate);
      }
    } catch (err) { console.warn(err); }
  }
  for (const c of Object.values(ex).flat()) { try { const e = new ICAL.Event(c); put(e, e.startDate, e.endDate); } catch {} }
  return out;
}

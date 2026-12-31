import { DurableObject } from "cloudflare:workers";

const VER = "0.1";
const MAX_BODY = 64 * 1024;
const MAX_ICS = 6 * 1024 * 1024;
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
class Bad extends Error { constructor(m, s = 400) { super(m); this.s = s; } }

const rid = (n) => {
  const a = "abcdefghjkmnpqrstuvwxyz23456789", out = [];
  while (out.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n))) if (b < 248 && out.length < n) out.push(a[b % 31]);
  return out.join("");
};
const str = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
const isDate = (d) => typeof d === "string" && /^20\d\d-\d\d-\d\d$/.test(d) && new Date(d + "T00:00:00Z").toISOString().slice(0, 10) === d;
const okDate = (d) => { try { return isDate(d); } catch { return false; } };
const isMin = (m) => Number.isInteger(m) && m >= 0 && m <= 1440 && m % 30 === 0;
const uniq = (a) => [...new Set(a)];

// 予定の中身を検査して、決まった形だけにする
function cleanEvent(b, old) {
  const e = {
    title: str(b.title, 60) || "無題",
    mode: old ? old.mode : b.mode === "choice" ? "choice" : "paint",
    members: uniq((Array.isArray(b.members) ? b.members : []).map((x) => str(x, 30)).filter(Boolean)).slice(0, 100),
  };
  e.required = uniq((Array.isArray(b.required) ? b.required : []).map((x) => str(x, 30))).filter((x) => e.members.includes(x));
  if (e.mode === "paint") {
    e.dates = uniq((Array.isArray(b.dates) ? b.dates : []).filter(okDate)).sort().slice(0, 62);
    if (!e.dates.length) throw new Bad("日付なし");
    if (!isMin(b.start) || !isMin(b.end) || b.end <= b.start) throw new Bad("時間帯が不正");
    e.start = b.start; e.end = b.end;
    e.need = isMin(b.need) && b.need >= 30 ? Math.min(b.need, b.end - b.start) : 60;
  } else {
    const seen = new Set();
    e.slots = (Array.isArray(b.slots) ? b.slots : []).filter((s) => s && okDate(s.d) && isMin(s.s) && isMin(s.e) && s.e > s.s)
      .map((s) => ({ d: s.d, s: s.s, e: s.e }))
      .filter((s) => { const k = `${s.d}_${s.s}_${s.e}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((x, y) => (x.d + String(x.s).padStart(4, "0") + String(x.e).padStart(4, "0") < y.d + String(y.s).padStart(4, "0") + String(y.e).padStart(4, "0") ? -1 : 1))
      .slice(0, 100);
    if (!e.slots.length) throw new Bad("候補なし");
  }
  return e;
}
// 回答：キーは日付（48文字、30分ごと）または候補（1文字）。0=× 1=△ 2=○
function cleanV(v, mode) {
  const out = {};
  if (!v || typeof v !== "object") throw new Bad("回答が不正");
  for (const [k, x] of Object.entries(v).slice(0, 200)) {
    if (mode === "paint" ? okDate(k) && /^[012]{48}$/.test(x) : /^20\d\d-\d\d-\d\d_\d{1,4}_\d{1,4}$/.test(k) && /^[012]$/.test(x)) out[k] = x;
  }
  return out;
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS ans(name TEXT PRIMARY KEY, v TEXT, note TEXT, at INTEGER)");
  }
  get(k) { const r = this.sql.exec("SELECT v FROM meta WHERE k=?", k).toArray()[0]; return r ? JSON.parse(r.v) : null; }
  set(k, v) { this.sql.exec("INSERT OR REPLACE INTO meta VALUES(?,?)", k, JSON.stringify(v)); }
  bump() { this.set("rev", (this.get("rev") || 0) + 1); }
  init(ev, key) {
    if (this.get("ev")) return false;
    this.set("ev", ev); this.set("key", key); this.set("rev", 1);
    return true;
  }
  title() { return this.get("ev")?.title || null; }
  state(rev) {
    const ev = this.get("ev");
    if (!ev) return null;
    const r = this.get("rev");
    if (rev === r) return { rev: r, same: true };
    const ans = this.sql.exec("SELECT name,v,note,at FROM ans ORDER BY at").toArray().map((a) => ({ name: a.name, v: JSON.parse(a.v), note: a.note }));
    return { rev: r, ev, ans, decided: this.get("decided") };
  }
  auth(key) { const k = this.get("key"); return !!k && typeof key === "string" && k === key; }
  answer(b) {
    const ev = this.get("ev");
    if (!ev) return { err: 404 };
    const name = str(b.name, 30);
    if (!name) return { err: 400 };
    const has = this.sql.exec("SELECT 1 FROM ans WHERE name=?", name).toArray().length;
    if (!has && this.sql.exec("SELECT COUNT(*) c FROM ans").one().c >= 100) return { err: 400 };
    let v; try { v = cleanV(b.v, ev.mode); } catch { return { err: 400 }; }
    if (has) this.sql.exec("UPDATE ans SET v=?, note=? WHERE name=?", JSON.stringify(v), str(b.note, 200), name);
    else this.sql.exec("INSERT INTO ans VALUES(?,?,?,?)", name, JSON.stringify(v), str(b.note, 200), Date.now());
    this.bump();
    return this.state();
  }
  edit(key, b) {
    if (!this.auth(key)) return { err: 403 };
    let ev; try { ev = cleanEvent(b, this.get("ev")); } catch (e) { return { err: 400 }; }
    this.set("ev", ev); this.bump();
    return this.state();
  }
  decide(key, d) {
    if (!this.auth(key)) return { err: 403 };
    if (d && !(okDate(d.d) && isMin(d.s) && isMin(d.e) && d.e > d.s)) return { err: 400 };
    this.set("decided", d ? { d: d.d, s: d.s, e: d.e } : null); this.bump();
    return this.state();
  }
  removeAnswer(key, name) {
    if (!this.auth(key)) return { err: 403 };
    this.sql.exec("DELETE FROM ans WHERE name=?", String(name)); this.bump();
    return this.state();
  }
  async wipe(key) {
    if (!this.auth(key)) return { err: 403 };
    this.sql.exec("DELETE FROM meta"); this.sql.exec("DELETE FROM ans");
    return { ok: true };
  }
}

async function body(req) {
  const t = await req.text();
  if (t.length > MAX_BODY) throw new Bad("大きすぎ", 413);
  try { const o = JSON.parse(t); if (o && typeof o === "object") return o; } catch {}
  throw new Bad("形式が不正");
}

// カレンダーの読み込み：決まったカレンダーの配信元だけ中継する。URL も中身も保存しない
const CAL_HOST = /^(calendar\.google\.com|([a-z0-9-]+\.)*icloud\.com|outlook\.(live|office365|office)\.com|calendar\.yahoo\.(com|co\.jp))$/;
function calUrl(s, base) {
  let u; try { u = new URL(String(s).trim().replace(/^webcals?:/i, "https:"), base); } catch { throw new Bad("URLが不正"); }
  if (u.protocol === "http:") u.protocol = "https:";
  if (u.protocol !== "https:" || u.port || u.username || !CAL_HOST.test(u.hostname)) throw new Bad("対象外のURL");
  return u;
}
async function calProxy(req) {
  let u = calUrl((await body(req)).url), r;
  for (let i = 0; i < 4; i++) {
    r = await fetch(u, { redirect: "manual", headers: { "User-Agent": "sorouhi", Accept: "text/calendar" } });
    if (r.status < 300 || r.status >= 400) break;
    u = calUrl(r.headers.get("location"), u);
  }
  if (!r.ok) throw new Bad("読み込み失敗", 502);
  if (+(r.headers.get("content-length") || 0) > MAX_ICS) throw new Bad("大きすぎ", 413);
  if (!/calendar|text\/plain|octet-stream/i.test(r.headers.get("content-type") || "")) throw new Bad("カレンダーではないURL", 415);
  return new Response(r.body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

const p2 = (n) => String(n).padStart(2, "0");
function icsTime(d, m) { // 日本時間 → UTC
  return new Date(Date.parse(d + "T00:00:00Z") + (m - 540) * 60e3).toISOString().replace(/[-:]|\.\d+/g, "");
}
const icsEsc = (s) => s.replace(/[\\;,]/g, "\\$&");

async function route(req, env, url) {
  const p = url.pathname.split("/").filter(Boolean); // api, ...
  const m = req.method;
  if (p[1] === "conf") return J({ ver: VER, google: env.GOOGLE_CLIENT_ID || "" });
  if (p[1] === "cal" && m === "POST") return calProxy(req);
  if (p[1] === "new" && m === "POST") {
    const ev = cleanEvent(await body(req));
    const id = rid(12), key = rid(24);
    if (!(await env.ROOM.get(env.ROOM.idFromName(id)).init(ev, key))) throw new Bad("再試行", 500);
    return J({ id, key });
  }
  if (p[1] === "e" && /^[a-z0-9]{12}$/.test(p[2] || "")) {
    const room = env.ROOM.get(env.ROOM.idFromName(p[2]));
    const key = req.headers.get("x-key") || "";
    let r;
    if (!p[3] && m === "GET") r = (await room.state(+url.searchParams.get("rev") || 0)) || { err: 404 };
    else if (!p[3] && m === "PUT") r = await room.edit(key, await body(req));
    else if (!p[3] && m === "DELETE") r = await room.wipe(key);
    else if (p[3] === "auth" && m === "GET") r = (await room.auth(key)) ? { ok: true } : { err: 403 };
    else if (p[3] === "answer" && m === "PUT") r = await room.answer(await body(req));
    else if (p[3] === "answer" && m === "DELETE") r = await room.removeAnswer(key, (await body(req)).name);
    else if (p[3] === "decide" && m === "PUT") r = await room.decide(key, (await body(req)).d);
    else if (p[3] === "event.ics" && m === "GET") {
      const s = await room.state(0);
      if (!s?.decided) return J({ err: 404 }, 404);
      const d = s.decided;
      return new Response(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//sorouhi//JP", "METHOD:PUBLISH", "BEGIN:VEVENT", `UID:${p[2]}@sorouhi`,
        `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}`, `DTSTART:${icsTime(d.d, d.s)}`, `DTEND:${icsTime(d.d, d.e)}`,
        `SUMMARY:${icsEsc(s.ev.title)}`, `URL:${url.origin}/e/${p[2]}`, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n"),
        { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="event.ics"', "Cache-Control": "no-store" } });
    }
    if (r) return J(r.err ? r : { ...r, ver: VER }, r.err || 200);
  }
  return J({ err: 404 }, 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) {
      try { return await route(req, env, url); }
      catch (e) { if (e instanceof Bad) return J({ err: e.s, msg: e.message }, e.s); console.error(e); return J({ err: 500 }, 500); }
    }
    // 共有リンク：メッセージアプリのプレビューに予定の名前を出す
    const res = await env.ASSETS.fetch(new Request(url.origin + "/", { headers: req.headers }));
    const id = url.pathname.split("/")[2] || "";
    if (!/^[a-z0-9]{12}$/.test(id) || res.status !== 200) return res;
    const t = await env.ROOM.get(env.ROOM.idFromName(id)).title();
    if (!t) return res;
    return new HTMLRewriter().on('meta[property="og:title"]', { element(e) { e.setAttribute("content", t); } }).transform(res);
  },
};

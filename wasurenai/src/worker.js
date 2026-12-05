import { DurableObject } from "cloudflare:workers";

const VER = "0.1";
const GAPS = [20, 45, 90, 180, 360]; // 通知の間隔候補（分）
const IMP_W = [1, 2, 3]; // 低・中・高
const REACT_MS = 90 * 60e3; // この時間反応が無ければ無視とみなす
const JST = 9 * 3600e3;

// ---------- 乱数（ベータ分布・トンプソン・サンプリング） ----------
function randn() {
  let u = 0;
  while (!u) u = Math.random();
  const v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function gamma(k) {
  if (k < 1) return gamma(k + 1) * Math.pow(Math.random(), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do { x = randn(); v = 1 + c * x; } while (v <= 0);
    v = v * v * v;
    const u = Math.random();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
const beta = (a, b) => { const x = gamma(a), y = gamma(b); return x / (x + y); };
const mean = (p) => p[0] / (p[0] + p[1]);
function reward(p, r) {
  p[0] += r; p[1] += 1 - r;
  if (p[0] + p[1] > 40) { p[0] *= 0.9; p[1] *= 0.9; }
}
const jstHour = (t = Date.now()) => new Date(t + JST).getUTCHours();

function fresh() {
  const hours = [];
  for (let h = 0; h < 24; h++) {
    if (h < 7 || h === 23) hours.push([1, 6]);
    else if (h === 7) hours.push([2, 3]);
    else hours.push([3, 3]);
  }
  return {
    token: null, vapid: null, subs: [], tasks: [], hours,
    gaps: GAPS.map(() => [1, 1]), gapArm: 1, nextGapMs: 45 * 60e3,
    lastAt: 0, pending: null, seq: 0, activeKey: "", log: [],
  };
}

// ---------- 送信（Web Push・本文なし。端末側が内容を取りに来る） ----------
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function makeVapid() {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = b64u(await crypto.subtle.exportKey("raw", kp.publicKey));
  const priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
  return { pub, priv };
}
async function vapidHeader(v, endpoint) {
  const key = await crypto.subtle.importKey("jwk", v.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const head = enc({ typ: "JWT", alg: "ES256" });
  const body = enc({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:noreply@example.com" });
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head + "." + body));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${v.pub}`;
}

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export class Brain extends DurableObject {
  async load() {
    if (!this.d) this.d = (await this.ctx.storage.get("d")) || fresh();
    return this.d;
  }
  async save() { await this.ctx.storage.put("d", this.d); }

  async fetch(req) {
    const d = await this.load();
    const u = new URL(req.url);
    const p = u.pathname;
    if (p === "/__tick") { await this.tick(); return json({ ok: 1 }); }
    if (p === "/api/claim" && req.method === "POST") {
      if (d.token) return json({ error: "claimed" }, 403);
      d.token = crypto.randomUUID() + crypto.randomUUID();
      await this.save();
      return json({ token: d.token });
    }
    if (!d.token || req.headers.get("authorization") !== "Bearer " + d.token) return json({ error: "auth" }, 401);

    if (p === "/api/state") return json(await this.view());
    if (p === "/api/latest") {
      const n = d.pending;
      const t = n && d.tasks.find((x) => x.id === n.taskId);
      return json({ nid: n ? n.nid : "", body: t ? t.text : "" });
    }
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    if (p === "/api/sub") {
      if (body.sub && body.sub.endpoint) {
        d.subs = d.subs.filter((s) => s.endpoint !== body.sub.endpoint);
        d.subs.push({ endpoint: body.sub.endpoint });
        await this.save();
      }
      return json({ ok: 1 });
    }
    if (p === "/api/open") { await this.opened(body); return json(await this.view()); }
    if (p === "/api/op") { await this.op(body); return json(await this.view()); }
    return json({ error: "nf" }, 404);
  }

  async view() {
    const d = this.d;
    if (!d.vapid) { d.vapid = await makeVapid(); await this.save(); }
    return {
      ver: VER,
      vapid: d.vapid.pub,
      tasks: d.tasks,
      habit: d.hours.map((p) => Math.round(mean(p) * 100) / 100),
      samples: Math.round(d.hours.reduce((a, p) => a + p[0] + p[1], 0) - 24 * 6),
      subs: d.subs.length,
    };
  }

  // 端末を開いた・通知をタップした＝反応あり
  async opened({ nid, active }) {
    const d = this.d, now = Date.now();
    const pn = d.pending;
    if (pn) {
      if (nid && pn.nid === nid) this.resolve(1);
      else if (now - pn.at < REACT_MS) this.resolve(0.7);
    }
    if (active) {
      const key = new Date(now + JST).toISOString().slice(0, 13);
      if (d.activeKey !== key) { d.activeKey = key; d.hours[jstHour(now)][0] += 0.15; }
    }
    await this.save();
  }
  resolve(r) {
    const d = this.d, n = d.pending;
    if (!n) return;
    reward(d.hours[n.hour], r);
    reward(d.gaps[n.gapArm], r);
    d.pending = null;
  }

  async op(o) {
    const d = this.d, now = Date.now();
    const t = d.tasks.find((x) => x.id === o.id);
    if (o.type === "add") {
      const text = String(o.text || "").trim().slice(0, 200);
      if (!text) return;
      d.tasks.push({ id: "t" + now.toString(36) + (d.seq++), text, imp: Math.min(2, Math.max(0, o.imp | 0)), created: now, done: false, doneAt: 0, snoozeUntil: 0, lastNotified: 0, lastHour: -1 });
    } else if (t) {
      if (o.type === "done") {
        t.done = true; t.doneAt = now;
        if (t.lastNotified && now - t.lastNotified < 3 * 3600e3 && t.lastHour >= 0) d.hours[t.lastHour][0] += 0.5;
        if (d.pending && d.pending.taskId === t.id) this.resolve(1);
      } else if (o.type === "undo") { t.done = false; t.doneAt = 0; }
      else if (o.type === "del") d.tasks = d.tasks.filter((x) => x.id !== t.id);
      else if (o.type === "snooze") {
        const h = Math.min(48, Math.max(1, +o.hours || 1));
        t.snoozeUntil = now + h * 3600e3;
        if (d.pending && d.pending.taskId === t.id) this.resolve(0.4);
      }
    }
    await this.save();
  }

  // 毎分呼ばれる。通知するかどうかを確率で決める
  async tick() {
    const d = await this.load(), now = Date.now();
    if (!d.token) return;
    if (d.pending && now - d.pending.at > REACT_MS) { this.resolve(0); await this.save(); }
    if (d.pending) return;
    if (!d.subs.length) return;
    const act = d.tasks.filter((t) => !t.done && t.snoozeUntil <= now);
    if (!act.length) return;
    if (now - d.lastAt < d.nextGapMs) return;

    const h = jstHour(now);
    const avg = d.hours.reduce((a, p) => a + mean(p), 0) / 24;
    const D = act.reduce((a, t) => a + IMP_W[t.imp], 0);
    const rate = Math.min(1.2, 0.3 + 0.12 * D); // 1時間あたりの通知の目安
    const prob = Math.min(0.25, (rate * (beta(...d.hours[h]) / avg)) / 60);
    if (Math.random() > prob) return;

    // どのタスクを出すか（重要度が高く、しばらく出ていないものを優先）
    const last = d.log[d.log.length - 1];
    const ws = act.map((t) => {
      const idle = Math.min(24, (now - (t.lastNotified || t.created)) / 3600e3);
      let w = IMP_W[t.imp] * (1 + idle / 8);
      if (act.length > 1 && last && last.taskId === t.id) w *= 0.2;
      return w;
    });
    let r = Math.random() * ws.reduce((a, b) => a + b, 0), idx = 0;
    for (; idx < ws.length - 1; idx++) { r -= ws[idx]; if (r <= 0) break; }
    const task = act[idx];

    const nid = "n" + now.toString(36);
    const ok = await this.push();
    if (!ok) return;
    d.pending = { nid, taskId: task.id, at: now, hour: h, gapArm: d.gapArm };
    task.lastNotified = now; task.lastHour = h;
    d.log.push({ taskId: task.id, at: now });
    if (d.log.length > 20) d.log.shift();
    d.lastAt = now;
    // 次の間隔を選ぶ
    let best = 0, bs = -1;
    GAPS.forEach((g, i) => { const s = beta(...d.gaps[i]); if (s > bs) { bs = s; best = i; } });
    d.gapArm = best;
    d.nextGapMs = GAPS[best] * 60e3 * (0.8 + Math.random() * 0.4);
    await this.save();
  }

  async push() {
    const d = this.d;
    if (!d.vapid) d.vapid = await makeVapid();
    let sent = 0;
    const alive = [];
    for (const s of d.subs) {
      try {
        const r = await fetch(s.endpoint, {
          method: "POST",
          headers: { authorization: await vapidHeader(d.vapid, s.endpoint), ttl: "3600", urgency: "normal", "content-length": "0" },
        });
        if (r.status === 404 || r.status === 410) continue;
        if (r.ok) sent++;
      } catch (e) {}
      alive.push(s);
    }
    d.subs = alive;
    return sent > 0;
  }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname.startsWith("/api/")) return env.BRAIN.get(env.BRAIN.idFromName("main")).fetch(req);
    return env.ASSETS.fetch(req);
  },
  async scheduled(ev, env, ctx) {
    ctx.waitUntil(env.BRAIN.get(env.BRAIN.idFromName("main")).fetch("https://brain/__tick"));
  },
};

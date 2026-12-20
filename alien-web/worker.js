// Alien Lab Web版の配信 ＋ スマホカメラの受付
//  ・Mac は今のLAN内の番号（IP）を知らせ（/api/mac）、クラウドの受付に常時つないでおく（/api/ws）
//  ・スマホの「Alien Lab カメラ」（/c）は、ここ経由で Mac に申し込む（/api/offer）。映像は同じ Wi-Fi で直接
import { DurableObject } from 'cloudflare:workers';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' };
const TTL = 20 * 60 * 1000;

export class Reg extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.pend = new Map();
    try { ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); } catch (e) {}
  }
  async fetch(req) {
    const u = new URL(req.url), now = Date.now();
    if (u.pathname === '/ws') {
      const mac = (u.searchParams.get('mac') || '').slice(0, 40); if (!mac) return new Response('', { status: 400 });
      for (const old of this.ctx.getWebSockets(mac)) { try { old.close(1000, 'replaced'); } catch (e) {} }
      const pair = new WebSocketPair(); this.ctx.acceptWebSocket(pair[1], [mac]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    if (u.pathname === '/offer') {
      const j = await req.json(); const socks = this.ctx.getWebSockets(String(j.mac || ''));
      if (!socks.length) return new Response('', { status: 503 });
      const rid = crypto.randomUUID();
      const p = new Promise((res) => { this.pend.set(rid, res); setTimeout(() => { if (this.pend.delete(rid)) res(null); }, 12000); });
      const msg = JSON.stringify({ t: 'offer', rid, id: j.id, nm: j.nm, sdp: j.sdp });
      let sent = 0; for (const ws of socks) { try { ws.send(msg); sent++; } catch (e) {} }
      if (!sent) { this.pend.delete(rid); return new Response('', { status: 503 }); }
      const a = await p; return a ? Response.json({ sdp: a }) : new Response('', { status: 504 });
    }
    if (u.pathname === '/req') {
      // スマホ操作の中継：スマホからの問い合わせを、つないでいる Mac にそのまま渡して、答えを返す
      const j = await req.json(); const socks = this.ctx.getWebSockets(String(j.mac || ''));
      if (!socks.length) return new Response('', { status: 503 });
      const rid = crypto.randomUUID(), wait = Math.min(30000, Math.max(3000, j.wait || 8000));
      const p = new Promise((res) => { this.pend.set(rid, res); setTimeout(() => { if (this.pend.delete(rid)) res(null); }, wait); });
      const msg = JSON.stringify({ t: 'req', rid, m: j.m, p: j.p, b: j.b || '' });
      let sent = 0; for (const ws of socks) { try { ws.send(msg); sent++; } catch (e) {} }
      if (!sent) { this.pend.delete(rid); return new Response('', { status: 503 }); }
      const a = await p; return a ? Response.json(a) : new Response('', { status: 504 });
    }
    const all = (await this.ctx.storage.get('all')) || {}; let ch = false;
    for (const k of Object.keys(all)) if (now - all[k].t > TTL) { delete all[k]; ch = true; }
    if (u.pathname === '/put') { const j = await req.json(); all[j.id] = j; await this.ctx.storage.put('all', all); return new Response('ok'); }
    if (ch) await this.ctx.storage.put('all', all);
    if (u.pathname === '/find') {
      const id = u.searchParams.get('id') || '', pub = u.searchParams.get('pub') || '';
      const macs = Object.values(all).filter((m) => (id && m.id === id) || (pub && m.pub === pub))
        .sort((a, b) => ((b.id === id) - (a.id === id)) || (b.t - a.t))
        .map((m) => ({ id: m.id, name: m.name, ips: m.ips, cp: m.cp, hp: m.hp, age: Math.round((now - m.t) / 1000), live: this.ctx.getWebSockets(m.id).length > 0, same: !!(pub && m.pub === pub) }));
      return Response.json({ macs });
    }
    return new Response('', { status: 404 });
  }
  webSocketMessage(ws, msg) {
    try { const j = JSON.parse(msg); const r = j.rid && this.pend.get(j.rid); if (!r) return; this.pend.delete(j.rid);
      if (j.t === 'answer') r(j.sdp || null); else if (j.t === 'res') r({ s: j.s | 0, ct: j.ct || '', b64: j.b64 || '' }); } catch (e) {}
  }
  webSocketClose(ws, code, reason) { try { ws.close(code, reason); } catch (e) {} }
  webSocketError(ws) {}
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname.startsWith('/api/')) {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      const reg = env.REG.get(env.REG.idFromName('main')), pub = req.headers.get('CF-Connecting-IP') || '';
      if (u.pathname === '/api/ws') {
        if (req.headers.get('Upgrade') !== 'websocket') return new Response('', { status: 426 });
        return reg.fetch(new Request('https://reg/ws?mac=' + encodeURIComponent(u.searchParams.get('mac') || ''), req));
      }
      if (u.pathname === '/api/offer' && req.method === 'POST') {
        let j; try { j = await req.json(); } catch { return new Response('bad', { status: 400, headers: CORS }); }
        if (typeof j.sdp !== 'string' || !j.mac) return new Response('bad', { status: 400, headers: CORS });
        const r = await reg.fetch('https://reg/offer', { method: 'POST', body: JSON.stringify({ mac: String(j.mac).slice(0, 40), id: String(j.id || '').slice(0, 60), nm: String(j.nm || '').slice(0, 30), sdp: j.sdp.slice(0, 150000) }) });
        return new Response(await r.text(), { status: r.status, headers: { ...CORS, 'Content-Type': 'application/json' } });
      }
      const rl = u.pathname.match(/^\/api\/relay\/([\w-]{1,40})(\/alien\/api\/[\w-]+)$/);
      if (rl) {
        const body = req.method === 'POST' ? (await req.text()).slice(0, 200000) : '';
        const wait = /\/poll$/.test(rl[2]) ? 29000 : 8000;
        const r = await reg.fetch('https://reg/req', { method: 'POST', body: JSON.stringify({ mac: rl[1], m: req.method, p: rl[2] + u.search, b: body, wait }) });
        if (r.status !== 200) return new Response('', { status: r.status, headers: CORS });
        const a = await r.json(); const bin = Uint8Array.from(atob(a.b64 || ''), (c) => c.charCodeAt(0));
        return new Response(a.s === 204 ? null : bin, { status: a.s || 200, headers: { ...CORS, 'Content-Type': a.ct || 'application/octet-stream' } });
      }
      if (u.pathname === '/api/mac' && req.method === 'POST') {
        let j; try { j = await req.json(); } catch { return new Response('bad', { status: 400, headers: CORS }); }
        const rec = { id: String(j.id || '').slice(0, 40), name: String(j.name || '').slice(0, 60),
          ips: (Array.isArray(j.ips) ? j.ips : []).filter((x) => /^\d{1,3}(\.\d{1,3}){3}$/.test(x)).slice(0, 8),
          cp: j.cp | 0, hp: j.hp | 0, pub, t: Date.now() };
        if (!rec.id) return new Response('bad', { status: 400, headers: CORS });
        await reg.fetch('https://reg/put', { method: 'POST', body: JSON.stringify(rec) });
        return new Response('ok', { headers: CORS });
      }
      if (u.pathname === '/api/find') {
        const r = await reg.fetch(`https://reg/find?id=${encodeURIComponent(u.searchParams.get('id') || '')}&pub=${encodeURIComponent(pub)}`);
        return new Response(await r.text(), { headers: { ...CORS, 'Content-Type': 'application/json' } });
      }
      return new Response('', { status: 404, headers: CORS });
    }
    if (u.pathname === '/c') return env.ASSETS.fetch(new Request(new URL('/cam', u), req));
    if (u.pathname === '/r' || /^\/r\/[\w-]{1,40}$/.test(u.pathname)) return env.ASSETS.fetch(new Request(new URL('/remote', u), req));
    return env.ASSETS.fetch(req);
  },
};

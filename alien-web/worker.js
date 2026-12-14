// Alien Lab Web版の配信 ＋「Mac探し」：Mac は今のLAN内の番号（IP）をここに知らせ、スマホは同じWi-Fiにいる Mac をここで見つける
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' };
const TTL = 20 * 60 * 1000;

export class Reg {
  constructor(state) { this.st = state.storage; }
  async fetch(req) {
    const u = new URL(req.url), now = Date.now();
    const all = (await this.st.get('all')) || {}; let ch = false;
    for (const k of Object.keys(all)) if (now - all[k].t > TTL) { delete all[k]; ch = true; }
    if (u.pathname === '/put') { const j = await req.json(); all[j.id] = j; await this.st.put('all', all); return new Response('ok'); }
    if (ch) await this.st.put('all', all);
    if (u.pathname === '/find') {
      const id = u.searchParams.get('id') || '', pub = u.searchParams.get('pub') || '';
      const macs = Object.values(all).filter((m) => (id && m.id === id) || (pub && m.pub === pub))
        .sort((a, b) => ((b.id === id) - (a.id === id)) || (b.t - a.t))
        .map((m) => ({ id: m.id, name: m.name, ips: m.ips, cp: m.cp, hp: m.hp, age: Math.round((now - m.t) / 1000) }));
      return Response.json({ macs });
    }
    return new Response('', { status: 404 });
  }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname.startsWith('/api/')) {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      const reg = env.REG.get(env.REG.idFromName('main')), pub = req.headers.get('CF-Connecting-IP') || '';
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
    if (u.pathname === '/c' || u.pathname === '/r') return env.ASSETS.fetch(new Request(new URL('/launch', u), req));
    return env.ASSETS.fetch(req);
  },
};

// スマホで見る・操作する
//  Light Operator が入っている Mac：Light Operator のサーバー（8787）を通す
//  入っていない Mac：アプリが自分で 8787 番で受け付ける（同じ Wi-Fi の端末だけ）
const http = require('http');
const https = require('https');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const LO_DIR = path.join(os.homedir(), 'Applications', '.lightoperator');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function req(method, url, body, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const r = http.request(url, { method, timeout, headers: body ? { 'Content-Type': body instanceof Buffer ? 'image/jpeg' : 'text/plain', 'Content-Length': Buffer.byteLength(body) } : {} }, (res) => {
      const ch = []; res.on('data', (d) => ch.push(d)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(ch).toString() }));
    });
    r.on('timeout', () => r.destroy(new Error('timeout'))); r.on('error', reject);
    if (body) r.write(body); r.end();
  });
}
// スマホから届く番号。IPv4（192.0.0.x は iPhone のテザリングが IPv6 だけのときの見かけの番号なので除く）と、IPv6（テザリングが IPv6 だけのとき用）
function lanIPs() { const v4 = [], v6 = []; for (const list of Object.values(os.networkInterfaces())) { let n6 = 0; for (const i of list || []) { if (i.internal) continue;
  if (i.family === 'IPv4' || i.family === 4) { if (!/^192\.0\.0\./.test(i.address) && !/^169\.254\./.test(i.address)) v4.push(i.address); }
  else if (!/^fe80:/i.test(i.address) && n6 < 2) { v6.push(i.address); n6++; } } } return [...v4, ...v6]; }
const hp = (ip) => (ip.includes(':') ? `[${ip}]` : ip);
function hostName() { let n = ''; try { n = execSync('scutil --get LocalHostName', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch {} if (!n) n = os.hostname().replace(/\.local$/i, ''); return n ? n + '.local' : ''; }

class Remote {
  constructor(o) {
    this.o = o; this.mode = null; this.srv = null; this.server = null; this.closed = false;
    this.ready = new Promise((r) => { this._ready = r; });
    this.S = { list: null, lv: 0, live: null, v: 0, frame: null, fv: 0, phones: new Map(), devs: new Map() };
    this.waitP = new Set(); this.relayPhones = 0;
  }
  info() { if (!this.srv) return null; const port = this.srv.port; const lan = lanIPs(); const h = hostName(); const cp = this.camPort; return { ...this.srv, lan: lan.map((ip) => `http://${hp(ip)}:${port}`), offline: lan.some((ip) => /^192\.168\.2\./.test(ip)), cam: cp ? { url: h ? `http://${h}:${port}/alien/cam` : '', https: h ? `https://${h}:${cp}/alien/cam` : '', lan: lan.map((ip) => `http://${hp(ip)}:${port}/alien/cam`) } : null }; }
  phones() { if (this.mode === 'relay') return this.relayPhones; const now = Date.now(); for (const [k, t] of this.S.phones) if (now - t > 15000) this.S.phones.delete(k); return this.S.phones.size; }
  async start() {
    for (let i = 0; !this.closed; i++) {
      // macOS のローカルネットワーク許可は Alien Lab に付くので、スマホは Alien Lab 自身が受け付ける（Light Operator の python は許可されないことがある）
      const s = null;
      if (s) { this.mode = 'relay'; this.srv = s; this.o.log('スマホ連携: Light Operator 経由', s.url || ''); this._ready(); this.cmdLoop(); return; }
      if (true) {
        const port = await this.listen([8788, 8789, 8790, 8787]);
        if (port) { this.startCam(); const h = hostName(); this.mode = 'embedded'; this.srv = { key: '', port, url: h ? `http://${h}:${port}/alien` : '', lan: lanIPs().map((ip) => `http://${hp(ip)}:${port}`), tunnel: '' }; this.o.log('スマホ連携: アプリで受付', port); }
        this._ready(); return;
      }
      if (i === 0) this._ready();
      await sleep(5000);
    }
  }
  close() { this.closed = true; try { this.server && this.server.close(); } catch {} try { this.camServer && this.camServer.close(); } catch {} }
  // スマホをカメラにする：ブラウザでカメラを使うには https が要るので、自分で作った証明書で受け付ける
  // 一度だけスマホに「このMacの認証の部品（CA）」を入れてもらえば、以後は警告なしでカメラが使える。
  // CA は 10 年。Mac の名前と今の IP を載せた証明書をこの CA で作り、IP が変わったら作り直す（スマホ側はそのまま）
  certs(force) {
    const dir = this.o.certDir && this.o.certDir(); if (!dir) return null;
    const P = (f) => path.join(dir, f), sh = (c) => execSync(c, { stdio: 'ignore', cwd: dir });
    try {
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(P('ca-key.pem')) || !fs.existsSync(P('ca-cert.pem'))) {
        fs.writeFileSync(P('ca.cnf'), '[req]\ndistinguished_name=dn\n[dn]\n[v3_ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n');
        const nm = (hostName() || 'Mac').replace(/\.local$/, '').replace(/[^\w.-]/g, '').slice(0, 40);
        sh(`/usr/bin/openssl req -x509 -new -nodes -newkey rsa:2048 -sha256 -days 3650 -keyout ca-key.pem -out ca-cert.pem -subj "/CN=Alien Lab ${nm}" -config ca.cnf -extensions v3_ca`);
        try { fs.rmSync(P('leaf-cert.pem'), { force: true }); } catch {}
      }
      const host = hostName(), ips = lanIPs(); const want = [host, 'localhost', ...ips, '127.0.0.1', '192.168.2.1'].filter(Boolean);
      let have = []; try { have = JSON.parse(fs.readFileSync(P('leaf.json'), 'utf8')); } catch {}
      if (force || !fs.existsSync(P('leaf-cert.pem')) || want.some((x) => !have.includes(x))) {
        const all = [...new Set([...have, ...want])].slice(-24);
        const san = all.map((x) => (/^\d+\.\d+\.\d+\.\d+$/.test(x) || x.includes(':') ? 'IP:' : 'DNS:') + x).join(',');
        fs.writeFileSync(P('leaf.cnf'), `basicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=${san}\n`);
        sh(`/usr/bin/openssl req -new -nodes -newkey rsa:2048 -sha256 -keyout leaf-key.pem -out leaf.csr -subj "/CN=${(host || 'alien-lab').slice(0, 60)}"`);
        sh(`/usr/bin/openssl x509 -req -sha256 -days 800 -in leaf.csr -CA ca-cert.pem -CAkey ca-key.pem -CAcreateserial -out leaf-cert.pem -extfile leaf.cnf`);
        fs.writeFileSync(P('leaf.json'), JSON.stringify(all)); this.o.log('カメラ用の証明書を作成', all.join(' '));
      }
      return { key: fs.readFileSync(P('leaf-key.pem')), cert: fs.readFileSync(P('leaf-cert.pem')) + fs.readFileSync(P('ca-cert.pem')) };
    } catch (e) { this.camErr = e.message; this.o.log('カメラ用の証明書を作れず', e.message); return null; }
  }
  caDer() { try { const pem = fs.readFileSync(path.join(this.o.certDir(), 'ca-cert.pem'), 'utf8'); return Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ''), 'base64'); } catch { return null; } }
  mobileconfig() {
    const der = this.caDer(); if (!der) return null; const uid = () => require('crypto').randomUUID().toUpperCase();
    const b64 = der.toString('base64').replace(/(.{64})/g, '$1\n');
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>PayloadContent</key><array><dict>
<key>PayloadCertificateFileName</key><string>AlienLab.cer</string>
<key>PayloadContent</key><data>
${b64}
</data>
<key>PayloadDisplayName</key><string>Alien Lab カメラ</string>
<key>PayloadIdentifier</key><string>jp.yuito.alienlab.cam.ca</string>
<key>PayloadType</key><string>com.apple.security.root</string>
<key>PayloadUUID</key><string>${uid()}</string>
<key>PayloadVersion</key><integer>1</integer>
</dict></array>
<key>PayloadDisplayName</key><string>Alien Lab カメラ</string>
<key>PayloadIdentifier</key><string>jp.yuito.alienlab.cam</string>
<key>PayloadRemovalDisallowed</key><false/>
<key>PayloadType</key><string>Configuration</string>
<key>PayloadUUID</key><string>${uid()}</string>
<key>PayloadVersion</key><integer>1</integer>
</dict></plist>`;
  }
  startCam() {
    const kc = this.certs(); if (!kc) return;
    const ports = [8800, 8801, 8802, 8803];
    const tryPort = (i, v4) => { if (i >= ports.length) { if (!v4) return tryPort(0, true); this.o.log('スマホカメラ: 受付できず'); return; }
      const srv = https.createServer(kc, (q, s) => this.handleCam(q, s).catch(() => { try { s.writeHead(500).end(); } catch {} }));
      srv.once('error', (e) => (!v4 && /EAFNOSUPPORT|EADDRNOTAVAIL/.test(e && e.code || '') ? tryPort(i, true) : tryPort(i + 1, v4)));
      srv.listen(ports[i], v4 ? '0.0.0.0' : '::', () => { this.camServer = srv; this.camPort = ports[i]; this.o.log('スマホカメラ: 受付', ports[i], v4 ? 'IPv4' : 'IPv4+IPv6'); }); };
    tryPort(0, false);
    let ipk = lanIPs().join(','); setInterval(() => { const k = lanIPs().join(','); if (k === ipk || !this.camServer) return; ipk = k; const kc2 = this.certs(); if (kc2) { try { this.camServer.setSecureContext(kc2); } catch {} } }, 15000);
  }
  async handleCam(q, s) {
    const u = new URL(q.url, 'https://x'), p = u.pathname;
    s.setHeader('Cache-Control', 'no-store');
    const body = async () => { const ch = []; let n = 0; for await (const d of q) { n += d.length; if (n > 2e5) break; ch.push(d); } try { return JSON.parse(Buffer.concat(ch).toString()); } catch { return {}; } };
    if (p === '/alien/cam/ping') { s.setHeader('Access-Control-Allow-Origin', '*'); s.writeHead(200, { 'Content-Type': 'text/plain' }); s.end('ok'); return; }
    if (p === '/alien/cam/offer' && q.method === 'POST') {
      const j = await body(); if (typeof j.sdp !== 'string' || typeof j.id !== 'string') { s.writeHead(400).end(); return; }
      try { const a = await this.o.onCamOffer({ id: j.id.slice(0, 40), nm: String(j.nm || '').slice(0, 30), sdp: j.sdp.slice(0, 1.5e5), ip: (q.socket.remoteAddress || '').replace(/^::ffff:/, '') });
        s.writeHead(200, { 'Content-Type': 'application/json' }); s.end(JSON.stringify({ sdp: a.sdp })); }
      catch (e) { s.writeHead(503).end(); }
      return;
    }
    if (['/cam', '/alien/cam', '/alien/cam/'].includes(p)) { try { const b = fs.readFileSync(path.join(this.o.uiDir(), 'cam.html')); s.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); s.end(b); } catch { s.writeHead(404).end(); } return; }
    return this.handle(q, s);
  }
  async tryRelay() { try { const r = await req('GET', 'http://127.0.0.1:8787/alien/api/srv', null, 1500); if (r.status === 200) return JSON.parse(r.body); } catch {} return null; }

  // 画面からの状態
  async state(body) {
    if (this.mode === 'relay') {
      try { const r = await req('POST', 'http://127.0.0.1:8787/alien/api/state', JSON.stringify(body)); const j = JSON.parse(r.body); this.relayPhones = j.phones | 0; return j; } catch { return { phones: 0 }; }
    }
    if (this.mode === 'embedded') {
      if (body.list) { this.S.list = body.list; this.S.lv++; }
      if (body.live) { this.S.live = body.live; this.S.v++; }
      for (const w of [...this.waitP]) w(); this.waitP.clear();
      const n = this.phones(); return { phones: n, devs: [...this.S.phones.keys()].map((k) => this.S.devs.get(k)).filter(Boolean) };
    }
    return { phones: 0 };
  }
  frame(buf) {
    if (this.mode === 'relay') { req('POST', 'http://127.0.0.1:8787/alien/api/frame', buf).catch(() => {}); return; }
    if (this.mode === 'embedded') { this.S.frame = buf; this.S.fv++; }
  }
  async cmdLoop() {
    let since = -1;
    while (!this.closed) {
      try {
        const r = await req('GET', `http://127.0.0.1:8787/alien/api/cmds?since=${since}`, null, 26000); const j = JSON.parse(r.body);
        if (since < 0) { since = j.seq; continue; }
        for (const m of j.cmds || []) if (m.seq > since) { since = m.seq; this.o.onCmd(m); }
        if (j.seq < since) since = j.seq;
      } catch { await sleep(2000); }
    }
  }

  // Light Operator がない Mac 用のサーバー
  listen(ports) {
    return new Promise((resolve) => {
      const tryPort = (i, v4) => {
        if (i >= ports.length) return v4 ? resolve(0) : tryPort(0, true);
        const srv = http.createServer((q, s) => this.handle(q, s).catch(() => { try { s.writeHead(500).end(); } catch {} }));
        srv.once('error', (e) => (!v4 && /EAFNOSUPPORT|EADDRNOTAVAIL/.test(e && e.code || '') ? tryPort(i, true) : tryPort(i + 1, v4)));
        srv.listen(ports[i], v4 ? '0.0.0.0' : '::', () => { this.server = srv; resolve(ports[i]); });
      };
      tryPort(0, false);
    });
  }
  async handle(q, s) {
    const u = new URL(q.url, 'http://x'), p = u.pathname;
    s.setHeader('Access-Control-Allow-Origin', '*'); s.setHeader('Cache-Control', 'no-store');
    if (q.method === 'OPTIONS') { s.setHeader('Access-Control-Allow-Headers', 'Content-Type'); s.writeHead(204).end(); return; }
    const json = (o) => { s.writeHead(200, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(o)); };
    const S = this.S;
    if (['/cam', '/alien/cam', '/alien/cam/'].includes(p)) { try { const b = fs.readFileSync(path.join(this.o.uiDir(), 'cam.html')); s.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); s.end(b); } catch { s.writeHead(404).end(); } return; }
    if (p === '/alien/cam/info') return json({ port: this.camPort || 0, host: hostName() });
    if (p === '/alien/cam/AlienLab.mobileconfig') { const m = this.mobileconfig(); if (!m) { s.writeHead(404).end(); return; } s.writeHead(200, { 'Content-Type': 'application/x-apple-aspen-config', 'Content-Disposition': 'attachment; filename="AlienLab.mobileconfig"' }); s.end(m); return; }
    if (p === '/alien/cam/AlienLab.crt') { const d = this.caDer(); if (!d) { s.writeHead(404).end(); return; } s.writeHead(200, { 'Content-Type': 'application/x-x509-ca-cert', 'Content-Disposition': 'attachment; filename="AlienLab.crt"' }); s.end(d); return; }
    if (p === '/alien/api/poll') {
      const id = (u.searchParams.get('id') || 'x').slice(0, 40); S.phones.set(id, Date.now()); S.devs.set(id, { id, nm: (u.searchParams.get('nm') || '').slice(0, 40), md: (u.searchParams.get('md') || '').slice(0, 40) });
      const reply = () => { S.phones.set(id, Date.now()); const o = { v: S.v, lv: S.lv, fv: S.fv, mac: true, live: S.live }; if (String(S.lv) !== u.searchParams.get('lv')) o.list = S.list; json(o); };
      if (String(S.v) !== u.searchParams.get('v') || String(S.lv) !== u.searchParams.get('lv')) return reply();
      let done = false; const go = () => { if (done) return; done = true; clearTimeout(t); this.waitP.delete(go); reply(); };
      const t = setTimeout(go, 20000); this.waitP.add(go); q.on('close', () => { done = true; clearTimeout(t); this.waitP.delete(go); }); return;
    }
    if (p === '/alien/api/frame') { if (!S.frame) { s.writeHead(204).end(); return; } s.writeHead(200, { 'Content-Type': 'image/jpeg' }); s.end(S.frame); return; }
    if (p === '/alien/api/cmd' && q.method === 'POST') {
      const ch = []; let n = 0; for await (const d of q) { n += d.length; if (n > 1e4) break; ch.push(d); }
      let j = {}; try { j = JSON.parse(Buffer.concat(ch).toString()); } catch {}
      const nn = typeof j.n === 'string' ? j.n.slice(0, 12) : ''; this.seenN = this.seenN || new Map(); const tn = Date.now(); for (const [k, t] of this.seenN) if (tn - t > 15000) this.seenN.delete(k);
      if (nn && this.seenN.has(nn)) { s.writeHead(204).end(); return; } if (nn) this.seenN.set(nn, tn);
      if (['go', 'stop', 'panic', 'pause', 'prev', 'next', 'ph', 'fire', 'bo', 'ed'].includes(j.c)) this.o.onCmd({ c: j.c, id: typeof j.id === 'string' ? j.id.slice(0, 40) : '', from: String(j.from || '').slice(0, 30), v: typeof j.v === 'string' ? j.v.slice(0, 4000) : '' });
      s.writeHead(204).end(); return;
    }
    if (p === '/alien/remote.webmanifest') {
      s.writeHead(200, { 'Content-Type': 'application/manifest+json' });
      s.end(JSON.stringify({ id: '/alien', name: 'Alien Lab', short_name: 'Alien Lab', start_url: '/alien', scope: '/alien/', display: 'standalone', background_color: '#0e0f11', theme_color: '#0e0f11',
        icons: [{ src: '/alien/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/alien/icon-512.png', sizes: '512x512', type: 'image/png' }] })); return;
    }
    let file = null;
    if (['/', '/alien', '/alien/', '/alien/remote', '/alien/remote.html', '/alien/index.html'].includes(p)) file = 'remote.html';
    else if (/^\/alien\/icon-(180|192|512)\.png$/.test(p)) file = p.slice(7);
    if (!file) { s.writeHead(404).end(); return; }
    try { const b = fs.readFileSync(path.join(this.o.uiDir(), file)); s.writeHead(200, { 'Content-Type': file.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8' }); s.end(b); }
    catch { s.writeHead(404).end(); }
  }
}
module.exports = Remote;

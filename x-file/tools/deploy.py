#!/usr/bin/env python3
"""X-FILE を Cloudflare に公開する（wrangler を使わず API に直接送る）。
環境変数: CF_TOKEN, GYAZO_TOKEN, PASSCODE, ADMIN_PASSCODE, TOKEN_SECRET（無ければ作る）
"""
import base64, hashlib, json, mimetypes, os, sys, uuid, urllib.request, urllib.error

ROOT = '/home/claude/video-drive'
NAME = 'x-file'
API = 'https://api.cloudflare.com/client/v4'
TOKEN = os.environ['CF_TOKEN']
STATE_FILE = '/home/claude/deploy/state.json'
state = json.load(open(STATE_FILE)) if os.path.exists(STATE_FILE) else {}

def save():
    json.dump(state, open(STATE_FILE, 'w'), indent=1)

def call(method, path, body=None, headers=None, raw=None, token=None, ok_codes=(200,)):
    h = {'authorization': 'Bearer ' + (token or TOKEN)}
    data = None
    if raw is not None:
        data = raw
    elif body is not None:
        data = json.dumps(body).encode(); h['content-type'] = 'application/json'
    h.update(headers or {})
    req = urllib.request.Request(API + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            out = json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e:
        out = json.loads(e.read() or b'{}')
        out.setdefault('_status', e.code)
    return out

def must(res, what):
    if not res.get('success', False):
        print('FAILED:', what, json.dumps(res, ensure_ascii=False)[:800]); sys.exit(1)
    return res['result']

def multipart(parts):
    b = uuid.uuid4().hex
    out = b''
    for name, filename, ctype, content in parts:
        out += f'--{b}\r\n'.encode()
        disp = f'form-data; name="{name}"' + (f'; filename="{filename}"' if filename else '')
        out += f'Content-Disposition: {disp}\r\n'.encode()
        if ctype: out += f'Content-Type: {ctype}\r\n'.encode()
        out += b'\r\n' + content + b'\r\n'
    out += f'--{b}--\r\n'.encode()
    return out, 'multipart/form-data; boundary=' + b

step = sys.argv[1] if len(sys.argv) > 1 else 'all'

# 1. アカウント
if 'account' not in state:
    accs = must(call('GET', '/accounts'), 'アカウント取得')
    state['account'] = accs[0]['id']; save()
ACC = state['account']
print('account', ACC)

# 2. D1 データベース
if 'db' not in state:
    lst = must(call('GET', f'/accounts/{ACC}/d1/database?name={NAME}'), 'D1 一覧')
    found = [d for d in lst if d['name'] == NAME]
    db = found[0] if found else must(call('POST', f'/accounts/{ACC}/d1/database', {'name': NAME}), 'D1 作成')
    state['db'] = db['uuid']; save()
DB = state['db']
print('d1', DB)
if not state.get('schema_done') or step == 'schema':  # noqa
    sql = open(f'{ROOT}/schema.sql').read()
    must(call('POST', f'/accounts/{ACC}/d1/database/{DB}/query', {'sql': sql}), 'スキーマ作成')
    state['schema_done'] = True; save()
    print('schema ok')

# 3. 画面ファイルのアップロード（静的アセット）
files = {}
for dp, _, fns in os.walk(f'{ROOT}/public'):
    for fn in fns:
        full = os.path.join(dp, fn)
        rel = '/' + os.path.relpath(full, f'{ROOT}/public')
        content = open(full, 'rb').read()
        b64 = base64.b64encode(content).decode()
        ext = os.path.splitext(fn)[1].lstrip('.')
        h = hashlib.sha256((b64 + ext).encode()).hexdigest()[:32]
        files[rel] = {'hash': h, 'size': len(content), 'b64': b64, 'ext': ext}
manifest = {k: {'hash': v['hash'], 'size': v['size']} for k, v in files.items()}
sess = must(call('POST', f'/accounts/{ACC}/workers/scripts/{NAME}/assets-upload-session', {'manifest': manifest}), 'アセット準備')
jwt = sess['jwt']
by_hash = {v['hash']: v for v in files.values()}
completion = jwt
for bucket in sess.get('buckets') or []:
    parts = []
    for h in bucket:
        v = by_hash[h]
        ctype = mimetypes.guess_type('x.' + v['ext'])[0] or 'application/octet-stream'
        if v['ext'] == 'webmanifest': ctype = 'application/manifest+json'
        parts.append((h, h, ctype, v['b64'].encode()))
    body, ct = multipart(parts)
    res = call('POST', f'/accounts/{ACC}/workers/assets/upload?base64=true', raw=body, headers={'content-type': ct}, token=jwt)
    r = must(res, 'アセット送信')
    if r and r.get('jwt'): completion = r['jwt']
print('assets ok', len(files), 'files')

# 4. 本体（worker.js）と設定・シークレット
env = os.environ
token_secret = env.get('TOKEN_SECRET') or state.get('token_secret') or base64.urlsafe_b64encode(os.urandom(30)).decode()
state['token_secret'] = token_secret; save()
# PDF の置き場所（Workers KV）。無ければ作る
if not state.get('kv_pdf'):
    lst = must(call('GET', f'/accounts/{ACC}/storage/kv/namespaces?per_page=100'), 'KV 一覧')
    found = [n for n in lst if n.get('title') == 'x-file-pdf']
    state['kv_pdf'] = found[0]['id'] if found else must(call('POST', f'/accounts/{ACC}/storage/kv/namespaces', {'title': 'x-file-pdf'}), 'KV 作成')['id']
    save()
bindings = [
    {'type': 'd1', 'name': 'DB', 'id': DB},
    {'type': 'kv_namespace', 'name': 'PDFS', 'namespace_id': state['kv_pdf']},
    {'type': 'assets', 'name': 'ASSETS'},
    {'type': 'plain_text', 'name': 'YT_DIRECT_UPLOAD', 'text': env.get('YT_DIRECT_UPLOAD', 'false')},
    {'type': 'secret_text', 'name': 'TOKEN_SECRET', 'text': token_secret},
]
for k in ('PASSCODE', 'ADMIN_PASSCODE', 'REVIEW_PASSCODE', 'GYAZO_ACCESS_TOKEN', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'):
    if env.get(k): bindings.append({'type': 'secret_text', 'name': k, 'text': env[k]})
meta = {
    'main_module': 'worker.js',
    'compatibility_date': '2025-06-01',
    'bindings': bindings,
    'assets': {'jwt': completion, 'config': {'not_found_handling': 'single-page-application', 'run_worker_first': ['/', '/index.html', '/api/*', '/oauth/*', '/s/*']}},
    'keep_bindings': ['secret_text'] if not env.get('PASSCODE') else [],
}
body, ct = multipart([
    ('metadata', None, 'application/json', json.dumps(meta).encode()),
    ('worker.js', 'worker.js', 'application/javascript+module', open(f'{ROOT}/src/worker.js', 'rb').read()),
])
must(call('PUT', f'/accounts/{ACC}/workers/scripts/{NAME}', raw=body, headers={'content-type': ct}), '本体の公開')
print('script ok')

# 4b. 定期実行（10分ごと：YouTube・Gyazo 側で消されたものをアプリからも消す）
must(call('PUT', f'/accounts/{ACC}/workers/scripts/{NAME}/schedules', [{'cron': '*/10 * * * *'}]), '定期実行の設定')
print('cron ok')

# 5. workers.dev の住所
sub = call('GET', f'/accounts/{ACC}/workers/subdomain')
if not sub.get('success') or not (sub.get('result') or {}).get('subdomain'):
    for cand in [env.get('SUBDOMAIN') or 'xfile-drive', 'xfile-drive-' + os.urandom(2).hex(), 'xfile-' + os.urandom(3).hex()]:
        r = call('PUT', f'/accounts/{ACC}/workers/subdomain', {'subdomain': cand})
        if r.get('success'): sub = r; break
        print('subdomain taken?', cand, json.dumps(r.get('errors'), ensure_ascii=False))
subname = must(sub, 'サブドメイン')['subdomain']
must(call('POST', f'/accounts/{ACC}/workers/scripts/{NAME}/subdomain', {'enabled': True, 'previews_enabled': False}), 'workers.dev 有効化')
state['url'] = f'https://{NAME}.{subname}.workers.dev'; save()
print('URL', state['url'])

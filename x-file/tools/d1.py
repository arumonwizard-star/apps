#!/usr/bin/env python3
"""本番 D1 に SQL を送る。使い方: python3 d1.py "SQL" / python3 d1.py -f file.sql"""
import json, os, sys, urllib.request, urllib.error
st = json.load(open('/home/claude/deploy/state.json'))
ACC, DB = st['account'] if 'account' in st else None, None
for k in ('account_id', 'account'):
    if k in st: ACC = st[k]
for k in ('db', 'd1', 'd1_id', 'database_id'):
    if k in st: DB = st[k]
sql = open(sys.argv[2]).read() if sys.argv[1] == '-f' else sys.argv[1]
req = urllib.request.Request(f'https://api.cloudflare.com/client/v4/accounts/{ACC}/d1/database/{DB}/query',
    data=json.dumps({'sql': sql}).encode(), method='POST',
    headers={'authorization': 'Bearer ' + os.environ['CF_TOKEN'], 'content-type': 'application/json'})
try:
    out = json.loads(urllib.request.urlopen(req, timeout=60).read())
except urllib.error.HTTPError as e:
    out = json.loads(e.read())
print(json.dumps(out, ensure_ascii=False))

# ワスレナイ

細かいタスクを、ランダムな間隔で通知するリマインダー。通知への反応から、効く時間帯と間隔を自動で学習する。

- 画面：Cloudflare Workers の静的ファイル（public）。iPhone・Mac ともホーム画面（Dock）に追加して使う
- 裏方：src/worker.js（Durable Object が保存・学習・通知を担当。毎分の cron で判定）
- 通知：Web Push（鍵は初回に自動生成。設定する秘密情報なし）
- 学習：時間帯ごとと間隔ごとの反応率（トンプソン・サンプリング）。通知タップ・アプリを開く・完了で加点、90分無反応で減点

## テスト方法

```
cd wasurenai && npm i && npx wrangler dev --local --test-scheduled
```
http://localhost:8787 を開く。毎分判定は http://localhost:8787/cdn-cgi/handler/scheduled で手動実行できる。

## 反映のしかた

Cloudflare の Git 連携（リポジトリ apps、ルートディレクトリ wasurenai）。main に送信すると自動で本番に入る。
初回のみ Cloudflare 側で連携を作成する（ビルドコマンドなし、デプロイコマンド `npx wrangler deploy`）。

## 端末の追加

最初に開いた端末が持ち主になる。2台目以降は、1台目の「端末追加」で URL をコピーして開く。

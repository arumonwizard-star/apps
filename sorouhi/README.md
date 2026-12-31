# ソロウヒ

稽古・会議の日程調整。リンクを開いて名前だけで回答する。

- 方式：時間帯（表をなぞる）と候補日（○△×）。必須メンバー、未回答の一覧、候補の自動提案、日程確定、カレンダー追加
- 裏方：src/worker.js（Durable Object。予定1件につき1つ）。画面：public。計算：public/logic.js
- カレンダー連携：iCloud・Google・Outlook・Yahoo! の配信用 URL。/api/cal は決まった配信元だけを中継し、URL も中身も保存しない。空き時間の計算は端末の中だけで行い、予定名は本人の画面にしか出ない
- Google のワンタップ連携：wrangler.toml の GOOGLE_CLIENT_ID に番号を入れるとボタンが出る（空の間は出ない。実物での動作は未確認）
- 権限：予定の編集・確定・削除は作成した端末の鍵が必要（管理用リンクでほかの端末に渡せる）。回答はリンクを知っている人なら誰でも、同じ名前を選ぶと編集できる

## テスト方法

```
cd sorouhi && node test/logic.mjs && npm i && npx wrangler dev --local
```
http://localhost:8787 を開く。

## 反映のしかた

版の番号は src/worker.js と public/app.js の VER を両方上げる（同じ番号）。開いたままの画面も、触っていないときに自動で新しい版になる。
Cloudflare の Git 連携（リポジトリ apps、ルートディレクトリ sorouhi、ビルドコマンドなし、デプロイコマンド `npx wrangler deploy`）。main に送信すると自動で本番に入る。
公開先：https://sorouhi.arumonwizard.workers.dev/

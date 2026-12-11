# Alien Lab Web版

iPad などで、Mac なしで Alien Lab を使うための公開設定。画面は `light-operator/public/alien/index.html`（Mac 版と同じファイル）。

- 公開：Cloudflare の Git 連携（リポジトリ apps、ルートディレクトリ `alien-web`、ビルドコマンドなし、デプロイコマンド `npx wrangler deploy`）。main に送ると自動で公開される
- オフライン：`sw.js` が画面を端末に保存。ネットにつながるときは常に最新を取りに行く
- 更新：開いている画面は 1 分ごとに新しい版を確かめ、何も再生していないときに入れ替わる
- 素材：iPad に取り込んだ素材は端末内（IndexedDB）に保存され、次に開いたときもそのまま使える

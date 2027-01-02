# ゆいとさんのアプリ置き場

Claude が作ったアプリの本体をここにまとめる。どのチャットからでも、ここを直せば全アプリを直せる。
鍵・トークン・パスワード類は入れない。

| フォルダ | アプリ | 動く場所 |
| --- | --- | --- |
| light-operator | Light Operator（サーバー・操作画面） | Mac：~/Applications/.lightoperator/engine |
| light-operator/public/alien | Alien Lab（キュー制御）とスマホ用の操作画面 | どの端末も http://<Macの名前>.local:8787/alien（Mac は操作卓、ほかの端末はスマホ画面になる） |
| ch-cut | CH Cut | Mac：~/Applications/CHCut |
| ara-safety | ARA安全装置 | Mac：~/Applications/ARA安全装置.app |
| xfile-sync | X-FILE 同期 | Mac：~/Applications/X-FILE 同期.app |
| gmail | Gmail（閉じても受信・Dockに未読数・バナー通知） | Mac：~/Applications/Gmail.app |
| max-downloader | MAX Downloader（動画の音声・映像を劣化なしで保存） | Mac：~/Applications/MAX Downloader.app ／ 配布：https://github.com/arumonwizard-star/apps/releases/tag/max-downloader |
| wasurenai | ワスレナイ（ランダムに通知するリマインダー。習慣を学習） | Cloudflare Workers（Git 連携で自動反映） |
| telop-palette | テロップパレット（Final Cut のテロップのペーストと単語ごとのプリセット適用） | Mac：~/Applications/テロップパレット.app |
| daihon-color | 台本カラー（Pages の台本で、前の版から変わった文字だけを赤くする） | Mac：~/Applications/台本カラー.app |
| sorouhi | ソロウヒ（稽古・会議の日程調整。リンクと名前だけで回答） | Cloudflare Workers（GitHub Actions で自動反映）：https://sorouhi.arumonwizard.workers.dev/ |
| x-file | X-FILE | Cloudflare Workers（未移行） |
| satori | サトリ（思い浮かべた名前・言葉を当てるマジック用） | Claude 上のページ：https://claude.ai/artifact/FnjCDhrbeHxzatZqNWWGcv |
| voice-fix | Voice FIX（音割れ・風切音・Dereverb・ボーカル抽出のプラグイン。Logic Pro / Final Cut Pro） | Mac：~/Library/Audio/Plug-Ins/Components/Voice FIX.component |
| alien-lab/app | Alien Lab（Mac アプリ。.alienlab をダブルクリックで開く） | Mac：~/Applications/Alien Lab.app ／ 配布：https://github.com/arumonwizard-star/apps/releases/tag/alien-lab |

別のリポジトリにあるもの：dramatic-simulator、aigis-script、uketsuke-keikaku、serifu-take。Alien Lab は Light Operator のサーバーから配信（Claude 上のページは見本用）。

## 決まりごと（全アプリ共通）

- 更新は ⌘Q なしで反映する（動いていないときに自動で入れ替え・開き直し）。
- 数値をいじるつまみ・バーは画面幅いっぱいにしない（固定の短い幅）。

## 反映のしかた

- Cloudflare の新しいアプリ：wrangler.toml の1行目に「# deploy: actions」を入れ、workers.yml の paths にフォルダを足して main に送信すると公開される（鍵は GitHub の Secrets の CLOUDFLARE_API_TOKEN）。
- Mac のアプリ：main に送信すると、Mac の mac-updater/update.sh（~/Applications/.apps-updater）が5分以内に取り込む。
  Light Operator の見張り役（supervisor.sh）から5分ごとに呼ばれる。中身が違うファイルだけ上書きし、消すことはしない。
  supervisor.sh・鍵・CH Cut のプリセットは自動では入れ替えない。記録は ~/Applications/.apps-updater/update.log。
- Light Operator のサーバーは、server.js / server.py が変わると自動で入れ替わる。画面（public）は次に開いたときから。
- CH Cut・ARA安全装置・X-FILE 同期は、次に開いたときから新しい版。
- Alien Lab：画面は light-operator/public/alien/index.html の1つだけ。ここを直すと、ブラウザ版・Mac アプリ（起動中に取り込み、次に開くウィンドウから）・スマホ画面のすべてに入る。
  アプリの外側（alien-lab/app）を直すと GitHub Actions（Mac）が作り直してリリースに置き、各 Mac のアプリが終了時に自分で入れ替わる。
- Gmail：gmail/src を main に送信すると GitHub Actions（Mac）が Gmail.app を作ってリポジトリに入れる。
  Mac には上の仕組みで入り、アプリが画面を閉じている間に自分で新しい版に入れ替わる。

作り方の決まりごとは my-app-style スキルに従う。

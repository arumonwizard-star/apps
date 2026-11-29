# MAX Downloader（Mac）

アプリの中のブラウザで動画を開き、「音声保存」「映像保存」でそのまま保存する。

- 音声：配信されている一番良い音声を取り、WAV（24bit・元のサンプリング周波数）に展開するだけ。再圧縮はしない。
- 映像：一番高い解像度・コマ数の元データをそのまま mp4 にまとめる（再圧縮なし）。同じ画質なら編集ソフトで開きやすい形式（H.264／AAC）を優先。
- 保存先は毎回選択。前回の場所を覚える。
- アプリのブラウザでログインしていれば、その状態を保存のときだけ使う（一時ファイルは保存後すぐ削除）。
- 部品はアプリの中：yt-dlp（公式 Mac 版・チェックサム照合）、deno（公式・チェックサム照合）、ffmpeg（単体版）。外部サーバーへの送信なし、広告なし。
- yt-dlp はアプリが1日1回自分で新しくする。部品ごとの作り直しも毎週自動。

## 反映のしかた
1. `max-downloader/src/main.swift` などを直して main に送信する。
2. GitHub Actions「MAX Downloader（Mac アプリ）を作成」が Mac で `max-downloader/build.sh` を動かし、リリース `max-downloader` に MAX-Downloader.zip と latest.json を置く。
3. Mac 側
   - 入っていなければ mac-updater が ~/Applications/MAX Downloader.app に入れる（起動はしない）。
   - 開いている間は、アプリが10分ごとに新しい版を確認し、保存中でなく前面で使っていないときに自分で入れ替わる（⌘Q 不要）。
   - 閉じているときは mac-updater が入れ替える。

## テスト
- Actions の「確認」：部品の署名・版、opus → WAV（24bit・48kHz）の変換、起動の確認。
- 動作記録：Mac の ~/Library/Logs/MAX Downloader.log

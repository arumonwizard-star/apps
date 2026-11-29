#!/bin/bash
# X-FILE 同期のインストール（X-FILE の画面からコピーしたコマンドで実行）
TOKEN="$1"
if [ -z "$TOKEN" ]; then echo "X-FILE の画面からコピーしたコマンドを、そのまま貼り付けてください。"; exit 1; fi
BASE="https://x-file.xfile-drive.workers.dev/macsync"
TMP="$(mktemp -d)"
if ! curl -fsSL "$BASE/xfile-pages-sync.js" -o "$TMP/s.js"; then echo "ダウンロードできませんでした。ネットにつながっているか確かめて、もう一度貼り付けてください。"; exit 1; fi
sed -i '' "s|__TOKEN__|$TOKEN|" "$TMP/s.js"
APPDIR="$HOME/Applications"
APP="$APPDIR/X-FILE 同期.app"
mkdir -p "$APPDIR"
echo "X-FILE 同期をインストールしています…"
osascript -e 'tell application "X-FILE 同期" to quit' >/dev/null 2>&1
sleep 1
rm -rf "$APP"
if ! osacompile -l JavaScript -s -o "$APP" "$TMP/s.js"; then echo "作成に失敗しました。このウィンドウのスクショを Claude に見せてください。"; exit 1; fi
rm -rf "$TMP"
PL="$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c 'Add :LSUIElement bool true' "$PL" 2>/dev/null || /usr/libexec/PlistBuddy -c 'Set :LSUIElement true' "$PL"
/usr/libexec/PlistBuddy -c 'Set :CFBundleIdentifier app.xfile.pages-sync' "$PL" 2>/dev/null || /usr/libexec/PlistBuddy -c 'Add :CFBundleIdentifier string app.xfile.pages-sync' "$PL"
codesign --force --deep -s - "$APP" >/dev/null 2>&1
osascript -e 'tell application "System Events" to delete (every login item whose name is "X-FILE 同期")' >/dev/null 2>&1
osascript -e "tell application \"System Events\" to make login item at end with properties {path:\"$APP\", hidden:true}" >/dev/null 2>&1
open "$APP"
echo ""
echo "インストールしました。"
echo "「“X-FILE 同期”が“Pages”を制御しようとしています」などが出たら「OK」/「許可」を押してください。"
echo "このウィンドウは閉じて大丈夫です。"

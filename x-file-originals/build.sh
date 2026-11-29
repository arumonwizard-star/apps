#!/bin/bash
# X-FILE 元ファイル.app を作る（GitHub Actions の Mac で動く）
#   使い方: x-file-originals/build.sh <版の番号>
set -euo pipefail
cd "$(dirname "$0")"
BUILD="${1:-0}"
APP="X-FILE 元ファイル.app"
B=build
rm -rf "$APP" "$B" && mkdir -p "$B" "$APP/Contents/MacOS" "$APP/Contents/Resources"
for arch in arm64 x86_64; do
  swiftc -O -swift-version 5 -target "$arch-apple-macos13.0" src/main.swift -o "$B/T-$arch" -framework Cocoa -framework Network -framework ServiceManagement
done
lipo -create "$B/T-arm64" "$B/T-x86_64" -output "$APP/Contents/MacOS/XFileOriginals"
mkdir -p "$B/AppIcon.iconset"
for s in 16 32 128 256 512; do
  sips -z $s $s icon.png --out "$B/AppIcon.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) icon.png --out "$B/AppIcon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$B/AppIcon.iconset" -o "$APP/Contents/Resources/AppIcon.icns"
sed "s/__BUILD__/$BUILD/g" Info.plist > "$APP/Contents/Info.plist"
printf 'APPL????' > "$APP/Contents/PkgInfo"
codesign --force -s - --identifier jp.yuito.xfileoriginals "$APP/Contents/MacOS/XFileOriginals"
rm -rf "$B"
echo "作成: ${APP}（版 1.${BUILD}）"

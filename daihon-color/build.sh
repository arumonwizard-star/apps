#!/bin/bash
# 台本カラー.app を作る（GitHub Actions の Mac で動く）
# 外枠の実行ファイルは一度作ったら作り直さない（作り直すと Mac の許可が外れるため）。中身は src/core.js。
set -euo pipefail
cd "$(dirname "$0")"
APP="台本カラー.app"
mkdir -p build "$APP/Contents/MacOS" "$APP/Contents/Resources"
if [ ! -f "$APP/Contents/MacOS/DaihonColor" ]; then
  for arch in arm64 x86_64; do swiftc -O -swift-version 5 -target "$arch-apple-macos14.0" src/host.swift -o "build/host-$arch" -framework Cocoa -framework JavaScriptCore; done
  lipo -create build/host-arm64 build/host-x86_64 -output build/DaihonColor
  codesign --force -s - --identifier jp.yuito.daihoncolor build/DaihonColor
  cp build/DaihonColor "$APP/Contents/MacOS/DaihonColor"
fi
cp Info.plist "$APP/Contents/Info.plist"
cp AppIcon.icns src/core.js "$APP/Contents/Resources/"
printf 'APPL????' > "$APP/Contents/PkgInfo"
rm -rf build

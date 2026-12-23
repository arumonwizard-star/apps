#!/bin/bash
# テロップパレット.app を作る（GitHub Actions の Mac で動く）。 使い方: telop-palette/build.sh <版の番号>
# 外枠の実行ファイルは一度作ったら作り直さない（作り直すと Mac の許可が外れるため）。
set -euo pipefail
cd "$(dirname "$0")"
BUILD="${1:-0}"
APP="テロップパレット.app"
mkdir -p build "$APP/Contents/MacOS" "$APP/Contents/Resources"
for arch in arm64 x86_64; do
  swiftc -O -swift-version 5 -emit-library -target "$arch-apple-macos14.0" src/support.swift src/fcp.swift src/store.swift src/ui.swift \
    -o "build/core-$arch.dylib" -framework Cocoa -framework Carbon
done
lipo -create build/core-arm64.dylib build/core-x86_64.dylib -output "$APP/Contents/Resources/core.dylib"
codesign --force -s - "$APP/Contents/Resources/core.dylib"
if [ ! -f "$APP/Contents/MacOS/TelopPalette" ]; then
  for arch in arm64 x86_64; do swiftc -O -swift-version 5 -target "$arch-apple-macos14.0" src/host.swift -o "build/host-$arch"; done
  lipo -create build/host-arm64 build/host-x86_64 -output build/TelopPalette
  codesign --force -s - --identifier jp.yuito.teloppalette build/TelopPalette
  cp build/TelopPalette "$APP/Contents/MacOS/TelopPalette"
fi
cp Info.plist "$APP/Contents/Info.plist"
cp AppIcon.icns "$APP/Contents/Resources/AppIcon.icns"
echo "1.$BUILD" > "$APP/Contents/Resources/version"
printf 'APPL????' > "$APP/Contents/PkgInfo"
rm -rf build
echo "作成: ${APP}（版 1.${BUILD}）"

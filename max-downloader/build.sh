#!/bin/bash
# MAX Downloader.app を作る（GitHub Actions の Mac で動く。手元の Mac でも可）
#   使い方: max-downloader/build.sh <版の番号>
#   部品：yt-dlp（公式の Mac 版）・ffmpeg・deno をアプリの中に入れる
set -euo pipefail
cd "$(dirname "$0")"
BUILD="${1:-0}"
APP="MAX Downloader.app"
B=build
rm -rf "$APP" "$B" && mkdir -p "$B" "$APP/Contents/MacOS" "$APP/Contents/Resources/bin"

# 本体（Apple シリコン・Intel 両方）
for arch in arm64 x86_64; do
  swiftc -O -swift-version 5 -target "$arch-apple-macos13.3" src/main.swift -o "$B/T-$arch" \
    -framework Cocoa -framework WebKit -framework UniformTypeIdentifiers
done
lipo -create "$B/T-arm64" "$B/T-x86_64" -output "$APP/Contents/MacOS/MAXDownloader"

R="$APP/Contents/Resources/bin"
# yt-dlp（公式の配布物。チェックサムを照合する）
curl -fsSL -o "$B/yt-dlp_macos" https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos
curl -fsSL -o "$B/SUMS" https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS
(cd "$B" && grep ' yt-dlp_macos$' SUMS | shasum -a 256 -c -)
cp "$B/yt-dlp_macos" "$R/yt-dlp"; chmod +x "$R/yt-dlp"
"$R/yt-dlp" --version > "$R/yt-dlp.version"

# deno（公式の配布物。両方の Mac 用を1つにまとめる）
for a in aarch64 x86_64; do
  curl -fsSL -o "$B/deno-$a.zip" "https://github.com/denoland/deno/releases/latest/download/deno-$a-apple-darwin.zip"
  curl -fsSL -o "$B/deno-$a.zip.sha256sum" "https://github.com/denoland/deno/releases/latest/download/deno-$a-apple-darwin.zip.sha256sum"
  (cd "$B" && echo "$(awk '{print $1}' deno-$a.zip.sha256sum)  deno-$a.zip" | shasum -a 256 -c -)
  mkdir -p "$B/deno-$a" && ditto -x -k "$B/deno-$a.zip" "$B/deno-$a"
done
lipo -create "$B/deno-aarch64/deno" "$B/deno-x86_64/deno" -output "$R/deno"
chmod +x "$R/deno"

# ffmpeg（単体で動く版。両方の Mac 用を1つにまとめる）
gh release download --repo eugeneware/ffmpeg-static --pattern 'ffmpeg-darwin-arm64.gz' --pattern 'ffmpeg-darwin-x64.gz' --dir "$B" --clobber
gunzip -f "$B/ffmpeg-darwin-arm64.gz" "$B/ffmpeg-darwin-x64.gz"
lipo -create "$B/ffmpeg-darwin-arm64" "$B/ffmpeg-darwin-x64" -output "$R/ffmpeg"
chmod +x "$R/ffmpeg"
# Homebrew などの外部のライブラリに頼っていないことを確認
otool -L "$R/ffmpeg"
if otool -L "$R/ffmpeg" | grep -E '^\s' | grep -v -E '^\s*/(usr/lib|System/Library)/'; then echo "ffmpeg が外部ライブラリに依存"; exit 1; fi
# ffprobe（あれば入れる。無くても保存はできる）
if gh release download --repo eugeneware/ffmpeg-static --pattern 'ffprobe-darwin-arm64.gz' --pattern 'ffprobe-darwin-x64.gz' --dir "$B" --clobber 2>/dev/null; then
  gunzip -f "$B/ffprobe-darwin-arm64.gz" "$B/ffprobe-darwin-x64.gz" && lipo -create "$B/ffprobe-darwin-arm64" "$B/ffprobe-darwin-x64" -output "$R/ffprobe" && chmod +x "$R/ffprobe" && codesign --force -s - "$R/ffprobe" || rm -f "$R/ffprobe"
fi

# アイコン
mkdir -p "$B/AppIcon.iconset"
for s in 16 32 128 256 512; do
  sips -z $s $s icon.png --out "$B/AppIcon.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) icon.png --out "$B/AppIcon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$B/AppIcon.iconset" -o "$APP/Contents/Resources/AppIcon.icns"

sed "s/__BUILD__/$BUILD/g" Info.plist > "$APP/Contents/Info.plist"
printf 'APPL????' > "$APP/Contents/PkgInfo"

# 署名（その場の署名。yt-dlp は配布元の署名のまま）
codesign --force -s - "$R/deno"
codesign --force -s - "$R/ffmpeg"
codesign --force -s - --identifier jp.yuito.maxdownloader "$APP/Contents/MacOS/MAXDownloader"
rm -rf "$B"
echo "作成: ${APP}（版 1.${BUILD}）"

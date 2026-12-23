#!/bin/bash
# Voice FIX.component を作る（GitHub Actions の Mac で動く）  使い方: voice-fix/build.sh <版>
set -euo pipefail
cd "$(dirname "$0")"
bash tools/fetch.sh
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release -DCMAKE_OSX_ARCHITECTURES=arm64 -DVOICEFIX_VERSION="$1"
cmake --build build --config Release --target VoiceFIX_AU -j3
P="build/VoiceFIX_artefacts/Release/AU/Voice FIX.component"
mkdir -p "$P/Contents/Frameworks" "$P/Contents/Resources/models"
cp third_party/models/*.onnx "$P/Contents/Resources/models/"
cp third_party/ort/ThirdPartyNotices.txt "$P/Contents/Resources/"
L=$(basename "$(otool -L "$P/Contents/MacOS/Voice FIX" | awk '/onnxruntime/{print $1}')")
lipo third_party/ort/lib/"$L" -thin arm64 -output "$P/Contents/Frameworks/$L"
for r in $(otool -l "$P/Contents/MacOS/Voice FIX" | awk '/LC_RPATH/{f=1} f&&/path /{print $2;f=0}'); do install_name_tool -delete_rpath "$r" "$P/Contents/MacOS/Voice FIX"; done
install_name_tool -add_rpath @loader_path/../Frameworks "$P/Contents/MacOS/Voice FIX"
codesign --force -s - "$P/Contents/Frameworks/$L"
codesign --force -s - "$P"
codesign -v --strict "$P"; otool -L "$P/Contents/MacOS/Voice FIX" | head -4; du -sh "$P"
rm -f Voice-FIX.zip; ditto -c -k --keepParent "$P" Voice-FIX.zip

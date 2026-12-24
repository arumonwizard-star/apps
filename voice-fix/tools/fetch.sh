#!/bin/bash
# 部品（AI モデル・実行環境・テスト用の音）を third_party に取得する
set -euo pipefail
cd "$(dirname "$0")/.."; mkdir -p third_party/models third_party/audio; cd third_party
ORT="${ORT_VERSION:-1.22.0}"
case "$(uname) $ORT" in "Darwin 1.22.0") P=osx-universal2;; Darwin*) P=osx-arm64;; *) P=linux-x64;; esac
get() { curl -fsSL --retry 4 -o "$2" "$1"; }
sum() { [ "$( (sha256sum "$1" 2>/dev/null || shasum -a 256 "$1") | cut -d' ' -f1)" = "$2" ] || { echo "中身が違います: $1"; exit 1; }; }
[ -d ort ] || { get "https://github.com/microsoft/onnxruntime/releases/download/v$ORT/onnxruntime-$P-$ORT.tgz" ort.tgz; mkdir ort; tar xzf ort.tgz -C ort --strip-components 1; rm ort.tgz; }
if [ ! -f models/vocal.onnx ]; then
  get https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/UVR-MDX-NET-Voc_FT.onnx voc.onnx
  sum voc.onnx 534b2070fcc7df514b13ef660dc8cbb328679c2374d04354a5c42bb14ecce111
  python3 -m venv venv && venv/bin/pip -q install onnx && venv/bin/python ../tools/shorten_model.py voc.onnx models/vocal.onnx 128
  rm -rf voc.onnx venv
fi
if [ ! -f models/enc.onnx ]; then
  git clone -q --depth 1 https://github.com/Rikorose/DeepFilterNet dfn
  sum dfn/models/DeepFilterNet3_onnx.tar.gz c94d91f70911001c946e0fabb4aa9adc37045f45a03b56008cb0c8244cb63616
  mkdir x && tar xzf dfn/models/DeepFilterNet3_onnx.tar.gz -C x
  cp x/tmp/export/*.onnx models/
  cp dfn/assets/clean_freesound_33711.wav audio/clean.wav; cp dfn/assets/rir_sim_1001_w11.7_l2.6_h2.5_rt60_0.7919.wav audio/rir.wav
  rm -rf dfn x
fi
echo "取得しました"

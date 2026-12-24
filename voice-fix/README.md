# Voice FIX

音割れ・風切音・残響（Dereverb）・ボーカル抽出を 1 つにまとめた Audio Units プラグイン（Logic Pro / Final Cut Pro、Apple シリコン）。

- `src/DeclipCore.h`：音割れ（割れた区間を前後の音から予測して復元）
- `src/VoiceCore.h`：ボーカル抽出（UVR-MDX-NET-Voc_FT）→ 風切音（DeepFilterNet3 を低域だけに使用）→ Dereverb（WPE ＋ 残った響きの抑制）。裏のスレッドで窓ごとに処理する
- 強度 0 の機能は動かず、遅れも増えない。遅れ：音割れだけ 約0.05秒／風切音・Dereverb 約0.7秒／ボーカル抽出 約3.9秒（ソフト側に申告済み）
- ボーカル抽出の計算：書き出し中は必ず正確な方式。再生中に CPU で間に合わない Mac だけ、わずかに差のある速い方式（Core ML）を使う
- 部品の取得：`bash tools/fetch.sh`（モデルはリポジトリに入れない）
- テスト：`test/core_test.cpp`（音割れ）、`test/voice_test.cpp`（ほか 3 つ。コンパイルのしかたは `.github/workflows/voice-fix.yml`）
- 画面と遅れの確認：CMake の `Snapshot` を作り `VOICEFIX_MODELS=third_party/models Snapshot out.png on`
- 反映：main に送信すると GitHub Actions が作成・検証してリリース `voice-fix` に置き、mac-updater が
  `~/Library/Audio/Plug-Ins/Components/Voice FIX.component` を入れ替える。使用中のソフトは次に起動したときから新しい版
- ひとつ前の版：`~/Applications/.apps-updater/prev/Voice FIX.component.prev`

使用モデル：UVR-MDX-NET-Voc_FT（Ultimate Vocal Remover / KUIELab MDX-Net）、DeepFilterNet3（Hendrik Schröter、MIT / Apache-2.0）

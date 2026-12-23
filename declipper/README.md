# Declipper

音割れを直す Audio Units プラグイン（Logic Pro / Final Cut Pro）。

- 修復エンジン：`src/DeclipCore.h`（割れた区間を、前後の音から予測して復元）
- テスト：`g++ -std=c++17 -O3 test/core_test.cpp -o /tmp/ct && /tmp/ct`
- 画面の確認：CMake の `Snapshot` を作って `Snapshot out.png`
- 反映：main に送信すると GitHub Actions が作成してリリース `declipper` に置き、各 Mac の mac-updater が
  `~/Library/Audio/Plug-Ins/Components/Declipper.component` を入れ替える。
  使用中のソフトは、次に起動したときから新しい版になる。
- ひとつ前の版は `~/Applications/.apps-updater/prev/Declipper.component.prev`

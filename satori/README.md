# サトリ

相手が頭の中で思い浮かべた名前・言葉を当てるメンタルマジック用アプリ（演者が手元のスマホで使う）。

- 動く場所：https://claude.ai/artifact/FnjCDhrbeHxzatZqNWWGcv （Claude 上のページ、本人のみ）
- 画面：src/index.html ／ 絞り込みの計算：src/engine.js ／ 言葉の一覧：src/data.js（自動生成）
- 言葉の追加：tools/lists.py を編集して `cd satori/tools && python3 build.py`
  （要 `pip install japanese-personal-name-dataset wordfreq fugashi unidic-lite jaconv`）
- テスト：`node satori/tools/test.js`
- 反映：src の3ファイルを上のページに publish_files で上書きする（Claude のチャットから）。main への送信だけでは反映されない。開いているページは自動で新しい版になる。

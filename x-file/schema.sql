CREATE TABLE IF NOT EXISTS items (
  id          TEXT PRIMARY KEY,
  parent_id   TEXT,                -- NULL = いちばん上（マイドライブ）
  type        TEXT NOT NULL CHECK (type IN ('folder', 'video', 'image', 'file')),
  name        TEXT NOT NULL,
  orig_id     TEXT,                -- 動画・音源の元のファイル（Google ドライブ）。ダウンロードはこれを使う
  youtube_id  TEXT,
  yt_account  TEXT,               -- アプリから上げた動画の YouTube アカウント（タイトル同期に使う）
  image_url   TEXT,
  thumb_url   TEXT,
  delete_url  TEXT,
  page_url    TEXT,               -- Gyazo の画像ページ（gyazo.com/...）
  host        TEXT,               -- 画像の保存先：gyazo / imgbb
  host_id     TEXT,               -- 保存先での画像 ID（Gyazo の削除に使う）
  width       INTEGER,
  height      INTEGER,
  pinned_at   INTEGER,           -- ピン留めした日時（NULL = ピン留めなし。フォルダのみ）
  added_by    TEXT,
  created_at  INTEGER NOT NULL,
  mime        TEXT,               -- ファイル（Google ドライブ）の種類
  size        INTEGER,
  pdf_at      INTEGER,           -- Pages などの最新 PDF を受け取った日時（中身は KV）
  vis         TEXT,              -- 鍵：NULL=全員 / me=自分だけ / group=グループ / people=選んだ人
  vis_group   TEXT,
  vis_names   TEXT,              -- JSON：選んだ人の名前
  src_title   TEXT,              -- iCloud の書類の元の名前（Mac の自動 PDF で書類を探すのに使う）
  updated_at  INTEGER,
  duration    REAL,              -- 動画・音源の長さ（秒）
  orig_name   TEXT,              -- 追加したときの元のファイル名（重複の確認に使う）
  pos         REAL,              -- フォルダの並び順（ドラッグで並べ替え）
  icon        TEXT,              -- フォルダのアイコン画像のキー（画像は KV の ficon:<id>）
  preview     TEXT,              -- Cosense ドキュメントのカードに出す中身
  pdf_req_at  INTEGER,           -- PDF の「更新」が押された時刻
  pdf_req_by  TEXT,              -- 押した人
  color       TEXT,              -- フォルダの色（#rrggbb）
  owner       TEXT,              -- マイドライブの持ち主（NULL ならハイパードライブ）
  shared      TEXT,              -- 共有した人の名前（JSON 配列）。ここから下だけ見られる
  proj        INTEGER            -- 1 = プロジェクト（いちばん上のフォルダ。メンバーを選んで、そのメンバーだけに見える）
);
CREATE INDEX IF NOT EXISTS idx_items_parent ON items (parent_id);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

-- メンバー（1人ずつ別のログイン。外すと、その人だけログアウトされる）
CREATE TABLE IF NOT EXISTS members (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  last_seen   INTEGER,
  dev         TEXT               -- 端末の種類（iPhone・Mac など）
);

-- 動作記録（失敗の理由など。最新 500 件）
CREATE TABLE IF NOT EXISTS logs (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     INTEGER NOT NULL,
  who    TEXT,
  level  TEXT,
  msg    TEXT,
  detail TEXT
);

-- アイコン画像（表示名ごと。同じ名前なら別の端末でも同じアイコン）
CREATE TABLE IF NOT EXISTS avatars (name TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL, orig TEXT, crop TEXT);

-- 履歴（追加・削除・変更を、誰がいつやったか。消さずに残す）
CREATE TABLE IF NOT EXISTS activity (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        INTEGER NOT NULL,
  who_id    TEXT,
  who_name  TEXT,
  action    TEXT NOT NULL,      -- add / rename / move / delete / pin / unpin / profile / sync-delete
  item_id   TEXT,
  item_type TEXT,
  item_name TEXT,
  detail    TEXT,
  owner     TEXT
);

-- コメントとリアクション
CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, item_id TEXT NOT NULL, at INTEGER NOT NULL, who_id TEXT, who_name TEXT, body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_comments_item ON comments (item_id, at);
CREATE TABLE IF NOT EXISTS reactions (item_id TEXT NOT NULL, who_name TEXT NOT NULL, emoji TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (item_id, who_name, emoji));

-- アルバム（写真・動画・ファイルを、フォルダから動かさずにまとめる。1つを複数のアルバムに入れられる）
CREATE TABLE IF NOT EXISTS albums (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_by TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS album_items (album_id TEXT NOT NULL, item_id TEXT NOT NULL, added_by TEXT, added_at INTEGER NOT NULL, PRIMARY KEY (album_id, item_id));
CREATE INDEX IF NOT EXISTS idx_album_items_item ON album_items (item_id);

-- ブックマーク（人ごと。表示名が同じなら別の端末でも同じ）
CREATE TABLE IF NOT EXISTS bookmarks (who_name TEXT NOT NULL, item_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (who_name, item_id));

-- いまアプリを開いている人（表示名ごと。開いている間は 30 秒おきに更新）
CREATE TABLE IF NOT EXISTS presence (name TEXT PRIMARY KEY, last_at INTEGER NOT NULL, role TEXT, place TEXT);

-- 通知（プッシュ通知）を受け取る端末
CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, name TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at INTEGER NOT NULL, role TEXT);

-- グループ（鍵で「劇団員のみ」などに使う）
CREATE TABLE IF NOT EXISTS groups (id TEXT PRIMARY KEY, name TEXT NOT NULL, members TEXT NOT NULL, created_by TEXT, created_at INTEGER NOT NULL);

-- 1人ずつのパスワード（名前ごと）。まだ無い人は、みんな共通の招待パスワードで入れる
CREATE TABLE IF NOT EXISTS users (name TEXT PRIMARY KEY, pass_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS trash (id TEXT PRIMARY KEY, name TEXT, type TEXT, n INTEGER, deleted_by TEXT, deleted_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS trash_at ON trash(deleted_at);
CREATE TABLE IF NOT EXISTS trash_items (item_id TEXT PRIMARY KEY, trash_id TEXT NOT NULL, yt TEXT, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS trash_items_t ON trash_items(trash_id);
CREATE INDEX IF NOT EXISTS trash_items_yt ON trash_items(yt);

CREATE TABLE IF NOT EXISTS views (item_id TEXT NOT NULL, who TEXT NOT NULL, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 1, use_at INTEGER, PRIMARY KEY (item_id, who));
CREATE INDEX IF NOT EXISTS views_item ON views(item_id, last_at);

-- 共有されたものだけ見られる人（リンクから入った人など）
CREATE TABLE IF NOT EXISTS limited (name TEXT PRIMARY KEY, at INTEGER);
-- 見る権限のリクエスト（劇団員以外の人 → 管理者が承認）
CREATE TABLE IF NOT EXISTS access_requests (id TEXT PRIMARY KEY, name TEXT NOT NULL, item_id TEXT NOT NULL, at INTEGER, status TEXT, done_at INTEGER, done_by TEXT);

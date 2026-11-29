CREATE TABLE IF NOT EXISTS items_new (
  id TEXT PRIMARY KEY, parent_id TEXT,
  type TEXT NOT NULL CHECK (type IN ('folder', 'video', 'image', 'file')),
  name TEXT NOT NULL, youtube_id TEXT, yt_account TEXT, image_url TEXT, thumb_url TEXT, delete_url TEXT, page_url TEXT,
  host TEXT, host_id TEXT, width INTEGER, height INTEGER, pinned_at INTEGER, added_by TEXT, created_at INTEGER NOT NULL,
  mime TEXT, size INTEGER
);
INSERT INTO items_new (id, parent_id, type, name, youtube_id, yt_account, image_url, thumb_url, delete_url, page_url, host, host_id, width, height, pinned_at, added_by, created_at)
  SELECT id, parent_id, type, name, youtube_id, yt_account, image_url, thumb_url, delete_url, page_url, host, host_id, width, height, pinned_at, added_by, created_at FROM items;
DROP TABLE items;
ALTER TABLE items_new RENAME TO items;
CREATE INDEX IF NOT EXISTS idx_items_parent ON items (parent_id);
CREATE TABLE IF NOT EXISTS avatars (name TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, who_id TEXT, who_name TEXT,
  action TEXT NOT NULL, item_id TEXT, item_type TEXT, item_name TEXT, detail TEXT
);

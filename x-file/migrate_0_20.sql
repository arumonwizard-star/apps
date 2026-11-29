CREATE TABLE IF NOT EXISTS albums (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_by TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS album_items (album_id TEXT NOT NULL, item_id TEXT NOT NULL, added_by TEXT, added_at INTEGER NOT NULL, PRIMARY KEY (album_id, item_id));
CREATE INDEX IF NOT EXISTS idx_album_items_item ON album_items (item_id);

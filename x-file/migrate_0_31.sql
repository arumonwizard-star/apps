CREATE TABLE IF NOT EXISTS trash (id TEXT PRIMARY KEY, name TEXT, type TEXT, n INTEGER, deleted_by TEXT, deleted_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS trash_at ON trash(deleted_at);
CREATE TABLE IF NOT EXISTS trash_items (item_id TEXT PRIMARY KEY, trash_id TEXT NOT NULL, yt TEXT, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS trash_items_t ON trash_items(trash_id);
CREATE INDEX IF NOT EXISTS trash_items_yt ON trash_items(yt);

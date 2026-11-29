CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, item_id TEXT NOT NULL, at INTEGER NOT NULL, who_id TEXT, who_name TEXT, body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_comments_item ON comments (item_id, at);
CREATE TABLE IF NOT EXISTS reactions (item_id TEXT NOT NULL, who_name TEXT NOT NULL, emoji TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (item_id, who_name, emoji));

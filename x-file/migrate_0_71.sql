CREATE TABLE IF NOT EXISTS access_requests (id TEXT PRIMARY KEY, name TEXT NOT NULL, item_id TEXT NOT NULL, at INTEGER, status TEXT, done_at INTEGER, done_by TEXT);

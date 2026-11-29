ALTER TABLE items ADD COLUMN orig_name TEXT;
UPDATE items SET orig_name = name WHERE type != 'folder' AND orig_name IS NULL;

ALTER TABLE items ADD COLUMN pos REAL;
ALTER TABLE items ADD COLUMN icon TEXT;
UPDATE items SET pos = (SELECT COUNT(*) FROM items b WHERE b.type = 'folder' AND b.parent_id IS items.parent_id AND (b.created_at > items.created_at OR (b.created_at = items.created_at AND b.id > items.id))) WHERE type = 'folder';
UPDATE reactions SET emoji = '🫨' WHERE emoji = '🫪';

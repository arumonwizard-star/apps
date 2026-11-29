ALTER TABLE items ADD COLUMN src_title TEXT;
ALTER TABLE push_subs ADD COLUMN role TEXT;
UPDATE items SET src_title = name WHERE host = 'link' AND src_title IS NULL;

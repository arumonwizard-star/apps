ALTER TABLE items ADD COLUMN owner TEXT;
ALTER TABLE activity ADD COLUMN owner TEXT;
UPDATE activity SET detail = 'ハイパードライブ' WHERE action = 'move' AND detail = 'マイドライブ';

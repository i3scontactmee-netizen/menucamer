ALTER TABLE restaurant ADD COLUMN fin TEXT DEFAULT '';
CREATE TABLE IF NOT EXISTS stat(jour TEXT, type TEXT, rid INT, n INT, PRIMARY KEY(jour,type,rid));
CREATE TABLE IF NOT EXISTS signalement(id INTEGER PRIMARY KEY, offre_id INT, prix INT, note TEXT, jour TEXT);

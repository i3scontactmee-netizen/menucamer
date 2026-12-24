CREATE TABLE IF NOT EXISTS quartier(id INTEGER PRIMARY KEY, ville TEXT, nom TEXT, UNIQUE(ville,nom));
CREATE TABLE IF NOT EXISTS utilisateur(id INTEGER PRIMARY KEY, nom TEXT, tel TEXT UNIQUE, mdp TEXT, role TEXT);
CREATE TABLE IF NOT EXISTS restaurant(id INTEGER PRIMARY KEY, user_id INT, quartier_id INT, nom TEXT, repere TEXT, statut TEXT DEFAULT 'attente');
CREATE TABLE IF NOT EXISTS element(id INTEGER PRIMARY KEY, nom TEXT UNIQUE, categorie TEXT, statut TEXT DEFAULT 'valide');
CREATE TABLE IF NOT EXISTS offre(id INTEGER PRIMARY KEY, restaurant_id INT, type TEXT, titre TEXT, description TEXT, prix INT, jours TEXT, disponible INT DEFAULT 1, maj TEXT DEFAULT CURRENT_DATE);
CREATE TABLE IF NOT EXISTS offre_element(offre_id INT, element_id INT, groupe INT, PRIMARY KEY(offre_id,element_id));
CREATE TABLE IF NOT EXISTS tentative(tel TEXT PRIMARY KEY, n INT, debut INT);
INSERT OR IGNORE INTO quartier(ville,nom) VALUES('Yaoundé','Bastos'),('Yaoundé','Biyem-Assi'),('Yaoundé','Essos'),('Douala','Akwa'),('Douala','Bonapriso');
INSERT OR IGNORE INTO element(nom,categorie) VALUES('Ndolè','plat'),('Eru','plat'),('Poulet DG','plat'),('Poisson braisé','plat'),('Plantain','accompagnement'),('Miondo','accompagnement'),('Riz','accompagnement');

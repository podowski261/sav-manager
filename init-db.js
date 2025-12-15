const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database.sqlite');

db.serialize(() => {
  // CLIENTS
  db.run(`CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY, nom TEXT, telephone TEXT, email TEXT, adresse TEXT, 
    created_at TEXT DEFAULT (datetime('now','localtime')), updated_at TEXT DEFAULT (datetime('now','localtime'))
  )`);

  // MACHINES (Ampiana date_achat)
  db.run(`CREATE TABLE IF NOT EXISTS machines (
    id INTEGER PRIMARY KEY, client_id INTEGER, marque TEXT, modele TEXT, numero_serie TEXT UNIQUE, 
    cpu TEXT, ram TEXT, stockage TEXT, details TEXT, date_achat TEXT,
    created_at TEXT DEFAULT (datetime('now','localtime')), updated_at TEXT DEFAULT (datetime('now','localtime')), 
    FOREIGN KEY(client_id) REFERENCES clients(id))`);

  // INTERVENTIONS
  db.run(`CREATE TABLE IF NOT EXISTS interventions (
    id INTEGER PRIMARY KEY, code TEXT UNIQUE, client_id INTEGER, machine_id INTEGER, 
    panne_signalee TEXT, accessoires TEXT, diagnostic TEXT, solution TEXT, 
    statut TEXT DEFAULT 'CONFIRME', 
    created_at TEXT DEFAULT (datetime('now','localtime')), updated_at TEXT DEFAULT (datetime('now','localtime')), 
    created_by TEXT, updated_by TEXT,
    FOREIGN KEY(client_id) REFERENCES clients(id), FOREIGN KEY(machine_id) REFERENCES machines(id))`);

  // UTILISATEURS
  db.run(`CREATE TABLE IF NOT EXISTS utilisateurs (
    id INTEGER PRIMARY KEY, username TEXT UNIQUE, password TEXT, role TEXT DEFAULT 'TECHNICIEN', 
    created_at TEXT DEFAULT (datetime('now','localtime')))`);

  // CONFIG (Ampiana jours_garantie)
  db.run(`CREATE TABLE IF NOT EXISTS config (
    id INTEGER PRIMARY KEY CHECK (id = 1), nom_atelier TEXT, adresse TEXT, telephone TEXT, email TEXT, logo_path TEXT,
    jours_garantie INTEGER DEFAULT 30
  )`);

  // MESSAGES (Vaovao)
  db.run(`CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY, sender TEXT, content TEXT, file_path TEXT, created_at TEXT DEFAULT (datetime('now','localtime'))
  )`);

  // DONNEES PAR DEFAUT
  db.run("INSERT OR IGNORE INTO utilisateurs (username, password, role) VALUES ('admin', 'admin26', 'ADMIN')");
  db.run(`INSERT OR IGNORE INTO config (id, nom_atelier, adresse, telephone, email, jours_garantie) 
          VALUES (1, 'ATELIER SAV', 'Antananarivo', '034 00 000 00', 'contact@sav.mg', 30)`);

  console.log('Base de données mise à jour (Garantie, Messages, Date Achat).');
});
db.close();
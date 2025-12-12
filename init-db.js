// init-db.js
const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database.sqlite');

db.serialize(() => {
  // ... (Clients, Machines, Interventions, Utilisateurs : TSY MIOVA IREO)
  // Averiko eto vetivety fa tsy miova ny structure-ny teo aloha.
  
  db.run(`CREATE TABLE IF NOT EXISTS clients (id INTEGER PRIMARY KEY, nom TEXT, telephone TEXT, email TEXT, adresse TEXT, created_at TEXT DEFAULT (datetime('now','localtime')), updated_at TEXT DEFAULT (datetime('now','localtime')))`);
  db.run(`CREATE TABLE IF NOT EXISTS machines (id INTEGER PRIMARY KEY, client_id INTEGER, marque TEXT, modele TEXT, numero_serie TEXT UNIQUE, cpu TEXT, ram TEXT, stockage TEXT, details TEXT, created_at TEXT DEFAULT (datetime('now','localtime')), updated_at TEXT DEFAULT (datetime('now','localtime')), FOREIGN KEY(client_id) REFERENCES clients(id))`);
  db.run(`CREATE TABLE IF NOT EXISTS interventions (id INTEGER PRIMARY KEY, code TEXT UNIQUE, client_id INTEGER, machine_id INTEGER, panne_signalee TEXT, accessoires TEXT, diagnostic TEXT, solution TEXT, statut TEXT DEFAULT 'CONFIRME', created_at TEXT DEFAULT (datetime('now','localtime')), updated_at TEXT DEFAULT (datetime('now','localtime')), created_by TEXT, updated_by TEXT, FOREIGN KEY(client_id) REFERENCES clients(id), FOREIGN KEY(machine_id) REFERENCES machines(id))`);
  db.run(`CREATE TABLE IF NOT EXISTS utilisateurs (id INTEGER PRIMARY KEY, username TEXT UNIQUE, password TEXT, role TEXT DEFAULT 'TECHNICIEN', created_at TEXT DEFAULT (datetime('now','localtime')))`);

  // --- VAOVAO: TABLE CONFIGURATION ---
  db.run(`CREATE TABLE IF NOT EXISTS config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    nom_atelier TEXT,
    adresse TEXT,
    telephone TEXT,
    email TEXT,
    logo_path TEXT
  )`);

  // Config par défaut
  db.run(`INSERT OR IGNORE INTO config (id, nom_atelier, adresse, telephone, email) 
          VALUES (1, 'ATELIER SAV INFORMATIQUE', 'Lot IVC Antananarivo', '034 00 000 00', 'contact@sav.mg')`);

  // Admin par défaut
  db.run("INSERT OR IGNORE INTO utilisateurs (username, password, role) VALUES ('admin', 'admin26', 'ADMIN')");

  console.log('Base de données initialisée avec Config Atelier.');
});

db.close();
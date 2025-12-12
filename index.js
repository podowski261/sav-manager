// index.js (VERSION FINALE COMPLETE)
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const multer = require('multer');

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static('public'));

// Configuration Upload (Logo)
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const dir = 'public/uploads';
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: function (req, file, cb) {
    cb(null, 'logo_atelier' + path.extname(file.originalname));
  }
});
const upload = multer({ storage: storage });

function getDb() { return new sqlite3.Database('./database.sqlite'); }

const PRINT_DIR = path.join(__dirname, 'print_history');
if (!fs.existsSync(PRINT_DIR)) { fs.mkdirSync(PRINT_DIR, { recursive: true }); }

function generateInterventionCode() {
  const now = new Date();
  const year = now.getFullYear();
  const random = Math.floor(Math.random() * 1000000);
  const padded = String(random).padStart(6, '0');
  return `${year}-${padded}`;
}

app.get('/', (req, res) => res.send('SAV Backend OK'));

// =======================
//  CONFIG & SETTINGS
// =======================
app.get('/config', (req, res) => {
  const db = getDb();
  db.get('SELECT * FROM config WHERE id = 1', [], (err, row) => { db.close(); res.json(row || {}); });
});

app.post('/config', upload.single('logo'), (req, res) => {
  const db = getDb();
  const { nom_atelier, adresse, telephone, email } = req.body;
  let sql = `UPDATE config SET nom_atelier=?, adresse=?, telephone=?, email=? WHERE id=1`;
  let params = [nom_atelier, adresse, telephone, email];
  if (req.file) {
    const logoPath = '/uploads/' + req.file.filename;
    sql = `UPDATE config SET nom_atelier=?, adresse=?, telephone=?, email=?, logo_path=? WHERE id=1`;
    params.push(logoPath);
  }
  db.run(sql, params, function(err) {
    db.close();
    if (err) return res.status(500).json({ error: 'Erreur update config' });
    res.json({ success: true });
  });
});

// =======================
//  AUTH & USERS
// =======================
app.post('/login', (req, res) => {
  const db = getDb();
  const { username, password } = req.body;
  db.get('SELECT * FROM utilisateurs WHERE username = ? AND password = ?', [username, password], (err, row) => {
    db.close();
    if (err || !row) return res.status(401).json({ error: 'Identifiants incorrects' });
    res.json({ username: row.username, role: row.role });
  });
});

app.get('/users', (req, res) => {
  const db = getDb();
  db.all('SELECT id, username, role, created_at FROM utilisateurs ORDER BY id ASC', [], (err, rows) => { db.close(); res.json(rows); });
});

app.post('/users', (req, res) => {
  const db = getDb();
  const { username, password, role } = req.body;
  db.run('INSERT INTO utilisateurs (username, password, role) VALUES (?, ?, ?)', [username, password, role], function(err) {
    db.close();
    if(err) return res.status(500).json({ error: 'Erreur creation' });
    res.json({ id: this.lastID });
  });
});

app.delete('/users/:id', (req, res) => {
  const db = getDb();
  // Protection admin id=1
  if(req.params.id == 1) { db.close(); return res.status(403).json({ error: 'Impossible supprimer admin principal' }); }
  db.run('DELETE FROM utilisateurs WHERE id = ?', [req.params.id], function() { db.close(); res.json({ success: true }); });
});

// VAOVAO: PATCH USER (Modifier)
app.patch('/users/:id', (req, res) => {
  const db = getDb();
  const { username, password, role } = req.body;
  const id = req.params.id;
  if (id == 1 && role && role !== 'ADMIN') return res.status(403).json({ error: 'Impossible de changer le rôle du Super Admin' });

  db.get('SELECT * FROM utilisateurs WHERE id = ?', [id], (err, row) => {
    if(!row) { db.close(); return res.status(404).json({error: 'Introuvable'}); }
    const u = username || row.username;
    const p = password || row.password;
    const r = role || row.role;
    db.run('UPDATE utilisateurs SET username=?, password=?, role=? WHERE id=?', [u, p, r, id], function(err2) {
      db.close();
      if(err2) return res.status(500).json({error: 'Erreur update'});
      res.json({success: true});
    });
  });
});

// =======================
//  CLIENTS & MACHINES
// =======================
app.get('/clients', (req, res) => { const db = getDb(); db.all('SELECT * FROM clients ORDER BY created_at DESC', [], (e,r)=>{db.close();res.json(r)}); });
app.post('/clients', (req, res) => { const db = getDb(); const {nom,telephone,email,adresse}=req.body; db.run('INSERT INTO clients (nom,telephone,email,adresse) VALUES (?,?,?,?)',[nom,telephone,email,adresse], function(){db.close();res.json({id:this.lastID})}); });

// VAOVAO: PATCH CLIENT (Modifier)
app.patch('/clients/:id', (req, res) => {
  const db = getDb();
  const { nom, telephone, email, adresse } = req.body;
  const id = req.params.id;
  db.get('SELECT * FROM clients WHERE id=?',[id],(err,row)=>{
    if(!row){db.close();return res.status(404).json({error:'Introuvable'});}
    const n = nom!==undefined?nom:row.nom; const t = telephone!==undefined?telephone:row.telephone;
    const e = email!==undefined?email:row.email; const a = adresse!==undefined?adresse:row.adresse;
    db.run('UPDATE clients SET nom=?, telephone=?, email=?, adresse=?, updated_at=datetime("now","localtime") WHERE id=?',[n,t,e,a,id],()=>{db.close();res.json({success:true})});
  });
});

app.get('/machines', (req, res) => { const db = getDb(); db.all('SELECT * FROM machines ORDER BY created_at DESC', [], (e,r)=>{db.close();res.json(r)}); });
app.get('/clients/:id/machines', (req, res) => { const db = getDb(); db.all('SELECT * FROM machines WHERE client_id = ?', [req.params.id], (e,r)=>{db.close();res.json(r)}); });

// =======================
//  INTERVENTIONS
// =======================
app.get('/interventions', (req, res) => { const db = getDb(); db.all('SELECT * FROM interventions ORDER BY created_at DESC', [], (e,r)=>{db.close();res.json(r)}); });
app.delete('/interventions/:id', (req, res) => { const db = getDb(); db.run('DELETE FROM interventions WHERE id = ?', [req.params.id], function(){db.close();res.json({success:true})}); });
app.patch('/interventions/:id', (req, res) => {
  const db = getDb();
  const { panne_signalee, diagnostic, solution, statut, updated_by } = req.body;
  const user = updated_by || 'SYSTEM';
  db.get('SELECT * FROM interventions WHERE id=?',[req.params.id],(e,row)=>{
    if(!row){db.close();return res.status(404).json({error:'Introuvable'});}
    const p = panne_signalee!==undefined?panne_signalee:row.panne_signalee;
    const d = diagnostic!==undefined?diagnostic:row.diagnostic;
    const s = solution!==undefined?solution:row.solution;
    const st = statut!==undefined?statut:row.statut;
    db.run('UPDATE interventions SET panne_signalee=?, diagnostic=?, solution=?, statut=?, updated_by=?, updated_at=datetime("now","localtime") WHERE id=?',[p,d,s,st,user,req.params.id],()=>{db.close();res.json({success:true})});
  });
});

// =======================
//  STATS
// =======================
app.get('/stats/overview', (req, res) => {
  const db = getDb();
  const result = { interventions: {}, clients: {}, machines: {} };
  db.serialize(() => {
    db.get(`SELECT COUNT(*) AS total, SUM(CASE WHEN statut='CONFIRME' THEN 1 ELSE 0 END) AS nb_confirme, SUM(CASE WHEN statut='EN_COURS' THEN 1 ELSE 0 END) AS nb_en_cours, SUM(CASE WHEN statut='TERMINE' THEN 1 ELSE 0 END) AS nb_termine, SUM(CASE WHEN statut='ANNULE' THEN 1 ELSE 0 END) AS nb_annule FROM interventions`, [], (e, row) => {
      result.interventions = row;
      db.get(`SELECT COUNT(*) AS nb_today FROM interventions WHERE date(created_at) = date('now','localtime')`, [], (e2, row2) => {
        result.interventions.today = row2 ? row2.nb_today : 0;
        db.get('SELECT COUNT(*) as c FROM clients', [], (e, r) => result.clients.total = r.c);
        db.get('SELECT COUNT(*) as m FROM machines', [], (e, r) => { result.machines.total = r.m; db.close(); res.json(result); });
      });
    });
  });
});
app.get('/stats/interventions-by-day', (req, res) => { const db = getDb(); const off = `-${(parseInt(req.query.days)||7)-1} day`; db.all(`SELECT date(created_at) AS jour, COUNT(*) AS nb_total, SUM(CASE WHEN statut='TERMINE' THEN 1 ELSE 0 END) AS nb_termine FROM interventions WHERE date(created_at) >= date('now','localtime', ?) GROUP BY jour ORDER BY jour`, [off], (e,r)=>{db.close();res.json(r||[])}); });
app.get('/stats/interventions-by-brand', (req, res) => { const db = getDb(); db.all(`SELECT m.marque, COUNT(*) as nb FROM interventions i JOIN machines m ON i.machine_id = m.id GROUP BY m.marque ORDER BY nb DESC LIMIT 5`, [], (e,r)=>{db.close();res.json(r||[])}); });
app.get('/stats/interventions-by-issue', (req, res) => { const db = getDb(); db.all(`SELECT panne_signalee as panne, COUNT(*) as nb FROM interventions WHERE panne_signalee IS NOT NULL GROUP BY panne_signalee ORDER BY nb DESC LIMIT 5`, [], (e,r)=>{db.close();res.json(r||[])}); });

// =======================
//  EXPORT
// =======================
const EXPORT_SQL = `SELECT i.id, i.code, i.statut, i.created_at, i.panne_signalee, c.nom as client, m.marque, m.modele FROM interventions i JOIN clients c ON i.client_id = c.id JOIN machines m ON i.machine_id = m.id ORDER BY i.created_at DESC`;
app.get('/export/interventions/csv', (req, res) => { const db=getDb(); db.all(EXPORT_SQL,[],(e,rows)=>{db.close(); let csv='ID,Code,Client,Marque,Modele,Panne,Statut,Date\n'; rows.forEach(r=>csv+=`${r.id},${r.code},"${r.client}","${r.marque}","${r.modele}","${r.panne_signalee}",${r.statut},${r.created_at}\n`); res.header('Content-Type','text/csv'); res.attachment('interventions.csv'); res.send(csv);}); });
app.get('/export/interventions/excel', (req, res) => { const db=getDb(); db.all(EXPORT_SQL,[],async(e,rows)=>{db.close(); const wb=new ExcelJS.Workbook(); const s=wb.addWorksheet('Interventions'); s.columns=[{header:'Code',key:'code'},{header:'Client',key:'client'},{header:'Marque',key:'marque'},{header:'Panne',key:'panne_signalee'},{header:'Statut',key:'statut'},{header:'Date',key:'created_at'}]; s.addRows(rows); res.header('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); res.attachment('interventions.xlsx'); await wb.xlsx.write(res); res.end();}); });
app.get('/export/interventions/pdf', (req, res) => { const db=getDb(); let {month}=req.query; let sql=EXPORT_SQL; if(month){sql=`SELECT i.id, i.code, i.statut, i.created_at, i.panne_signalee, c.nom as client, m.marque, m.modele FROM interventions i JOIN clients c ON i.client_id=c.id JOIN machines m ON i.machine_id=m.id WHERE strftime('%Y-%m', i.created_at)=? ORDER BY i.created_at ASC`;} db.all(sql,month?[month]:[],(e,rows)=>{db.close(); const doc=new PDFDocument({layout:'landscape',size:'A4',margin:30}); res.setHeader('Content-Type','application/pdf'); res.setHeader('Content-Disposition',`inline; filename="journal.pdf"`); doc.pipe(res); doc.fontSize(16).text('Journal des Interventions', {align:'center'}); doc.moveDown(); let y=80; doc.fontSize(10).font('Helvetica-Bold'); doc.text('Date',30,y); doc.text('Code',130,y); doc.text('Client',200,y); doc.text('Machine',350,y); doc.text('Panne',500,y); doc.text('Statut',700,y); y+=20; doc.font('Helvetica').fontSize(9); rows.forEach(r=>{if(y>550){doc.addPage();y=50;} doc.text(r.created_at.slice(0,16),30,y); doc.text(r.code,130,y); doc.text(r.client,200,y); doc.text(`${r.marque} ${r.modele}`,350,y); doc.text(r.panne_signalee,500,y); doc.text(r.statut,700,y); y+=20;}); doc.end();}); });

// =======================
//  IMPRESSION TICKET
// =======================
app.get('/print/ordre/:id', (req, res) => {
  const db = getDb();
  // 1. Config
  db.get('SELECT * FROM config WHERE id=1', [], (errCfg, config) => {
    // 2. Intervention
    const sql = `SELECT i.*, c.nom, c.telephone, m.marque, m.modele, m.numero_serie, m.cpu, m.ram, m.stockage FROM interventions i JOIN clients c ON i.client_id=c.id JOIN machines m ON i.machine_id=m.id WHERE i.id=?`;
    db.get(sql, [req.params.id], (err, row) => {
      db.close();
      if(err || !row) return res.status(404).send('Not found');

      const doc = new PDFDocument({ size: [204, 800], margins: {top:10, bottom:10, left:10, right:10} });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="Ticket_${row.code}.pdf"`);
      doc.pipe(fs.createWriteStream(path.join(PRINT_DIR, `Ticket_${row.code}.pdf`)));
      doc.pipe(res);

      if(config && config.logo_path) {
        const logoFullPath = path.join(__dirname, 'public', config.logo_path);
        if(fs.existsSync(logoFullPath)) { doc.image(logoFullPath, 70, 10, {width: 60}); doc.moveDown(4); }
      } else { doc.moveDown(1); }

      doc.font('Helvetica-Bold').fontSize(11).text(config ? (config.nom_atelier || 'ATELIER SAV') : 'ATELIER SAV', {align:'center'});
      if(config) {
        doc.font('Helvetica').fontSize(8).text(config.adresse || '', {align:'center'});
        doc.text(config.telephone || '', {align:'center'});
      }
      doc.text('----------------------------------', {align:'center'});
      
      doc.font('Helvetica').fontSize(9);
      doc.text(`Ordre: ${row.code}`);
      doc.text(`Date: ${row.created_at}`);
      doc.moveDown(0.5);
      doc.font('Helvetica-Bold').text(`Client: ${row.nom}`);
      doc.font('Helvetica').text(`Tel: ${row.telephone}`);
      doc.moveDown(0.5);
      doc.text('--- MACHINE ---');
      doc.text(`${row.marque} ${row.modele}`);
      doc.text(`SN: ${row.numero_serie}`);
      if(row.cpu || row.ram || row.stockage) { doc.fontSize(8).text(`Config: ${row.cpu||'-'} / ${row.ram||'-'} / ${row.stockage||'-'}`); }
      doc.fontSize(9).moveDown(0.5);
      if(row.accessoires) { doc.text('Accessoires:'); doc.text(row.accessoires, {indent: 5}); doc.moveDown(0.5); }
      doc.text('--- PANNE ---');
      doc.font('Helvetica-Bold').text(row.panne_signalee);
      doc.font('Helvetica');
      if(row.solution) { doc.moveDown(0.5); doc.text('--- SOLUTION ---'); doc.text(row.solution); }
      doc.moveDown(2);
      doc.text('Signature Client:', {align:'left'});
      doc.moveDown(3);
      doc.text('Signature Atelier:', {align:'left'});
      doc.end();
    });
  });
});

// =======================
//  QUICK ENTRY
// =======================
app.post('/quick-entry', (req, res) => {
  const db = getDb();
  const { nom, telephone, email, adresse, marque, modele, numero_serie, details, cpu, ram, stockage, accessoires, panne_signalee, statut, created_by } = req.body;
  const user = created_by || 'SYSTEM';
  db.serialize(() => {
    db.get('SELECT * FROM clients WHERE telephone = ?', [telephone], (err, client) => {
      const proceedWithMachine = (clientId) => {
        db.get('SELECT * FROM machines WHERE numero_serie = ?', [numero_serie], (err2, machine) => {
          if(machine && machine.client_id !== clientId) { db.close(); return res.status(400).json({ error: "Numéro de série efa ampiasaina ho an'ny client hafa" }); }
          const proceedWithIntervention = (machineId) => {
             const code = generateInterventionCode();
             db.run(`INSERT INTO interventions (code, client_id, machine_id, panne_signalee, accessoires, statut, created_by, updated_by) VALUES (?,?,?,?,?,?,?,?)`,
               [code, clientId, machineId, panne_signalee, accessoires||'Aucun', statut || 'CONFIRME', user, user],
               function(err3) { db.close(); res.json({ success: true, interventionId: this.lastID, code }); }
             );
          };
          if(machine) { proceedWithIntervention(machine.id); } else {
            db.run('INSERT INTO machines (client_id, marque, modele, numero_serie, cpu, ram, stockage, details) VALUES (?,?,?,?,?,?,?,?)', [clientId, marque, modele, numero_serie, cpu, ram, stockage, details], function() { proceedWithIntervention(this.lastID); });
          }
        });
      };
      if(client) { proceedWithMachine(client.id); } else {
        db.run('INSERT INTO clients (nom, telephone, email, adresse) VALUES (?,?,?,?)', [nom || telephone, telephone, email, adresse], function() { proceedWithMachine(this.lastID); });
      }
    });
  });
});

app.listen(PORT, () => { console.log(`Serveur SAV lancé sur http://localhost:${PORT}`); });
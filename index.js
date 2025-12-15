const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const multer = require('multer');
const bwipjs = require('bwip-js');

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static('public'));

// --- DATA PATH & ELECTRON FIX ---
let DATA_DIR;
try {
  if (process.versions && process.versions.electron) {
    const { app: electronApp } = require('electron');
    DATA_DIR = path.join(electronApp.getPath('userData'), 'data');
  } else { throw new Error('Web Mode'); }
} catch (e) { DATA_DIR = path.join(__dirname, 'data'); }

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'database.sqlite');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const MSG_DIR = path.join(DATA_DIR, 'messages');
const PRINT_DIR = path.join(DATA_DIR, 'print_history');
[UPLOAD_DIR, MSG_DIR, PRINT_DIR].forEach(d => { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); });

app.use('/uploads', express.static(UPLOAD_DIR));
app.use('/messages_files', express.static(MSG_DIR));

const uploadLogo = multer({ storage: multer.diskStorage({
  destination: (req, f, cb) => cb(null, UPLOAD_DIR),
  filename: (req, f, cb) => cb(null, 'logo_atelier' + path.extname(f.originalname))
})});
const uploadMsg = multer({ storage: multer.diskStorage({
  destination: (req, f, cb) => cb(null, MSG_DIR),
  filename: (req, f, cb) => cb(null, Date.now() + '_' + f.originalname)
})});

// --- DB HELPERS ---
function getDb() { return new sqlite3.Database(DB_PATH); }
function dbAll(sql, params=[]) { return new Promise((res, rej) => { const db=getDb(); db.all(sql, params, (e,r) => { db.close(); if(e) rej(e); else res(r); }); }); }
function dbRun(sql, params=[]) { return new Promise((res, rej) => { const db=getDb(); db.run(sql, params, function(e){ db.close(); if(e) rej(e); else res(this); }); }); }

// --- INIT DB ---
(async function init() {
  await dbRun(`CREATE TABLE IF NOT EXISTS clients (id INTEGER PRIMARY KEY, nom TEXT, telephone TEXT, email TEXT, adresse TEXT, created_at TEXT, updated_at TEXT)`);
  await dbRun(`CREATE TABLE IF NOT EXISTS machines (id INTEGER PRIMARY KEY, client_id INTEGER, marque TEXT, modele TEXT, numero_serie TEXT, cpu TEXT, ram TEXT, stockage TEXT, details TEXT, date_achat TEXT, created_at TEXT, updated_at TEXT, FOREIGN KEY(client_id) REFERENCES clients(id))`);
  await dbRun(`CREATE TABLE IF NOT EXISTS interventions (id INTEGER PRIMARY KEY, code TEXT, client_id INTEGER, machine_id INTEGER, panne_signalee TEXT, accessoires TEXT, diagnostic TEXT, solution TEXT, statut TEXT DEFAULT 'CONFIRME', created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, FOREIGN KEY(client_id) REFERENCES clients(id), FOREIGN KEY(machine_id) REFERENCES machines(id))`);
  await dbRun(`CREATE TABLE IF NOT EXISTS utilisateurs (id INTEGER PRIMARY KEY, username TEXT, password TEXT, role TEXT, created_at TEXT)`);
  await dbRun(`CREATE TABLE IF NOT EXISTS config (id INTEGER PRIMARY KEY CHECK (id = 1), nom_atelier TEXT, adresse TEXT, telephone TEXT, email TEXT, logo_path TEXT, jours_garantie INTEGER DEFAULT 30)`);
  await dbRun(`CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, sender TEXT, content TEXT, file_path TEXT, created_at TEXT)`);
  await dbRun("INSERT OR IGNORE INTO utilisateurs (username, password, role) VALUES ('admin', 'admin26', 'ADMIN')");
  await dbRun("INSERT OR IGNORE INTO config (id, nom_atelier, adresse, telephone, email) VALUES (1, 'ATELIER SAV', 'Antananarivo', '034 00 000 00', 'contact@sav.mg')");
})();

function generateInterventionCode() { return `${new Date().getFullYear()}-${Math.floor(Math.random()*1000000).toString().padStart(6,'0')}`; }

app.get('/', (req, res) => res.send('SAV Backend OK'));

// --- STATS (JS CALCULATION) ---
app.get('/stats/overview', async (req, res) => {
  try {
    const ints = await dbAll("SELECT statut, created_at FROM interventions");
    const machs = await dbAll("SELECT m.date_achat, i.statut FROM interventions i JOIN machines m ON i.machine_id = m.id");
    const cl = await dbAll("SELECT COUNT(*) as c FROM clients");
    const mc = await dbAll("SELECT COUNT(*) as m FROM machines");
    const cf = await dbAll("SELECT jours_garantie FROM config WHERE id=1");

    const stats = {
      interventions: { total: ints.length, nb_confirme: 0, nb_en_cours: 0, nb_termine: 0, nb_livree: 0, nb_annule: 0, today: 0 },
      clients: { total: cl[0]?.c || 0 },
      machines: { total: mc[0]?.m || 0 },
      garantie: { sav: 0, reparation: 0 }
    };

    const todayStr = new Date().toISOString().slice(0, 10);
    const days = cf[0]?.jours_garantie || 30;
    const now = new Date();

    ints.forEach(i => {
      if (i.statut === 'CONFIRME') stats.interventions.nb_confirme++;
      if (i.statut === 'EN_COURS') stats.interventions.nb_en_cours++;
      if (i.statut === 'TERMINE') stats.interventions.nb_termine++;
      if (i.statut === 'LIVREE') stats.interventions.nb_livree++;
      if (i.statut === 'ANNULE') stats.interventions.nb_annule++;
      if (i.created_at && i.created_at.includes(todayStr)) stats.interventions.today++;
    });

    machs.forEach(m => {
      if (m.statut === 'ANNULE') return;
      if (m.date_achat) {
        const diff = (now - new Date(m.date_achat)) / (86400000);
        if (diff <= days) stats.garantie.sav++; else stats.garantie.reparation++;
      } else { stats.garantie.reparation++; }
    });
    res.json(stats);
  } catch (e) { res.status(500).json({error:e.message}); }
});

// --- QUICK ENTRY ---
app.post('/quick-entry', async (req, res) => {
  try {
    const { nom, telephone, email, adresse, marque, modele, numero_serie, details, cpu, ram, stockage, accessoires, panne_signalee, statut, created_by, date_achat } = req.body;
    const u = created_by || 'SYSTEM';
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    let client = (await dbAll('SELECT * FROM clients WHERE telephone = ?', [telephone]))[0];
    let clientId = client ? client.id : (await dbRun('INSERT INTO clients (nom, telephone, email, adresse, created_at) VALUES (?,?,?,?,?)', [nom||telephone, telephone, email, adresse, nowStr])).lastID;

    let machine = (await dbAll('SELECT * FROM machines WHERE numero_serie = ?', [numero_serie]))[0];
    let machineId;
    if (machine) {
      if(machine.client_id !== clientId) return res.status(400).json({ error: "Numéro de série efa an'ny client hafa!" });
      if(date_achat) await dbRun('UPDATE machines SET date_achat=? WHERE id=?', [date_achat, machine.id]);
      machineId = machine.id;
    } else {
      machineId = (await dbRun('INSERT INTO machines (client_id,marque,modele,numero_serie,cpu,ram,stockage,details,date_achat,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', [clientId, marque, modele, numero_serie, cpu, ram, stockage, details, date_achat, nowStr])).lastID;
    }

    const code = generateInterventionCode();
    const rInt = await dbRun(`INSERT INTO interventions (code,client_id,machine_id,panne_signalee,accessoires,statut,created_by,updated_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`, [code, clientId, machineId, panne_signalee, accessoires, statut||'CONFIRME', u, u, nowStr, nowStr]);
    res.json({ success: true, interventionId: rInt.lastID, code });
  } catch (e) { res.status(500).json({error: e.message}); }
});

// --- CRUD & ADMIN ROUTES ---
app.post('/login', async (req, res) => { const r = await dbAll('SELECT * FROM utilisateurs WHERE username=? AND password=?',[req.body.username,req.body.password]); if(r.length) res.json(r[0]); else res.status(401).json({}); });
app.get('/users', async (req, res) => { res.json(await dbAll('SELECT id, username, role, created_at FROM utilisateurs')); });
app.post('/users', async (req, res) => { await dbRun('INSERT INTO utilisateurs (username,password,role) VALUES (?,?,?)',[req.body.username,req.body.password,req.body.role]); res.json({success:true}); });
app.delete('/users/:id', async (req, res) => { if(req.params.id==1) return res.status(403).json({}); await dbRun('DELETE FROM utilisateurs WHERE id=?',[req.params.id]); res.json({success:true}); });
app.patch('/users/:id', async (req, res) => { const {username,password,role}=req.body; await dbRun('UPDATE utilisateurs SET username=?, password=?, role=? WHERE id=?',[username,password,role,req.params.id]); res.json({success:true}); });

app.get('/clients', async (req, res) => { res.json(await dbAll('SELECT * FROM clients ORDER BY created_at DESC')); });
app.patch('/clients/:id', async (req, res) => { const {nom,telephone,email,adresse}=req.body; await dbRun('UPDATE clients SET nom=?, telephone=?, email=?, adresse=? WHERE id=?',[nom,telephone,email,adresse,req.params.id]); res.json({success:true}); });

app.get('/machines', async (req, res) => { res.json(await dbAll('SELECT * FROM machines ORDER BY created_at DESC')); });
app.patch('/machines/:id', async (req, res) => { 
  const {marque,modele,numero_serie,cpu,ram,stockage,date_achat}=req.body; 
  await dbRun('UPDATE machines SET marque=COALESCE(?,marque), modele=COALESCE(?,modele), numero_serie=COALESCE(?,numero_serie), cpu=COALESCE(?,cpu), ram=COALESCE(?,ram), stockage=COALESCE(?,stockage), date_achat=COALESCE(?,date_achat) WHERE id=?',[marque,modele,numero_serie,cpu,ram,stockage,date_achat,req.params.id]);
  res.json({success:true});
});

app.get('/interventions', async (req, res) => { res.json(await dbAll('SELECT * FROM interventions ORDER BY created_at DESC')); });
app.delete('/interventions/:id', async (req, res) => { await dbRun('DELETE FROM interventions WHERE id=?',[req.params.id]); res.json({success:true}); });
app.patch('/interventions/:id', async (req, res) => {
  const {panne_signalee,diagnostic,solution,statut,updated_by,created_at}=req.body; 
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  await dbRun('UPDATE interventions SET panne_signalee=COALESCE(?,panne_signalee), diagnostic=COALESCE(?,diagnostic), solution=COALESCE(?,solution), statut=COALESCE(?,statut), created_at=COALESCE(?,created_at), updated_by=?, updated_at=? WHERE id=?', [panne_signalee,diagnostic,solution,statut,created_at,updated_by||'SYSTEM',now,req.params.id]);
  res.json({success:true});
});

// --- EXTRAS ---
app.get('/stats/interventions-by-day', async (req, res) => { const r = await dbAll(`SELECT substr(created_at, 6, 5) as jour, COUNT(*) as nb_total FROM interventions GROUP BY jour ORDER BY created_at DESC LIMIT 7`); res.json(r?r.reverse():[]); });
app.get('/stats/interventions-by-brand', async (req, res) => { res.json(await dbAll(`SELECT m.marque, COUNT(*) as nb FROM interventions i JOIN machines m ON i.machine_id=m.id WHERE i.statut != 'ANNULE' GROUP BY m.marque ORDER BY nb DESC LIMIT 5`)); });
app.get('/stats/interventions-by-issue', async (req, res) => { res.json(await dbAll(`SELECT panne_signalee as panne, COUNT(*) as nb FROM interventions WHERE statut != 'ANNULE' GROUP BY panne_signalee ORDER BY nb DESC LIMIT 5`)); });

app.get('/config', async (req, res) => { const r = await dbAll('SELECT * FROM config WHERE id=1'); res.json(r[0]||{}); });
app.post('/config', uploadLogo.single('logo'), async (req, res) => { 
  const {nom_atelier,adresse,telephone,email,jours_garantie}=req.body; let sql=`UPDATE config SET nom_atelier=?, adresse=?, telephone=?, email=?, jours_garantie=? WHERE id=1`; let p=[nom_atelier,adresse,telephone,email,jours_garantie]; 
  if(req.file) { sql=`UPDATE config SET nom_atelier=?, adresse=?, telephone=?, email=?, jours_garantie=?, logo_path=? WHERE id=1`; p.push('/uploads/'+req.file.filename); }
  await dbRun(sql,p); res.json({success:true}); 
});

const EXPORT_SQL = `SELECT i.id, i.code, i.statut, i.created_at, i.panne_signalee, i.diagnostic, i.solution, c.nom as client, m.marque, m.modele FROM interventions i JOIN clients c ON i.client_id = c.id JOIN machines m ON i.machine_id = m.id ORDER BY i.created_at DESC`;
app.get('/export/interventions/excel', async (req, res) => { const rows = await dbAll(EXPORT_SQL); const wb=new ExcelJS.Workbook(); const s=wb.addWorksheet('SAV'); s.columns=[{header:'Date',key:'created_at'},{header:'Code',key:'code'},{header:'Client',key:'client'},{header:'Machine',key:'marque'},{header:'Panne',key:'panne_signalee'},{header:'Diag',key:'diagnostic'},{header:'Solution',key:'solution'},{header:'Statut',key:'statut'}]; s.addRows(rows); res.header('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); res.attachment('sav.xlsx'); await wb.xlsx.write(res); res.end(); });
app.get('/export/interventions/pdf', async (req, res) => { const rows=await dbAll(EXPORT_SQL); const doc=new PDFDocument({layout:'landscape', margin:20}); res.setHeader('Content-Type','application/pdf'); doc.pipe(res); doc.fontSize(16).text('Journal SAV', {align:'center'}); doc.moveDown(); rows.forEach(r=>{doc.fontSize(9).text(`${r.created_at} | ${r.code} | ${r.client} | ${r.marque} | ${r.statut} | Panne: ${r.panne_signalee}`);}); doc.end(); });

app.get('/print/ordre/:id', (req, res) => {
  const db = getDb();
  db.get('SELECT * FROM config WHERE id=1', [], (eCfg, cfg) => {
    db.get(`SELECT i.*, c.nom, c.telephone, m.marque, m.modele, m.numero_serie, m.cpu, m.ram, m.stockage, m.date_achat FROM interventions i JOIN clients c ON i.client_id=c.id JOIN machines m ON i.machine_id=m.id WHERE i.id=?`,[req.params.id], async (e, row) => {
      db.close(); 
      if(!row) return res.status(404).send('Not found');

      const doc = new PDFDocument({ size: [226, 850], margins: {top:15, bottom:15, left:10, right:10} });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="Ticket_${row.code}.pdf"`);
      doc.pipe(fs.createWriteStream(path.join(PRINT_DIR, `Ticket_${row.code}.pdf`)));
      doc.pipe(res);

      // --- LOGO & EN-TETE (Toy ny taloha) ---
      if(cfg && cfg.logo_path) {
        const logoPath = path.join(UPLOAD_DIR, path.basename(cfg.logo_path));
        if(fs.existsSync(logoPath)) { doc.image(logoPath, 83, 10, {width: 60}); doc.moveDown(4); }
        else doc.moveDown(1);
      } else doc.moveDown(1);

      doc.font('Helvetica-Bold').fontSize(12).text(cfg?(cfg.nom_atelier||'ATELIER'):'ATELIER', {align:'center'});
      if(cfg) { 
        doc.font('Helvetica').fontSize(8).text(cfg.adresse||'',{align:'center'}); 
        doc.text(cfg.telephone||'',{align:'center'}); 
      }
      
      doc.moveDown(0.5).lineWidth(1).moveTo(10,doc.y).lineTo(216,doc.y).stroke().moveDown(0.5);
      doc.fontSize(10).font('Helvetica-Bold').text('ORDRE DE RÉPARATION', {align:'center'});
      doc.fontSize(9).text(row.code, {align:'center'});
      doc.font('Helvetica').fontSize(8).text(row.created_at, {align:'center'});
      
      doc.moveDown(1);
      
      // --- CLIENT & MACHINE ---
      doc.font('Helvetica-Bold').text('CLIENT:'); doc.font('Helvetica').text(row.nom); doc.text(row.telephone);
      doc.moveDown(0.5).lineWidth(0.5).moveTo(10,doc.y).lineTo(216,doc.y).dash(2,{space:2}).stroke().undash().moveDown(0.5);

      doc.font('Helvetica-Bold').text('MACHINE:'); doc.font('Helvetica').text(`${row.marque} ${row.modele}`); doc.text(`SN: ${row.numero_serie}`);
      if(row.cpu||row.ram) doc.fontSize(7).text(`(${row.cpu||'-'}/${row.ram||'-'}/${row.stockage||'-'})`);
      if(row.accessoires) doc.fontSize(8).text(`ACC: ${row.accessoires}`);

      doc.moveDown(1);
      const pY = doc.y;
      doc.rect(10, pY, 206, 40).fill('#eee').stroke();
      doc.fillColor('#000').font('Helvetica-Bold').fontSize(9).text('PANNE:', 15, pY+5);
      doc.font('Helvetica').text(row.panne_signalee, 15, pY+18, {width:190});
      doc.moveDown(3.5); 

      if(row.solution){ doc.font('Helvetica-Bold').text('SOLUTION:'); doc.font('Helvetica').text(row.solution); doc.moveDown(1); }
      
      if(row.date_achat) {
        const diff = (new Date()-new Date(row.date_achat))/(86400000);
        const gar = cfg?cfg.jours_garantie:30;
        doc.font('Helvetica-Bold').fontSize(10).text(diff<=gar?'SOUS GARANTIE':'HORS GARANTIE', {align:'center'});
      }

      // --- SIGNATURES ---
      doc.moveDown(2).font('Helvetica').fontSize(7);
      doc.text('Signature Client', 10, doc.y, {align:'left', continue:true});
      doc.text('Signature Atelier', {align:'right'});
      doc.moveDown(3).text('.', {align:'left', opacity:0}); // Espace

      // ... (Tapany ambony mitovy: Signature, Espace, sns) ...
      
      doc.moveDown(3).text('.', {align:'left', opacity:0}); // Espace signature

      // --- CODE BARRE ---
      doc.moveDown(1); // Elanelana kely avy amin'ny signature
      try {
        const png = await bwipjs.toBuffer({
          bcid:        'code128',
          text:        row.code,
          scale:       3,
          height:      10,
          includetext: true,
          textxalign:  'center',
        });
        
        // Apetraka ny sary
        doc.image(png, (226 - 150) / 2, doc.y, {width: 150, align:'center'});
        
        // TENA ILAINA: Manampy elanelana arakaraka ny haavon'ny sary (Height + Text)
        // Ny haavon'ny sary eo dia eo amin'ny 40-50pts eo ho eo noho ny scale.
        doc.y += 50; 
        
      } catch (e) {
        console.error("Erreur CodeBarre:", e);
      }

      // --- FOOTER ---
      doc.moveDown(1); // Elanelana kely avy amin'ny code barre
      doc.fontSize(7).text('Merci de votre confiance.', {align:'center'});
      
      doc.end();
    });
  });
});

app.get('/notifications', async (req, res) => { const rows = await dbAll(`SELECT * FROM interventions WHERE statut IN ('CONFIRME','TERMINE')`); const now=new Date(); const notifs=[]; rows.forEach(i=>{ const d=new Date(i.updated_at||i.created_at); const diff=Math.floor((now-d)/86400000); if(i.statut==='CONFIRME'&&diff>=3) notifs.push({type:'warning',msg:`${i.code} en attente (${diff}j)`}); if(i.statut==='TERMINE'&&diff>=2) notifs.push({type:'success',msg:`${i.code} à livrer (${diff}j)`}); }); res.json(notifs); });
app.get('/messages', async (req, res) => { res.json(await dbAll(`SELECT * FROM messages ORDER BY created_at DESC LIMIT 50`)); });
app.post('/messages', uploadMsg.single('file'), async (req, res) => { const p=req.file?'/messages_files/'+req.file.filename:null; await dbRun(`INSERT INTO messages (sender,content,file_path,created_at) VALUES (?,?,?,?)`,[req.body.sender,req.body.content,p,new Date().toISOString()]); res.json({success:true}); });

app.listen(PORT, () => { console.log(`Serveur SAV lancé sur http://localhost:${PORT}`); });
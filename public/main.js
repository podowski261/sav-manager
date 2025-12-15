const { app, BrowserWindow } = require('electron');
const path = require('path');
const { fork } = require('child_process');

// Variable hitazonana ny serveur Express
let serverProcess;

function createWindow() {
  // Mamorona varavarankely (Fenetre)
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: "SAV Manager",
    icon: path.join(__dirname, 'public/favicon.ico'), // Raha manana icone ianao
    webPreferences: {
      nodeIntegration: false, // Sécurité: Tsy avela hikitika ny OS ny HTML
    },
    autoHideMenuBar: true // Manao "Plein écran" madio
  });

  // Miandry kely ny serveur vao manokatra ny pejy
  setTimeout(() => {
    win.loadURL('http://localhost:3000/login.html');
  }, 2000);
}

// Rehefa vonona ny Electron
app.whenReady().then(() => {
  // 1. Alefa ny Serveur Backend (index.js) ao ambadika
  serverProcess = fork(path.join(__dirname, 'index.js'));

  // 2. Sokafy ny Fenetre
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Rehefa mikatona ny varavarankely rehetra dia atsahatra ny app
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    // Vonoy koa ny serveur Express
    if (serverProcess) serverProcess.kill();
    app.quit();
  }
});
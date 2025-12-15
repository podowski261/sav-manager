@echo off
TITLE Serveur ORION SAV
COLOR 0A
CLS

ECHO ========================================================
ECHO    ORION SAV MANAGER - DEMARRAGE AUTOMATIQUE
ECHO ========================================================
ECHO.

:: 1. Mandehana ao amin'ny dossier
CD /D C:\sav-backend

:: 2. Jereo raha misy Node.js
node -v >nul 2>&1
IF %ERRORLEVEL% NEQ 0 (
    ECHO [ERREUR] Tsy hita ny Node.js! Apetraho aloha.
    PAUSE
    EXIT
)

:: 3. Alefa ny Serveur (ao ambadika na minimize)
ECHO Lancement du serveur...
start /MIN cmd /c "node index.js"

:: 4. Miandry kely (3 segondra) mba ho vonona ny serveur
timeout /t 3 /nobreak >nul

:: 5. Sokafy ny Navigateur (Chrome na Edge)
ECHO Ouverture du Dashboard...
start http://localhost:3000/login.html

EXIT
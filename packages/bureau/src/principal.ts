import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, session, shell, Tray } from 'electron';

const ici = (f: string) => fileURLToPath(new URL(f, import.meta.url));
const PORT = Number(process.env.OBLIVION_PORT ?? 4747), ORIGINE = `http://127.0.0.1:${PORT}`;
const RACCOURCI = 'Control+Alt+J';
const CACHEE = process.argv.includes('--cachee');

app.setName('Oblivion');
app.setAppUserModelId('oblivion.memoire');
// La veille écoute fenêtre fermée : Chromium ne doit pas endormir la page.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

interface Reglages { node?: string; prevenu?: boolean; installe?: boolean }
const fichier = () => join(app.getPath('userData'), 'bureau.json');
function reglages(): Reglages { try { return JSON.parse(readFileSync(fichier(), 'utf8')) as Reglages; } catch { return {}; } }
const retenir = (p: Reglages) => writeFileSync(fichier(), JSON.stringify({ ...reglages(), ...p }));

let fenetre: BrowserWindow | null = null, icone: Tray | null = null, quitte = false, pagePrete = false, appelEnAttente = false;

/** La mémoire tourne dans son propre processus Node, le même que pour Claude Code. L'application le démarre et reçoit une adresse d'entrée. */
function adresse(): Promise<string> {
  const node = process.env.OBLIVION_NODE ?? reglages().node ?? 'node';
  return new Promise((ok, ko) => {
    execFile(node, [ici('../../server/dist/cli.js'), 'ouvrir', '--sans-navigateur'], { windowsHide: true, timeout: 30_000 }, (e, sortie, erreur) => {
      const url = /http:\/\/127\.0\.0\.1:\d+\/#code=[0-9a-f]+/.exec(sortie)?.[0];
      if (url) { if (node !== reglages().node && node !== 'node') retenir({ node }); ok(url); } else ko(new Error(erreur.trim() || e?.message || 'Le serveur local ne démarre pas.'));
    });
  });
}

async function charger(): Promise<void> {
  try { await fenetre?.loadURL(await adresse()); }
  catch (e) {
    if (quitte) return;
    const { response } = await dialog.showMessageBox({ type: 'error', title: 'Oblivion', message: 'La mémoire ne démarre pas.', detail: (e as Error).message, buttons: ['Réessayer', 'Quitter'], cancelId: 1 });
    if (response === 0) return charger();
    quitter();
  }
}

function creerFenetre(): BrowserWindow {
  const f = new BrowserWindow({
    width: 1440, height: 900, minWidth: 720, minHeight: 560, show: false, backgroundColor: '#030405', title: 'Oblivion', icon: ici('../icones/oblivion.png'),
    ...(process.platform === 'win32' ? { titleBarStyle: 'hidden' as const, titleBarOverlay: { color: '#030405', symbolColor: '#a7b0b2', height: 30 } } : {}),
    webPreferences: { preload: ici('./pont.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  f.removeMenu();
  // Seule la page locale d'Oblivion s'affiche ici ; un lien extérieur s'ouvre dans le navigateur.
  const dehors = (url: string) => { if (/^https?:/.test(url) && !url.startsWith(`${ORIGINE}/`)) void shell.openExternal(url); };
  f.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`${ORIGINE}/`)) { e.preventDefault(); dehors(url); } });
  f.webContents.setWindowOpenHandler(({ url }) => { dehors(url); return { action: 'deny' }; });
  f.webContents.on('did-start-loading', () => { pagePrete = false; });
  f.webContents.on('render-process-gone', () => { if (!quitte) void charger(); });
  const dire = () => f.webContents.send('visible', f.isVisible() && !f.isMinimized());
  for (const e of ['show', 'hide', 'minimize', 'restore'] as const) f.on(e as 'show', dire);
  f.webContents.on('did-finish-load', dire);
  f.on('close', (e) => {
    if (quitte) return;
    e.preventDefault(); f.hide();
    if (!reglages().prevenu && process.platform === 'win32') {
      retenir({ prevenu: true });
      icone?.displayBalloon({ title: 'Oblivion reste ouvert', content: 'Il attend près de l’horloge. Clic droit sur son icône pour quitter.', iconType: 'info' });
    }
  });
  return f;
}

function montrer(): void { if (!fenetre) return; if (fenetre.isMinimized()) fenetre.restore(); fenetre.show(); fenetre.focus(); }
function appeler(): void { montrer(); if (pagePrete) fenetre?.webContents.send('appel'); else appelEnAttente = true; }
function quitter(): void { quitte = true; app.quit(); }

const demarrage = { path: process.execPath, args: [ici('..').replace(/[\\/]$/, ''), '--cachee'] };
const SAUVEGARDES = process.env.OBLIVION_SAUVEGARDES || join(process.env.OBLIVION_DOSSIER ?? join(homedir(), '.oblivion'), 'sauvegardes');
function menu(raccourci: boolean): void {
  icone!.setContextMenu(Menu.buildFromTemplate([
    { label: 'Ouvrir Oblivion', click: montrer },
    { label: 'Parler à Jarvis', click: appeler, ...(raccourci ? { accelerator: RACCOURCI, registerAccelerator: false } : {}) },
    { type: 'separator' },
    ...(process.platform === 'win32' ? [{
      label: 'Lancer au démarrage de Windows', type: 'checkbox' as const, checked: app.getLoginItemSettings(demarrage).openAtLogin,
      click: (m: { checked: boolean }) => app.setLoginItemSettings({ ...demarrage, openAtLogin: m.checked }),
    }] : []),
    { label: 'Voir les sauvegardes', click: () => { mkdirSync(SAUVEGARDES, { recursive: true, mode: 0o700 }); void shell.openPath(SAUVEGARDES); } },
    { label: 'Quitter', click: quitter },
  ]));
}

/** Au premier lancement, une entrée dans le menu Démarrer : plus besoin du terminal ensuite. */
function raccourciMenu(): void {
  if (process.platform !== 'win32' || reglages().installe) return;
  const lien = join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Oblivion.lnk');
  if (existsSync(lien) || shell.writeShortcutLink(lien, 'create', { target: process.execPath, args: `"${demarrage.args[0]}"`, icon: ici('../icones/oblivion.ico'), iconIndex: 0, description: 'La mémoire de Claude', appUserModelId: 'oblivion.memoire' })) retenir({ installe: true });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', montrer);
  app.on('before-quit', () => { quitte = true; });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => undefined);
  void app.whenReady().then(async () => {
    // Le micro, et rien d'autre, pour la page locale et rien d'autre.
    const micro = (droit: string, origine: string, types?: string[]) => droit === 'media' && origine.replace(/\/$/, '') === ORIGINE && !types?.includes('video');
    session.defaultSession.setPermissionRequestHandler((c, droit, rendre, d) => rendre(micro(droit, new URL(c.getURL()).origin, 'mediaTypes' in d ? d.mediaTypes : undefined)));
    session.defaultSession.setPermissionCheckHandler((_c, droit, origine, d) => micro(droit, origine, d.mediaType ? [d.mediaType] : undefined));
    ipcMain.on('pret', () => { pagePrete = true; if (appelEnAttente) { appelEnAttente = false; fenetre?.webContents.send('appel'); } });
    // Pour une demande d'accord : la fenêtre se montre sans prendre le clavier.
    ipcMain.on('montrer', () => { if (!fenetre?.isVisible() || fenetre.isMinimized()) fenetre?.showInactive(); fenetre?.flashFrame(true); });
    ipcMain.handle('dossier', async (_e, depuis: string) => (await dialog.showOpenDialog(fenetre!, { title: 'Dossier où Jarvis travaille', defaultPath: depuis, properties: ['openDirectory'] })).filePaths[0] ?? null);

    fenetre = creerFenetre();
    icone = new Tray(nativeImage.createFromPath(ici('../icones/barre.png')));
    icone.setToolTip('Oblivion');
    icone.on('click', montrer);
    menu(globalShortcut.register(RACCOURCI, appeler));
    raccourciMenu();
    if (!CACHEE) fenetre.once('ready-to-show', montrer);
    await charger();
    // Si la mémoire s'arrête, l'application la relance ; la page se reconnecte seule.
    let rates = 0;
    setInterval(() => {
      fetch(`${ORIGINE}/sante`, { signal: AbortSignal.timeout(3000) }).then(() => { rates = 0; }, () => { if (++rates === 2) void adresse().catch(() => undefined).finally(() => { rates = 0; }); });
    }, 5000).unref();
  });
}

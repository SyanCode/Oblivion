// Essai de l'application de bureau : node packages/bureau/essai/essai.mjs <dossier de sortie> [phrase.wav]
// phrase.wav, à côté, est une voix de synthèse qui dit « Jarvis, crée un fichier avec la liste des courses. »
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fauxClaude } from './faux-claude.mjs';

const { _electron } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core');
const electron = createRequire(import.meta.url)('electron'), bureau = resolve(fileURLToPath(new URL('..', import.meta.url))), cli = fileURLToPath(new URL('../../server/dist/cli.js', import.meta.url));
const sortie = resolve(process.argv[2] ?? 'essai-sortie'), wav = process.argv[3] && resolve(process.argv[3]), win = process.platform === 'win32';
mkdirSync(sortie, { recursive: true });
let rates = 0;
const dire = (nom, ok, detail = '') => { if (!ok) rates++; console.log(`${ok ? 'OK  ' : 'RATÉ'} ${nom}${detail !== '' ? ` : ${detail}` : ''}`); };
const tenter = async (nom, f) => { try { const d = await f(); dire(nom, true, d ?? ''); } catch (e) { dire(nom, false, String(e.message ?? e).slice(0, 600)); } };
const exiger = (v, m) => { if (!v) throw new Error(m); };

async function scene(nom, port, plus, f) {
  if (process.env.SCENE && process.env.SCENE !== nom) return;
  const racine = realpathSync.native(mkdtempSync(join(tmpdir(), 'oblivion-essai-'))), mem = join(racine, 'mémoire'), atelier = join(racine, 'Mon atelier'), profil = join(racine, 'profil');
  for (const d of [mem, atelier, profil]) mkdirSync(d);
  writeFileSync(join(mem, 'jarvis.json'), JSON.stringify({ dossier: atelier }));
  // Une session Claude déjà ouverte sur la machine ne doit pas servir à l'essai.
  const propre = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC)/.test(k)));
  const env = { ...propre, OBLIVION_DOSSIER: mem, OBLIVION_PORT: String(port), OBLIVION_NODE: process.execPath, ...(await plus(atelier, racine)) };
  const app = await _electron.launch({ timeout: 60_000, executablePath: electron, env, args: [...(win ? [] : ['--no-sandbox']), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--use-fake-device-for-media-stream', ...(wav ? [`--use-file-for-fake-audio-capture=${wav}%noloop`] : []), `--user-data-dir=${profil}`, bureau] }).catch((e) => { dire(`${nom} : l’application s’ouvre`, false, e.message); });
  if (!app) return;
  const p = await app.firstWindow(), erreurs = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  try {
    await tenter(`${nom} : l’application s’ouvre`, async () => { const t = Date.now(); await p.waitForSelector('footer', { timeout: 60_000 }); return `${Date.now() - t} ms`; });
    await f(app, p, atelier);
    dire(`${nom} : aucune erreur dans la page`, !erreurs.length, erreurs.join(' / '));
  } catch (e) { dire(nom, false, e.message); }
  await p.screenshot({ path: join(sortie, `${nom}.png`), timeout: 60_000 }).catch(() => undefined);
  const fini = new Promise((ok) => app.process().once('exit', () => ok(true)));
  const t = Date.now();
  app.evaluate(({ app: a }) => a.quit()).catch(() => undefined);
  dire(`${nom} : l’application se quitte`, await Promise.race([fini, new Promise((ok) => setTimeout(() => ok(false), 15_000))]), `${Date.now() - t} ms`);
  try { execFileSync(process.execPath, [cli, 'arreter'], { env }); } catch { /* déjà arrêté */ }
}
const surtitre = (p, r, ms) => p.waitForFunction((x) => new RegExp(x).test(document.querySelector('.jarvis>.surtitre')?.textContent ?? ''), r, { timeout: ms });
const demander = async (p, t) => { await p.fill('.saisie input', t); await p.keyboard.press('Enter'); };

// 1. Un ordinateur où Claude Code n'est pas connecté.
await scene('sans-compte', 4811, async (_a, racine) => ({ CLAUDE_CONFIG_DIR: join(racine, 'claude'), CLAUDE_CODE_OAUTH_TOKEN: '' }), async (_app, p) => {
  await p.keyboard.press('j');
  await tenter('sans-compte : l’écran explique comment se connecter', async () => {
    await demander(p, 'Bonjour');
    await p.waitForFunction(() => document.querySelector('.compte, .fil>.erreur, .fil>.contenu'), null, { timeout: 60_000 });
    const t = await p.evaluate(() => document.querySelector('.fil').innerText);
    exiger(t.includes('claude setup-token'), t); });
});

// 2. Claude Code pour de vrai, face à un faux service local.
let faux;
await scene('complet', 4812, async (atelier, racine) => { faux = await fauxClaude(atelier); return { CLAUDE_CONFIG_DIR: join(racine, 'claude'), ANTHROPIC_BASE_URL: faux.url, CLAUDE_CODE_OAUTH_TOKEN: 'essai-local', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }; }, async (app, p, atelier) => {
  const f = (g, a) => app.evaluate(g, a);
  await tenter('raccourci Ctrl+Alt+J enregistré', async () => exiger(await f(({ globalShortcut }) => globalShortcut.isRegistered('Control+Alt+J')), 'non enregistré'));
  await tenter('le cerveau se dessine', async () => { const n = () => p.evaluate(() => window.oblivion?.compteur.images ?? 0); await p.waitForFunction(() => window.oblivion?.compteur.images > 3, null, { timeout: 40_000 }); return `${await n()} images`; });
  await p.keyboard.press('j');
  await tenter('Jarvis crée un fichier après accord', async () => {
    await demander(p, 'ESSAI-FICHIER'); await p.waitForSelector('.accord', { timeout: 60_000 }).catch(async () => { throw new Error(`aucun accord demandé. Reçu : ${faux.vus.demandes.join(' | ')}. Écran : ${await p.evaluate(() => document.querySelector('.fil')?.innerText)}`); });
    exiger(!existsSync(join(atelier, 'courses.txt')), 'écrit avant l’accord');
    await p.getByRole('button', { name: 'Autoriser' }).click(); await surtitre(p, '^Jarvis( parle)?$', 40_000);
    exiger(existsSync(join(atelier, 'courses.txt')), `pas de fichier. ${faux.vus.erreurs.join(' ')} ${await p.evaluate(() => document.querySelector('.fil').innerText)}`); });
  await tenter('Jarvis lance une commande après accord', async () => {
    await demander(p, 'ESSAI-COMMANDE'); await p.waitForSelector('.accord', { timeout: 40_000 });
    await p.getByRole('button', { name: 'Autoriser' }).click(); await surtitre(p, '^Jarvis( parle)?$', 40_000);
    exiger(existsSync(join(atelier, 'photos')), `pas de dossier. ${faux.vus.erreurs.join(' ')}`); return faux.vus.outils.filter((x) => /Bash|PowerShell/.test(x)).join(' et '); });
  await tenter('Jarvis atteint la mémoire', async () => exiger(faux.vus.outils.some((x) => x === 'mcp__oblivion__recall') || faux.vus.outils.includes('ToolSearch'), faux.vus.outils.join()));
  const voix = await p.evaluate(async () => { for (let i = 0; i < 20 && !speechSynthesis.getVoices().length; i++) await new Promise((r) => setTimeout(r, 200)); return speechSynthesis.getVoices().map((v) => `${v.name} (${v.lang}, ${v.localService ? 'locale' : 'en ligne'})`); });
  console.log('     voix de lecture :', voix.join(', ') || 'aucune');
  if (voix.some((v) => v.includes('fr-FR'))) await tenter('une réponse est lue à voix haute', async () => {
    await demander(p, 'Bonjour'); await surtitre(p, 'Jarvis parle', 20_000); const t = Date.now(); await surtitre(p, '^Jarvis$', 30_000); return `${Date.now() - t} ms de parole`; });
  if (wav) await tenter('la voix est transcrite sur place', async () => {
    // Deux ouvertures : la phrase, jouée dès que le micro s'ouvre, passerait pendant le premier téléchargement.
    const t = Date.now(), parler = p.locator('.jarvis button', { hasText: 'Espace' }), pretA = () => surtitre(p, 'Parle, je t’écoute|Je t’écoute', 240_000);
    await parler.click(); await pretA(); const pret = Date.now() - t;
    await parler.click(); await surtitre(p, '^Jarvis$', 5000); await p.waitForTimeout(500); await parler.click(); await pretA(); await surtitre(p, 'Je transcris', 40_000); const d = Date.now();
    await p.waitForFunction(() => /fichier/i.test(document.querySelector('.jarvis h1').textContent) || document.querySelector('.avis p'), null, { timeout: 60_000 });
    const h = await p.evaluate(() => `${document.querySelector('.jarvis h1').textContent} ${document.querySelector('.avis p')?.textContent ?? ''}`); exiger(/fichier/i.test(h), h);
    return `« ${h.trim()} », modèle prêt en ${pret} ms, transcrit en ${Date.now() - d} ms`; });
  await tenter('le journal et le curseur temporel s’ouvrent', async () => {
    await p.evaluate(() => { location.hash = ''; }); await p.getByRole('button', { name: 'Journal' }).click(); await p.waitForSelector('dialog.journal .jour, dialog.journal [role=status]:not(:has-text("Lecture"))', { timeout: 10_000 });
    const lu = await p.evaluate(() => document.querySelector('dialog.journal').innerText); exiger(!/Lecture du journal/.test(lu), lu);
    await p.keyboard.press('Escape'); await p.waitForSelector('dialog.journal', { state: 'detached', timeout: 5000 });
    await p.keyboard.press('t'); await p.waitForSelector('.temps', { timeout: 10_000 }); await p.keyboard.press('Escape'); await p.waitForSelector('.temps', { state: 'detached', timeout: 5000 }); });
  await tenter('fenêtre fermée : l’application reste, sans rien dessiner', async () => {
    await f(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await p.waitForTimeout(800); const n = () => p.evaluate(() => window.oblivion.compteur.images), a = await n(); await p.waitForTimeout(1500);
    exiger(!(await f(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible())), 'encore visible'); exiger((await n()) === a, `${(await n()) - a} images`);
    await f(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show()); await p.waitForTimeout(1500); exiger((await n()) > a, 'ne redémarre pas'); });
});
faux?.fermer();
console.log(rates ? `${rates} essai(s) raté(s)` : 'Tout est passé');
process.exit(rates ? 1 : 0);

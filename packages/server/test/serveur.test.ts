import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fusionnerClaudeMd, fusionnerReglages } from '../dist/installer.js';
import { INSTRUCTIONS, OUTILS } from '../dist/outils.js';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const dossier = mkdtempSync(join(tmpdir(), 'oblivion-'));
const port = 20000 + Math.floor(Math.random() * 20000);
// Modèle inconnu volontaire : ces tests vérifient aussi que tout marche sans lui.
const env = { ...process.env, OBLIVION_DOSSIER: dossier, OBLIVION_PORT: String(port), OBLIVION_MODELE: 'absent', CLAUDE_CODE_SESSION_ID: '' };

function lancer(args: string[], entree = ''): Promise<{ code: number | null; sortie: string; erreur: string }> {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [cli, ...args], { env });
    let sortie = '', erreur = '';
    p.stdout.on('data', (d) => (sortie += d)); p.stderr.on('data', (d) => (erreur += d));
    p.on('close', (code) => ok({ code, sortie, erreur }));
    p.stdin.end(entree);
  });
}
function mcp() {
  const p = spawn(process.execPath, [cli, 'mcp'], { env });
  let tampon = '', id = 0;
  const attente = new Map<number, (v: any) => void>();
  p.stdout.on('data', (d) => {
    tampon += d;
    for (let i; (i = tampon.indexOf('\n')) >= 0; tampon = tampon.slice(i + 1)) { const m = JSON.parse(tampon.slice(0, i)); attente.get(m.id)?.(m); }
  });
  const dire = (o: object) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
  const demander = (method: string, params: object = {}) => new Promise<any>((ok) => { attente.set(++id, ok); dire({ id, method, params }); });
  return {
    demander, fin: () => p.kill(),
    async ouvrir() {
      const r = await demander('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' } });
      dire({ method: 'notifications/initialized' });
      return r.result;
    },
    outil: async (name: string, a: object = {}) => (await demander('tools/call', { name, arguments: a })).result,
  };
}
const brut = (headers: Record<string, string>, path = '/admin/mesures') => new Promise<number>((ok, ko) => {
  request({ host: '127.0.0.1', port, path, method: 'POST', headers }, (r) => { r.resume(); ok(r.statusCode!); }).on('error', ko).end('{}');
});

const a = mcp(), b = mcp();
beforeAll(async () => { await Promise.all([a.ouvrir(), b.ouvrir()]); });
afterAll(async () => { a.fin(); b.fin(); await lancer(['arreter']); rmSync(dossier, { recursive: true, force: true }); });

describe('MCP en stdio', () => {
  it('deux clients lancés ensemble partagent la même mémoire', async () => {
    const r = await a.outil('remember', { neurones: [{ titre: 'Projet Fournil', contenu: 'Site de la boulangerie, paiement à brancher', zone: 'prefrontal', source: 'test', statut: 'actif' }] });
    expect(r.content[0].text).toContain('n1 créé');
    expect((await b.outil('wake')).content[0].text).toContain('Projet Fournil');
    expect((await b.outil('recall', { question: 'boulangerie' })).content[0].text).toContain('n1');
  });
  it('déclare les sept outils et des textes sous la limite de Claude Code', async () => {
    const { tools } = (await a.demander('tools/list')).result;
    expect(tools.map((t: any) => t.name).sort()).toEqual(['connect', 'forget', 'open', 'recall', 'remember', 'revise', 'wake']);
    expect(tools.find((t: any) => t.name === 'recall')._meta['anthropic/alwaysLoad']).toBe(true);
    expect(INSTRUCTIONS.length).toBeLessThan(4096);
    for (const o of Object.values(OUTILS)) expect(o.description.length).toBeLessThan(4096);
  });
  it('renvoie une erreur lisible pour un secret ou un identifiant inconnu', async () => {
    const s = await a.outil('remember', { neurones: [{ titre: 'Accès', contenu: 'mdp : soleil42', zone: 'temporal', source: 'test' }] });
    expect(s).toMatchObject({ isError: true });
    expect(s.content[0].text).toContain('gestionnaire de mots de passe');
    expect((await a.outil('open', { id: 'n999' })).content[0].text).toContain('Aucun neurone');
  });
});

describe('API locale', () => {
  it('refuse sans jeton, avec une origine web ou un autre hôte', async () => {
    expect(await brut({})).toBe(401);
    expect(await brut({ authorization: 'Bearer faux' })).toBe(401);
    expect(await brut({ origin: 'https://exemple.fr' })).toBe(403);
    expect(await brut({ host: 'exemple.fr' })).toBe(403);
    expect(await brut({ host: 'exemple.fr' }, '/sante')).toBe(403);
  });
});

describe('ligne de commande', () => {
  it('le hook écrit le résumé et ne plante jamais', async () => {
    const r = await lancer(['hook'], '{"session_id":"abc"}');
    expect(r.code).toBe(0);
    expect(r.sortie).toContain('Projet Fournil');
    expect((await lancer(['hook'], 'pas du json')).code).toBe(0);
  });
  it('exporte, importe et annule', async () => {
    const f = join(dossier, 'x.json');
    expect((await lancer(['exporter', f])).code).toBe(0);
    expect((await lancer(['exporter', f])).erreur).toContain('existe déjà');
    expect((await lancer(['importer', f])).erreur).toContain('pas vide');
    expect((await lancer(['importer', f, '--remplacer'])).sortie).toContain('1 neurones');
    expect((await lancer(['annuler', '1'])).code).toBe(0);
    expect((await lancer(['wake'])).sortie).not.toContain('Fournil');
  });
});

describe('installation', () => {
  it('garde le reste du CLAUDE.md et ne double pas le bloc', () => {
    const un = fusionnerClaudeMd('# Mes règles\n');
    expect(un).toContain('# Mes règles');
    expect(fusionnerClaudeMd(un)).toBe(un);
  });
  it('garde les autres hooks et accepte un chemin Windows', () => {
    const avant = { model: 'x', hooks: { Stop: [], SessionStart: [{ hooks: [{ type: 'command', command: 'echo a' }] }] } };
    const un = fusionnerReglages(avant, 'C:\\Mes projets\\oblivion\\packages\\server\\dist\\cli.js');
    expect(un).toMatchObject({ model: 'x', hooks: { Stop: [] } });
    expect(un.hooks!.SessionStart).toHaveLength(2);
    expect(un.hooks!.SessionStart![1]!.hooks[0]!.command).toBe('node "C:/Mes projets/oblivion/packages/server/dist/cli.js" hook');
    expect(fusionnerReglages(un, 'C:\\Mes projets\\oblivion\\packages\\server\\dist\\cli.js')).toEqual(un);
  });
});

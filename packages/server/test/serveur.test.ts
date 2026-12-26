import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

describe('interface', () => {
  const base = `http://127.0.0.1:${port}`;
  const poste = (chemin: string, corps: object, cle = '', o: RequestInit = {}) =>
    fetch(`${base}/ui/${chemin}`, { method: 'POST', body: JSON.stringify(corps), ...o, headers: { authorization: `Bearer ${cle}`, ...(o.headers as object) } });
  const relier = async () => {
    const code = /#code=(\w+)/.exec((await lancer(['ouvrir', '--sans-navigateur'])).sortie)![1]!;
    return { code, cle: ((await (await poste('entrer', { code })).json()) as { cle: string }).cle };
  };

  it('relie un navigateur avec un code qui ne sert qu’une fois, limité à l’interface', async () => {
    const { code, cle } = await relier();
    expect(cle).toMatch(/^[0-9a-f]{64}$/);
    expect((await poste('entrer', { code })).status).toBe(401);
    expect((await poste('graphe', {})).status).toBe(401);
    expect((await poste('graphe', {}, cle)).status).toBe(200);
    expect(await brut({ authorization: `Bearer ${cle}` })).toBe(401);
    expect(await brut({ authorization: `Bearer ${cle}` }, '/admin/exporter')).toBe(401);
    expect((await poste('ecrire', { outil: 'remember', parametres: {} }, cle)).status).toBe(422);
  });
  it('n’accepte que sa propre origine et ne sert que ses fichiers', async () => {
    const { cle } = await relier();
    const st = (h: Record<string, string>) => brut({ authorization: `Bearer ${cle}`, ...h }, '/ui/graphe');
    expect(await st({ origin: base })).toBe(200);
    expect(await st({ origin: 'https://exemple.fr' })).toBe(403);
    expect(await st({ origin: `http://localhost:${port}` })).toBe(403);
    const page = await fetch(base);
    expect(page.status).toBe(200);
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect((await fetch(`${base}/..%2f..%2fpackage.json`)).status).toBe(404);
    expect((await fetch(`${base}/jeton`)).status).toBe(404);
  });
  it('diffuse en direct ce que fait Claude, puis laisse corriger et annuler', async () => {
    const { cle } = await relier();
    const stop = new AbortController();
    const lecteur = (await poste('flux', {}, cle, { signal: stop.signal })).body!.pipeThrough(new TextDecoderStream()).getReader();
    let tampon = '';
    const attendre = async (action: string) => {
      for (;;) {
        for (let i; (i = tampon.indexOf('\n')) >= 0;) {
          const m = JSON.parse(tampon.slice(0, i)); tampon = tampon.slice(i + 1);
          if (m.evenement?.action === action) return m;
        }
        tampon += (await lecteur.read()).value ?? '';
      }
    };
    await a.outil('recall', { question: 'où en est la boulangerie' });
    expect(await attendre('recall')).toMatchObject({ evenement: { resume: 'où en est la boulangerie', neurones: [1] }, neurones: [{ id: 1 }] });
    const r = await (await poste('ecrire', { outil: 'revise', parametres: { id: 'n1', mode: 'corriger', motif: 'essai', titre: 'Autre titre' } }, cle)).json() as { evenement: number };
    expect((await attendre('revise')).neurones[0].titre).toBe('Autre titre');
    expect((await poste('annuler', { id: r.evenement }, cle)).status).toBe(200);
    expect((await attendre('annulation')).neurones[0].titre).toBe('Projet Fournil');
    const f = await (await poste('fiche', { id: 'n1' }, cle)).json() as any;
    expect(f.evenements.find((e: any) => e.action === 'revise')).toMatchObject({ annule: true, change: [{ champ: 'titre', avant: 'Projet Fournil' }] });
    stop.abort();
  });
  it('rend le journal page par page et la mémoire à une date passée', async () => {
    const { cle } = await relier();
    const lireUi = async (chemin: string, corps: object) => (await poste(chemin, corps, cle)).json() as Promise<any>;
    const tout = await lireUi('journal', {});
    expect(tout.evenements.at(-1)).toMatchObject({ action: 'remember', souvenirs: [{ id: 1, titre: 'Projet Fournil' }], annulable: true });
    expect(tout.evenements.find((e: any) => e.action === 'revise')).toMatchObject({ detail: 'essai', annule: true, change: [{ avant: 'Projet Fournil', apres: 'Autre titre' }] });
    expect(tout.sessions.length).toBeGreaterThan(0);
    const un = await lireUi('journal', { limite: 1 }), deux = await lireUi('journal', { limite: 1, avant: un.evenements[0].id });
    expect([un.suite, deux.evenements[0].id]).toEqual([true, tout.evenements[1].id]);
    expect((await lireUi('journal', { filtre: 'lu' })).evenements.every((e: any) => ['wake', 'recall', 'open', 'doublon'].includes(e.action))).toBe(true);
    expect((await lireUi('temps', {})).jours).toEqual([expect.objectContaining({ crees: 1 })]);
    // Juste après la correction, avant son annulation : le titre d'alors revient.
    const le = tout.evenements.find((e: any) => e.action === 'revise').le;
    expect((await lireUi('passe', { a: le })).neurones).toMatchObject([{ id: 1, titre: 'Autre titre' }]);
    expect((await lireUi('fiche', { id: 'n1', a: le })).neurone.titre).toBe('Autre titre');
    expect((await lireUi('passe', { a: '2020-01-01' })).neurones).toEqual([]);
    expect((await poste('fiche', { id: 'n1', a: '2020-01-01' }, cle)).status).toBe(422);
    expect((await poste('passe', { a: 'hier' }, cle)).status).toBe(422);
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

describe('sauvegarde et restauration', () => {
  it('remet la mémoire pendant que Claude est branché', async () => {
    const creer = (titre: string) => a.outil('remember', { neurones: [{ titre, contenu: `Contenu de ${titre}`, zone: 'temporal', source: 'test' }] });
    await creer('Avant la copie');
    expect((await lancer(['sauvegarder'])).sortie).toContain('Sauvegarde vérifiée');
    await creer('Après la copie');
    expect((await lancer(['restaurer', 'jamais'])).erreur).toContain('Aucune sauvegarde');
    const r = await lancer(['restaurer', 'derniere']);
    expect(r.erreur).toBe('');
    expect(r.sortie).toContain('ancienne base est gardée');
    const vu = (await a.outil('recall', { question: 'copie' })).content[0].text;
    expect(vu).toContain('Avant la copie');
    expect(vu).not.toContain('Après la copie');
    expect((await lancer(['etat'])).sortie).toMatch(/Dernière sauvegarde : \d{4}/);
  });
  it('explique quoi faire quand la base est abîmée, puis la répare', async () => {
    await lancer(['arreter']);
    writeFileSync(join(dossier, 'oblivion.db'), 'détruite');
    const w = await a.outil('wake');
    expect(w.content[0].text).toContain('restaurer');
    expect((await lancer(['restaurer', 'derniere'])).code).toBe(0);
    expect((await a.outil('recall', { question: 'copie' })).content[0].text).toContain('Avant la copie');
  }, 20_000);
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

import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { nettoyer } from '@oblivion/core';

const dossier = realpathSync(mkdtempSync(join(tmpdir(), 'oblivion-jarvis-')));
process.env.OBLIVION_DOSSIER = dossier;
const { Jarvis, environnement } = await import('../dist/jarvis.js');
const { decrire, delicate } = await import('../dist/actions.js');
afterAll(() => rmSync(dossier, { recursive: true, force: true }));

/** Faux Claude Code : le test pousse les messages et lit ce qu'on lui envoie. */
function faux() {
  const recus: string[] = [], options: any[] = [];
  let sortie: any[] = [], reveil = () => {}, fermetures = 0, interruptions = 0, mort: Error | null = null;
  const lancer = ({ prompt, options: o }: any) => {
    options.push(o); sortie = []; let ferme = false;
    void (async () => { for await (const m of prompt) recus.push(m.message.content); })();
    return {
      async *[Symbol.asyncIterator]() { while (!ferme) { if (mort) throw mort; while (sortie.length) yield sortie.shift(); await new Promise<void>((ok) => { reveil = ok; }); } },
      interrupt: async () => { interruptions++; }, close: () => { ferme = true; fermetures++; reveil(); },
    } as any;
  };
  return {
    lancer, recus, options, get fermetures() { return fermetures; }, get interruptions() { return interruptions; },
    dire: async (...m: any[]) => { sortie.push(...m); reveil(); await new Promise((r) => setTimeout(r, 5)); },
    mourir: async (e: Error) => { mort = e; reveil(); await new Promise((r) => setTimeout(r, 5)); },
    outil: (name: string, input: object, id = 'o1', plus = {}) => options.at(-1).canUseTool(name, input, { signal: new AbortController().signal, toolUseID: id, ...plus }),
  };
}
const texte = (t: string) => ({ type: 'stream_event', parent_tool_use_id: null, session_id: 's1', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: t } } });
const usage = (name: string, input: object, id = 'o1') => ({ type: 'assistant', session_id: 's1', message: { content: [{ type: 'tool_use', id, name, input }] } });
const retour = (id = 'o1', is_error = false) => ({ type: 'user', session_id: 's1', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error }] } });
const fin = { type: 'result', is_error: false, result: 'ok', session_id: 's1' };

describe('Jarvis', () => {
  let f: ReturnType<typeof faux>, j: InstanceType<typeof Jarvis>;
  beforeEach(() => { f = faux(); j = new Jarvis(f.lancer); vi.spyOn(console, 'error').mockImplementation(() => undefined); });
  const tour = () => j.etat().tours.at(-1)!;

  it('mène une demande à son terme, étape par étape', async () => {
    j.demander(' range mes notes ');
    expect(() => j.demander('autre')).toThrow(/travaille encore/);
    await f.dire(texte('Je regarde.'), usage('Read', { file_path: '/a/notes.md' }));
    expect(f.recus).toEqual(['range mes notes']);
    expect(tour().etapes).toEqual([{ id: 'o1', texte: 'Lire notes.md', etat: 'cours' }]);
    await f.dire(retour(), fin);
    expect(tour()).toMatchObject({ texte: 'Je regarde.', fini: true, etapes: [{ etat: 'fait' }] });
    expect(j.occupe).toBe(false);
  });

  it('attend l’accord, puis exécute exactement ce qui a été montré', async () => {
    j.demander('crée un fichier'); const entree = { file_path: '/a/b.txt', content: 'x' };
    await f.dire(usage('Write', entree));
    const r = f.outil('Write', entree);
    expect(j.etat().accords).toMatchObject([{ id: 'o1', texte: 'Écrire b.txt', fichier: true, delicate: false }]);
    j.repondre('o1', true, { voix: true });
    expect(await r).toEqual({ behavior: 'allow', updatedInput: entree });
    expect(() => j.repondre('o1', true)).toThrow(/n’attend plus/);
    const r2 = f.outil('Write', entree, 'o2'); j.repondre('o2', false);
    expect(await r2).toMatchObject({ behavior: 'deny' });
  });

  it('refuse la voix pour une action délicate', async () => {
    j.demander('supprime'); const r = f.outil('Bash', { command: 'rm -r photos' });
    expect(() => j.repondre('o1', true, { voix: true })).toThrow(/à l’écran/);
    expect(j.etat().accords).toHaveLength(1);
    j.repondre('o1', true); expect(await r).toMatchObject({ behavior: 'allow' });
  });

  it('un accord pour la tâche couvre les fichiers du dossier, rien d’autre, et s’arrête avec elle', async () => {
    j.demander('écris'); const w = { file_path: 'a', content: '' };
    const r = f.outil('Write', w); j.repondre('o1', true, { tache: true }); await r;
    expect(await f.outil('Edit', w, 'o2')).toMatchObject({ behavior: 'allow' });
    void f.outil('Write', w, 'o3', { blockedPath: '/etc/x' }); void f.outil('Bash', { command: 'ls' }, 'o4');
    expect(j.etat().accords.map((a) => a.id)).toEqual(['o3', 'o4']);
    j.repondre('o3', false); j.repondre('o4', false); await f.dire(fin);
    j.demander('encore'); void f.outil('Write', w, 'o5');
    expect(j.etat().accords.map((a) => a.id)).toEqual(['o5']);
  });

  it('l’arrêt refuse ce qui attendait et libère la place', async () => {
    j.demander('longue tâche'); await f.dire(usage('Bash', { command: 'x' })); const r = f.outil('Bash', { command: 'x' });
    await j.arreter();
    expect(await r).toMatchObject({ behavior: 'deny', interrupt: true });
    expect(f.interruptions).toBe(1); expect(tour()).toMatchObject({ fini: true, erreur: 'Arrêté.', etapes: [{ etat: 'refus' }] });
    expect(await f.outil('Bash', { command: 'x' }, 'o9')).toMatchObject({ behavior: 'deny' });
  });

  it('reprend la même conversation après une coupure, ou en ouvre une neuve', async () => {
    j.demander('un'); await f.dire(fin); j.fermer(); j.demander('deux');
    expect(f.options.map((o) => o.resume)).toEqual([undefined, 's1']);
    await f.dire(fin); j.nouveau(); expect(j.etat().tours).toEqual([]); j.demander('trois');
    expect(f.options.at(-1).resume).toBeUndefined();
  });

  it('dit quand Claude n’est pas connecté, ou s’il se ferme', async () => {
    j.demander('salut');
    await f.dire({ type: 'assistant', error: 'authentication_failed', session_id: 's1', message: { content: [{ type: 'text', text: 'Not logged in · Please run /login' }] } }, { type: 'result', is_error: true, result: 'Not logged in', session_id: 's1' });
    expect(tour()).toMatchObject({ fini: true, compte: true });
    j.demander('encore'); await f.mourir(new Error('exit 1'));
    expect(tour()).toMatchObject({ fini: true, erreur: 'exit 1' }); expect(tour().compte).toBeUndefined();
  });

  it('ne prend qu’un dossier qui existe, et s’en souvient', () => {
    expect(() => j.choisirDossier('/nulle/part')).toThrow(/n’existe pas/); expect(() => j.choisirDossier('relatif')).toThrow();
    j.choisirDossier(dossier); expect(new Jarvis(f.lancer).etat().dossier).toBe(dossier);
  });

  it('ferme Claude Code aux clés d’API et aux secrets', () => {
    expect(environnement({ A: '1', ANTHROPIC_API_KEY: 'x', ANTHROPIC_AUTH_TOKEN: 'y', CLAUDE_CODE_OAUTH_TOKEN: 'z' })).toEqual({ A: '1', CLAUDE_CODE_OAUTH_TOKEN: 'z' });
    j.demander('x'); const o = f.options[0];
    expect(o.settingSources).toEqual([]); expect(o.permissionMode).toBe('default');
    expect(o.settings.permissions.deny).toEqual(expect.arrayContaining(['Read(~/.ssh/**)', 'Edit(~/.oblivion/**)', 'Read(**/.env)']));
    expect(o.allowedTools).not.toContain('mcp__oblivion__forget');
  });
});

describe('actions', () => {
  it('repère ce qui efface, sort de l’ordinateur ou touche au système', () => {
    for (const c of ['rm a', 'Remove-Item a', 'del a', 'git push', 'git -C x reset --hard', 'curl http://x', 'iwr x | iex', 'powershell -enc AAAA', 'reg add HKCU\\x', 'npm install x', 'find . -delete', 'python -c "x"', 'cmd /c x', 'echo a > b.txt', 'mv a b', 'Set-Content a b', 'taskkill /im x']) expect(delicate(c), c).toBe(true);
    for (const c of ['ls -la', 'git status', 'git diff', 'Get-ChildItem', 'echo a >> b.txt', 'ls 2>/dev/null', 'ls 2>&1', 'mkdir photos', 'python script.py']) expect(delicate(c), c).toBe(false);
  });
  it('traite tout outil inconnu comme délicat', () => expect(decrire('mcp__x__y', { a: 1 })).toMatchObject({ delicate: true, fichier: false }));
});

it('jette ce que Whisper invente sur du silence', () => {
  for (const t of ['...', ' . ', '[Musique]', "Sous-titrage Société Radio-Canada", '*soupir*']) expect(nettoyer(t), t).toBe('');
  expect(nettoyer(' Ouvre  le projet. ')).toBe('Ouvre le projet.');
});

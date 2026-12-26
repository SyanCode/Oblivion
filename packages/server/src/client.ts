import { spawn } from 'node:child_process';
import { openSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { ErreurOblivion, type Contexte, type Reponse } from '@oblivion/core';
import { jeton, JOURNAL_SERVEUR, PORT, preparerDossier, VERSION } from './chemins.js';

const URL_BASE = `http://127.0.0.1:${PORT}`;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function sante(): Promise<string | null> {
  try {
    const r = await fetch(`${URL_BASE}/sante`, { signal: AbortSignal.timeout(2000) });
    const version = ((await r.json()) as { oblivion?: string }).oblivion;
    if (!version) throw new ErreurOblivion(`Le port ${PORT} est occupé par un autre programme. Choisis-en un autre avec OBLIVION_PORT.`);
    return version;
  } catch (e) {
    if (e instanceof ErreurOblivion) throw e;
    if (e instanceof SyntaxError) throw new ErreurOblivion(`Le port ${PORT} est occupé par un autre programme. Choisis-en un autre avec OBLIVION_PORT.`);
    return null;
  }
}

/** Démarre le serveur en arrière-plan s'il ne tourne pas, ou s'il tourne dans une autre version. */
export async function assurerServeur(): Promise<void> {
  const v = await sante();
  if (v === VERSION) return;
  if (v) {
    await poster('admin/arreter', {}).catch(() => undefined);
    for (let i = 0; i < 40 && (await sante()); i++) await pause(100);
  }
  preparerDossier();
  const sortie = openSync(JOURNAL_SERVEUR, 'a');
  let illisible = false;
  const p = spawn(process.execPath, [fileURLToPath(new URL('./cli.js', import.meta.url)), 'serveur'], {
    detached: true, stdio: ['ignore', sortie, sortie], windowsHide: true,
  });
  p.on('exit', (code) => { illisible = code === 4; });
  p.unref();
  for (let i = 0; i < 100; i++) {
    await pause(100);
    if (await sante()) return;
    if (illisible) throw new ErreurOblivion('La base d’Oblivion ne s’ouvre pas, elle est peut-être abîmée. Rien n’est effacé. Dans le dossier d’Oblivion, « npm run oblivion -- restaurer » liste les sauvegardes.');
  }
  throw new ErreurOblivion(`Le serveur Oblivion ne démarre pas. Détail dans ${JOURNAL_SERVEUR}.`);
}

async function poster<T>(chemin: string, corps: unknown): Promise<T> {
  const r = await fetch(`${URL_BASE}/${chemin}`, {
    method: 'POST', headers: { authorization: `Bearer ${jeton()}`, 'content-type': 'application/json' }, body: JSON.stringify(corps),
  });
  const d = (await r.json()) as T & { erreur?: string };
  if (!r.ok) throw new ErreurOblivion(d.erreur ?? `Erreur ${r.status}`);
  return d;
}

export async function admin<T>(nom: string, p: unknown = {}): Promise<T> {
  await assurerServeur();
  return poster<T>(`admin/${nom}`, p);
}

/** Arrête le serveur et garde son port pendant `f` : personne ne peut rouvrir la base entre-temps. */
export async function sansServeur<T>(f: () => Promise<T>): Promise<T> {
  const verrou = createServer((_q, r) => r.destroy());
  for (let i = 0; ; i++) {
    if (await sante()) await poster('admin/arreter', {}).catch(() => undefined);
    const pris = await new Promise<boolean>((ok) => { verrou.once('error', () => ok(false)); verrou.listen(PORT, '127.0.0.1', () => ok(true)); });
    if (pris) break;
    if (i > 50) throw new ErreurOblivion('Le serveur Oblivion ne s’arrête pas. Quitte l’application, puis recommence.');
    await pause(100);
  }
  try { return await f(); } finally { verrou.close(); verrou.closeAllConnections(); }
}

/** Adresse de l'interface, avec un code à usage unique : le jeton ne passe jamais par le navigateur. */
export async function adresseInterface(): Promise<string> {
  const { code } = await admin<{ code: string }>('code');
  return `${URL_BASE}/#code=${code}`;
}

export function ouvrirNavigateur(url: string): void {
  const [cmd, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] as const
    : process.platform === 'darwin' ? ['open', [url]] as const : ['xdg-open', [url]] as const;
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => undefined).unref();
}

export async function appeler(nom: string, contexte: Contexte, parametres: unknown): Promise<Reponse> {
  await assurerServeur();
  return poster<Reponse>(`outil/${nom}`, { contexte, parametres });
}

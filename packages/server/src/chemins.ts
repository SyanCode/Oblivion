import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** À augmenter à chaque changement du serveur : un serveur d'une autre version est relancé tout seul. */
export const VERSION = '0.1.3';
export const DOSSIER = process.env.OBLIVION_DOSSIER ?? join(homedir(), '.oblivion');
export const PORT = Number(process.env.OBLIVION_PORT ?? 4747);
export const BASE = join(DOSSIER, 'oblivion.db');
export const MODELES_CACHE = process.env.OBLIVION_MODELES ?? join(DOSSIER, 'modeles');
/** À placer sur un autre disque ou dans un dossier synchronisé pour survivre à une panne du disque. */
export const SAUVEGARDES = process.env.OBLIVION_SAUVEGARDES || join(DOSSIER, 'sauvegardes');
export const JOURNAL_SERVEUR = join(DOSSIER, 'serveur.log');

export function preparerDossier(): void { mkdirSync(DOSSIER, { recursive: true, mode: 0o700 }); }

/** Jeton local : empêche une page web ou un autre compte du PC de parler au serveur. */
export function jeton(): string {
  preparerDossier();
  const f = join(DOSSIER, 'jeton');
  if (!existsSync(f)) {
    try { writeFileSync(f, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' }); }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
  }
  return readFileSync(f, 'utf8').trim();
}

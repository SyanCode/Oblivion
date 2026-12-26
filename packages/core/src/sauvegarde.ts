import { chmodSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import * as sqliteVec from 'sqlite-vec';
import { VERSION_SCHEMA, type DB } from './base.js';
import { heureLocale } from './texte.js';
import { ErreurOblivion } from './types.js';

const NOM = /^oblivion-(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})(\d{2})\.db$/;
const JOURS = 14, MOIS = 12;
export interface Sauvegarde { nom: string; fichier: string; jour: string; heure: string; taille: number }
/** `vide` : la mémoire n'a plus rien alors qu'une sauvegarde existe. */
export type Alerte = { type: 'echec'; raison: string } | { type: 'vide'; jour: string };
export interface Contenu { neurones: number; synapses: number }

/** Ouvre une copie et la relit en entier. Une copie qui ne passe pas ici ne compte pas comme une sauvegarde. */
export function verifierBase(fichier: string): Contenu {
  let db: DB | undefined;
  try {
    db = new Database(fichier, { fileMustExist: true });
    sqliteVec.load(db);
    // La copie tient dans un seul fichier, sans journal à côté.
    db.pragma('journal_mode = DELETE');
    const v = db.pragma('user_version', { simple: true }) as number;
    if (v > VERSION_SCHEMA) throw new ErreurOblivion('Cette sauvegarde vient d’une version plus récente d’Oblivion. Mets Oblivion à jour.');
    if (v < 1) throw new ErreurOblivion('Ce fichier n’est pas une base d’Oblivion.');
    if (db.pragma('integrity_check', { simple: true }) !== 'ok' || (db.pragma('foreign_key_check') as unknown[]).length) throw new ErreurOblivion('Cette base est abîmée.');
    const un = (t: string) => db!.prepare(`SELECT count(*) FROM ${t} WHERE supprime_le IS NULL`).pluck().get() as number;
    return { neurones: un('neurons'), synapses: un('synapses') };
  } catch (e) {
    if (e instanceof Database.SqliteError) throw new ErreurOblivion(`Cette base est illisible (${e.message}).`);
    throw e;
  } finally { db?.close(); }
}

/** La dernière de chacun des 14 derniers jours sauvegardés, puis la dernière de chacun des 12 derniers mois. */
export function aGarder(noms: string[]): Set<string> {
  const garder = new Set<string>();
  const recents = noms.filter((n) => NOM.test(n)).sort().reverse();
  for (const [cle, max] of [[(n: string) => NOM.exec(n)![1]!, JOURS], [(n: string) => NOM.exec(n)![1]!.slice(0, 7), MOIS]] as const) {
    const vus = new Set<string>();
    for (const n of recents) if (!vus.has(cle(n)) && vus.size < max) { vus.add(cle(n)); garder.add(n); }
  }
  // Toutes celles du dernier jour restent : on peut en faire une avant une opération risquée.
  for (const n of recents) if (NOM.exec(n)![1] === NOM.exec(recents[0]!)![1]) garder.add(n);
  return garder;
}

export class Sauvegardes {
  erreur: string | null = null;
  private enCours: Promise<Sauvegarde | null> | null = null;
  constructor(readonly dossier: string, private maintenant = () => new Date()) {}

  private expliquer(e: unknown): string {
    if (e instanceof ErreurOblivion) return e.message;
    const { code, message } = e as NodeJS.ErrnoException;
    if (code === 'ENOSPC' || code === 'SQLITE_FULL') return 'le disque est plein.';
    if (/^E[A-Z]+$/.test(code ?? '') || code === 'SQLITE_CANTOPEN') return `le dossier ${this.dossier} est inaccessible (${code}).`;
    return message ?? String(e);
  }

  /** De la plus récente à la plus ancienne. */
  lister(): Sauvegarde[] {
    if (!existsSync(this.dossier)) return [];
    return readdirSync(this.dossier).filter((n) => NOM.test(n)).sort().reverse().map((nom) => {
      const [, jour, h, m] = NOM.exec(nom)!, fichier = join(this.dossier, nom);
      return { nom, fichier, jour: jour!, heure: `${h}:${m}`, taille: statSync(fichier).size };
    });
  }

  /** Sans erreur si le dossier est illisible : c'est le rôle de `alerte`. */
  derniere(): Sauvegarde | null { try { return this.lister()[0] ?? null; } catch { return null; } }

  /** Copie à chaud, relue avant d'être gardée. Rien à copier si la mémoire est vide. */
  faire(db: DB): Promise<Sauvegarde | null> {
    return (this.enCours ??= this.copier(db).then(
      (s) => { this.erreur = null; return s; },
      (e: unknown) => { this.erreur = this.expliquer(e); throw e; },
    ).finally(() => { this.enCours = null; }));
  }

  private async copier(db: DB): Promise<Sauvegarde | null> {
    if (!db.prepare('SELECT 1 FROM neurons LIMIT 1').get()) return null;
    mkdirSync(this.dossier, { recursive: true, mode: 0o700 });
    const d = this.maintenant(), nom = `oblivion-${heureLocale(d.toISOString()).replace(' ', '-').replace(':', '')}${String(d.getSeconds()).padStart(2, '0')}.db`;
    const tmp = join(this.dossier, 'en-cours.tmp');
    rmSync(tmp, { force: true });
    try {
      await db.backup(tmp);
      verifierBase(tmp);
      chmodSync(tmp, 0o600);
      renameSync(tmp, join(this.dossier, nom));
    } catch (e) { rmSync(tmp, { force: true }); throw e; }
    const garder = aGarder(readdirSync(this.dossier));
    for (const s of this.lister()) if (!garder.has(s.nom)) rmSync(s.fichier);
    return this.lister().find((s) => s.nom === nom)!;
  }

  /** Une par jour, à la première occasion : l'ordinateur n'est pas toujours allumé à heure fixe. */
  async auBesoin(db: DB): Promise<Sauvegarde | null> {
    try {
      const jour = heureLocale(this.maintenant().toISOString()).slice(0, 10);
      return this.lister().some((s) => s.jour === jour) ? null : await this.faire(db);
    } catch (e) { this.erreur = this.expliquer(e); return null; }
  }

  /** Ce que la personne doit savoir, ou null si tout va bien. */
  alerte(db: DB): Alerte | null {
    if (this.erreur) return { type: 'echec', raison: this.erreur };
    try {
      const s = this.lister()[0];
      return s && !db.prepare('SELECT 1 FROM neurons LIMIT 1').get() ? { type: 'vide', jour: s.jour } : null;
    } catch (e) { return { type: 'echec', raison: this.expliquer(e) }; }
  }
}

/**
 * Remplace la base par une sauvegarde. Le serveur doit être arrêté.
 * La copie est vérifiée avant de toucher à la base, et l'ancienne base est mise de côté, jamais effacée.
 */
export async function restaurerBase(source: string, base: string, maintenant = new Date()): Promise<Contenu & { ancienne: string | null }> {
  if (!existsSync(source)) throw new ErreurOblivion(`${source} n’existe pas.`);
  const tmp = `${base}.restauration`;
  rmSync(tmp, { force: true });
  let contenu: Contenu;
  try {
    let s: DB | undefined;
    try { s = new Database(source, { readonly: true, fileMustExist: true }); await s.backup(tmp); }
    catch (e) { throw e instanceof Database.SqliteError ? new ErreurOblivion(`Cette base est illisible (${e.message}).`) : e; }
    finally { s?.close(); }
    contenu = verifierBase(tmp);
    chmodSync(tmp, 0o600);
  } catch (e) { rmSync(tmp, { force: true }); throw e; }
  const ancienne = `${base}.avant-restauration-${maintenant.toISOString().replace(/[:.]/g, '-')}`, faits: string[] = [];
  try {
    for (const x of ['', '-wal', '-shm']) if (existsSync(base + x)) { renameSync(base + x, ancienne + x); faits.push(x); }
    renameSync(tmp, base);
  } catch (e) {
    for (const x of faits) renameSync(ancienne + x, base + x);
    rmSync(tmp, { force: true });
    throw e;
  }
  return { ...contenu, ancienne: faits.includes('') ? ancienne : null };
}

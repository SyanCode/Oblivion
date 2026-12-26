import Database from 'better-sqlite3';
import * as sqliteVec from 'sqlite-vec';
import { mots } from './texte.js';
import type { Neurone } from './types.js';

export type DB = Database.Database;
export const VERSION_SCHEMA = 1;

const SCHEMA = `
CREATE TABLE meta (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);
CREATE TABLE neurons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titre TEXT NOT NULL, contenu TEXT NOT NULL, zone TEXT NOT NULL,
  source TEXT NOT NULL, auteur TEXT NOT NULL, session_id TEXT, statut TEXT,
  importance INTEGER NOT NULL, confiance REAL NOT NULL,
  valide_du TEXT NOT NULL, valide_au TEXT, remplace_par INTEGER REFERENCES neurons(id),
  cree_le TEXT NOT NULL, modifie_le TEXT NOT NULL, supprime_le TEXT,
  rappele_le TEXT, rappels INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX neurons_zone ON neurons(zone, statut);
CREATE TABLE synapses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  de INTEGER NOT NULL REFERENCES neurons(id), vers INTEGER NOT NULL REFERENCES neurons(id),
  type TEXT NOT NULL, poids REAL NOT NULL, raison TEXT NOT NULL, auteur TEXT NOT NULL,
  cree_le TEXT NOT NULL, modifie_le TEXT NOT NULL, supprime_le TEXT,
  utilise_le TEXT, usages INTEGER NOT NULL DEFAULT 0,
  UNIQUE (de, vers, type), CHECK (de <> vers)
);
CREATE INDEX synapses_vers ON synapses(vers);
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, le TEXT NOT NULL, session_id TEXT, auteur TEXT NOT NULL,
  action TEXT NOT NULL, resume TEXT NOT NULL, neurones TEXT NOT NULL, synapses TEXT NOT NULL,
  changements TEXT NOT NULL, tokens INTEGER NOT NULL DEFAULT 0, annule_par INTEGER
);
CREATE TABLE sessions (
  id TEXT PRIMARY KEY, client TEXT, debut TEXT NOT NULL, dernier TEXT NOT NULL,
  appels INTEGER NOT NULL DEFAULT 0, tokens INTEGER NOT NULL DEFAULT 0
);
CREATE VIRTUAL TABLE fts USING fts5(titre, contenu, tokenize = 'unicode61');
`;

export function ouvrirBase(chemin: string): DB {
  const db = new Database(chemin);
  try { preparer(db); }
  // Une base illisible doit être relâchée : Windows interdit de déplacer un fichier resté ouvert.
  catch (e) { db.close(); throw e; }
  return db;
}

function preparer(db: DB): void {
  sqliteVec.load(db);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  const v = db.pragma('user_version', { simple: true }) as number;
  if (v > VERSION_SCHEMA) throw new Error(`Cette base vient d'une version plus récente d'Oblivion (schéma ${v}). Mets Oblivion à jour.`);
  if (v === 0) {
    db.transaction(() => {
      db.exec(SCHEMA);
      db.pragma(`user_version = ${VERSION_SCHEMA}`);
    })();
  }
}

/** Index texte et vectoriel. Tout ce qui est ici se reconstruit depuis `neurons`. */
export class Index {
  constructor(private db: DB) {}

  /** Prépare la table vectorielle pour ce modèle ; la vide si le modèle a changé. */
  preparerVecteurs(modele: string, dim: number): void {
    const lire = this.db.prepare(`SELECT valeur FROM meta WHERE cle = 'modele'`).pluck();
    if (lire.get() === modele) return;
    this.db.transaction(() => {
      this.db.exec(`DROP TABLE IF EXISTS vecteurs;
        CREATE VIRTUAL TABLE vecteurs USING vec0(id INTEGER PRIMARY KEY, v FLOAT[${dim}] distance_metric=cosine, courant INTEGER)`);
      this.db.prepare(`INSERT OR REPLACE INTO meta VALUES ('modele', ?)`).run(modele);
    })();
  }

  aVecteurs(): boolean {
    return !!this.db.prepare(`SELECT 1 FROM meta WHERE cle = 'modele'`).get();
  }

  /** À appeler dans la transaction qui modifie le neurone. */
  synchroniser(n: Neurone, texteChange: boolean): void {
    this.db.prepare('DELETE FROM fts WHERE rowid = ?').run(n.id);
    if (!n.supprime_le) {
      this.db.prepare('INSERT INTO fts(rowid, titre, contenu) VALUES (?, ?, ?)')
        .run(n.id, mots(n.titre).join(' '), mots(n.contenu).join(' '));
    }
    if (!this.aVecteurs()) return;
    if (n.supprime_le || texteChange) this.db.prepare('DELETE FROM vecteurs WHERE id = ?').run(BigInt(n.id));
    else this.db.prepare('UPDATE vecteurs SET courant = ? WHERE id = ?').run(n.remplace_par ? 0n : 1n, BigInt(n.id));
  }

  sansVecteur(): Neurone[] {
    return this.db.prepare(
      'SELECT * FROM neurons WHERE supprime_le IS NULL AND id NOT IN (SELECT id FROM vecteurs)',
    ).all() as Neurone[];
  }

  ajouterVecteurs(lignes: { n: Neurone; v: Float32Array }[]): void {
    const suppr = this.db.prepare('DELETE FROM vecteurs WHERE id = ?');
    const ins = this.db.prepare('INSERT INTO vecteurs(id, v, courant) VALUES (?, ?, ?)');
    this.db.transaction(() => {
      for (const { n, v } of lignes) {
        suppr.run(BigInt(n.id));
        ins.run(BigInt(n.id), v, n.remplace_par ? 0n : 1n);
      }
    })();
  }

  chercherVecteur(v: Float32Array, k: number, historique: boolean): { id: number; sim: number }[] {
    return (this.db.prepare(
      `SELECT id, distance FROM vecteurs WHERE v MATCH ? AND k = ? ${historique ? '' : 'AND courant = 1'}`,
    ).all(v, k) as { id: number; distance: number }[]).map((r) => ({ id: r.id, sim: 1 - r.distance }));
  }

  chercherMots(question: string, k: number): { id: number; score: number }[] {
    const termes = [...new Set(mots(question))];
    if (!termes.length) return [];
    return this.db.prepare(
      'SELECT rowid AS id, -bm25(fts, 2.0, 1.0) AS score FROM fts WHERE fts MATCH ? ORDER BY score DESC LIMIT ?',
    ).all(termes.map((t) => `"${t}"`).join(' OR '), k) as { id: number; score: number }[];
  }

  /** Part des mots de la question présents dans chaque neurone, pondérée par leur rareté. */
  couverture(question: string, ids: number[]): Map<number, number> {
    const termes = [...new Set(mots(question))];
    const total = (this.db.prepare('SELECT count(*) FROM fts').pluck().get() as number) || 1;
    const voulus = new Set(ids);
    const res = new Map<number, number>();
    let somme = 0;
    const st = this.db.prepare('SELECT rowid FROM fts WHERE fts MATCH ?').pluck();
    for (const t of termes) {
      const trouves = st.all(`"${t}"`) as number[];
      const rarete = Math.log(1 + total / (1 + trouves.length));
      somme += rarete;
      for (const id of trouves) if (voulus.has(id)) res.set(id, (res.get(id) ?? 0) + rarete);
    }
    if (somme) for (const [id, s] of res) res.set(id, s / somme);
    return res;
  }

  reconstruireTexte(): void {
    this.db.exec('DELETE FROM fts');
    const ins = this.db.prepare('INSERT INTO fts(rowid, titre, contenu) VALUES (?, ?, ?)');
    for (const n of this.db.prepare('SELECT * FROM neurons WHERE supprime_le IS NULL').all() as Neurone[]) {
      ins.run(n.id, mots(n.titre).join(' '), mots(n.contenu).join(' '));
    }
  }
}

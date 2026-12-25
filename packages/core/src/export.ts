import { jourLocal } from './texte.js';
import type { Memoire } from './memoire.js';
import { VERSION_SCHEMA } from './base.js';
import { detecterSecret } from './secrets.js';
import { ErreurOblivion, refN, ZONES, type Neurone, type Synapse, type Zone } from './types.js';

const TABLES = ['neurons', 'synapses', 'sessions', 'events'] as const;
type Ligne = Record<string, string | number | null>;
export interface Export { format: 'oblivion'; version: number; exporte_le: string; tables: Record<(typeof TABLES)[number], Ligne[]> }

/** Tout le contenu : souvenirs, liens, corbeille, historique et journal. */
export function exporterJson(m: Memoire): Export {
  return m.db.transaction(() => ({
    format: 'oblivion' as const, version: VERSION_SCHEMA, exporte_le: new Date().toISOString(),
    tables: Object.fromEntries(TABLES.map((t) => [t, m.db.prepare(`SELECT * FROM ${t}`).all()])) as Export['tables'],
  }))();
}

export function exporterMarkdown(m: Memoire): string {
  const ns = m.db.prepare('SELECT * FROM neurons WHERE supprime_le IS NULL ORDER BY importance DESC, id').all() as Neurone[];
  const parId = new Map(ns.map((n) => [n.id, n]));
  const ss = (m.db.prepare('SELECT * FROM synapses WHERE supprime_le IS NULL').all() as Synapse[]).filter((s) => parId.has(s.vers));
  const l = ['# Oblivion', '', `Export du ${jourLocal(new Date().toISOString())}.`];
  for (const zone of Object.keys(ZONES) as Zone[]) {
    const dedans = ns.filter((n) => n.zone === zone);
    if (!dedans.length) continue;
    l.push('', `## ${ZONES[zone]}`);
    for (const n of dedans) {
      l.push('', `### ${refN(n.id)} ${n.titre}`, '', n.contenu, '',
        `- Source : ${n.source}`, `- Importance ${n.importance}/5, confiance ${Math.round(n.confiance * 100)} %${n.statut ? `, statut ${n.statut}` : ''}`,
        `- Valide du ${jourLocal(n.valide_du)}${n.valide_au ? ` au ${jourLocal(n.valide_au)}` : ''}${n.remplace_par ? `, remplacé par ${refN(n.remplace_par)}` : ''}`);
      for (const s of ss.filter((x) => x.de === n.id)) l.push(`- ${s.type} ${refN(s.vers)} ${parId.get(s.vers)!.titre} : ${s.raison}`);
    }
  }
  return l.join('\n') + '\n';
}

/** Toutes les chaînes d'une ligne, y compris les anciennes versions gardées au journal. */
function textes(l: Ligne): string[] {
  const { changements, ...reste } = l;
  const vus: string[] = [];
  const visiter = (v: unknown): void => {
    if (typeof v === 'string') vus.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(visiter);
  };
  visiter(reste);
  if (typeof changements === 'string') visiter(JSON.parse(changements));
  return vus;
}

/** Remplace tout le contenu de la base par celui de l'export. Passe en entier ou pas du tout. */
export function importerJson(m: Memoire, donnees: unknown, remplacer = false): { neurones: number; synapses: number } {
  const d = donnees as Export;
  if (d?.format !== 'oblivion' || !d.tables || TABLES.some((t) => !Array.isArray(d.tables[t]))) throw new ErreurOblivion('Ce fichier n’est pas un export JSON d’Oblivion.');
  if (d.version > VERSION_SCHEMA) throw new ErreurOblivion('Cet export vient d’une version plus récente d’Oblivion. Mets Oblivion à jour.');
  const suspects = (['neurons', 'synapses', 'events'] as const).flatMap((t) => d.tables[t]
    .filter((l) => textes(l).some(detecterSecret)).map((l) => `${t} ${l.id}`));
  if (suspects.length) throw new ErreurOblivion(`Import refusé : un secret semble présent dans ${suspects.slice(0, 10).join(', ')}. Retire-le du fichier puis recommence.`);
  if (!remplacer && m.db.prepare('SELECT 1 FROM neurons LIMIT 1').get()) throw new ErreurOblivion('La base n’est pas vide. L’import remplace tout : relance avec --remplacer si c’est voulu.');

  m.db.pragma('foreign_keys = OFF');
  try {
    m.db.transaction(() => {
      for (const t of TABLES) {
        const colonnes = new Set((m.db.pragma(`table_info(${t})`) as { name: string }[]).map((c) => c.name));
        m.db.exec(`DELETE FROM ${t}`);
        for (const l of d.tables[t]) {
          const cles = Object.keys(l);
          const inconnue = cles.find((c) => !colonnes.has(c));
          if (inconnue) throw new ErreurOblivion(`Colonne inconnue dans l'export : ${t}.${inconnue}`);
          m.db.prepare(`INSERT INTO ${t} (${cles.join(', ')}) VALUES (${cles.map((c) => '@' + c).join(', ')})`).run(l);
        }
      }
      if ((m.db.pragma('foreign_key_check') as unknown[]).length) throw new ErreurOblivion('Export incohérent : des liens pointent vers des neurones absents.');
      m.reindexer();
    })();
  } finally {
    m.db.pragma('foreign_keys = ON');
  }
  return { neurones: d.tables.neurons.length, synapses: d.tables.synapses.length };
}

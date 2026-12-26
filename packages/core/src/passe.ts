import type { DB } from './base.js';
import type { Changement, Neurone, Synapse } from './types.js';

interface Version<T> { du: string; etat: T }
type Versions<T> = Map<number, Version<T>[]>;

const derniereAvant = <T,>(vs: Version<T>[], le: string): T | undefined => {
  for (let i = vs.length - 1; i >= 0; i--) if (vs[i]!.du <= le) return vs[i]!.etat;
  return undefined;
};

/** La mémoire telle qu'elle était à une date, relue dans le journal : chaque écriture y garde l'avant et l'après. */
export class Passe {
  private readonly neurones: Versions<Neurone> = new Map();
  private readonly synapses: Versions<Synapse> = new Map();
  private readonly actuelles = new Map<number, Synapse>();
  private readonly lectures = new Map<number, string[]>();

  constructor(db: DB) {
    for (const l of db.prepare(`SELECT le, changements FROM events WHERE changements <> '[]' ORDER BY id`).iterate() as Iterable<{ le: string; changements: string }>) {
      for (const c of JSON.parse(l.changements) as Changement[]) {
        const table = (c.table === 'neurons' ? this.neurones : this.synapses) as Versions<unknown>;
        let vs = table.get(c.id);
        if (!vs) table.set(c.id, vs = c.avant ? [{ du: String(c.avant.cree_le), etat: c.avant }] : []);
        vs.push({ du: l.le, etat: c.apres });
      }
    }
    // Une ligne jamais écrite au journal n'a connu qu'un état.
    for (const n of db.prepare('SELECT * FROM neurons').iterate() as Iterable<Neurone>) if (!this.neurones.has(n.id)) this.neurones.set(n.id, [{ du: n.cree_le, etat: n }]);
    for (const s of db.prepare('SELECT * FROM synapses').iterate() as Iterable<Synapse>) {
      this.actuelles.set(s.id, s);
      if (!this.synapses.has(s.id)) this.synapses.set(s.id, [{ du: s.cree_le, etat: s }]);
    }
    for (const l of db.prepare(`SELECT le, neurones FROM events WHERE action IN ('recall', 'open') ORDER BY id`).iterate() as Iterable<{ le: string; neurones: string }>) {
      for (const id of JSON.parse(l.neurones) as number[]) { const v = this.lectures.get(id); if (v) v.push(l.le); else this.lectures.set(id, [l.le]); }
    }
  }

  /** Souvenirs et liens présents à cette date (ISO 8601 UTC), corbeille exclue. */
  a(le: string): { neurones: Map<number, Neurone>; synapses: Synapse[] } {
    const neurones = new Map<number, Neurone>(), synapses: Synapse[] = [];
    for (const [id, vs] of this.neurones) {
      const n = derniereAvant(vs, le);
      if (!n || n.supprime_le) continue;
      const lus = (this.lectures.get(id) ?? []).filter((x) => x <= le);
      neurones.set(id, { ...n, rappels: lus.length, rappele_le: lus.at(-1) ?? null });
    }
    for (const [id, vs] of this.synapses) {
      const s = derniereAvant(vs, le);
      if (!s || s.supprime_le || !neurones.has(s.de) || !neurones.has(s.vers)) continue;
      // Un lien se renforce sans passer par le journal : son poids du moment n'est connu que s'il n'a plus servi depuis.
      const a = this.actuelles.get(id);
      synapses.push(a?.utilise_le && a.utilise_le <= le ? { ...s, poids: a.poids, utilise_le: a.utilise_le } : s);
    }
    return { neurones, synapses };
  }
}

export interface Jour { jour: string; crees: number; ecrits: number; lus: number }
/** Activité par jour, à l'heure de l'ordinateur. Seuls les jours où il s'est passé quelque chose y figurent. */
export function activite(db: DB): Jour[] {
  return db.prepare(`SELECT jour, sum(crees) AS crees, sum(ecrits) AS ecrits, sum(lus) AS lus FROM (
      SELECT date(cree_le, 'localtime') AS jour, 1 AS crees, 0 AS ecrits, 0 AS lus FROM neurons
      UNION ALL SELECT date(le, 'localtime'), 0, changements <> '[]', action IN ('recall', 'open') FROM events
    ) GROUP BY jour ORDER BY jour`).all() as Jour[];
}

import type { Evenement, Synapse } from './types';

/** Trajet du signal : à quelle seconde chaque neurone s'allume et chaque lien s'éclaire. */
export interface Onde {
  evenement: Evenement; t0: number;
  neurones: Map<number, number>;
  synapses: Map<number, { depart: number; inverse: boolean }>;
}
export const SAUT = 0.7;

/** Le signal part du premier neurone et suit les liens réellement parcourus ; les neurones isolés s'allument ensuite. */
export function propager(e: Evenement, synapses: Map<number, Synapse>, t0: number): Onde {
  const liens = e.synapses.flatMap((id) => synapses.get(id) ?? []);
  const voisins = new Map<number, Synapse[]>();
  for (const s of liens) for (const n of [s.de, s.vers]) voisins.set(n, [...(voisins.get(n) ?? []), s]);
  const neurones = new Map<number, number>(), traces: Onde['synapses'] = new Map();
  let source = 0;
  for (const depart of e.neurones) {
    if (neurones.has(depart)) continue;
    neurones.set(depart, source++ * 0.18);
    for (const file = [depart]; file.length;) {
      const n = file.shift()!, t = neurones.get(n)!;
      for (const s of voisins.get(n) ?? []) {
        if (traces.has(s.id)) continue;
        const autre = s.de === n ? s.vers : s.de;
        traces.set(s.id, { depart: t, inverse: s.vers === n });
        if (!neurones.has(autre)) { neurones.set(autre, t + SAUT); file.push(autre); }
      }
    }
  }
  return { evenement: e, t0, neurones, synapses: traces };
}

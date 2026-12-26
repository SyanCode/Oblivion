import { afterEach, describe, expect, it } from 'vitest';
import { activite, Memoire, Passe } from '../dist/index.js';

let heure = new Date('2026-09-01T12:00:00Z');
const jour = (j: string) => { heure = new Date(`${j}T12:00:00Z`); };
let m: Memoire;
const neuf = (titre: string, liens: object[] = []) => ({ titre, contenu: `Contenu de ${titre}`, zone: 'temporal' as const, source: 'test', forcer: true, liens: liens as never });
/** Ce qu'on doit retrouver : la table telle qu'elle est, lue le jour même. */
const photo = () => ({
  neurones: m.db.prepare('SELECT * FROM neurons WHERE supprime_le IS NULL ORDER BY id').all() as Record<string, unknown>[],
  liens: m.db.prepare(`SELECT s.id FROM synapses s JOIN neurons a ON a.id = s.de JOIN neurons b ON b.id = s.vers
    WHERE s.supprime_le IS NULL AND a.supprime_le IS NULL AND b.supprime_le IS NULL ORDER BY s.id`).pluck().all(),
});
const relire = (le: string) => {
  const p = new Passe(m.db).a(le);
  return { neurones: [...p.neurones.values()].sort((a, b) => a.id - b.id), liens: p.synapses.map((s) => s.id).sort((a, b) => a - b) };
};
afterEach(() => m.fermer());

describe('passé', () => {
  it('retrouve chaque jour tel qu’il était, malgré les corrections, retraits et annulations suivants', async () => {
    m = new Memoire(':memory:', { maintenant: () => heure });
    const photos = new Map<string, ReturnType<typeof photo>>();
    const clore = () => photos.set(heure.toISOString(), photo());
    jour('2026-09-01'); await m.remember({}, { neurones: [{ ...neuf('Alpha'), ref: 'alpha' }, neuf('Bravo', [{ vers: 'alpha', type: 'concerne', raison: 'suite' }])] }); clore();
    jour('2026-09-05'); await m.revise({}, { id: 'n1', mode: 'corriger', contenu: 'Corrigé', motif: 'faute' }); await m.recall({}, { question: 'Alpha' }); clore();
    jour('2026-09-09'); await m.revise({}, { id: 'n1', mode: 'remplacer', contenu: 'Nouveau', motif: 'changé' }); clore();
    jour('2026-09-12'); await m.forget({}, { id: 'n2' }); clore();
    jour('2026-09-15'); await m.forget({}, { id: 'n2', restaurer: true }); await m.connect({}, { de: 'n2', vers: 'n3', type: 'cause', raison: 'essai' }); clore();
    jour('2026-09-20'); await m.annuler({}, m.journal(1)[0]!.id); clore();
    jour('2026-09-25'); await m.remember({}, { neurones: [neuf('Charlie')] }); await m.annuler({}, m.journal(1)[0]!.id); clore();
    expect(photos.size).toBe(7);
    for (const [le, attendu] of photos) expect(relire(le), le).toEqual(attendu);
    expect(relire('2026-08-31T00:00:00.000Z')).toEqual({ neurones: [], liens: [] });
  });
  it('compte l’activité par jour', async () => {
    m = new Memoire(':memory:', { maintenant: () => heure });
    jour('2026-09-01'); await m.remember({}, { neurones: [neuf('Alpha'), neuf('Bravo')] });
    jour('2026-09-03'); await m.recall({}, { question: 'Alpha' });
    expect(activite(m.db)).toEqual([{ jour: '2026-09-01', crees: 2, ecrits: 1, lus: 0 }, { jour: '2026-09-03', crees: 0, ecrits: 0, lus: 1 }]);
  });
});

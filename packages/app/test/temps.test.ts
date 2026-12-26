import { describe, expect, it, vi } from 'vitest';
import type { Neurone } from '../src/types';

vi.stubGlobal('window', {});
const { changer, lire, montrer, montrerPasse, revenirAuPresent } = await import('../src/etat');
const { decaler, ecart } = await import('../src/temps');

const n = (id: number) => [id, { id, titre: `n${id}` } as Neurone] as const;
describe('curseur temporel', () => {
  it('avance d’un jour malgré les changements d’heure et d’année', () => {
    for (const [de, a] of [['2026-03-28', '2026-03-30'], ['2026-10-24', '2026-10-26'], ['2026-12-31', '2027-01-02']] as const) {
      expect(decaler(de, 2)).toBe(a);
      expect(ecart(de, a)).toBe(2);
    }
  });
  it('garde le présent à jour pendant qu’on regarde le passé', () => {
    changer(montrer({ neurones: new Map([n(1), n(2)]) }));
    montrerPasse(1, { neurones: [n(1)[1]], synapses: [] }, { id: 0, le: '', auteur: '', action: 'jour', resume: '', neurones: [], synapses: [], tokens: 0, annulable: false, annule: false });
    changer(montrer({ neurones: new Map([n(1), n(2), n(3)]) }));
    expect([...lire().neurones.keys()]).toEqual([1]);
    revenirAuPresent();
    expect([...lire().neurones.keys()]).toEqual([1, 2, 3]);
    expect(lire().heure).toBe(0);
  });
});

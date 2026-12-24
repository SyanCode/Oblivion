import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { propager } from '../src/onde';
import { chargerAnatomie, placer, type Anatomie } from '../src/scene/anatomie';
import { ZONES, type Evenement, type Synapse } from '../src/types';

let a: Anatomie;
beforeAll(async () => {
  globalThis.fetch = (async () => new Response(readFileSync(new URL('../src/anatomie/corps.bin', import.meta.url)))) as typeof fetch;
  a = await chargerAnatomie();
});

describe('place des neurones', () => {
  it('toujours dans le cerveau, quelle que soit la zone', () => {
    const p = new Float32Array(3);
    for (const z of ZONES) for (let id = 1; id <= 2000; id++) {
      placer(a, id, z, p, 0);
      expect(Math.hypot(...p)).toBeLessThan(110);
    }
  });
  it('fixe, et bien étalée', () => {
    const lire = (id: number) => { const p = new Float32Array(3); placer(a, id, 'prefrontal', p, 0); return [...p]; };
    expect(lire(12)).toEqual(lire(12));
    const l = Array.from({ length: 40 }, (_, i) => lire(i + 1));
    const proches = l.map((p, i) => Math.min(...l.filter((_, j) => j !== i).map((q) => Math.hypot(...p.map((v, k) => v - q[k]!)))));
    expect(Math.min(...proches)).toBeGreaterThan(1);
  });
});

it('le signal suit les liens de proche en proche', () => {
  const s = (id: number, de: number, vers: number) => [id, { id, de, vers, type: 'concerne', poids: 1, supprime: false }] as [number, Synapse];
  const o = propager({ neurones: [1, 2, 3, 9], synapses: [10, 11] } as Evenement, new Map([s(10, 1, 2), s(11, 3, 2), s(12, 9, 1)]), 0);
  expect(o.neurones.get(2)! - o.neurones.get(1)!).toBeCloseTo(0.7);
  expect(o.neurones.get(3)! - o.neurones.get(2)!).toBeCloseTo(0.7);
  expect(o.synapses.get(11)!.inverse).toBe(true);
  expect(o.synapses.has(12)).toBe(false);
  expect(o.neurones.has(9)).toBe(true);
});

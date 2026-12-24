import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import url from '../anatomie/corps.bin?url';
import { ZONES, type Zone } from '../types';

export interface Anatomie {
  corps: BufferGeometry;
  poussiere: BufferGeometry;
  /** Les noyaux profonds, qu'aucune surface ne montre. */
  profond: BufferGeometry;
  places: { vues: Uint32Array; cachees: Uint32Array }[];
  points: Float32Array;
  normales: Float32Array;
  centres: { p: Vector3; rayon: number }[];
}
export const PROFONDES: Zone[] = ['hippocampe', 'amygdale'];

/** Repère médical (droite, avant, haut) vers repère de la scène : le front à gauche, l'hémisphère gauche devant. */
export const scene = (x: number, y: number, z: number): [number, number, number] => [-y, z, -x];

let promesse: Promise<Anatomie> | undefined;
export const chargerAnatomie = () => (promesse ??= charger().catch((e) => { promesse = undefined; throw e; }));

async function charger(): Promise<Anatomie> {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Le modèle du cerveau est introuvable.');
  const b = await r.arrayBuffer();
  const tete = new Uint32Array(b, 0, 13), nv = tete[0]!, nf = tete[1]!, np = tete[2]!, bornes = tete.slice(3);
  let o = 52;
  const prendre = <T,>(T: { new (b: ArrayBuffer, o: number, n: number): T; BYTES_PER_ELEMENT: number }, n: number): T => { const a = new T(b, o, n); o += n * T.BYTES_PER_ELEMENT; return a; };
  const faces = prendre(Uint32Array, nf * 3), mv = prendre(Int16Array, nv * 3), pv = prendre(Int16Array, np * 3);
  const mSillon = prendre(Int8Array, nv), mZone = prendre(Uint8Array, nv), pn = prendre(Int8Array, np * 3), pSillon = prendre(Int8Array, np);
  const tourner = (a: Int16Array | Int8Array, n: number, e: number) => {
    const s = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i += 3) { s[i] = -a[i + 1]! / e; s[i + 1] = a[i + 2]! / e; s[i + 2] = -a[i]! / e; }
    return s;
  };
  const info = (sillon: Int8Array, zone: (i: number) => number, n: number) => {
    const s = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { s[i * 2] = sillon[i]! / 60; s[i * 2 + 1] = zone(i); }
    return s;
  };
  const corps = new BufferGeometry();
  corps.setAttribute('position', new BufferAttribute(tourner(mv, nv, 200), 3));
  corps.setAttribute('inf', new BufferAttribute(info(mSillon, (i) => mZone[i]!, nv), 2));
  corps.setIndex(new BufferAttribute(faces, 1));
  corps.computeVertexNormals();

  const points = tourner(pv, np, 200), normales = tourner(pn, np, 126);
  let z = 0;
  const pInf = info(pSillon, (i) => { while (i >= bornes[z + 1]!) z++; return z; }, np);
  const nuage = (tranches: [number, number][]) => {
    const n = tranches.reduce((s, [a, f]) => s + f - a, 0);
    const g = new BufferGeometry();
    for (const [nom, src, k] of [['position', points, 3], ['normal', normales, 3], ['inf', pInf, 2]] as const) {
      const d = new Float32Array(n * k);
      let i = 0;
      for (const [a, f] of tranches) { d.set(src.subarray(a * k, f * k), i); i += (f - a) * k; }
      g.setAttribute(nom, new BufferAttribute(d, k));
    }
    return g;
  };
  const tranche = (k: number): [number, number] => [bornes[k]!, bornes[k + 1]!];
  const surface = ZONES.flatMap((n, k) => (PROFONDES.includes(n) ? [] : [tranche(k)]));

  const places = ZONES.map((_, k) => {
    const vues: number[] = [], cachees: number[] = [];
    for (let i = bornes[k]!; i < bornes[k + 1]!; i++) (points[i * 3 + 2]! > 0 ? vues : cachees).push(i);
    return { vues: Uint32Array.from(vues), cachees: Uint32Array.from(cachees) };
  });
  const centres = places.map(({ vues }) => {
    const p = new Vector3(), q = new Vector3();
    for (const i of vues) p.add(q.fromArray(points, i * 3));
    p.divideScalar(vues.length);
    let r2 = 0;
    for (const i of vues) r2 += p.distanceToSquared(q.fromArray(points, i * 3));
    return { p, rayon: Math.sqrt(r2 / vues.length) };
  });
  return { corps, poussiere: nuage(surface), profond: nuage(PROFONDES.map((n) => tranche(ZONES.indexOf(n)))), places, points, normales, centres };
}

const hasard = (n: number, graine: number) => {
  let h = Math.imul(n ^ graine, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/**
 * Place d'un neurone : elle ne dépend que de son numéro et de sa zone. Rien ne bouge quand la mémoire grandit.
 * Le nombre d'or étale les numéros qui se suivent sur toute la zone.
 */
export function placer(a: Anatomie, id: number, zone: Zone, cible: Float32Array, k: number): void {
  const { vues, cachees } = a.places[ZONES.indexOf(zone)]!;
  const liste = hasard(id, 71) < 0.72 || !cachees.length ? vues : cachees;
  const i = liste[Math.floor(((id * 0.6180339887498949) % 1) * liste.length)]! * 3;
  const fond = zone === 'tronc' || PROFONDES.includes(zone) ? 1 + hasard(id, 5) * 1.5 : 2 + hasard(id, 5) * 5;
  for (let j = 0; j < 3; j++) cible[k + j] = a.points[i + j]! - a.normales[i + j]! * fond;
}

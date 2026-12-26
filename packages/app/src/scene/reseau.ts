import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Vector3 } from 'three';
import type { Onde } from '../onde';
import { ZONES, type Neurone, type Synapse } from '../types';
import type { Etat } from '../etat';
import { placer, PROFONDES, type Anatomie } from './anatomie';
import { Doux } from './doux';
import { eclairer, MAX_FOYERS, U } from './matieres';

const JOUR = 86_400_000;
const PLEIN = 11, RESTE = 0.42;
/** Importance et fraîcheur : ce qui n'est jamais rappelé s'enfonce, un rappel le ramène. */
export function force(n: Neurone, maintenant: number): number {
  const age = Math.max(0, maintenant - Date.parse(n.rappele_le ?? n.cree_le)) / JOUR;
  const plancher = n.importance >= 5 ? 0.75 : 0.22;
  return (0.3 + n.importance * 0.12) * (plancher + (1 - plancher) * 0.5 ** (age / 60));
}

/** Éclat d'un neurone ou d'un lien, tant de secondes après l'arrivée du signal. */
const eclat = (t: number) => (t < 0 ? 0 : t < PLEIN ? 1 : RESTE);

const N_SEG = 18;
function ruban(): { p: BufferAttribute; i: BufferAttribute } {
  const p = new Float32Array((N_SEG + 1) * 6), i: number[] = [];
  for (let k = 0; k <= N_SEG; k++) {
    p.set([k / N_SEG, -1, 0, k / N_SEG, 1, 0], k * 6);
    if (k < N_SEG) i.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  }
  return { p: new BufferAttribute(p, 3), i: new BufferAttribute(new Uint16Array(i), 1) };
}

/** Les neurones et les liens réels, tels que la carte graphique les reçoit. */
export class Reseau {
  readonly neurones = new BufferGeometry();
  liens = new InstancedBufferGeometry();
  liste: Neurone[] = [];
  readonly rang = new Map<number, number>();
  position = new Float32Array(0);
  presence = new Doux(0);
  private vie = new Doux(0);
  private synapses: Synapse[] = [];
  private rangLien = new Map<number, number>();
  private presenceLien = new Doux(0);
  private vieLien = new Doux(0);
  private k = new BufferAttribute(new Float32Array(0), 4);
  private kLien = new InstancedBufferAttribute(new Float32Array(0), 4);
  private depart = new InstancedBufferAttribute(new Float32Array(0), 1);
  private voisins = new Map<number, number[]>();
  private onde: Onde | null = null;
  private choisi = 0;
  private dedans = false;
  private readonly bande = ruban();

  constructor(private readonly a: Anatomie) {}

  /** Un souvenir ne change pas de place : on la calcule une fois. */
  private lieux = new Map<number, Float32Array>();
  charger(e: Etat): void {
    const avant = { rang: new Map(this.rang), presence: this.presence, vie: this.vie, rangLien: this.rangLien, presenceLien: this.presenceLien, vieLien: this.vieLien };
    const n = (this.liste = [...e.neurones.values()]).length, maintenant = e.heure || Date.now();
    this.rang.clear();
    this.position = new Float32Array(n * 3);
    this.presence = new Doux(n); this.vie = new Doux(n);
    this.k = new BufferAttribute(new Float32Array(n * 4), 4);
    const lueur = new Float32Array(n);
    this.liste.forEach((x, i) => {
      this.rang.set(x.id, i);
      const zone = ZONES.indexOf(x.zone), cle = x.id * ZONES.length + zone;
      let lieu = this.lieux.get(cle);
      if (!lieu) { this.lieux.set(cle, lieu = new Float32Array(3)); placer(this.a, x.id, x.zone, lieu, 0); }
      this.position.set(lieu, i * 3);
      const f = force(x, maintenant);
      this.k.array[i * 4] = f; this.k.array[i * 4 + 3] = zone;
      lueur[i] = x.remplace_par ? 0 : f;
      const j = avant.rang.get(x.id);
      if (j !== undefined) { this.presence.poser(i, avant.presence.v[j]!); this.vie.poser(i, avant.vie.v[j]!); }
    });
    this.neurones.setAttribute('position', new BufferAttribute(this.position, 3));
    this.neurones.setAttribute('k', this.k);
    this.neurones.setDrawRange(0, n);
    eclairer(this.position, lueur);

    this.synapses = [...e.synapses.values()].filter((s) => this.rang.has(s.de) && this.rang.has(s.vers));
    const m = this.synapses.length, de = new Float32Array(m * 3), vers = new Float32Array(m * 3);
    this.rangLien = new Map(); this.voisins = new Map();
    this.presenceLien = new Doux(m); this.vieLien = new Doux(m);
    this.kLien = new InstancedBufferAttribute(new Float32Array(m * 4), 4);
    this.depart = new InstancedBufferAttribute(new Float32Array(m).fill(-1e4), 1);
    this.synapses.forEach((s, i) => {
      this.rangLien.set(s.id, i);
      const x = this.rang.get(s.de)! * 3, y = this.rang.get(s.vers)! * 3;
      de.set(this.position.subarray(x, x + 3), i * 3); vers.set(this.position.subarray(y, y + 3), i * 3);
      this.kLien.array[i * 4] = s.poids;
      for (const [p, q] of [[s.de, s.vers], [s.vers, s.de]] as const) { const l = this.voisins.get(p); if (l) l.push(q); else this.voisins.set(p, [q]); }
      const j = avant.rangLien.get(s.id);
      if (j !== undefined) { this.presenceLien.poser(i, avant.presenceLien.v[j]!); this.vieLien.poser(i, avant.vieLien.v[j]!); }
    });
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', this.bande.p); g.setIndex(this.bande.i);
    g.setAttribute('a', new InstancedBufferAttribute(de, 3)); g.setAttribute('b', new InstancedBufferAttribute(vers, 3));
    g.setAttribute('k', this.kLien); g.setAttribute('dep', this.depart);
    g.instanceCount = m;
    this.liens.dispose();
    this.liens = g;
    U.densite.value = Math.min(1, (120 / Math.max(m, 1)) ** 0.8);
    this.viser(e);
    this.allumer(e.onde);
  }

  /** Qui est visible, selon l'endroit où l'on se trouve. */
  viser(e: Etat): void {
    const v = e.vue, zone = v.type === 'zone' ? v.zone : v.type === 'neurone' ? e.neurones.get(v.id)?.zone : undefined;
    this.choisi = v.type === 'neurone' ? v.id : 0;
    this.dedans = v.type === 'zone';
    const proches = new Set(this.voisins.get(this.choisi));
    // Dans une petite région profonde, des centaines de points se superposent : ils se partagent la lumière.
    const serres = new Map<string, number>();
    for (const n of this.liste) if (PROFONDES.includes(n.zone)) serres.set(n.zone, (serres.get(n.zone) ?? 0) + 1);
    this.liste.forEach((n, i) => {
      const p = n.id === this.choisi || proches.has(n.id) ? 1
        : n.remplace_par ? (zone === n.zone && !this.choisi ? 0.3 : 0)
        : !zone ? Math.min(1, Math.sqrt(40 / (serres.get(n.zone) ?? 1))) : n.zone === zone ? (this.choisi ? 0.4 : 1) : 0.05;
      this.presence.viser(i, p);
    });
    this.synapses.forEach((s, i) => {
      const a = this.liste[this.rang.get(s.de)!]!, b = this.liste[this.rang.get(s.vers)!]!;
      const touche = s.de === this.choisi || s.vers === this.choisi;
      const p = this.choisi ? (touche ? 1 : a.zone === zone && b.zone === zone && !a.remplace_par && !b.remplace_par ? 0.25 : 0)
        : a.remplace_par || b.remplace_par ? 0
        : !zone ? 1 : a.zone === zone && b.zone === zone ? 1 : a.zone === zone || b.zone === zone ? 0.45 : 0;
      this.presenceLien.viser(i, p);
    });
  }

  allumer(o: Onde | null): void {
    this.onde = o;
    // Cent signaux à la fois se partagent la lumière d'une dizaine, sinon le centre brûle au blanc.
    U.foule.value = Math.min(1, Math.sqrt(12 / Math.max(o?.synapses.size ?? 0, 1)));
    for (const [id, i] of this.rangLien) {
      const l = o?.synapses.get(id);
      this.depart.array[i] = l ? o!.t0 + l.depart : -1e4;
      this.kLien.array[i * 4 + 3] = l?.inverse ? 1 : 0;
    }
    this.depart.needsUpdate = this.kLien.needsUpdate = true;
  }

  avancer(t: number, dt: number, immobile: boolean): void {
    const o = this.onde, vite = immobile ? 1e3 : 1;
    for (let i = 0; i < this.liste.length; i++) {
      const id = this.liste[i]!.id, d = o?.neurones.get(id);
      // Quand un souvenir est ouvert, lui seul porte la couleur vive.
      this.vie.viser(i, this.choisi ? (id === this.choisi ? 1 : 0) : d === undefined ? 0 : immobile ? 1 : eclat(t - o!.t0 - d));
    }
    for (const [id, i] of this.rangLien) {
      const s = this.synapses[i]!, l = o?.synapses.get(id);
      this.vieLien.viser(i, this.choisi ? (s.de === this.choisi || s.vers === this.choisi ? 0.55 : 0) : l === undefined ? 0 : immobile ? 1 : eclat(t - o!.t0 - l.depart));
    }
    const a = this.presence.avancer(dt, 5 * vite), b = this.vie.avancer(dt, 4.5 * vite);
    if (a || b) {
      const foyers: [number, number][] = [];
      for (let i = 0; i < this.liste.length; i++) {
        const v = this.vie.v[i]!;
        this.k.array[i * 4 + 1] = this.melange(this.presence.v[i]!, v); this.k.array[i * 4 + 2] = v;
        if (v > 0.01) foyers.push([i, v]);
      }
      this.k.needsUpdate = true;
      foyers.sort((x, y) => y[1] - x[1]);
      U.nFoyers.value = Math.min(foyers.length, MAX_FOYERS);
      for (let j = 0; j < U.nFoyers.value; j++) { const [i, v] = foyers[j]!; U.foyers.value[j]!.set(this.position[i * 3]!, this.position[i * 3 + 1]!, this.position[i * 3 + 2]!, v * U.foule.value ** 2); }
    }
    const c = this.presenceLien.avancer(dt, 5 * vite), d = this.vieLien.avancer(dt, 9 * vite);
    if (c || d) {
      for (let i = 0; i < this.synapses.length; i++) { const v = this.vieLien.v[i]!; this.kLien.array[i * 4 + 1] = this.melange(this.presenceLien.v[i]!, v); this.kLien.array[i * 4 + 2] = v; }
      this.kLien.needsUpdate = true;
    }
  }

  /** Un signal se voit partout sur le cerveau entier ; de près, il reste discret hors de la zone ouverte. */
  private melange(presence: number, vie: number): number {
    return this.choisi ? presence : Math.max(presence, vie * (this.dedans ? 0.12 : U.foule.value));
  }

  lieu(id: number, v = new Vector3()): Vector3 | null {
    const i = this.rang.get(id);
    return i === undefined ? null : v.fromArray(this.position, i * 3);
  }
  proches(id: number): number[] { return [...new Set(this.voisins.get(id))]; }
}

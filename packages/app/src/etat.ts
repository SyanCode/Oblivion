import { useSyncExternalStore } from 'react';
import { entrer, ErreurApi, poster, suivre } from './api';
import { propager, type Onde } from './onde';
import { microInitial, suivreJarvis, type Micro } from './jarvis/voix';
import { ZONES, type Alerte, type EtatJarvis, type Evenement, type Graphe, type Jour, type Message, type Neurone, type Synapse, type Total, type Zone } from './types';

export type Vue = { type: 'ensemble' } | { type: 'zone'; zone: Zone } | { type: 'neurone'; id: number } | { type: 'jarvis' };
/** La règle du temps, une fois ouverte. `jour` vaut aujourd'hui quand on est au présent. */
export interface Temps { jours: Jour[]; jour: string; rejoue: boolean }
export interface Etat {
  phase: 'charge' | 'pret' | 'refuse' | 'erreur';
  erreur: string;
  enLigne: boolean;
  neurones: Map<number, Neurone>;
  synapses: Map<number, Synapse>;
  total: Total;
  /** Change à chaque modification des neurones ou des liens. */
  version: number;
  rappel: Evenement | null;
  dernier: Evenement | null;
  /** Sauvegarde ratée, ou mémoire vide alors qu'une sauvegarde existe. */
  alerte: Alerte | null;
  onde: Onde | null;
  vue: Vue;
  survol: Zone | null;
  /** Neurone sous le pointeur. */
  vise: number;
  palette: boolean;
  liste: boolean;
  journal: boolean;
  /** Fin du jour affiché quand on regarde le passé, en millisecondes. 0 au présent. */
  heure: number;
  temps: Temps | null;
  avis: { texte: string; annuler?: number; erreur?: boolean } | null;
  jarvis: EtatJarvis | null;
  micro: Micro;
}

let etat: Etat = {
  phase: 'charge', erreur: '', enLigne: false, neurones: new Map(), synapses: new Map(), total: { neurones: 0, synapses: 0, tokens: 0 }, version: 0, alerte: null,
  rappel: null, dernier: null, onde: null, vue: { type: 'ensemble' }, survol: null, vise: 0, palette: false, liste: false, journal: false, heure: 0, temps: null, avis: null, jarvis: null, micro: microInitial,
};
const abonnes = new Set<() => void>();
export const lire = () => etat;
export function changer(p: Partial<Etat>): void { etat = { ...etat, ...p }; for (const f of abonnes) f(); }
const abonner = (f: () => void) => { abonnes.add(f); return () => { abonnes.delete(f); }; };
export const useEtat = <T,>(choisir: (e: Etat) => T): T => useSyncExternalStore(abonner, () => choisir(etat));

// ───────── Navigation : l'adresse suit la vue, le bouton Précédent marche ─────────

const adresse = (v: Vue) => (v.type === 'zone' ? `#zone-${v.zone}` : v.type === 'neurone' ? `#n${v.id}` : v.type === 'jarvis' ? '#jarvis' : location.pathname + location.search);
function lireAdresse(): Vue {
  const n = /^#n(\d+)$/.exec(location.hash)?.[1];
  if (n) return { type: 'neurone', id: Number(n) };
  if (location.hash === '#jarvis') return { type: 'jarvis' };
  const z = /^#zone-(\w+)$/.exec(location.hash)?.[1] as Zone;
  return ZONES.includes(z) ? { type: 'zone', zone: z } : { type: 'ensemble' };
}
export function aller(vue: Vue): void {
  if (adresse(vue) !== adresse(etat.vue)) history.pushState(null, '', adresse(vue));
  changer({ vue, survol: null, vise: 0, palette: false, liste: false, journal: false });
}
/** Échap remonte d'un cran : souvenir, zone, cerveau entier. */
export function remonter(): void {
  const { vue, palette, liste, journal, neurones } = etat;
  if (palette) changer({ palette: false });
  else if (liste) changer({ liste: false });
  else if (journal) changer({ journal: false });
  else if (vue.type === 'neurone' && neurones.has(vue.id)) aller({ type: 'zone', zone: neurones.get(vue.id)!.zone });
  else if (vue.type !== 'ensemble') aller({ type: 'ensemble' });
}

// ───────── Données ─────────

const LECTURES = new Set(['wake', 'recall', 'open', 'doublon']);
let minuterieAvis = 0;
export function aviser(avis: NonNullable<Etat['avis']>): void {
  clearTimeout(minuterieAvis);
  changer({ avis });
  minuterieAvis = window.setTimeout(() => changer({ avis: null }), avis.erreur ? 9000 : 12_000);
}

/** Le présent, tenu à jour même pendant qu'on regarde le passé. */
let present: Pick<Etat, 'neurones' | 'synapses' | 'onde'> = { neurones: new Map(), synapses: new Map(), onde: null };
export function montrer(p: Partial<typeof present>): Partial<Etat> {
  present = { ...present, ...p };
  return etat.heure ? {} : p;
}
export function montrerPasse(heure: number, g: Pick<Graphe, 'neurones' | 'synapses'>, neufs: Evenement): void {
  const synapses = new Map(g.synapses.map((s) => [s.id, s]));
  changer({ heure, neurones: new Map(g.neurones.map((n) => [n.id, n])), synapses, version: etat.version + 1, onde: neufs.neurones.length ? propager(neufs, synapses, performance.now() / 1000) : null });
}
export function revenirAuPresent(): void {
  if (etat.heure) changer({ heure: 0, ...present, version: etat.version + 1 });
}

async function charger(): Promise<void> {
  const g = await poster<Graphe>('graphe');
  changer({
    phase: 'pret', enLigne: true, ...montrer({ neurones: new Map(g.neurones.map((n) => [n.id, n])), synapses: new Map(g.synapses.map((s) => [s.id, s])) }),
    total: g.total, rappel: g.rappel, dernier: g.dernier, alerte: g.alerte, version: etat.version + 1,
  });
  // À l'ouverture, on rejoue le dernier rappel : l'interface le présente comme passé, avec sa date.
  if (!present.onde && g.rappel?.neurones.length) changer(montrer({ onde: propager(g.rappel, present.synapses, performance.now() / 1000 + 1.6) }));
}

function recevoir(m: Message): void {
  if (m.type === 'jarvis') { changer({ jarvis: m.etat }); return suivreJarvis(); }
  if (m.type !== 'evenement') return;
  const neurones = new Map(present.neurones), synapses = new Map(present.synapses);
  for (const n of m.neurones) if (n.supprime) neurones.delete(n.id); else neurones.set(n.id, n);
  for (const s of m.synapses) if (s.supprime) synapses.delete(s.id); else synapses.set(s.id, s);
  const e = m.evenement;
  const restaure = e.action === 'restore' || e.action === 'annulation' || e.action === 'forget';
  changer({
    ...montrer({ neurones, synapses, ...(e.neurones.length ? { onde: propager(e, synapses, performance.now() / 1000) } : {}) }), total: m.total, dernier: e, version: LECTURES.has(e.action) ? etat.version : etat.version + 1,
    ...(e.action === 'recall' ? { rappel: e } : {}),
  });
  // Les liens d'un souvenir retiré ou restauré changent avec lui : on relit tout.
  if (restaure) void charger().catch(() => undefined);
}

export async function ecrire(outil: 'revise' | 'forget' | 'connect', parametres: Record<string, unknown>, texte: string): Promise<number[]> {
  const r = await poster<{ neurones: number[]; evenement: number }>('ecrire', { outil, parametres });
  aviser({ texte, annuler: r.evenement });
  return r.neurones;
}
export async function annuler(id: number): Promise<void> {
  try { await poster('annuler', { id }); aviser({ texte: 'C’est annulé.' }); }
  catch (e) { aviser({ texte: (e as Error).message, erreur: true }); }
}

export async function demarrer(): Promise<void> {
  addEventListener('popstate', () => changer({ vue: lireAdresse(), palette: false, liste: false, journal: false }));
  const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  try { await entrer(); } catch (e) { if ((e as ErreurApi).code === 401) return changer({ phase: 'refuse' }); }
  changer({ vue: lireAdresse() });
  for (let essai = 0; ; essai++) {
    try {
      await suivre((m) => {
        // On lit la mémoire une fois l'écoute ouverte : rien ne peut tomber entre les deux.
        if (m.type === 'pret') { essai = 0; void charger().catch((e: Error) => changer({ phase: 'erreur', erreur: e.message })); }
        else recevoir(m);
      }, new AbortController().signal);
    } catch (e) {
      if (e instanceof ErreurApi && e.code === 401) return changer({ phase: 'refuse' });
      if (etat.phase === 'charge') changer({ phase: 'erreur', erreur: 'Oblivion ne répond pas.' });
    }
    changer({ enLigne: false });
    await pause(Math.min(1000 * 1.6 ** essai, 10_000));
  }
}

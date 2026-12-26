import { poster } from './api';
import { aviser, changer, lire, montrerPasse, revenirAuPresent } from './etat';
import type { Evenement, Graphe, Jour } from './types';

const deux = (n: number) => String(n).padStart(2, '0');
export const cleJour = (d: Date) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
/** Midi, pour qu'un changement d'heure ne fasse jamais sauter un jour. */
export const midi = (jour: string) => new Date(`${jour}T12:00:00`);
export const decaler = (jour: string, n: number) => { const d = midi(jour); d.setDate(d.getDate() + n); return cleJour(d); };
export const ecart = (de: string, a: string) => Math.round((midi(a).getTime() - midi(de).getTime()) / 86_400_000);
export const aujourdhui = () => cleJour(new Date());
export const premierJour = (jours: Jour[]) => jours[0]?.jour ?? aujourdhui();

const DUREE_FILM = 14_000;
let demande = '', enCours = false, film = 0;

export async function ouvrirTemps(jour = aujourdhui()): Promise<void> {
  try {
    const { jours } = await poster<{ jours: Jour[] }>('temps');
    changer({ temps: { jours, jour: aujourdhui(), rejoue: false }, palette: false, liste: false, journal: false });
    allerAuJour(jour);
  } catch (e) { aviser({ texte: (e as Error).message, erreur: true }); }
}
export function fermerTemps(): void {
  if (!lire().temps) return;
  clearTimeout(film); demande = '';
  changer({ temps: null });
  revenirAuPresent();
}

/** La règle suit la main tout de suite ; le cerveau rattrape le dernier jour demandé, sans passer par les autres. */
export function allerAuJour(voulu: string): void {
  const t = lire().temps;
  if (!t) return;
  const debut = premierJour(t.jours), fin = aujourdhui(), jour = voulu < debut ? debut : voulu > fin ? fin : voulu;
  if (jour === t.jour) return;
  changer({ temps: { ...t, jour } });
  demande = jour === fin ? '' : jour;
  if (demande) void suivre(); else revenirAuPresent();
}
async function suivre(): Promise<void> {
  if (enCours) return;
  enCours = true;
  try {
    for (let fait = ''; demande && demande !== fait;) {
      const jour = fait = demande, fin = midi(jour);
      fin.setHours(23, 59, 59, 999);
      const g = await poster<Pick<Graphe, 'neurones' | 'synapses'>>('passe', { a: fin.toISOString() });
      if (!demande) return;
      // Ce qui a été appris ce jour-là porte la lumière.
      const neufs = g.neurones.filter((n) => cleJour(new Date(n.cree_le)) === jour).map((n) => n.id), dans = new Set(neufs);
      montrerPasse(fin.getTime(), g, {
        id: 0, le: fin.toISOString(), auteur: '', action: 'jour', resume: '', tokens: 0, annulable: false, annule: false,
        neurones: neufs, synapses: g.synapses.filter((s) => dans.has(s.de) || dans.has(s.vers)).map((s) => s.id),
      } satisfies Evenement);
    }
  } catch (e) {
    aviser({ texte: (e as Error).message, erreur: true });
    fermerTemps();
  } finally { enCours = false; }
}

/** Rejoue la mémoire depuis le jour affiché, ou depuis le début si on est au présent. */
export function rejouer(): void {
  const t = lire().temps;
  if (!t) return;
  clearTimeout(film);
  if (t.rejoue) return changer({ temps: { ...t, rejoue: false } });
  const debut = premierJour(t.jours), total = Math.max(1, ecart(debut, aujourdhui())), pas = Math.max(90, Math.min(600, DUREE_FILM / total)), saut = Math.max(1, Math.round(total * 90 / DUREE_FILM));
  if (t.jour === aujourdhui()) allerAuJour(debut);
  changer({ temps: { ...lire().temps!, rejoue: true } });
  const avancer = () => {
    const x = lire().temps;
    if (!x?.rejoue) return;
    if (x.jour >= aujourdhui()) return changer({ temps: { ...x, rejoue: false } });
    // Tant que le cerveau n'a pas rattrapé la règle, on l'attend.
    if (!enCours) allerAuJour(decaler(x.jour, saut));
    film = window.setTimeout(avancer, pas);
  };
  film = window.setTimeout(avancer, pas);
}
/** Une main sur la règle arrête le film. */
export function arreterFilm(): void {
  const t = lire().temps;
  clearTimeout(film);
  if (t?.rejoue) changer({ temps: { ...t, rejoue: false } });
}

import { useEffect } from 'react';
import type { Vector3 } from 'three';

/** Pose un élément de l'interface sur un point de la scène, à chaque image, sans repasser par React. */
export interface Suivi { lieu: () => Vector3 | null; maj: (x: number, y: number, devant: boolean) => void }
export const suivis = new Set<Suivi>();
/** Appelé une fois tous les éléments posés. */
export const apres = new Set<() => void>();
export function useSuivi(lieu: Suivi['lieu'], maj: Suivi['maj'], cles: unknown[]): void {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const s = { lieu, maj }; suivis.add(s); return () => { suivis.delete(s); }; }, cles);
}
/** Mouvement réduit : suit le réglage du système, même s'il change en cours de route. */
const requete = matchMedia('(prefers-reduced-motion: reduce)');
export const immobile = () => requete.matches;

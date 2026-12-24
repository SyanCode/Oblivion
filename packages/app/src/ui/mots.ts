import type { Evenement } from '../types';

export const nombre = (n: number) => n.toLocaleString('fr-FR');
export const pluriel = (n: number, un: string, des = `${un}s`) => `${nombre(n)} ${n > 1 ? des : un}`;
export const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ');
const relatif = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
export function ilYA(iso: string): string {
  const s = (Date.parse(iso) - Date.now()) / 1000;
  if (s > -60) return 'à l’instant';
  if (s > -3600) return relatif.format(Math.round(s / 60), 'minute');
  if (s > -86400) return relatif.format(Math.round(s / 3600), 'hour');
  return s > -30 * 86400 ? relatif.format(Math.round(s / 86400), 'day') : `le ${jour(iso)}`;
}
export const auteur = (a: string) => (a === 'moi' ? 'toi' : a);
const qui = (e: Evenement, claude: string, moi: string) => (e.auteur === 'moi' ? moi : claude);
export function verbe(e: Evenement): string {
  switch (e.action) {
    case 'wake': return 'Claude se réveille';
    case 'recall': return 'Claude se souvient';
    case 'open': return 'Claude relit';
    case 'remember': return 'Claude retient';
    case 'doublon': return 'Claude le savait déjà';
    case 'connect': return qui(e, 'Claude relie', 'Tu as relié');
    case 'revise': return qui(e, 'Claude met à jour', 'Tu as modifié');
    case 'forget': return qui(e, 'Claude oublie', 'Tu as oublié');
    case 'restore': return qui(e, 'Claude restaure', 'Tu as restauré');
    default: return qui(e, 'Claude revient en arrière', 'Tu es revenu en arrière');
  }
}
/** Majuscule de tête, sans toucher au reste. */
export const phrase = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

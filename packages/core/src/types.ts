export const ZONES = {
  tronc: 'Tronc cérébral',
  prefrontal: 'Cortex préfrontal',
  hippocampe: 'Hippocampe',
  temporal: 'Lobe temporal',
  parietal: 'Lobe pariétal',
  occipital: 'Lobe occipital',
  moteur: 'Cortex moteur',
  cervelet: 'Cervelet',
  amygdale: 'Amygdale',
} as const;
export type Zone = keyof typeof ZONES;
export const ZONE_IDS = Object.keys(ZONES) as [Zone, ...Zone[]];

export const TYPES_LIEN = [
  'dépend_de', 'cause', 'contredit', 'remplace', 'fait_partie_de', 'concerne', 'ressemble_à',
] as const;
export type TypeLien = (typeof TYPES_LIEN)[number];

export const STATUTS = ['actif', 'en_pause', 'termine'] as const;
export type Statut = (typeof STATUTS)[number];

/** Ligne de la table neurons. Les dates sont en ISO 8601 UTC. */
export interface Neurone {
  id: number;
  titre: string;
  contenu: string;
  zone: Zone;
  source: string;
  auteur: string;
  session_id: string | null;
  statut: Statut | null;
  importance: number;
  confiance: number;
  valide_du: string;
  valide_au: string | null;
  remplace_par: number | null;
  cree_le: string;
  modifie_le: string;
  supprime_le: string | null;
  rappele_le: string | null;
  rappels: number;
}

export interface Synapse {
  id: number;
  de: number;
  vers: number;
  type: TypeLien;
  poids: number;
  raison: string;
  auteur: string;
  cree_le: string;
  modifie_le: string;
  supprime_le: string | null;
  utilise_le: string | null;
  usages: number;
}

/** Modification d'une ligne, telle que gardée au journal. */
export interface Changement {
  table: 'neurons' | 'synapses';
  id: number;
  avant: Record<string, unknown> | null;
  apres: Record<string, unknown> | null;
}

export interface Evenement {
  id: number;
  le: string;
  session_id: string | null;
  auteur: string;
  action: string;
  resume: string;
  neurones: number[];
  synapses: number[];
  changements: Changement[];
  tokens: number;
  annule_par: number | null;
}

/** Qui agit : une session de Claude, ou l'utilisateur. */
export interface Contexte {
  session?: string;
  auteur?: string;
  client?: string;
}

/** Erreur à montrer telle quelle : le message dit quoi faire. */
export class ErreurOblivion extends Error {
  override name = 'ErreurOblivion';
}

export const refN = (id: number) => `n${id}`;
export function lireRef(ref: string): number {
  const m = /^n?(\d+)$/i.exec(ref.trim());
  if (!m) throw new ErreurOblivion(`Identifiant invalide : « ${ref} ». Attendu : n12.`);
  return Number(m[1]);
}

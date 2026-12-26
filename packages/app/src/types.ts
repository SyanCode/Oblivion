export const ZONES = ['tronc', 'prefrontal', 'hippocampe', 'temporal', 'parietal', 'occipital', 'moteur', 'cervelet', 'amygdale'] as const;
export type Zone = (typeof ZONES)[number];
export const NOMS: Record<Zone, { role: string; lieu: string; vide: string }> = {
  prefrontal: { role: 'Projets et décisions', lieu: 'Cortex préfrontal', vide: 'Les projets, les objectifs et les décisions arriveront ici.' },
  temporal: { role: 'Connaissances', lieu: 'Lobe temporal', vide: 'Les faits et les notions utiles arriveront ici.' },
  hippocampe: { role: 'Épisodes', lieu: 'Hippocampe', vide: 'Ce qui s’est passé, daté, arrivera ici.' },
  parietal: { role: 'Personnes', lieu: 'Lobe pariétal', vide: 'Les personnes dont tu parles arriveront ici.' },
  occipital: { role: 'Visuel', lieu: 'Lobe occipital', vide: 'Les styles et les chartes arriveront ici.' },
  moteur: { role: 'Tâches', lieu: 'Cortex moteur', vide: 'Les prochaines étapes arriveront ici.' },
  cervelet: { role: 'Savoir-faire', lieu: 'Cervelet', vide: 'Les méthodes qui marchent arriveront ici.' },
  amygdale: { role: 'Préférences fortes', lieu: 'Amygdale', vide: 'Ce que tu veux toujours, ou jamais, arrivera ici.' },
  tronc: { role: 'Identité', lieu: 'Tronc cérébral', vide: 'L’essentiel sur toi arrivera ici.' },
};
export const ORDRE = Object.keys(NOMS) as Zone[];
export type Statut = 'actif' | 'en_pause' | 'termine';
export const STATUTS: Record<Statut, string> = { actif: 'Actif', en_pause: 'En pause', termine: 'Terminé' };

export interface Neurone {
  id: number; titre: string; zone: Zone; statut: Statut | null; importance: number; remplace_par: number | null;
  valide_au: string | null; cree_le: string; rappele_le: string | null; rappels: number; supprime: boolean;
}
export const TYPES_LIEN = ['fait_partie_de', 'dépend_de', 'concerne', 'cause', 'contredit', 'ressemble_à'] as const;
export type TypeLien = (typeof TYPES_LIEN)[number] | 'remplace';
/** Lecture d'un lien dans son sens, puis vu depuis l'autre bout. */
export const LIENS: Record<TypeLien, [string, string]> = {
  fait_partie_de: ['Fait partie de', 'Contient'], 'dépend_de': ['Dépend de', 'Nécessaire à'], concerne: ['Concerne', 'Évoqué par'],
  cause: ['Cause', 'Causé par'], contredit: ['Contredit', 'Contredit par'], 'ressemble_à': ['Ressemble à', 'Ressemble à'], remplace: ['Remplace', 'Remplacé par'],
};
export interface Synapse { id: number; de: number; vers: number; type: TypeLien; poids: number; supprime: boolean }
export interface Evenement {
  id: number; le: string; auteur: string; action: string; resume: string; neurones: number[]; synapses: number[];
  tokens: number; annulable: boolean; annule: boolean;
}
export interface Ligne extends Evenement {
  session: string | null; detail: string; change: Change[]; souvenirs: { id: number; titre: string; supprime: boolean }[];
}
export interface Change { champ: string; avant: string; apres: string }
export interface Session { id: string; client: string | null; debut: string; appels: number; tokens: number }
export interface Journal { evenements: Ligne[]; suite: boolean; sessions: Session[] }
/** Un jour où il s'est passé quelque chose, au format 2026-12-26. */
export interface Jour { jour: string; crees: number; ecrits: number; lus: number }
export interface Total { neurones: number; synapses: number; tokens: number }
export interface Graphe { neurones: Neurone[]; synapses: Synapse[]; total: Total; rappel: Evenement | null; dernier: Evenement | null; alerte: Alerte | null }
export type Alerte = { type: 'echec'; raison: string } | { type: 'vide'; jour: string };
export interface Fiche {
  neurone: Neurone & { contenu: string; source: string; auteur: string; confiance: number; valide_du: string; supprime_le: string | null };
  liens: (Synapse & { raison: string; auteur: string; autre: Neurone })[];
  anciennes: (Neurone & { contenu: string; valide_du: string })[];
  evenements: (Evenement & { change: Change[] })[];
}
export interface Etape { id: string; texte: string; etat: 'cours' | 'fait' | 'refus' | 'erreur' }
export interface Tour { id: string; demande: string; texte: string; etapes: Etape[]; fini: boolean; erreur?: string; compte?: boolean }
export interface Accord { id: string; texte: string; detail: string; delicate: boolean; fichier: boolean }
export interface EtatJarvis { tours: Tour[]; accords: Accord[]; travaille: boolean; dossier: string }
export type Message =
  | { type: 'jarvis'; etat: EtatJarvis }
  | { type: 'pret' } | { type: 'battement' }
  | { type: 'evenement'; evenement: Evenement; neurones: Neurone[]; synapses: Synapse[]; total: Total };

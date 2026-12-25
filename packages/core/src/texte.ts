/** Préparation du texte français pour FTS5, qui n'a pas de racinisation française. */
const VIDES = new Set((
  'a ai aie as au aux avec avez avons c ca ce cela ces cet cette ci comme comment d dans de des donc du elle elles en ' +
  'est et etait ete etre eu eux fait faut ici il ils j je l la le les leur leurs lui m ma mais me mes moi mon n ne nos ' +
  'notre nous on ont ou par pas peu pour pourquoi qu quand que quel quelle quelles quels qui quoi s sa sans se ses si ' +
  'son sont sur t ta te tes toi ton tu un une va vers vos votre vous y deja encore etait faire avoir doit dois'
).split(' '));

export const sansAccents = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').toLowerCase();

/** Racinisation légère : pluriels, féminins et terminaisons verbales courantes. */
export function racine(mot: string): string {
  if (mot.length < 4 || /\d/.test(mot)) return mot;
  let m = mot;
  if (m.endsWith('eaux')) m = m.slice(0, -1);
  else if (m.endsWith('aux') && m.length > 5) m = m.slice(0, -2) + 'l';
  else if (/[^s][sx]$/.test(m)) m = m.slice(0, -1);
  for (const [fin, par] of [
    ['issement', ''], ['ements', ''], ['ement', ''], ['ations', ''], ['ation', ''], ['ateur', ''], ['atrice', ''],
    ['euse', 'eu'], ['eur', 'eu'], ['ives', 'if'], ['ive', 'if'], ['aient', ''], ['erait', ''], ['erai', ''],
    ['era', ''], ['ees', ''], ['ee', ''], ['ant', ''], ['ait', ''], ['ent', ''], ['er', ''], ['ez', ''], ['ir', ''], ['e', ''],
  ] as const) {
    if (m.endsWith(fin) && m.length - fin.length >= (par ? 3 : 4)) { m = m.slice(0, -fin.length) + par; break; }
  }
  return m.replace(/([^aeiou])\1$/, '$1');
}

export function mots(texte: string): string[] {
  return (sansAccents(texte).match(/[a-z0-9]+/g) ?? []).filter((m) => !VIDES.has(m)).map(racine);
}

/**
 * Taille estimée en tokens. Il n'existe pas de compteur local officiel pour Claude :
 * 3 caractères par token est volontairement pessimiste pour du français.
 */
export const estimerTokens = (texte: string) => Math.ceil(texte.length / 3);

/** Les dates sont stockées en UTC et montrées à l'heure de l'ordinateur : « 2026-12-26 00:10 ». */
export function heureLocale(iso: string): string {
  const d = new Date(iso), p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
export const jourLocal = (iso: string) => heureLocale(iso).slice(0, 10);

export function couper(texte: string, max: number): string {
  const t = texte.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const debut = t.slice(0, Math.max(1, max - 1));
  const espace = debut.lastIndexOf(' ');
  return (espace > max * 0.6 ? debut.slice(0, espace) : debut).trimEnd() + '…';
}

import { ErreurOblivion } from './types.js';

const MOTIFS: [string, RegExp][] = [
  ['une clé privée', /-----BEGIN [A-Z ]*PRIVATE KEY/],
  ['une clé AWS', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['une clé API', /\b(?:sk|pk|rk)[-_](?:[a-z]+[-_])*[A-Za-z0-9_-]{16,}/],
  ['un token GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/],
  ['un token GitLab', /\bglpat-[A-Za-z0-9_-]{16,}/],
  ['un token npm', /\bnpm_[A-Za-z0-9]{30,}/],
  ['un token Hugging Face', /\bhf_[A-Za-z0-9]{20,}/],
  ['un token Slack', /\bxox[a-z]-[A-Za-z0-9-]{10,}/],
  ['une clé Google', /\bAIza[A-Za-z0-9_-]{30,}/],
  ['un token JWT', /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/],
  ['un token de bot', /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/],
  ['un en-tête d’authentification', /\b(?:Bearer|Basic)\s+[A-Za-z0-9+/_.=-]{16,}/],
  ['un mot de passe dans une URL', /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:(?![<${*])[^\s/@]+@/i],
];

const NOM = '(?:mots? de passe|mdp|password|passwd|pwd|passphrase|code pin|api[ _-]?key|cl[ée] (?:api|secr[èe]te)|secret|(?:access[ _-]?|auth[ _-]?)?token|jeton)';
// « mdp : valeur » ou « PASSWORD=valeur » : toute valeur d'un seul tenant est suspecte.
const AFFECTATION = new RegExp(`${NOM}[^\\s:=]{0,20}(?: [^:=\\n]{1,30})?\\s*[:=]\\s*["'«\`]?\\s*([^\\s"'»\`,;]{4,})`, 'giu');
// « le mot de passe est valeur » : seulement si la valeur contient un chiffre.
const PHRASE = new RegExp(`${NOM}(?: [^.:=\\n]{1,30})? (?:est|is) ["'«\`]?\\s*([^\\s"'»\`,;]{6,})`, 'giu');
const FACTICE = /^(?:[<${[]|\*{3}|x{3,}|\.{3}|…|process\.env|env\.)/i;

function luhn(chiffres: string): boolean {
  let somme = 0;
  for (let i = 0; i < chiffres.length; i++) {
    let c = Number(chiffres[chiffres.length - 1 - i]);
    if (i % 2 === 1 && (c *= 2) > 9) c -= 9;
    somme += c;
  }
  return somme % 10 === 0;
}

/** Nature du secret trouvé, ou null. Détection par motifs : elle ne peut pas tout voir. */
export function detecterSecret(texte: string): string | null {
  for (const [nom, motif] of MOTIFS) if (motif.test(texte)) return nom;
  for (const m of texte.matchAll(/(?<![\d.])[2-6]\d(?:[ -]?\d){11,17}(?![\d.])/g)) {
    const c = m[0].replace(/\D/g, '');
    if (c.length >= 13 && c.length <= 19 && !/^(\d)\1+$/.test(c) && luhn(c)) return 'un numéro de carte bancaire';
  }
  for (const m of texte.matchAll(AFFECTATION)) {
    const v = m[1]!;
    if (FACTICE.test(v)) continue;
    const reste = texte.slice(m.index + m[0].length).split('\n')[0]!.replace(/^["'»`]/, '').trim();
    const seul = reste === '' || /^[.,;)]/.test(reste);
    if (seul || /\d|[!@#$%^&*_+]/.test(v)) return 'un mot de passe ou un token';
  }
  for (const m of texte.matchAll(PHRASE)) if (/\d/.test(m[1]!) && !FACTICE.test(m[1]!)) return 'un mot de passe ou un token';
  return null;
}

export function refuserSecrets(...textes: (string | null | undefined)[]): void {
  for (const t of textes) {
    const trouve = t && detecterSecret(t);
    if (trouve) {
      throw new ErreurOblivion(
        `Refusé : ce texte semble contenir ${trouve}. Oblivion n'enregistre aucun secret. ` +
        `Note plutôt où il est rangé (par exemple « dans le gestionnaire de mots de passe »), sans la valeur.`,
      );
    }
  }
}

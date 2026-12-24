/** Ce qu'une phrase entendue veut dire, selon le moment. Aucune dépendance : testé à part. */
export type Sens = { type: 'dire'; texte: string } | { type: 'oui' } | { type: 'non' } | { type: 'arreter' } | { type: 'appel' } | { type: 'rien' } | { type: 'quoi' };

// Whisper écrit souvent « Jarvie » ou « J'arvie ».
const NOM = /^\W*(?:(?:hey|hé|eh|ok|okay|dis|salut|bonjour)\W+)?j\W?\s?arv(?:is|ies?|i|it|y|ice|isse?)(?!\p{L})[\s,.:;!?]*/iu;
const NEGATION = /(?<!\p{L})(non|pas|jamais|attends?|arr[êe]te|stop|annule|refuse|surtout)(?!\p{L})/iu;
const OUI = /^\W*(oui|ouais|vas[- ]?y|d['’]accord|ok|okay|je confirme|confirme|accepte|j['’]accepte|c['’]est bon|autorise)(?!\p{L})/iu;
const STOP = /^\W*(stop|arr[êe]te|annule|tais-toi|silence)(?!\p{L})/iu;
const nbMots = (t: string) => t.split(/\s+/).filter(Boolean).length;

/** Coupe le nom en tête ; null si la phrase ne s'adresse pas à Jarvis. */
export function appele(texte: string): string | null {
  const m = NOM.exec(texte);
  return m ? texte.slice(m[0].length).trim() : null;
}

export function comprendre(texte: string, m: { nomRequis: boolean; accord: boolean; travaille: boolean }): Sens {
  const suite = appele(texte), t = suite ?? texte.trim();
  if (m.nomRequis && suite === null) return { type: 'rien' };
  if (!t) return suite === null ? { type: 'rien' } : { type: 'appel' };
  const mots = nbMots(t);
  if (m.accord) {
    // Au moindre doute, ce n'est pas un oui.
    if (NEGATION.test(t) && mots <= 8) return { type: 'non' };
    return OUI.test(t) && !NEGATION.test(t) && mots <= 5 ? { type: 'oui' } : { type: 'quoi' };
  }
  if (m.travaille) return STOP.test(t) && mots <= 5 ? { type: 'arreter' } : { type: 'quoi' };
  return STOP.test(t) && mots <= 2 ? { type: 'arreter' } : { type: 'dire', texte: t.charAt(0).toUpperCase() + t.slice(1) };
}

/** Découpe le texte qui arrive mot à mot en phrases finies, à lire sans attendre la fin. */
export function phrases(texte: string, depuis: number, fini: boolean): { lire: string[]; jusque: number } {
  const lire: string[] = [];
  let jusque = depuis;
  const r = /[.!?…]+["»)]*(?=\s)|\n+/g;
  r.lastIndex = depuis;
  while (r.exec(texte)) { lire.push(texte.slice(jusque, r.lastIndex)); jusque = r.lastIndex; }
  if (fini && jusque < texte.length) { lire.push(texte.slice(jusque)); jusque = texte.length; }
  return { lire: lire.map((x) => x.replace(/[*_`#]+/g, '').trim()).filter(Boolean), jusque };
}

/** Repère le début et la fin d'une phrase dans le son, en s'adaptant au bruit de la pièce. */
export class Decoupeur {
  private avant: Float32Array[] = [];
  private garde: Float32Array[] = [];
  private fond = 0.004;
  private fort = 0;
  private calme = 0;
  parle = false;
  /** Rend la phrase entière quand elle se termine. */
  pousser(b: Float32Array): Float32Array | null {
    let e = 0;
    for (const x of b) e += x * x;
    e = Math.sqrt(e / b.length);
    const voix = e > Math.max(0.01, this.fond * 3);
    if (!this.parle) {
      if (!voix) this.fond = Math.min(0.05, this.fond * 0.97 + e * 0.03);
      this.fort = voix ? this.fort + 1 : 0;
      this.avant.push(b); if (this.avant.length > 14) this.avant.shift();
      if (this.fort >= 4) { this.parle = true; this.garde = this.avant; this.avant = []; this.calme = 0; }
      return null;
    }
    this.garde.push(b);
    this.calme = voix ? 0 : this.calme + 1;
    // 0,8 s de calme finit la phrase ; 28 s la coupe d'office.
    return this.calme >= 25 || this.garde.length >= 875 ? this.finir() : null;
  }
  finir(): Float32Array | null {
    const g = this.garde, utile = g.length - this.calme;
    this.vider();
    if (utile < 8) return null;
    const s = new Float32Array(g.length * 512);
    g.forEach((b, i) => s.set(b, i * 512));
    return s;
  }
  vider(): void { this.garde = []; this.avant = []; this.parle = false; this.fort = this.calme = 0; }
}

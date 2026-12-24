import { poster } from '../api';
import { aller, aviser, changer, lire } from '../etat';
import { comprendre, Decoupeur, phrases } from './comprendre';
import { bureau } from './bureau';

/** Niveau sonore du moment, de 0 à 1 : le micro quand tu parles, la voix quand Jarvis répond. Lu par la scène à chaque image. */
export const niveau = { v: 0 };
export interface Micro { mode: 'coupe' | 'phrase' | 'veille'; etat: 'attente' | 'parole' | 'transcrit' | 'prepare'; muet: boolean; parle: boolean }

const reglage = (k: string) => { try { return localStorage.getItem(`oblivion.${k}`) === '1'; } catch { return false; } };
const retenir = (k: string, v: boolean) => { try { localStorage.setItem(`oblivion.${k}`, v ? '1' : '0'); } catch { /* préférence perdue à la fermeture */ } };
export const microInitial: Micro = { mode: 'coupe', etat: 'attente', muet: reglage('muet'), parle: false };
const maj = (p: Partial<Micro>) => changer({ micro: { ...lire().micro, ...p } });
const agir = (nom: string, p: object = {}) => poster(nom, p).catch((e: Error) => aviser({ texte: e.message, erreur: true }));

// ───────── Parler ─────────

const synthese = window.speechSynthesis as SpeechSynthesis | undefined;
let enFile = 0, silenceJusqua = 0, suiteJusqua = 0;
/** Seules les voix installées sur l'ordinateur servent : les autres enverraient le texte en ligne. */
function voixFr(): SpeechSynthesisVoice | undefined {
  const l = synthese?.getVoices().filter((v) => v.localService && v.lang.toLowerCase().startsWith('fr')) ?? [];
  return l.find((v) => /natural|naturel/i.test(v.name)) ?? l.find((v) => v.lang === 'fr-FR') ?? l[0];
}
export const aUneVoix = () => !!voixFr();
synthese?.getVoices();
function finParole(): void {
  if (--enFile > 0) return;
  enFile = 0; niveau.v = 0;
  silenceJusqua = performance.now() + 350;
  suiteJusqua = performance.now() + 9000;
  maj({ parle: false });
}
function prononcer(texte: string): void {
  const v = voixFr();
  if (lire().micro.muet || !v || !synthese) return;
  const u = new SpeechSynthesisUtterance(texte);
  u.voice = v; u.lang = v.lang; u.rate = 1.08;
  u.onboundary = () => { niveau.v = 0.75; };
  u.onend = u.onerror = finParole;
  if (!enFile++) maj({ parle: true });
  synthese.speak(u);
}
export function taire(): void { if (enFile) { enFile = 1; synthese?.cancel(); finParole(); } }
export function basculerVoix(): void { const muet = !lire().micro.muet; taire(); retenir('muet', muet); maj({ muet }); }

// ───────── Suivre Jarvis : lire ses phrases, annoncer ses demandes ─────────

let tour = '', lu = 0, annonces = new Set<string>(), travaillait = false;
export function suivreJarvis(): void {
  const j = lire().jarvis;
  if (!j) return;
  const t = j.tours.at(-1);
  // Un échange déjà fini à l'ouverture de la page n'est pas relu.
  if (t && t.id !== tour) { tour = t.id; lu = t.fini ? t.texte.length : 0; }
  if (t) {
    const p = phrases(t.texte, lu, t.fini);
    lu = p.jusque;
    for (const x of p.lire) prononcer(x);
    if (t.fini && travaillait) {
      if (t.erreur && t.erreur !== 'Arrêté.') prononcer(t.compte ? 'Claude n’est pas connecté.' : 'La tâche n’a pas abouti.');
      suiteJusqua = Math.max(suiteJusqua, performance.now() + 9000);
    }
  }
  travaillait = j.travaille;
  for (const a of j.accords) if (!annonces.has(a.id)) {
    annonces.add(a.id);
    prononcer(`J’ai besoin de ton accord : ${a.texte}. ${a.delicate ? 'Confirme à l’écran.' : 'Oui ou non ?'}`);
    suiteJusqua = performance.now() + 12_000;
    if (lire().vue.type !== 'jarvis') aller({ type: 'jarvis' });
    bureau?.montrer();
  }
  annonces = new Set(j.accords.map((a) => a.id));
}

// ───────── Écouter ─────────

let attente = 0, enTranscription = 0, accordVu = '';
/** Les phrases sont transcrites dans l'ordre ; on continue d'écouter pendant ce temps. */
let fileVoix: Promise<void> = Promise.resolve();
let ctx: AudioContext | null = null, flux: MediaStream | null = null, ouverture = 0;
const decoupeur = new Decoupeur();

function base64(s: Float32Array): string {
  const o = new Uint8Array(s.length * 2), v = new DataView(o.buffer);
  s.forEach((x, i) => v.setInt16(i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  let t = '';
  for (let i = 0; i < o.length; i += 8192) t += String.fromCharCode(...o.subarray(i, i + 8192));
  return btoa(t);
}

export function couper(): void {
  ouverture++;
  flux?.getTracks().forEach((t) => t.stop()); flux = null;
  void ctx?.close(); ctx = null;
  decoupeur.vider(); niveau.v = 0; attente = 0;
  maj({ mode: 'coupe', etat: 'attente' });
}

export async function ecouter(mode: 'phrase' | 'veille'): Promise<void> {
  taire();
  attente = 0;
  if (flux) { decoupeur.vider(); return maj({ mode, ...(lire().micro.etat === 'prepare' ? {} : { etat: 'attente' }) }); }
  const moi = ++ouverture;
  maj({ mode, etat: 'prepare' });
  try {
    const f = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    if (moi !== ouverture) return f.getTracks().forEach((t) => t.stop());
    flux = f;
    f.getTracks()[0]!.onended = () => { couper(); aviser({ texte: 'Le micro s’est débranché.', erreur: true }); };
    ctx = new AudioContext({ sampleRate: 16_000 });
    await ctx.audioWorklet.addModule('/micro.js');
    if (moi !== ouverture) return;
    const n = new AudioWorkletNode(ctx, 'micro', { numberOfOutputs: 0 });
    ctx.createMediaStreamSource(f).connect(n);
    n.port.onmessage = (e: MessageEvent<Float32Array>) => entendre(e.data);
  } catch (e) {
    if (moi !== ouverture) return;
    couper();
    const nom = (e as Error).name;
    return aviser({ texte: nom === 'NotAllowedError' ? 'Le micro est bloqué. Autorise-le dans les réglages de confidentialité de Windows.' : nom === 'NotFoundError' ? 'Aucun micro trouvé.' : 'Le micro ne démarre pas.', erreur: true });
  }
  // Première fois : le modèle se télécharge pendant que le micro s'ouvre.
  try { await poster('jarvis-oreille'); if (moi === ouverture) maj({ etat: 'attente' }); }
  catch (e) { if (moi === ouverture) { couper(); aviser({ texte: (e as Error).message, erreur: true }); } }
}

function entendre(b: Float32Array): void {
  const { micro } = lire();
  if (micro.etat === 'prepare' || micro.mode === 'coupe' || (micro.mode === 'phrase' && enTranscription)) return;
  // Jarvis ne s'écoute pas parler.
  if (micro.parle || performance.now() < silenceJusqua) return decoupeur.vider();
  let e = 0;
  for (const x of b) e += x * x;
  niveau.v = Math.max(niveau.v * 0.85, Math.min(1, Math.sqrt(e / b.length) * 9));
  const parlait = decoupeur.parle, phrase = decoupeur.pousser(b);
  // Un oui ne vaut que pour la demande déjà affichée quand la phrase a commencé.
  if (!parlait && decoupeur.parle) accordVu = lire().jarvis?.accords[0]?.id ?? '';
  if (phrase) {
    const mode = micro.mode, nomRequis = mode === 'veille' && performance.now() > suiteJusqua, vu = accordVu, moi = ouverture;
    enTranscription++;
    fileVoix = fileVoix.then(() => traiter(phrase, mode, nomRequis, vu, moi));
  }
  const etat = decoupeur.parle ? 'parole' : enTranscription ? 'transcrit' : 'attente';
  if (etat !== micro.etat) maj({ etat });
  if (phrase) return;
  // Dix secondes sans un mot : le micro se referme.
  attente = decoupeur.parle ? 0 : attente + 1;
  if (micro.mode === 'phrase' && attente > 312) { finPhrase(); aviser({ texte: 'Je n’ai rien entendu.' }); }
}
/** Après une phrase demandée au bouton, le micro se coupe, ou reprend la veille si elle est activée. */
function finPhrase(): void {
  attente = 0;
  if (reglage('veille')) { decoupeur.vider(); niveau.v = 0; maj({ mode: 'veille', etat: 'attente' }); } else couper();
}
export function basculerVeille(): void {
  const veille = lire().micro.mode !== 'veille';
  retenir('veille', veille);
  if (veille) void ecouter('veille'); else couper();
}
/** Dans l'application Windows, le raccourci global appelle Jarvis et la veille reprend au démarrage. */
export function ouvrirBureau(): void {
  if (!bureau) return;
  bureau.surAppel(() => { if (lire().phase !== 'pret') return; aller({ type: 'jarvis' }); if (lire().micro.mode !== 'phrase') void ecouter('phrase'); });
  if (reglage('veille')) void ecouter('veille');
}

async function traiter(son: Float32Array, mode: Micro['mode'], nomRequis: boolean, vu: string, moi: number): Promise<void> {
  let texte = '';
  if (moi === ouverture) {
    try { texte = (await poster<{ texte: string }>('jarvis-ecouter', { son: base64(son) })).texte; }
    catch (e) { aviser({ texte: (e as Error).message, erreur: true }); }
  }
  enTranscription--;
  if (moi !== ouverture) return;
  if (lire().micro.etat === 'transcrit' && !enTranscription) maj({ etat: 'attente' });
  if (mode === 'phrase') { finPhrase(); if (!texte) return aviser({ texte: 'Je n’ai rien compris. Réessaie.' }); }
  if (texte) obeir(texte, nomRequis, vu);
}

export function obeir(texte: string, nomRequis: boolean, vu: string): void {
  const j = lire().jarvis, a = j?.accords[0];
  const s = comprendre(texte, { nomRequis, accord: !!a, travaille: !!j?.travaille });
  switch (s.type) {
    case 'dire': aller({ type: 'jarvis' }); void agir('jarvis-dire', { texte: s.texte }); break;
    case 'oui': if (a!.id !== vu) aviser({ texte: 'Je n’avais pas encore posé la question. Oui ou non ?' });
      else if (a!.delicate) prononcer('Celle-ci se confirme à l’écran.'); else repondre(a!.id, true, { voix: true }); break;
    case 'non': repondre(a!.id, false); break;
    case 'arreter': taire(); if (j?.travaille) arreter(); break;
    case 'appel': suiteJusqua = performance.now() + 9000; aller({ type: 'jarvis' }); prononcer('Oui ?'); break;
    case 'quoi': aviser({ texte: a ? 'Réponds par oui ou par non.' : 'Jarvis travaille encore. Dis « stop » pour l’arrêter.' }); break;
    case 'rien':
  }
}
export const demander = (texte: string) => agir('jarvis-dire', { texte });
export const repondre = (id: string, accord: boolean, o: { voix?: boolean; tache?: boolean } = {}) => { taire(); void agir('jarvis-repondre', { id, accord, ...o }); };
export const arreter = () => { taire(); void agir('jarvis-arreter'); };
export const nouveau = () => agir('jarvis-nouveau');
export const changerDossier = (dossier: string) => poster('jarvis-dossier', { dossier });
export const basculerMicro = () => { if (lire().micro.mode === 'phrase') finPhrase(); else { aller({ type: 'jarvis' }); void ecouter('phrase'); } };

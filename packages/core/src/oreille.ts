/** Transcrit la voix dans ce processus : le son ne quitte pas l'ordinateur. */
export interface Oreille { transcrire(son: Float32Array): Promise<string> }

export const ECHANTILLONS = 16_000;
const DEPOTS: Record<string, string> = { small: 'onnx-community/whisper-small', base: 'onnx-community/whisper-base' };
export const VOIX_DEFAUT = 'small';

/** Sur du bruit, Whisper rend des points, ou ces formules de sous-titrage apprises par cœur. */
const FANTOMES = /sous-titr|amara\.org|merci d'avoir regardé|abonnez-vous/i;
export function nettoyer(texte: string): string {
  const t = texte.replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*/g, ' ').replace(/\s+/g, ' ').trim();
  return !/\p{L}{2}/u.test(t) || FANTOMES.test(t) ? '' : t;
}

/** Premier appel : téléchargement dans `cache` (environ 250 Mo pour « small »). */
export async function chargerOreille(nom: string, cache: string): Promise<Oreille> {
  const depot = DEPOTS[nom];
  if (!depot) throw new Error(`Modèle de voix inconnu : ${nom}. Choix : ${Object.keys(DEPOTS).join(', ')}.`);
  const { env, pipeline } = await import('@huggingface/transformers');
  env.cacheDir = cache;
  const p = await pipeline('automatic-speech-recognition', depot, { dtype: 'q8' });
  return {
    async transcrire(son) {
      const r = await p(son, { language: 'french', task: 'transcribe', ...(son.length > 29 * ECHANTILLONS ? { chunk_length_s: 30 } : {}) });
      return nettoyer((Array.isArray(r) ? r : [r]).map((x) => x.text).join(' '));
    },
  };
}

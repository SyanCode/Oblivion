import { mots } from './texte.js';

export interface Encodeur {
  readonly id: string;
  readonly dim: number;
  readonly doublon: number;
  readonly rien: number;
  passages(textes: { titre: string; contenu: string }[]): Promise<Float32Array[]>;
  question(texte: string): Promise<Float32Array>;
}

export interface Modele {
  depot: string; dim: number; dtype: 'q4' | 'q8';
  question: (t: string) => string;
  passage: (titre: string, contenu: string) => string;
  /** Sortie déjà agrégée par le modèle ; sinon, moyenne des tokens. */
  sortie?: string;
  /** Seuils de similarité calibrés sur eval/corpus.mjs. */
  doublon: number; rien: number;
}

const e5 = { dtype: 'q8' as const, question: (t: string) => `query: ${t}`, passage: (ti: string, c: string) => `passage: ${ti}. ${c}`, doublon: 0.957, rien: 0 };
// q4 pour gemma : huit fois plus rapide que q8 sur processeur et trois fois moins de mémoire vive.
export const MODELES: Record<string, Modele> = {
  'gemma': {
    depot: 'onnx-community/embeddinggemma-300m-ONNX', dim: 768, dtype: 'q4', sortie: 'sentence_embedding',
    question: (t) => `task: search result | query: ${t}`, passage: (ti, c) => `title: none | text: ${ti}. ${c}`, doublon: 0.85, rien: 0.3,
  },
  // Plus légers en mémoire, moins bons en français sur le jeu de test.
  'e5-base': { depot: 'Xenova/multilingual-e5-base', dim: 768, ...e5 },
  'e5-small': { depot: 'Xenova/multilingual-e5-small', dim: 384, ...e5 },
};
export const MODELE_DEFAUT = 'gemma';

/** Charge le modèle dans ce processus. Premier appel : téléchargement dans `cache`. */
export async function chargerEncodeur(nom: string, cache: string): Promise<Encodeur> {
  const m = MODELES[nom];
  if (!m) throw new Error(`Modèle inconnu : ${nom}. Choix : ${Object.keys(MODELES).join(', ')}.`);
  const { AutoModel, AutoTokenizer, env, mean_pooling } = await import('@huggingface/transformers');
  env.cacheDir = cache;
  const [tokenizer, modele] = await Promise.all([
    AutoTokenizer.from_pretrained(m.depot),
    AutoModel.from_pretrained(m.depot, { dtype: m.dtype, session_options: { enableCpuMemArena: false } }),
  ]);
  const encoder = async (textes: string[]): Promise<Float32Array[]> => {
    const entrees = tokenizer(textes, { padding: true, truncation: true, max_length: 512 });
    const sorties = await modele(entrees);
    const t = (m.sortie ? sorties[m.sortie] : mean_pooling(sorties.last_hidden_state, entrees.attention_mask)).normalize(2, -1);
    const plat = t.data as Float32Array;
    return textes.map((_, i) => plat.slice(i * m.dim, (i + 1) * m.dim));
  };
  return {
    id: `${m.depot}@${m.dtype}`, dim: m.dim, doublon: m.doublon, rien: m.rien,
    async passages(textes) {
      const r: Float32Array[] = [];
      for (let i = 0; i < textes.length; i += 16) r.push(...(await encoder(textes.slice(i, i + 16).map((t) => m.passage(t.titre, t.contenu)))));
      return r;
    },
    async question(t) { return (await encoder([m.question(t)]))[0]!; },
  };
}

/** Encodeur sans modèle, déterministe, réservé aux tests. */
export function encodeurDeTest(dim = 256): Encodeur {
  const un = (t: string) => {
    const v = new Float32Array(dim);
    for (const mot of mots(t)) {
      let h = 2166136261;
      for (const c of mot) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
      v[(h >>> 0) % dim]! += 1;
    }
    const n = Math.hypot(...v) || 1;
    return v.map((x) => x / n);
  };
  return { id: 'test', dim, doublon: 0.9, rien: 0, passages: async (ts) => ts.map((t) => un(`${t.titre} ${t.contenu}`)), question: async (t) => un(t) };
}

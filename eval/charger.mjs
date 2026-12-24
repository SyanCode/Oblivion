import { Memoire, chargerEncodeur, encodeurDeTest } from '../packages/core/dist/index.js';
import { corpus } from './corpus.mjs';
export const CACHE = new URL('../.modeles', import.meta.url).pathname.replace(/^\/([A-Z]:)/i, '$1');
export async function memoireDeTest(modele, reglages) {
  const m = new Memoire(':memory:', { encodeur: async () => (modele === 'test' ? encodeurDeTest() : chargerEncodeur(modele, CACHE)), reglages, attenteModeleMs: 300_000 });
  const cles = new Map(), liens = corpus.flatMap((n) => n.liens.map((l) => ({ ...l, de: n.cle })));
  const r = await m.remember({}, { neurones: corpus.map(({ cle, liens: _, ...n }) => ({ ...n, source: 'jeu de test', forcer: true })) });
  r.neurones.forEach((id, i) => cles.set(corpus[i].cle, id));
  for (const l of liens) await m.connect({}, { de: `n${cles.get(l.de)}`, vers: `n${cles.get(l.vers)}`, type: l.type, raison: 'lien du jeu de test' });
  return { m, cles };
}
export async function rangs(m, cles, questions) {
  const out = [];
  for (const { question, attendus } of questions) {
    const { resultats } = await m.chercher(question);
    const ids = new Set(attendus.map((c) => cles.get(c)));
    const i = resultats.findIndex((r) => ids.has(r.n.id));
    out.push({ question, attendus, rang: i < 0 ? Infinity : i + 1, premiers: resultats.slice(0, 5).map((r) => [...cles].find(([, v]) => v === r.n.id)[0]) });
  }
  return out;
}

// Compare modèles et poids sur les questions de réglage uniquement.
import { memoireDeTest, rangs } from './charger.mjs';
import { reglage, doublons, sansReponse } from './corpus.mjs';
const modele = process.argv[2];
const { m, cles } = await memoireDeTest(modele, {});
for (const partSens of [0.65, 0.8, 1]) {
  m.reglages.partSens = partSens;
  const r = await rangs(m, cles, reglage);
  const n = (k) => r.filter((x) => x.rang <= k).length;
  console.log(modele, 'sens', partSens, '| top1', n(1), 'top3', n(3), 'top5', n(5), '/', r.length, '| MRR', (r.reduce((s, x) => s + 1 / x.rang, 0) / r.length).toFixed(3), r.filter((x) => x.rang > 5).map((x) => x.attendus[0]).join(','));
}
const sims = async (qs) => (await Promise.all(qs.map((x) => m.chercher(x)))).map((r) => r.meilleurSens.toFixed(3)).sort();
console.log(modele, 'avec réponse', (await sims(reglage.map((x) => x.question))).join(' '));
console.log(modele, 'sans réponse', (await sims(sansReponse)).join(' '));
for (const [cle, titre, contenu, vrai] of doublons) {
  const p = await m.proches(titre, contenu);
  console.log(modele, vrai ? 'DOUBLON ' : 'distinct', p[0].sim.toFixed(3), p[0].n.id === cles.get(cle) ? '' : '(autre)', titre);
}

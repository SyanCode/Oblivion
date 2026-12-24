// Critère : le bon neurone dans les 5 premiers, au moins 45 fois sur 50.
import { memoireDeTest, rangs } from './charger.mjs';
import { mesure, sansReponse } from './corpus.mjs';
const { m, cles } = await memoireDeTest(process.argv[2] ?? 'gemma', {});
const r = await rangs(m, cles, mesure);
const n = (k) => r.filter((x) => x.rang <= k).length;
console.log(`${r.length} questions, ${cles.size} neurones | premier : ${n(1)} | 3 premiers : ${n(3)} | 5 premiers : ${n(5)}`);
for (const x of r.filter((x) => x.rang > 5)) console.log(`RATÉ (rang ${x.rang}) ${x.question} | attendu ${x.attendus} | obtenu ${x.premiers}`);
let vides = 0, tokens = 0;
for (const q of sansReponse) if (!(await m.chercher(q)).resultats.length) vides++;
for (const x of mesure) tokens += (await m.recall({}, { question: x.question })).tokens;
console.log(`Questions sans réponse correctement laissées vides : ${vides}/${sansReponse.length}`);
console.log(`Taille moyenne d'un recall : ${Math.round(tokens / mesure.length)} tokens (mémoire entière : ${m.mesures().tokens_memoire})`);
process.exitCode = n(5) >= 45 ? 0 : 1;

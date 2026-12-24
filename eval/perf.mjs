// Critère : recall sous 300 ms avec 5 000 neurones, modèle chargé. Vecteurs de remplissage aléatoires, question encodée pour de vrai.
import { Memoire, chargerEncodeur } from '../packages/core/dist/index.js';
import { CACHE } from './charger.mjs';
import { corpus, mesure } from './corpus.mjs';
let t = performance.now();
const vrai = await chargerEncodeur(process.argv[2] ?? 'gemma', CACHE);
console.log(`Chargement du modèle : ${Math.round(performance.now() - t)} ms`);
const hasard = () => { const v = Float32Array.from({ length: vrai.dim }, () => Math.random() - 0.5); const n = Math.hypot(...v); return v.map((x) => x / n); };
const m = new Memoire(':memory:', { encodeur: async () => ({ ...vrai, passages: async (x) => x.map(hasard) }) });
const mots = corpus.flatMap((c) => c.contenu.split(' ')), pioche = () => mots[Math.floor(Math.random() * mots.length)];
for (let i = 0; i < 5000; i += 500) await m.remember({}, { neurones: Array.from({ length: 500 }, (_, j) => ({ titre: `Note ${i + j} ${pioche()} ${pioche()}`, contenu: Array.from({ length: 25 }, pioche).join(' '), zone: 'temporal', source: 'perf', forcer: true })) });
const ins = m.db.prepare(`INSERT OR IGNORE INTO synapses (de, vers, type, poids, raison, auteur, cree_le, modifie_le) VALUES (?, ?, 'concerne', 0.6, 'perf', 'perf', ?, ?)`);
const le = new Date().toISOString(), alea = () => 1 + Math.floor(Math.random() * 5000);
m.db.transaction(() => { let n = 0; while (n < 20000) { const a = alea(), b = alea(); if (a !== b) n += ins.run(a, b, le, le).changes; } })();
await m.recall({}, { question: 'mise en route' });
const d = [];
for (const { question } of mesure) { t = performance.now(); await m.recall({ session: 's' }, { question }); d.push(performance.now() - t); }
d.sort((a, b) => a - b);
console.log(`recall, 5 000 neurones et 20 000 synapses : médiane ${d[25].toFixed(0)} ms, p95 ${d[47].toFixed(0)} ms, max ${d[49].toFixed(0)} ms`);
console.log(`Mémoire vive du processus : ${Math.round(process.memoryUsage().rss / 1e6)} Mo`);
process.exitCode = d[47] < 300 ? 0 : 1;

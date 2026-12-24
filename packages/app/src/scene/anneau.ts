import { AdditiveBlending, BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, Vector3 } from 'three';
import type { Neurone } from '../types';

const R = 122, Y = -14, TOUR = Math.PI * 1.9, FIN = Math.PI * 0.8;
const jourDe = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
const lieu = (angle: number, r = R, y = Y) => new Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
export interface Repere { texte: string; p: Vector3; fort?: boolean }

/** L'anneau du temps : un trait par jour, haut comme le nombre de souvenirs créés ce jour-là. */
export function dessinerAnneau(liste: Neurone[]): { trait: LineSegments; reperes: Repere[] } {
  const jours = new Map<number, number>();
  for (const n of liste) { const j = jourDe(new Date(n.cree_le)); jours.set(j, (jours.get(j) ?? 0) + 1); }
  const maintenant = new Date(), auj = jourDe(maintenant);
  const debut = Math.max(auj - 364, Math.min(auj - 119, ...jours.keys())), n = auj - debut + 1;
  const angle = (j: number) => FIN - ((auj - j) / n) * TOUR;
  const p: number[] = [], c: number[] = [], reperes: Repere[] = [];
  const teinte = (v: number) => c.push(v * 0.75, v * 0.87, v * 0.93, v * 0.75, v * 0.87, v * 0.93);
  for (let j = debut; j <= auj; j++) {
    const nb = jours.get(j) ?? 0, d = new Date(j * 86_400_000), mois = d.getUTCDate() === 1, h = Math.min(30, Math.sqrt(nb) * 2.6), a = angle(j);
    p.push(...lieu(a), ...lieu(a, R, Y + 1.4 + h + (mois ? 3 : 0)));
    if (j === auj) c.push(1.6, 1, 0.3, 1.6, 1, 0.3); else teinte(mois ? 0.75 : nb ? 0.45 + h * 0.05 : 0.2);
    // Au-delà de six mois, un mois sur deux suffit à se repérer.
    if (mois && auj - j > 12 && (n < 200 || d.getUTCMonth() % 2 === 0)) reperes.push({ texte: d.toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' }), p: lieu(a, R * 1.09, Y - 1) });
  }
  const nbAuj = jours.get(auj) ?? 0;
  if (nbAuj) reperes.push({ texte: `Aujourd’hui, ${nbAuj}`, p: lieu(angle(auj), R, Y + 5 + Math.min(30, Math.sqrt(nbAuj) * 2.6)), fort: true });
  for (let i = 0; i < 360; i++) { p.push(...lieu((i / 180) * Math.PI), ...lieu(((i + 1) / 180) * Math.PI)); teinte(0.23); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
  const trait = new LineSegments(g, new LineBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false }));
  trait.renderOrder = 5; trait.frustumCulled = false;
  return { trait, reperes };
}

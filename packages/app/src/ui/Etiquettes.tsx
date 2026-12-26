import { useEffect, useMemo, useRef, useState } from 'react';
import { Vector3 } from 'three';
import { aller, changer, lire, useEtat } from '../etat';
import { force } from '../scene/reseau';
import { scene } from '../scene/anatomie';
import type { Repere } from '../scene/anneau';
import { monde } from '../scene/monde';
import { apres, useSuivi } from '../scene/suivi';
import { NOMS, ORDRE, ZONES, type Zone } from '../types';
import { nombre } from './mots';

const ANCRES: Record<Zone, [number, number, number]> = {
  tronc: [-8, -10, -50], prefrontal: [-40, 48, 14], hippocampe: [-29, -6, -28], temporal: [-60, 6, -30], parietal: [-50, -34, 42],
  occipital: [-26, -80, -6], moteur: [-46, 14, 42], cervelet: [-40, -52, -46], amygdale: [-23, 14, -31],
};
const lieux = Object.fromEntries(ZONES.map((z) => [z, new Vector3(...scene(...ANCRES[z]))])) as Record<Zone, Vector3>;
/** Emplacements fixes autour du cerveau, en fraction de la hauteur depuis le centre de l'écran. */
const GAUCHE = [[-0.24, -0.375], [-0.49, -0.215], [-0.545, -0.06], [-0.1, 0.4]] as const;
const DROITE = [[0.28, -0.365], [0.47, -0.2], [0.575, 0.12], [0.45, 0.255], [0.27, 0.375]] as const;

/**
 * Répartit les zones entre les emplacements selon leur position à l'écran, pour que les traits ne se croisent pas.
 * Refait quand la personne tourne le cerveau.
 */
function repartir(x: Record<Zone, number>, y: Record<Zone, number>): Record<Zone, readonly [number, number]> {
  const tri = [...ZONES].sort((a, b) => x[a] - x[b]);
  const cote = (z: Zone[], places: readonly (readonly [number, number])[]) => z.sort((a, b) => y[a] - y[b]).map((n, i) => [n, places[i]!] as const);
  return Object.fromEntries([...cote(tri.slice(0, 4), GAUCHE), ...cote(tri.slice(4), DROITE)]) as Record<Zone, readonly [number, number]>;
}

function Zones() {
  const boite = useRef<HTMLDivElement>(null), trait = useRef<SVGSVGElement>(null);
  const neurones = useEtat((e) => e.neurones), onde = useEtat((e) => e.onde), survol = useEtat((e) => e.survol);
  const comptes = useMemo(() => {
    const c = Object.fromEntries(ZONES.map((z) => [z, 0])) as Record<Zone, number>;
    for (const n of neurones.values()) if (!n.remplace_par) c[n.zone]++;
    return c;
  }, [neurones]);
  const vives = useMemo(() => new Set([...(onde?.neurones.keys() ?? [])].flatMap((id) => neurones.get(id)?.zone ?? [])), [onde, neurones]);

  const px = useRef({ x: {} as Record<Zone, number>, y: {} as Record<Zone, number>, devant: {} as Record<Zone, boolean>, places: null as ReturnType<typeof repartir> | null, garde: 0, larg: 0 });
  for (const z of ZONES) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useSuivi(() => lieux[z], (x, y, d) => { px.current.x[z] = x; px.current.y[z] = y; px.current.devant[z] = d; }, []);
  }
  useEffect(() => {
    const f = () => {
      const p = px.current, L = innerWidth, H = innerHeight, b = boite.current;
      if (!b || p.x.tronc === undefined) return;
      // On ne redistribue que si la nouvelle répartition tient depuis un moment : les étiquettes ne sautent pas.
      const neuf = repartir({ ...p.x }, { ...p.y });
      if (!p.places) p.places = neuf;
      else if (ZONES.some((z) => neuf[z] !== p.places![z])) { if (++p.garde > 45) { p.places = neuf; p.garde = 0; } } else p.garde = 0;
      ORDRE.forEach((z, i) => {
        const e = b.children[i] as HTMLElement, [fx, fy] = p.places![z], gauche = fx < 0;
        // Sur un écran étroit, les étiquettes se rapprochent sans jamais sortir.
        const u = Math.min(H, (L / 2 - 190) / 0.58);
        const x = L / 2 + fx * u, y = Math.min(H / 2 + fy * H, H - (lire().temps ? 190 : 112));
        e.classList.toggle('g', gauche);
        e.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) ${gauche ? 'translateX(-100%)' : ''}`;
        const l = trait.current!.children[i] as SVGPathElement, s = gauche ? 1 : -1, bx = x + s * 10, by = y + 11;
        const ax = p.x[z], ay = p.y[z], k = Math.min(Math.abs(ay - by), Math.max(0, Math.abs(ax - bx) - 8));
        // Ancre du mauvais côté du texte : le trait part du bord haut ou bas au lieu de le barrer.
        const debut = (ax - bx) * s > 6 ? `M${bx} ${by}H${ax - s * Math.max(4, k)}` : `M${x - s * 14} ${ay < by ? y - 6 : y + 42}`;
        l.setAttribute('d', `${debut}L${ax} ${ay}m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0`);
        l.classList.toggle('derriere', !p.devant[z]);
      });
    };
    apres.add(f);
    return () => { apres.delete(f); };
  }, []);
  const classe = (z: Zone) => `${vives.has(z) ? 'vive' : ''} ${survol === z ? 'visee' : ''}`;
  return (
    <>
      <svg ref={trait} className="traits" aria-hidden="true">{ORDRE.map((z) => <path key={z} className={classe(z)} />)}</svg>
      <nav ref={boite} className="zones" aria-label="Zones du cerveau">
        {ORDRE.map((z) => (
          <button
            key={z} className={classe(z)} onClick={() => aller({ type: 'zone', zone: z })}
            onPointerEnter={() => changer({ survol: z })} onPointerLeave={() => changer({ survol: null })}
            onFocus={() => changer({ survol: z })} onBlur={() => changer({ survol: null })}
          >
            <b>{NOMS[z].role}</b><span>{NOMS[z].lieu}, {nombre(comptes[z])}</span>
          </button>
        ))}
      </nav>
    </>
  );
}

function Point({ p, classe, texte, dx = 0 }: { p: () => Vector3 | null; classe: string; texte: string; dx?: number }) {
  const e = useRef<HTMLDivElement>(null);
  useSuivi(p, (x, y) => {
    const d = e.current;
    if (!d) return;
    const bord = x + dx + d.offsetWidth > innerWidth - (document.querySelector('.volet') && innerWidth > 900 ? 470 : 12);
    d.style.transform = `translate(${bord ? x - dx - d.offsetWidth : x + dx}px, ${y - 11}px)`;
    d.dataset.x = String(bord ? x - dx - d.offsetWidth : x + dx); d.dataset.y = String(y - 11);
  }, [p, texte]);
  return <div ref={e} className={classe}>{texte}</div>;
}

/** Noms des souvenirs les plus présents de la vue. Ceux qui se chevauchent s'effacent, les plus importants restent. */
function Noms() {
  const vue = useEtat((e) => e.vue), neurones = useEtat((e) => e.neurones), version = useEtat((e) => e.version), vise = useEtat((e) => e.vise);
  const boite = useRef<HTMLDivElement>(null);
  const noms = useMemo(() => {
    const m = lire().heure || Date.now();
    if (vue.type === 'zone') return [...neurones.values()].filter((n) => n.zone === vue.zone && !n.remplace_par).sort((a, b) => force(b, m) - force(a, m)).slice(0, 9).map((n) => n.id);
    if (vue.type === 'neurone') return [vue.id, ...(monde.reseau?.proches(vue.id) ?? [])].slice(0, 12);
    return [];
  }, [vue, neurones, version]);
  const ids = vise && !noms.includes(vise) ? [vise, ...noms] : noms;
  const lieu = useMemo(() => new Map(ids.map((id) => { const v = new Vector3(); return [id, () => monde.reseau?.lieu(id, v) ?? null] as const; })), [ids.join()]);
  useEffect(() => {
    const f = () => {
      const pris: [number, number, number][] = [], b = boite.current;
      if (!b) return;
      const tous = [...b.children] as HTMLElement[];
      for (const d of tous.sort((x, y) => Number(y.classList.contains('vise')) - Number(x.classList.contains('vise')))) {
        const x = Number(d.dataset.x), y = Number(d.dataset.y), l = d.offsetWidth;
        const droite = innerWidth - (document.querySelector('.volet') && innerWidth > 900 ? 470 : 0);
        const libre = x > 4 && x + l < droite && pris.every(([a, c, w]) => Math.abs(y - c) > 21 || x > a + w + 8 || x + l + 8 < a);
        d.style.visibility = libre ? 'visible' : 'hidden';
        if (libre) pris.push([x, y, l]);
      }
    };
    apres.add(f);
    return () => { apres.delete(f); };
  }, []);
  const choisi = vue.type === 'neurone' ? vue.id : 0;
  return (
    <div ref={boite} className="noms" aria-hidden="true">
      {ids.map((id) => neurones.has(id) && <Point key={id} p={lieu.get(id)!} dx={id === choisi ? 38 : 16} classe={`nom ${id === vise ? 'vise' : ''} ${id === choisi ? 'choisi' : ''}`} texte={neurones.get(id)!.titre} />)}
    </div>
  );
}

function Mire() {
  const vue = useEtat((e) => e.vue), g = useRef<SVGGElement>(null), id = vue.type === 'neurone' ? vue.id : 0;
  const v = useMemo(() => new Vector3(), []);
  useSuivi(() => (id ? monde.reseau?.lieu(id, v) ?? null : null), (x, y) => g.current?.setAttribute('transform', `translate(${x} ${y})`), [id]);
  return id ? <svg className="traits" aria-hidden="true"><g ref={g}><circle className="cran" r="22" /><circle className="tour" r="30" /></g></svg> : null;
}

export function Etiquettes({ reperes }: { reperes: Repere[] }) {
  const vue = useEtat((e) => e.vue.type), [monte, setMonte] = useState(vue === 'ensemble');
  const phase = useEtat((e) => e.phase);
  // Les étiquettes attendent que la caméra soit revenue.
  useEffect(() => { const t = setTimeout(() => setMonte(vue === 'ensemble'), vue === 'ensemble' ? 900 : 0); return () => clearTimeout(t); }, [vue]);
  if (phase !== 'pret') return null;
  return (
    <>
      {vue === 'ensemble' && monte && <>
        <Zones />
        <div className="reperes" aria-hidden="true">{reperes.map((r) => <Repere key={r.texte + r.p.x} r={r} />)}</div>
      </>}
      <Noms /><Mire />
    </>
  );
}
function Repere({ r }: { r: Repere }) {
  const e = useRef<HTMLSpanElement>(null), v = useMemo(() => new Vector3(), []);
  useSuivi(() => v.copy(r.p), (x, y) => {
    const d = e.current;
    if (!d) return;
    d.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    // Seuls les mois situés sur les flancs de l'anneau restent lisibles.
    d.style.visibility = r.fort || Math.abs(x - innerWidth / 2) > innerHeight * 0.38 ? 'visible' : 'hidden';
  }, [r]);
  return <span ref={e} className={r.fort ? 'fort' : ''}>{r.texte}</span>;
}

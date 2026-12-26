import { useEffect, useMemo, useRef } from 'react';
import { aller, changer, lire, useEtat } from '../etat';
import { force } from '../scene/reseau';
import { NOMS, STATUTS, type Zone } from '../types';
import { pluriel } from './mots';

export function VoletZone({ zone }: { zone: Zone }) {
  const neurones = useEtat((e) => e.neurones), vise = useEtat((e) => e.vise), h = useRef<HTMLHeadingElement>(null);
  useEffect(() => h.current?.focus({ preventScroll: true }), []);
  const liste = useMemo(() => {
    const m = lire().heure || Date.now();
    return [...neurones.values()].filter((n) => n.zone === zone && !n.remplace_par).sort((a, b) => force(b, m) - force(a, m));
  }, [neurones, zone]);
  return (
    <aside className="volet zone" aria-labelledby="titre-zone">
      <p className="surtitre passe">{NOMS[zone].lieu}</p>
      <h1 id="titre-zone" ref={h} tabIndex={-1}>{NOMS[zone].role}</h1>
      <p className="note">{liste.length ? pluriel(liste.length, 'souvenir') : NOMS[zone].vide}</p>
      <ul className="rangs">
        {liste.map((n) => (
          <li key={n.id}>
            <button className={vise === n.id ? 'visee' : ''} onClick={() => aller({ type: 'neurone', id: n.id })} onPointerEnter={() => changer({ vise: n.id })} onPointerLeave={() => changer({ vise: 0 })} onFocus={() => changer({ vise: n.id })}>
              <span>{n.titre}</span>{n.statut && <em>{STATUTS[n.statut]}</em>}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}

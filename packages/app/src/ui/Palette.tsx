import { useEffect, useMemo, useRef } from 'react';
import { aller, changer } from '../etat';
import { NOMS, ORDRE } from '../types';
import { Recherche, type Choix } from './Recherche';

export function Palette() {
  const d = useRef<HTMLDialogElement>(null);
  useEffect(() => { d.current?.showModal(); }, []);
  const fixes = useMemo<Choix[]>(() => [
    ...ORDRE.map((z) => ({ cle: z, titre: NOMS[z].role, note: NOMS[z].lieu, faire: () => aller({ type: 'zone', zone: z }) })),
    { cle: 'tout', titre: 'Cerveau entier', note: 'Vue', faire: () => aller({ type: 'ensemble' }) },
    { cle: 'liste', titre: 'Voir en liste', note: 'Vue', faire: () => changer({ palette: false, liste: true }) },
  ], []);
  return (
    <dialog ref={d} className="palette" aria-label="Chercher un souvenir" onClose={() => changer({ palette: false })} onClick={(e) => { if (e.target === d.current) d.current?.close(); }}>
      <Recherche libelle="Chercher un souvenir ou une zone" fixes={fixes} choisir={(id) => aller({ type: 'neurone', id })} />
    </dialog>
  );
}

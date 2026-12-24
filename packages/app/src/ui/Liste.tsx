import { useEffect, useMemo, useRef, useState } from 'react';
import { aller, changer, useEtat } from '../etat';
import { NOMS, ORDRE, STATUTS } from '../types';
import { plat } from './Recherche';

/** Toute la mémoire en texte : l'équivalent complet du cerveau, au clavier et au lecteur d'écran. */
export function Liste({ seule }: { seule: boolean }) {
  const neurones = useEtat((e) => e.neurones), d = useRef<HTMLDialogElement>(null), [q, setQ] = useState('');
  useEffect(() => { if (seule) d.current?.show(); else d.current?.showModal(); }, [seule]);
  const f = plat(q.trim());
  const groupes = useMemo(() => {
    const g = new Map(ORDRE.map((z) => [z, [] as { id: number; titre: string; statut: string }[]]));
    for (const n of neurones.values()) if (!n.remplace_par && (!f || plat(n.titre).includes(f))) g.get(n.zone)!.push({ id: n.id, titre: n.titre, statut: n.statut ? STATUTS[n.statut] : '' });
    for (const l of g.values()) l.sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
    return g;
  }, [neurones, f]);
  return (
    <dialog ref={d} className="liste" aria-labelledby="titre-liste" onClose={() => changer({ liste: false })}>
      <div className="tete">
        <h1 id="titre-liste">Tous les souvenirs</h1>
        <input type="search" aria-label="Filtrer par titre" placeholder="Filtrer par titre" value={q} onChange={(e) => setQ(e.target.value)} />
        {seule && <button className="lien" onClick={() => aller({ type: 'jarvis' })}>Parler à Jarvis</button>}
        {!seule && <button className="lien" onClick={() => d.current?.close()}>Revenir au cerveau <kbd>Échap</kbd></button>}
      </div>
      {seule && <p className="note">La 3D n’est pas disponible dans ce navigateur. Toute la mémoire reste accessible ici.</p>}
      <div className="colonnes">
        {[...groupes].filter(([, l]) => l.length || !f).map(([z, l]) => (
          <section key={z} aria-labelledby={`liste-${z}`}>
            <h2 id={`liste-${z}`}><button onClick={() => aller({ type: 'zone', zone: z })}>{NOMS[z].role}</button><span>{NOMS[z].lieu}, {l.length}</span></h2>
            {l.length ? <ul>{l.map((n) => <li key={n.id}><button onClick={() => aller({ type: 'neurone', id: n.id })}><span>{n.titre}</span>{n.statut && <em>{n.statut}</em>}</button></li>)}</ul> : <p className="note">{NOMS[z].vide}</p>}
          </section>
        ))}
        {f && ![...groupes.values()].some((l) => l.length) && <p className="note" role="status">Aucun titre ne contient « {q.trim()} ».</p>}
      </div>
    </dialog>
  );
}

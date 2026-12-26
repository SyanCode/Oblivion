import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { poster } from '../api';
import { changer, lire, useEtat } from '../etat';
import { NOMS } from '../types';

export const plat = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export interface Choix { cle: string; titre: string; note: string; id?: number; faire: () => void }

/** Champ de recherche avec ses résultats : les titres tout de suite, la recherche par sens juste après. */
export function Recherche({ libelle, fixes = [], choisir, exclure = 0, vide }: { libelle: string; fixes?: Choix[]; choisir: (id: number) => void; exclure?: number; vide?: ReactNode }) {
  const [q, setQ] = useState(''), [rang, setRang] = useState(0), [ids, setIds] = useState<{ q: string; l: number[] }>({ q: '', l: [] }), [erreur, setErreur] = useState('');
  const neurones = useEtat((e) => e.neurones), n = plat(q.trim()), boite = useId(), liste = useRef<HTMLUListElement>(null);
  useEffect(() => {
    setErreur('');
    if (!n) return;
    const stop = new AbortController();
    const t = setTimeout(() => {
      poster<{ resultats: { id: number }[] }>('chercher', { question: q, historique: !!lire().heure }, stop.signal)
        .then((r) => setIds({ q, l: r.resultats.map((x) => x.id) }), (e: Error) => { if (!stop.signal.aborted) setErreur(e.message); });
    }, 130);
    return () => { clearTimeout(t); stop.abort(); };
  }, [q, n]);
  const choix = useMemo<Choix[]>(() => {
    if (!n) return fixes;
    const mots = n.split(/\s+/);
    const titres = [...neurones.values()].filter((x) => { const t = plat(x.titre); return mots.every((m) => t.includes(m)); }).slice(0, 6).map((x) => x.id);
    return [
      ...fixes.filter((f) => plat(f.titre).includes(n)).slice(0, 3),
      ...[...new Set([...titres, ...(ids.q === q ? ids.l : [])])].filter((id) => id !== exclure && neurones.has(id)).slice(0, 12)
        .map((id) => { const x = neurones.get(id)!; return { cle: `n${id}`, id, titre: x.titre, note: x.remplace_par ? 'Ancienne version' : NOMS[x.zone].role, faire: () => choisir(id) }; }),
    ];
  }, [n, q, ids, neurones, fixes, exclure]);
  useEffect(() => setRang(0), [q]);
  const actif = Math.min(rang, choix.length - 1), courant = choix[actif];
  // Le cerveau montre où se trouve le résultat choisi avant même d'y aller.
  useEffect(() => { changer({ vise: courant?.id ?? 0 }); }, [courant?.id]);
  useEffect(() => { liste.current?.children[actif]?.scrollIntoView({ block: 'nearest' }); }, [actif]);
  useEffect(() => () => changer({ vise: 0 }), []);
  const touche = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (choix.length) setRang((actif + (e.key === 'ArrowDown' ? 1 : -1) + choix.length) % choix.length); }
    else if (e.key === 'Enter') { e.preventDefault(); courant?.faire(); }
  };
  return (
    <div className="recherche">
      <input
        autoFocus type="text" role="combobox" aria-expanded={choix.length > 0} aria-controls={boite} aria-activedescendant={courant ? `${boite}-${actif}` : undefined} aria-autocomplete="list"
        aria-label={libelle} placeholder={libelle} value={q} maxLength={300} autoComplete="off" spellCheck={false} onChange={(e) => setQ(e.target.value)} onKeyDown={touche}
      />
      <ul id={boite} ref={liste} role="listbox" aria-label="Résultats">
        {choix.map((c, i) => (
          <li key={c.cle} id={`${boite}-${i}`} role="option" aria-selected={i === actif} onPointerMove={() => i !== actif && setRang(i)} onClick={c.faire}><span>{c.titre}</span><em>{c.note}</em></li>
        ))}
      </ul>
      {!n && !fixes.length && vide}
      {erreur ? <p className="note" role="alert">{erreur}</p> : n && !choix.length && <p className="note" role="status">{ids.q === q ? 'Aucun souvenir à ce sujet.' : 'Je cherche…'}</p>}
    </div>
  );
}

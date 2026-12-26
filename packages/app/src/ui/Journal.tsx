import { useEffect, useMemo, useRef, useState } from 'react';
import { poster } from '../api';
import { aller, changer, useEtat } from '../etat';
import { aujourdhui, cleJour, fermerTemps, midi, ouvrirTemps } from '../temps';
import type { Journal as Donnees, Ligne, Session } from '../types';
import { auteur, jour as dateLongue, nombre, phrase, pluriel, verbe } from './mots';

const PAGE = 60;
const FILTRES = [['tout', 'Tout'], ['lu', 'Lu par Claude'], ['ecrit', 'Écrit ou changé'], ['moi', 'Fait par toi']] as const;
const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** Tout ce qui a été lu et écrit, par jour puis par session. Chaque écriture s'annule ici. */
export function Journal() {
  const d = useRef<HTMLDialogElement>(null), [filtre, setFiltre] = useState<string>('tout'), [limite, setLimite] = useState(PAGE);
  const [j, setJ] = useState<Donnees | null>(null), [erreur, setErreur] = useState(''), total = useEtat((e) => e.total), dernier = useEtat((e) => e.dernier?.id);
  useEffect(() => { d.current?.showModal(); }, []);
  // Relu à chaque nouvelle action : le journal ouvert reste en direct.
  useEffect(() => {
    const stop = new AbortController();
    poster<Donnees>('journal', { filtre, limite }, stop.signal).then((r) => { setJ(r); setErreur(''); }, (e: Error) => { if (!stop.signal.aborted) setErreur(e.message); });
    return () => stop.abort();
  }, [filtre, limite, dernier]);
  const jours = useMemo(() => {
    const g = new Map<string, { session: Session | undefined; lignes: Ligne[] }[]>();
    for (const e of j?.evenements ?? []) {
      const cle = cleJour(new Date(e.le)), blocs = g.get(cle) ?? g.set(cle, []).get(cle)!, b = blocs.at(-1);
      if (b && (b.lignes[0]!.session === e.session)) b.lignes.push(e);
      else blocs.push({ session: j!.sessions.find((s) => s.id === e.session), lignes: [e] });
    }
    return [...g];
  }, [j]);
  return (
    <dialog ref={d} className="liste journal" aria-labelledby="titre-journal" onClose={() => changer({ journal: false })}>
      <div className="tete">
        <h1 id="titre-journal">Journal</h1>
        <fieldset><legend className="cache">Montrer</legend><div>{FILTRES.map(([v, t]) => <label key={v}><input type="radio" name="filtre" checked={filtre === v} onChange={() => { setFiltre(v); setLimite(PAGE); }} /><span>{t}</span></label>)}</div></fieldset>
        <button className="lien" onClick={() => d.current?.close()}>Revenir au cerveau <kbd>Échap</kbd></button>
      </div>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      {!j && !erreur && <p className="note" role="status">Lecture du journal…</p>}
      {j && !jours.length && <p className="note" role="status">{filtre === 'tout' ? 'Rien pour l’instant. Ce que Claude lira et retiendra apparaîtra ici.' : 'Rien de ce type pour l’instant.'}</p>}
      {jours.map(([cle, blocs]) => (
        <section key={cle} className="jour" aria-labelledby={`jour-${cle}`}>
          <div className="date"><h2 id={`jour-${cle}`}>{cle === aujourdhui() ? 'Aujourd’hui' : dateLongue(midi(cle).toISOString())}</h2>
            {cle !== aujourdhui() && <button className="lien" onClick={() => { aller({ type: 'ensemble' }); void ouvrirTemps(cle); }}>Voir le cerveau ce jour-là</button>}</div>
          <div>{blocs.map((b) => (
            <div key={b.lignes[0]!.id} className="session">
              {b.session && <p className="note">Session {b.session.client ? `de ${b.session.client}` : 'de Claude'}, {pluriel(b.session.appels, 'appel')} : {nombre(b.session.tokens)} tokens servis, pour une mémoire de {nombre(total.tokens)}</p>}
              <ol>{b.lignes.map((e) => <Action key={e.id} e={e} />)}</ol>
            </div>
          ))}</div>
        </section>
      ))}
      {j?.suite && limite < 1000 && <div className="actions"><button onClick={() => setLimite(limite + PAGE * 2)}>Voir plus ancien</button></div>}
      {j?.suite && limite >= 1000 && <p className="note">Seules les {nombre(j.evenements.length)} dernières actions s’affichent ici. L’export contient tout.</p>}
    </dialog>
  );
}

function Action({ e }: { e: Ligne }) {
  const [tous, setTous] = useState(false), [erreur, setErreur] = useState(''), [envoi, setEnvoi] = useState(false);
  const annuler = async () => {
    setEnvoi(true); setErreur('');
    try { await poster('annuler', { id: e.id }); } catch (x) { setErreur((x as Error).message); }
    setEnvoi(false);
  };
  const qui = e.auteur === 'moi' ? verbe(e) : verbe(e).replace(/^Claude/, phrase(auteur(e.auteur)));
  const montres = tous ? e.souvenirs : e.souvenirs.slice(0, 4);
  return (
    <li className={e.annule ? 'annule' : ''}>
      <time dateTime={e.le}>{heure(e.le)}</time>
      <div>
        <p><b>{qui}</b>{e.detail && e.detail !== 'Lien créé' && <span className="detail">{phrase(e.detail)}</span>}</p>
        {e.change.map((c) => <p key={c.champ} className="note"><del>{c.avant}</del> <ins>{c.apres}</ins></p>)}
        {e.action !== 'wake' && montres.length > 0 && <p className="cites">{montres.map((n) => (n.supprime
          ? <span key={n.id}>{n.titre} (oublié)</span>
          : <button key={n.id} className="lien" onClick={() => { fermerTemps(); aller({ type: 'neurone', id: n.id }); }}>{n.titre}</button>))}
          {e.souvenirs.length > 4 && <button className="plus" onClick={() => setTous(!tous)}>{tous ? 'Réduire' : `et ${e.souvenirs.length - 4} de plus`}</button>}</p>}
        {e.action === 'recall' && !e.souvenirs.length && <p className="note">Rien en mémoire à ce sujet</p>}
        {erreur && <p className="erreur" role="alert">{erreur}</p>}
      </div>
      <div className="fin">{e.annule ? <span>Annulé</span> : e.annulable ? <button className="lien" disabled={envoi} onClick={() => void annuler()} aria-label={`Annuler : ${qui}, ${heure(e.le)}`}>Annuler</button> : e.tokens > 0 && <span>{nombre(e.tokens)} tokens</span>}</div>
    </li>
  );
}

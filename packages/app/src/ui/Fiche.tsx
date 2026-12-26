import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { poster } from '../api';
import { aller, annuler, aviser, changer, ecrire, useEtat } from '../etat';
import { LIENS, NOMS, STATUTS, TYPES_LIEN, type Fiche as Donnees, type Statut, type TypeLien } from '../types';
import { auteur, ilYA, jour, phrase, verbe } from './mots';
import { Recherche } from './Recherche';

const MOTIF = 'Modifié à la main dans l’interface';
type Mode = 'lire' | 'corriger' | 'relier' | 'historique';

export function Fiche({ id }: { id: number }) {
  const version = useEtat((e) => e.version), heure = useEtat((e) => e.heure);
  const [f, setF] = useState<Donnees | null>(null), [erreur, setErreur] = useState(''), [mode, setMode] = useState<Mode>('lire');
  const h = useRef<HTMLHeadingElement>(null), actions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const stop = new AbortController();
    poster<Donnees>('fiche', { id: `n${id}`, ...(heure && { a: new Date(heure).toISOString() }) }, stop.signal).then((r) => { setF(r); setErreur(''); }, (e: Error) => { if (!stop.signal.aborted) { setErreur(e.message); setF(null); } });
    return () => stop.abort();
  }, [id, version, heure]);
  useEffect(() => { if (heure) setMode('lire'); }, [!heure]);
  const pret = !!f;
  useEffect(() => { if (pret) h.current?.focus({ preventScroll: true }); }, [pret]);
  const revenir = useCallback(() => { setMode('lire'); requestAnimationFrame(() => actions.current?.querySelector('button')?.focus()); }, []);
  if (erreur && !f) return <aside className="volet"><h1>{heure ? 'Pas encore, ou déjà oublié' : 'Souvenir introuvable'}</h1><p className="note">{erreur}</p></aside>;
  if (!f) return <aside className="volet" aria-busy="true"><p className="surtitre passe">Ouverture…</p></aside>;
  const n = f.neurone, retire = !!n.supprime_le;
  const oublier = async () => {
    try { await ecrire('forget', { id: `n${id}`, motif: MOTIF }, 'Souvenir oublié.'); aller({ type: 'zone', zone: n.zone }); }
    catch (e) { aviser({ texte: (e as Error).message, erreur: true }); }
  };
  const echap = (e: KeyboardEvent) => { if (e.key === 'Escape' && mode !== 'lire') { e.preventDefault(); revenir(); } };
  return (
    <aside className="volet fiche" aria-labelledby="titre-fiche" onKeyDown={echap}>
      <p className="surtitre">{retire ? 'À la corbeille' : n.remplace_par ? 'Ancienne version' : n.statut ? `${NOMS[n.zone].role}, ${STATUTS[n.statut].toLowerCase()}` : NOMS[n.zone].role}</p>
      {mode === 'corriger' ? <Corriger f={f} fini={(nid) => { if (nid !== id) aller({ type: 'neurone', id: nid }); else revenir(); }} revenir={revenir} />
        : <>
          <h1 id="titre-fiche" ref={h} tabIndex={-1} className={n.titre.length > 30 ? 'long' : ''}>{n.titre}</h1>
          <p className="contenu">{n.contenu}</p>
          {n.remplace_par && <p className="note">Remplacé depuis. <button className="lien" onClick={() => aller({ type: 'neurone', id: n.remplace_par! })}>Voir la version en vigueur</button></p>}
          {mode === 'relier' ? <Relier id={id} fini={revenir} /> : mode === 'historique' ? <Historique f={f} revenir={revenir} /> : <>
            <Liens f={f} />
            <dl className="origine">
              <dt>Noté par</dt><dd>{phraseAuteur(n.auteur)}, le {jour(n.cree_le)}</dd>
              <dt>Source</dt><dd>{n.source}</dd>
              <dt>Certitude</dt><dd>{Math.round(n.confiance * 100)} %, importance {n.importance} sur 5</dd>
              {n.valide_au && <><dt>Valable</dt><dd>jusqu’au {jour(n.valide_au)}</dd></>}
              <dt>Rappelé</dt><dd>{n.rappels ? `${n.rappels} fois, ${n.rappele_le ? ilYA(n.rappele_le) : ''}` : 'jamais encore'}</dd>
            </dl>
            {heure > 0 && <p className="note">Tel qu’il était à cette date. Pour le modifier, reviens au présent.</p>}
            {!heure && <div className="actions" ref={actions}>
              {retire ? <button onClick={() => void ecrire('forget', { id: `n${id}`, restaurer: true }, 'Souvenir restauré.').catch((e: Error) => aviser({ texte: e.message, erreur: true }))}>Restaurer</button> : <>
                {!n.remplace_par && <button onClick={() => setMode('corriger')}>Modifier</button>}
                {!n.remplace_par && <button onClick={() => setMode('relier')}>Relier</button>}
                <button onClick={() => setMode('historique')}>Historique</button>
                <button onClick={() => void oublier()}>Oublier</button>
              </>}
            </div>}
          </>}
        </>}
    </aside>
  );
}
const phraseAuteur = (a: string) => (a === 'moi' ? 'Toi' : phrase(a));

function Liens({ f }: { f: Donnees }) {
  const [tous, setTous] = useState(false);
  const liens = f.liens.filter((l) => !l.autre.supprime);
  if (!liens.length) return <p className="note seule">Aucun lien pour l’instant.</p>;
  return (
    <ul className="liens" aria-label="Liens">
      {(tous ? liens : liens.slice(0, 4)).map((l) => (
        <li key={l.id}>
          <span className="type">{LIENS[l.type][l.de === f.neurone.id ? 0 : 1]}</span>
          <div>
            <button className="lien" onClick={() => aller({ type: 'neurone', id: l.autre.id })} onPointerEnter={() => changer({ vise: l.autre.id })} onPointerLeave={() => changer({ vise: 0 })}>{l.autre.titre}</button>
            {l.raison && <p>{l.raison}</p>}
          </div>
        </li>
      ))}
      {liens.length > 4 && <li><span /><button className="lien" onClick={() => setTous(!tous)}>{tous ? 'Réduire' : `Voir les ${liens.length} liens`}</button></li>}
    </ul>
  );
}

function Corriger({ f, fini, revenir }: { f: Donnees; fini: (id: number) => void; revenir: () => void }) {
  const n = f.neurone, [erreur, setErreur] = useState(''), [envoi, setEnvoi] = useState(false);
  const envoyer = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget), titre = String(d.get('titre')).trim(), contenu = String(d.get('contenu')).trim(), importance = Number(d.get('importance')), statut = d.get('statut') as Statut | null;
    const remplacer = d.get('mode') === 'remplacer';
    const change = {
      ...(titre !== n.titre && { titre }), ...((contenu !== n.contenu || remplacer) && { contenu }), ...(importance !== n.importance && { importance }), ...(statut && statut !== n.statut && { statut }),
    };
    if (!Object.keys(change).length) return revenir();
    setEnvoi(true);
    try {
      const ids = await ecrire('revise', { id: `n${n.id}`, mode: remplacer ? 'remplacer' : 'corriger', motif: MOTIF, ...change }, remplacer ? 'Nouvelle version enregistrée.' : 'Souvenir corrigé.');
      fini(ids.find((x) => x !== n.id) ?? n.id);
    } catch (x) { setErreur((x as Error).message); setEnvoi(false); }
  };
  return (
    <form onSubmit={(e) => void envoyer(e)}>
      <Champ nom="Titre"><input name="titre" defaultValue={n.titre} maxLength={120} required autoFocus /></Champ>
      <Champ nom="Contenu"><textarea name="contenu" defaultValue={n.contenu} maxLength={2000} rows={6} required /></Champ>
      <Radios nom="Importance" champ="importance" defaut={String(n.importance)} choix={[1, 2, 3, 4, 5].map((x) => [String(x), String(x)])} />
      {(n.zone === 'prefrontal' || n.zone === 'moteur') && <Radios nom="Statut" champ="statut" defaut={n.statut ?? ''} choix={Object.entries(STATUTS)} />}
      <Radios nom="Que devient l’ancienne version ?" champ="mode" defaut="corriger" choix={[['corriger', 'C’était une erreur'], ['remplacer', 'C’était vrai avant']]} />
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      <div className="actions"><button type="submit" disabled={envoi}>Enregistrer</button><button type="button" onClick={revenir}>Abandonner</button></div>
    </form>
  );
}
const Champ = ({ nom, children }: { nom: string; children: ReactNode }) => <label className="champ"><span>{nom}</span>{children}</label>;
const Radios = ({ nom, champ, defaut, choix }: { nom: string; champ: string; defaut: string; choix: [string, string][] }) => (
  <fieldset><legend>{nom}</legend><div>{choix.map(([v, t]) => <label key={v}><input type="radio" name={champ} value={v} defaultChecked={v === defaut} /><span>{t}</span></label>)}</div></fieldset>
);

function Relier({ id, fini }: { id: number; fini: () => void }) {
  const neurones = useEtat((e) => e.neurones), [vers, setVers] = useState(0), [erreur, setErreur] = useState('');
  const envoyer = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    try { await ecrire('connect', { de: `n${id}`, vers: `n${vers}`, type: d.get('type') as TypeLien, raison: String(d.get('raison')) }, 'Lien créé.'); fini(); }
    catch (x) { setErreur((x as Error).message); }
  };
  if (!vers) return <div className="sous"><h2>Relier à quel souvenir ?</h2><Recherche libelle="Chercher un souvenir" exclure={id} choisir={setVers} /><div className="actions"><button onClick={fini}>Abandonner</button></div></div>;
  return (
    <form className="sous" onSubmit={(e) => void envoyer(e)}>
      <Radios nom="Ce souvenir…" champ="type" defaut="concerne" choix={TYPES_LIEN.map((t) => [t, LIENS[t][0]])} />
      <p className="contenu"><button type="button" className="lien" onClick={() => setVers(0)}>{neurones.get(vers)?.titre}</button></p>
      <Champ nom="Pourquoi ce lien ?"><input name="raison" maxLength={300} required autoFocus /></Champ>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      <div className="actions"><button type="submit">Créer le lien</button><button type="button" onClick={fini}>Abandonner</button></div>
    </form>
  );
}

function Historique({ f, revenir }: { f: Donnees; revenir: () => void }) {
  return (
    <div className="sous">
      <h2 ref={(h) => h?.focus({ preventScroll: true })} tabIndex={-1}>Historique</h2>
      <ol className="histoire">
        {f.evenements.map((e) => (
          <li key={e.id}>
            <p><b>{e.auteur === 'moi' ? verbe(e) : verbe(e).replace(/^Claude/, phraseAuteur(auteur(e.auteur)))}</b><span>{ilYA(e.le)}</span></p>
            {e.change.map((c) => <p key={c.champ} className="note">{c.champ === 'titre' ? 'Ancien titre' : 'Avant'} : {c.avant}</p>)}
            {e.annule ? <p className="note">Annulé</p> : e.annulable && <button className="lien" onClick={() => void annuler(e.id)}>Annuler cette action</button>}
          </li>
        ))}
        {f.anciennes.map((a) => <li key={`v${a.id}`}><p><b>Version précédente</b><span>le {jour(a.valide_du)}</span></p><button className="lien" onClick={() => aller({ type: 'neurone', id: a.id })}>{a.titre}</button><p className="note">{a.contenu}</p></li>)}
      </ol>
      <div className="actions"><button onClick={revenir}>Retour au souvenir</button></div>
    </div>
  );
}

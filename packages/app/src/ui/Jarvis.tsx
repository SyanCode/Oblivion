import { useEffect, useRef, useState } from 'react';
import { aviser, useEtat } from '../etat';
import { bureau } from '../jarvis/bureau';
import { arreter, aUneVoix, basculerMicro, basculerVeille, basculerVoix, changerDossier, demander, niveau, nouveau, repondre } from '../jarvis/voix';
import type { Accord, Etape, Tour } from '../types';

const ETATS: Record<Etape['etat'], string> = { cours: 'En cours', fait: 'Fait', refus: 'Refusé', erreur: 'Échec' };

export function Jarvis() {
  const j = useEtat((e) => e.jarvis), micro = useEtat((e) => e.micro), fil = useRef<HTMLDivElement>(null), colle = useRef(true);
  const t = j?.tours.at(-1), accord = j?.accords[0];
  // Le fil suit la réponse, sauf si on est remonté lire plus haut. À la fin, il revient au début de l'échange.
  const titre = useRef<HTMLHeadingElement>(null), travaille = !!j?.travaille;
  useEffect(() => { const f = fil.current; if (f && colle.current && travaille) f.scrollTop = f.scrollHeight; }, [j, travaille]);
  useEffect(() => { const f = fil.current, h = titre.current; if (f && h && !travaille && colle.current) f.scrollTop += h.getBoundingClientRect().top - f.getBoundingClientRect().top - 12; colle.current = true; }, [travaille]);
  const etat = accord ? 'Attend ton accord' : micro.etat === 'parole' ? 'Je t’écoute' : micro.etat === 'transcrit' ? 'Je transcris'
    : micro.etat === 'prepare' ? 'Je prépare l’écoute' : micro.parle ? 'Jarvis parle' : j?.travaille ? 'Jarvis travaille'
      : micro.mode === 'phrase' ? 'Parle, je t’écoute' : micro.mode === 'veille' ? 'En veille : dis « Jarvis »' : 'Jarvis';
  const vif = !!accord || micro.mode === 'phrase' || micro.parle || !!j?.travaille || micro.etat !== 'attente';
  return (
    <aside className="volet jarvis" aria-labelledby="titre-jarvis">
      <p className={vif ? 'surtitre' : 'surtitre passe'} role="status">{etat}</p>
      <div className="fil" ref={fil} onScroll={(e) => { const f = e.currentTarget; colle.current = f.scrollHeight - f.scrollTop - f.clientHeight < 40; }}>
        {j && j.tours.length > 1 && <details className="avant"><summary>{j.tours.length === 2 ? 'Échange précédent' : `${j.tours.length - 1} échanges précédents`}</summary>
          <ol>{j.tours.slice(0, -1).map((x) => <li key={x.id}><h2>{x.demande}</h2><Suite t={x} /></li>)}</ol></details>}
        <h1 id="titre-jarvis" ref={titre} className={t && t.demande.length > 44 ? 'long' : ''}>{t ? t.demande : 'Que veux-tu faire ?'}</h1>
        {t ? <Suite t={t} /> : <p className="note">Dis-le ou écris-le. Jarvis connaît ta mémoire, agit sur cet ordinateur et demande ton accord avant de modifier quoi que ce soit.</p>}
        {micro.etat === 'prepare' && <p className="note">Au premier usage, le modèle d’écoute se télécharge (environ 250 Mo). Ta voix reste sur cet ordinateur.</p>}
        {accord && <Demande key={accord.id} a={accord} reste={j!.accords.length - 1} />}
        {j && !j.travaille && <Reglages dossier={j.dossier} tours={j.tours.length} />}
      </div>
      <Saisie travaille={!!j?.travaille} />
    </aside>
  );
}

function Suite({ t }: { t: Tour }) {
  return (
    <>
      {t.etapes.length > 0 && <ul className="etapes">{t.etapes.map((e) => <li key={e.id} className={e.etat}><span>{e.texte}</span><em>{ETATS[e.etat]}</em></li>)}</ul>}
      {t.texte.trim() && <p className="contenu">{t.texte.trim()}</p>}
      {t.compte ? <Compte /> : t.erreur && <p className={t.erreur === 'Arrêté.' ? 'note' : 'erreur'}>{t.erreur}</p>}
    </>
  );
}

const Compte = () => (
  <div className="compte">
    <p className="erreur">Claude Code n’est pas connecté à ton compte.</p>
    <ol>
      <li>Dans PowerShell, crée un jeton avec ton abonnement :<code>claude setup-token</code></li>
      <li>Lance cette commande, puis colle le jeton quand elle le demande :<code>{"[Environment]::SetEnvironmentVariable('CLAUDE_CODE_OAUTH_TOKEN', (Read-Host 'Jeton'), 'User')"}</code></li>
      <li>Ferme la session Windows puis rouvre-la, et relance Oblivion.</li>
    </ol>
    <p className="note">Oblivion ne lit pas ce jeton et ne le garde pas. Si tu es déjà connecté dans Claude Code, il n’est pas nécessaire.</p>
  </div>
);

function Demande({ a, reste }: { a: Accord; reste: number }) {
  const h = useRef<HTMLHeadingElement>(null), veille = useEtat((e) => e.micro.mode === 'veille');
  // Le focus va au titre, jamais au bouton : une touche déjà enfoncée ne doit rien autoriser.
  useEffect(() => h.current?.focus(), []);
  return (
    <section className="accord" aria-labelledby="titre-accord">
      <h2 id="titre-accord" ref={h} tabIndex={-1}>{a.texte}</h2>
      {a.detail && <pre tabIndex={0} aria-label="Détail de l’action">{a.detail}</pre>}
      {a.delicate ? <p className="note">Action délicate : elle se confirme ici, pas à la voix.</p> : veille && <p className="note">Dis « Jarvis, oui » ou « Jarvis, non ».</p>}
      <div className="actions">
        <button onClick={() => repondre(a.id, true)}>Autoriser</button>
        {a.fichier && <button onClick={() => repondre(a.id, true, { tache: true })}>Tous les fichiers de cette tâche</button>}
        <button onClick={() => repondre(a.id, false)}>Refuser</button>
      </div>
      {reste > 0 && <p className="note">{reste === 1 ? 'Une autre demande suit.' : `${reste} autres demandes suivent.`}</p>}
    </section>
  );
}

function Reglages({ dossier, tours }: { dossier: string; tours: number }) {
  const [ouvert, setOuvert] = useState(false), [erreur, setErreur] = useState(''), muet = useEtat((e) => e.micro.muet), voix = aUneVoix();
  const garder = async (d: string) => {
    try { await changerDossier(d); setOuvert(false); setErreur(''); aviser({ texte: 'Jarvis travaille maintenant dans ce dossier.' }); }
    catch (e) { setErreur((e as Error).message); }
  };
  return (
    <div className="reglages">
      {ouvert ? <form onSubmit={(e) => { e.preventDefault(); void garder(String(new FormData(e.currentTarget).get('dossier'))); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setOuvert(false); } }}>
        <label className="champ"><span>Dossier de travail</span><input name="dossier" type="text" defaultValue={dossier} autoFocus spellCheck={false} /></label>
        {erreur && <p className="erreur" role="alert">{erreur}</p>}
        <div className="actions"><button>Garder ce dossier</button><button type="button" onClick={() => setOuvert(false)}>Annuler</button></div>
      </form> : <p>Travaille dans <button className="lien" title={dossier} onClick={() => { if (bureau) void bureau.choisirDossier(dossier).then((d) => { if (d) void garder(d); }); else setOuvert(true); }}>{dossier.split(/[\\/]/).filter(Boolean).at(-1) ?? dossier}</button></p>}
      {bureau && erreur && <p className="erreur" role="alert">{erreur}</p>}
      <p>{voix ? <button className="lien" onClick={basculerVoix} aria-pressed={!muet}>{muet ? 'Lire les réponses' : 'Ne plus lire les réponses'}</button> : 'Aucune voix française installée : les réponses restent écrites.'}
        {tours > 0 && <button className="lien" onClick={() => void nouveau()}>Nouvelle conversation</button>}</p>
    </div>
  );
}

function Saisie({ travaille }: { travaille: boolean }) {
  const [texte, setTexte] = useState(''), micro = useEtat((e) => e.micro), trait = useRef<HTMLSpanElement>(null), ouvert = micro.mode !== 'coupe';
  useEffect(() => {
    if (!ouvert) return;
    let id = 0;
    const f = () => { if (trait.current) trait.current.style.transform = `scaleX(${niveau.v.toFixed(3)})`; id = requestAnimationFrame(f); };
    f();
    return () => cancelAnimationFrame(id);
  }, [ouvert]);
  return (
    <form className="saisie" onSubmit={(e) => { e.preventDefault(); if (texte.trim() && !travaille) { void demander(texte); setTexte(''); } }}>
      <div className="ligne"><input type="text" aria-label="Ta demande" placeholder="Écris ta demande" value={texte} onChange={(e) => setTexte(e.target.value)} />{ouvert && <span ref={trait} className="niveau" aria-hidden="true" />}</div>
      <div className="actions">
        {texte.trim() && !travaille ? <button>Envoyer</button> : travaille ? <button type="button" onClick={arreter}>Arrêter</button>
          : <button type="button" onClick={basculerMicro}>{micro.mode === 'phrase' ? 'Fermer le micro' : 'Parler'} <kbd>Espace</kbd></button>}
        <button type="button" aria-pressed={micro.mode === 'veille'} onClick={basculerVeille}>{micro.mode === 'veille' ? 'Couper la veille' : 'Veille « Jarvis »'}</button>
      </div>
    </form>
  );
}

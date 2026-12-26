import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { aller, annuler, changer, lire, remonter, useEtat } from '../etat';
import { chargerAnatomie, type Anatomie } from '../scene/anatomie';
import { Direct } from './Direct';
import { Fiche } from './Fiche';
import { Jarvis } from './Jarvis';
import { basculerMicro, couper, ouvrirBureau, taire } from '../jarvis/voix';
import { Journal } from './Journal';
import { Temps } from './Temps';
import { fermerTemps, ouvrirTemps } from '../temps';
import { Liste } from './Liste';
import { nombre } from './mots';
import { Palette } from './Palette';
import { VoletZone } from './VoletZone';

const Cerveau = lazy(() => import('../scene/Cerveau'));
const webgl = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();

/** Si la 3D tombe, la mémoire reste lisible en liste. */
class Garde extends Component<{ children: ReactNode; siErreur: () => void }, { ko: boolean }> {
  state = { ko: false };
  static getDerivedStateFromError() { return { ko: true }; }
  componentDidCatch(e: unknown) { console.error(e); this.props.siErreur(); }
  render() { return this.state.ko ? null : this.props.children; }
}

export function App() {
  const phase = useEtat((e) => e.phase), vue = useEtat((e) => e.vue), palette = useEtat((e) => e.palette), liste = useEtat((e) => e.liste), nb = useEtat((e) => e.neurones.size), alerte = useEtat((e) => e.alerte), journal = useEtat((e) => e.journal), temps = useEtat((e) => !!e.temps);
  const [anatomie, setAnatomie] = useState<Anatomie | null>(null), [sans3d, setSans3d] = useState(!webgl);
  useEffect(() => { if (webgl) chargerAnatomie().then(setAnatomie, () => setSans3d(true)); }, []);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (lire().phase === 'pret') changer({ palette: !lire().palette }); }
      else if (lire().phase !== 'pret' || e.defaultPrevented || lire().palette || lire().liste || lire().journal) return;
      else if (e.key.toLowerCase() === 't' && !e.ctrlKey && !e.altKey && !e.metaKey && !saisie(e.target)) { e.preventDefault(); if (lire().temps) fermerTemps(); else void ouvrirTemps(); }
      else if (e.key.toLowerCase() === 'j' && !e.ctrlKey && !e.altKey && !e.metaKey && !saisie(e.target)) { e.preventDefault(); aller({ type: 'jarvis' }); }
      else if (e.key === ' ' && lire().vue.type === 'jarvis' && !saisie(e.target) && !(e.target as Element).closest?.('button,summary,a')) { e.preventDefault(); if (!e.repeat) basculerMicro(); }
      else if (e.key === 'Escape' && lire().micro.parle) taire();
      else if (e.key === 'Escape' && lire().micro.mode === 'phrase') couper();
      // Un formulaire ouvert traite Échap lui-même, une fenêtre aussi.
      else if (e.key === 'Escape' && lire().temps && lire().vue.type === 'ensemble') fermerTemps();
      else if (e.key === 'Escape') remonter();
    };
    addEventListener('keydown', f);
    ouvrirBureau();
    return () => removeEventListener('keydown', f);
  }, []);
  const pret = phase === 'pret';
  return (
    <>
      <header>
        <button className="marque" onClick={() => aller({ type: 'ensemble' })} aria-label="Oblivion, revenir au cerveau entier">Oblivion</button>
        {pret && <button className="cherche" onClick={() => changer({ palette: true })} aria-keyshortcuts="Control+K"><span>Chercher un souvenir</span><kbd>Ctrl K</kbd></button>}
        {pret && <Compteur />}
      </header>
      {!sans3d && anatomie && <Garde siErreur={() => setSans3d(true)}><Suspense><Cerveau anatomie={anatomie} /></Suspense></Garde>}
      <main>
        {phase === 'charge' && <p className="etat discret" role="status">La mémoire s’ouvre…</p>}
        {phase === 'refuse' && <Message titre="Ce navigateur n’est pas encore relié">
          <p>Pour protéger ta mémoire, l’interface s’ouvre depuis ton ordinateur. Dans un terminal, dans le dossier d’Oblivion, lance :</p>
          <code>npm run ouvrir</code>
        </Message>}
        {phase === 'erreur' && <Message titre="Oblivion ne répond pas">
          <p>Le serveur local est arrêté. Cette page se reconnecte toute seule dès qu’il revient. Pour le relancer, dans le dossier d’Oblivion :</p>
          <code>npm run ouvrir</code>
        </Message>}
        {pret && temps && <Temps />}
        {pret && !temps && vue.type === 'ensemble' && (nb ? <Direct /> : alerte?.type === 'vide' ? <Message titre="Ta mémoire est vide, mais tu as une sauvegarde">
          <p>La plus récente date du {new Date(`${alerte.jour}T12:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}. Pour la remettre, dans le dossier d’Oblivion, lance :</p>
          <code>npm run oblivion -- restaurer derniere</code>
        </Message> : <Message titre="Aucun souvenir pour l’instant">
          <p>Parle à Claude d’un projet, d’un choix ou d’une habitude. Le premier souvenir éclairera sa zone.</p>
        </Message>)}
        {pret && vue.type === 'zone' && <VoletZone key={vue.zone} zone={vue.zone} />}
        {pret && vue.type === 'jarvis' && <Jarvis />}
        {pret && vue.type === 'neurone' && <Fiche key={vue.id} id={vue.id} />}
      </main>
      {pret && !(temps && vue.type === 'ensemble') && <footer>
        {vue.type !== 'ensemble' && <button className="lien" onClick={remonter}>Remonter <kbd>Échap</kbd></button>}
        {vue.type !== 'jarvis' && <button className="lien" onClick={() => aller({ type: 'jarvis' })} aria-keyshortcuts="J">Parler à Jarvis <kbd>J</kbd></button>}
        {vue.type === 'ensemble' && <button className="lien" onClick={() => void ouvrirTemps()} aria-keyshortcuts="T">Remonter le temps <kbd>T</kbd></button>}
        <button className="lien" onClick={() => changer({ journal: true })}>Journal</button>
        {vue.type === 'ensemble' && <button className="lien" onClick={() => changer({ liste: true })}>Voir en liste</button>}
      </footer>}
      {pret && palette && <Palette />}
      {pret && journal && <Journal />}
      {pret && (liste || (sans3d && vue.type === 'ensemble')) && <Liste seule={sans3d} />}
      <Avis />
    </>
  );
}

const saisie = (c: EventTarget | null) => c instanceof HTMLElement && !!c.closest('input,textarea,dialog');
const Message = ({ titre, children }: { titre: string; children: ReactNode }) => <section className="direct"><h1>{titre}</h1>{children}</section>;

function Compteur() {
  const rappel = useEtat((e) => e.rappel), total = useEtat((e) => e.total), passe = useEtat((e) => !!e.heure);
  // Ces chiffres sont ceux d'aujourd'hui : ils n'ont pas de sens devant le cerveau d'un autre jour.
  if (passe) return null;
  return rappel
    ? <p className="compteur"><b>{nombre(rappel.tokens)}</b>tokens servis sur {nombre(total.tokens)} en mémoire</p>
    : <p className="compteur"><b>{nombre(total.tokens)}</b>tokens en mémoire</p>;
}

function Avis() {
  const avis = useEtat((e) => e.avis), enLigne = useEtat((e) => e.enLigne), phase = useEtat((e) => e.phase);
  const alerte = useEtat((e) => e.alerte);
  const attend = useEtat((e) => !!e.jarvis?.accords.length && e.vue.type !== 'jarvis');
  return (
    <div className="avis" role="status">
      {phase === 'pret' && !enLigne && <p className="coupe">Connexion perdue. Je réessaie.</p>}
      {alerte?.type === 'echec' && <p className="erreur"><span>La dernière sauvegarde a échoué : {alerte.raison}</span><button className="lien" onClick={() => changer({ alerte: null })}>Compris</button></p>}
      {attend && <p>Jarvis attend ton accord.<button className="lien" onClick={() => aller({ type: 'jarvis' })}>Voir</button></p>}
      {avis && <p className={avis.erreur ? 'erreur' : ''}>{avis.texte}{avis.annuler !== undefined && <button className="lien" onClick={() => void annuler(avis.annuler!)}>Annuler</button>}</p>}
    </div>
  );
}

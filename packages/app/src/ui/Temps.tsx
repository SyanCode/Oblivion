import { useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import { useEtat } from '../etat';
import { allerAuJour, arreterFilm, aujourdhui, decaler, ecart, fermerTemps, midi, premierJour, rejouer } from '../temps';
import type { Jour } from '../types';
import { jour as dateLongue, phrase, pluriel } from './mots';

const resume = (j: Jour | undefined) => (j ? [
  j.crees && pluriel(j.crees, 'souvenir créé', 'souvenirs créés'), !j.crees && j.ecrits && pluriel(j.ecrits, 'modification'), j.lus && pluriel(j.lus, 'rappel'),
].filter(Boolean).join(', ') : '');

/** Le curseur temporel : une règle, un trait par jour, haut comme ce qui a été appris. */
export function Temps() {
  const t = useEtat((e) => e.temps)!, vue = useEtat((e) => e.vue.type), neurones = useEtat((e) => e.neurones), nbLiens = useEtat((e) => e.synapses.size), heure = useEtat((e) => e.heure);
  const regle = useRef<HTMLInputElement>(null);
  useEffect(() => { regle.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { if (vue === 'jarvis') fermerTemps(); }, [vue]);
  const fin = aujourdhui(), debut = premierJour(t.jours), n = ecart(debut, fin), rang = ecart(debut, t.jour), passe = t.jour !== fin;
  const parJour = useMemo(() => new Map(t.jours.map((j) => [j.jour, j])), [t.jours]);
  const { traits, mois } = useMemo(() => {
    let traits = '';
    const mois: { x: number; nom: string }[] = [], max = Math.max(1, ...t.jours.map((j) => j.crees)), tous = n > 200 ? 3 : 1;
    for (let i = 0; i <= n; i++) {
      const cle = decaler(debut, i), j = parJour.get(cle), d = midi(cle);
      const h = j?.crees ? 8 + 24 * Math.sqrt(j.crees / max) : j ? 6 : 2.5;
      traits += `M${i} 40V${(40 - h).toFixed(1)}`;
      if (d.getDate() === 1 && i / n > 0.12 && i / n < 0.88 && d.getMonth() % tous === 0) mois.push({ x: i / n, nom: d.toLocaleDateString('fr-FR', { month: 'long', ...(d.getMonth() === 0 && { year: 'numeric' }) }) });
    }
    return { traits, mois };
  }, [t.jours, parJour, debut, n]);
  const vivants = useMemo(() => [...neurones.values()].filter((x) => !x.remplace_par).length, [neurones]);
  const texte = resume(parJour.get(t.jour));
  const touche = (e: KeyboardEvent) => {
    const saut = e.key === 'PageUp' ? 30 : e.key === 'PageDown' ? -30 : 0;
    if (saut) { e.preventDefault(); arreterFilm(); allerAuJour(decaler(t.jour, saut)); }
  };
  if (!n) return (
    <section className="temps" aria-label="Curseur temporel">
      <div className="lu"><h1>Tout a commencé aujourd’hui</h1><p>Le curseur permet de revoir le cerveau à une date passée. Il servira dès demain.</p></div>
      <div className="actions"><button onClick={fermerTemps}>Fermer</button></div>
    </section>
  );
  return (
    <section className={`temps ${vue === 'ensemble' ? '' : 'etroit'}`} aria-label="Curseur temporel">
      <div className="lu">
        <p className={passe ? 'surtitre' : 'surtitre passe'}>{passe ? 'La mémoire telle qu’elle était' : 'Au présent'}</p>
        <h1>{passe ? dateLongue(midi(t.jour).toISOString()) : 'Aujourd’hui'}</h1>
        <p aria-busy={passe !== !!heure}>{phrase(pluriel(vivants, 'souvenir'))}, {pluriel(nbLiens, 'lien')}{texte ? `. Ce jour-là : ${texte}.` : '. Rien de nouveau ce jour-là.'}</p>
      </div>
      <div className="regle">
        <svg viewBox={`0 0 ${n} 40`} preserveAspectRatio="none" aria-hidden="true"><path d={traits} /><path className="vu" d={traits} style={{ clipPath: `inset(0 ${100 - (rang / n) * 100}% 0 0)` }} /></svg>
        <input
          ref={regle} type="range" min={0} max={n} value={rang} aria-label="Date affichée" aria-valuetext={`${dateLongue(midi(t.jour).toISOString())}. ${texte || 'Rien de nouveau'}`}
          onChange={(e) => { arreterFilm(); allerAuJour(decaler(debut, Number(e.target.value))); }} onKeyDown={touche}
        />
        <div className="mois" aria-hidden="true"><span>{midi(debut).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>{mois.map((m) => <span key={m.x} style={{ left: `${m.x * 100}%` }}>{m.nom}</span>)}<span>Aujourd’hui</span></div>
      </div>
      <div className="actions">
        <button onClick={rejouer}>{t.rejoue ? 'Pause' : 'Rejouer'}</button>
        <button onClick={fermerTemps}>Revenir au présent{vue === 'ensemble' && <> <kbd>Échap</kbd></>}</button>
      </div>
    </section>
  );
}

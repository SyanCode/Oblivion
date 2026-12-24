import { useEffect, useState } from 'react';
import { aller, useEtat } from '../etat';
import { ilYA, phrase, pluriel, verbe } from './mots';

const EN_DIRECT = 20_000;
/** Ce que Claude vient de faire ; au calme, le dernier rappel et sa date. */
export function Direct() {
  const onde = useEtat((e) => e.onde), neurones = useEtat((e) => e.neurones), rappel = useEtat((e) => e.rappel), total = useEtat((e) => e.total);
  const [, battre] = useState(0);
  useEffect(() => { const i = setInterval(() => battre((x) => x + 1), 5000); return () => clearInterval(i); }, []);
  const e = onde?.evenement ?? rappel;
  if (!e) return (
    <section className="direct">
      <h1>{pluriel(total.neurones, 'souvenir')}</h1>
      <p>{phrase(pluriel(total.synapses, 'lien'))}. Claude n’a encore rien cherché : son premier rappel s’allumera ici.</p>
    </section>
  );
  const direct = Date.now() - Date.parse(e.le) < EN_DIRECT;
  const titres = e.neurones.flatMap((id) => neurones.get(id) ?? []);
  const titre = e.action === 'recall' ? phrase(e.resume) : titres[0]?.titre ?? 'Un souvenir';
  return (
    <section className="direct" aria-live="polite" key={e.id}>
      <p className={direct ? 'surtitre' : 'surtitre passe'}>{direct ? verbe(e) : `${e.action === 'recall' ? 'Dernier rappel' : verbe(e)}, ${ilYA(e.le)}`}</p>
      <h1 className={titre.length > 44 ? 'long' : ''}>{titre}</h1>
      {e.action === 'recall'
        ? <p>{e.neurones.length ? `${phrase(pluriel(e.neurones.length, 'souvenir retrouvé', 'souvenirs retrouvés'))}, ${pluriel(e.synapses.length, 'lien parcouru', 'liens parcourus')}` : 'Rien en mémoire à ce sujet'}</p>
        : titres.length > 1 && <p>et {pluriel(titres.length - 1, 'autre souvenir', 'autres souvenirs')}{e.synapses.length ? `, ${pluriel(e.synapses.length, 'lien')}` : ''}</p>}
      {titres.length > 0 && <ul className="suite">{titres.slice(0, 3).map((n) => <li key={n.id}><button onClick={() => aller({ type: 'neurone', id: n.id })}>{n.titre}</button></li>)}</ul>}
    </section>
  );
}

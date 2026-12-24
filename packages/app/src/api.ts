import type { Message } from './types';

export class ErreurApi extends Error { constructor(message: string, readonly code: number) { super(message); } }
const CLE = 'oblivion.cle';
let cle = '';
try { cle = localStorage.getItem(CLE) ?? ''; } catch { /* stockage refusé : la clé vivra le temps de la page */ }

/** Échange le code à usage unique de l'adresse contre la clé de ce navigateur. */
export async function entrer(): Promise<void> {
  const code = /^#code=([0-9a-f]+)$/.exec(location.hash)?.[1];
  if (!code) return;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const r = await poster<{ cle: string }>('entrer', { code });
    cle = r.cle;
    try { localStorage.setItem(CLE, cle); } catch { /* idem */ }
  } catch (e) { if (!cle || !(e instanceof ErreurApi && e.code === 401)) throw e; }
}

async function demander(nom: string, corps: unknown, signal?: AbortSignal): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(`/ui/${nom}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${cle}` }, body: JSON.stringify(corps), signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ErreurApi('Oblivion ne répond pas.', 0);
  }
  if (!r.ok) throw new ErreurApi(((await r.json().catch(() => ({}))) as { erreur?: string }).erreur ?? `Erreur ${r.status}`, r.status);
  return r;
}
export const poster = async <T,>(nom: string, corps: unknown = {}, signal?: AbortSignal) => (await demander(nom, corps, signal)).json() as Promise<T>;

/** Suit le journal en direct. Se termine quand la connexion tombe. */
export async function suivre(recevoir: (m: Message) => void, signal: AbortSignal): Promise<void> {
  const coupe = new AbortController();
  const fin = () => coupe.abort();
  signal.addEventListener('abort', fin);
  let garde = 0;
  // Un battement arrive toutes les 15 s : au-delà de 40 s de silence, la connexion est morte.
  const veiller = () => { clearTimeout(garde); garde = window.setTimeout(fin, 40_000); };
  try {
    const lecteur = (await demander('flux', {}, coupe.signal)).body!.pipeThrough(new TextDecoderStream()).getReader();
    for (let reste = ''; ;) {
      veiller();
      const { done, value } = await lecteur.read();
      if (done) return;
      const lignes = (reste + value).split('\n');
      reste = lignes.pop()!;
      for (const l of lignes) if (l) recevoir(JSON.parse(l) as Message);
    }
  } finally { clearTimeout(garde); signal.removeEventListener('abort', fin); coupe.abort(); }
}

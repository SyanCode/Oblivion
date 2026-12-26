import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { chargerEncodeur, chargerOreille, ErreurOblivion, exporterJson, exporterMarkdown, importerJson, Memoire, Sauvegardes, MODELE_DEFAUT, type Contexte, VOIX_DEFAUT } from '@oblivion/core';
import { z } from 'zod';
import { BASE, jeton, MODELES_CACHE, PORT, preparerDossier, SAUVEGARDES, VERSION } from './chemins.js';
import { creerInterface, type Extras } from './interface.js';
import { Jarvis } from './jarvis.js';
import { OUTILS } from './outils.js';

const REPOS_MS = Number(process.env.OBLIVION_REPOS_MIN ?? 60) * 60_000;
/** Code de sortie lu par le client, qui propose alors une restauration. */
export const BASE_ILLISIBLE = 4;
const TAILLE_MAX = 200 * 1024 * 1024;

async function lireJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const morceaux: Buffer[] = [];
  let taille = 0;
  for await (const m of req as AsyncIterable<Buffer>) {
    if ((taille += m.length) > TAILLE_MAX) throw new ErreurOblivion('Requête trop volumineuse.');
    morceaux.push(m);
  }
  if (!taille) return {};
  try { return JSON.parse(Buffer.concat(morceaux).toString('utf8')) as Record<string, unknown>; }
  catch { throw new ErreurOblivion('JSON illisible.'); }
}

export interface OptionsServeur { memoire: Memoire; jeton: string; port: number; sauvegardes?: Sauvegardes; arreter?: () => void; app?: string; extras?: Extras }

/** API locale : écoute sur 127.0.0.1 seulement, jeton obligatoire, aucune autre origine web acceptée. */
export function creerServeur(o: OptionsServeur): Server {
  const attendu = Buffer.from(`Bearer ${o.jeton}`);
  const alerte = () => o.sauvegardes?.alerte(o.memoire.db) ?? null;
  const ui = creerInterface(o.memoire, o.jeton, o.app, { ...o.extras, alerte });
  const admin: Record<string, (p: Record<string, unknown>) => unknown> = {
    mesures: () => ({ ...o.memoire.mesures(), sauvegarde: o.sauvegardes?.derniere() ?? null, alerte: alerte() }),
    sauvegarder: async () => ({ sauvegarde: (await o.sauvegardes?.faire(o.memoire.db)) ?? null }),
    journal: (p) => o.memoire.journal(Math.min(Number(p.limite) || 30, 500)),
    annuler: async (p) => { await o.memoire.annuler({ auteur: 'moi' }, Number(p.id)); return { ok: true }; },
    exporter: (p) => (p.format === 'markdown' ? exporterMarkdown(o.memoire) : exporterJson(o.memoire)),
    importer: async (p) => {
      const copie = (await o.sauvegardes?.faire(o.memoire.db))?.fichier ?? null;
      const r = importerJson(o.memoire, p.donnees, p.remplacer === true);
      void o.memoire.indexer();
      return { ...r, copie };
    },
    code: () => ({ code: ui.nouveauCode() }),
    arreter: () => { setImmediate(() => o.arreter?.()); return { ok: true }; },
  };

  return createServer((req: IncomingMessage, res: ServerResponse) => {
    const envoyer = (code: number, corps: unknown) => {
      const s = JSON.stringify(corps);
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(s);
    };
    void (async () => {
      // Le contrôle de Host bloque le DNS rebinding, celui d'Origin les pages web.
      const hote = (req.headers.host ?? '').replace(/:\d+$/, '');
      const chemin = (req.url ?? '/').split('?')[0]!;
      const origine = req.headers.origin;
      const pourUi = req.method === 'GET' || chemin.startsWith('/ui/');
      if ((hote !== '127.0.0.1' && hote !== 'localhost') || (origine && !(pourUi && origine === `http://${req.headers.host}`))) return envoyer(403, { erreur: 'Origine refusée.' });
      if (chemin === '/sante') return envoyer(200, { oblivion: VERSION, pid: process.pid });
      if (req.method === 'GET') return ui.fichier(chemin, res) || envoyer(404, { erreur: 'Chemin inconnu.' });
      if (chemin.startsWith('/ui/')) return await ui.traiter(chemin.slice(4), req, res, lireJson, envoyer);
      const recu = Buffer.from(req.headers.authorization ?? '');
      if (recu.length !== attendu.length || !timingSafeEqual(recu, attendu)) return envoyer(401, { erreur: 'Jeton absent ou invalide.' });
      if (req.method !== 'POST') return envoyer(405, { erreur: 'POST attendu.' });
      const [, espace, nom = ''] = (req.url ?? '').split('/');
      const corps = await lireJson(req);
      if (espace === 'admin' && Object.hasOwn(admin, nom)) return envoyer(200, await admin[nom]!(corps));
      if (espace === 'outil' && Object.hasOwn(OUTILS, nom)) {
        const outil = OUTILS[nom]!;
        const lu = outil.entree.safeParse(corps.parametres ?? {});
        if (!lu.success) throw new ErreurOblivion(`Paramètres invalides : ${z.prettifyError(lu.error)}`);
        return envoyer(200, await outil.faire(o.memoire, (corps.contexte ?? {}) as Contexte, lu.data));
      }
      envoyer(404, { erreur: 'Chemin inconnu.' });
    })().catch((e: unknown) => {
      if (e instanceof ErreurOblivion) return envoyer(422, { erreur: e.message });
      console.error(new Date().toISOString(), e);
      envoyer(500, { erreur: 'Erreur interne d’Oblivion. Détail dans serveur.log.' });
    });
  });
}

/** Processus unique : le port sert de verrou, un second serveur s'arrête aussitôt. */
export function lancerServeur(): void {
  preparerDossier();
  const nom = process.env.OBLIVION_MODELE ?? MODELE_DEFAUT;
  // Le port est pris avant d'ouvrir la base : un perdant de la course n'y touche jamais.
  let memoire: Memoire | undefined;
  let dernier = Date.now(), enCours = 0;
  const jarvis = new Jarvis();
  const arreter = () => { jarvis.fermer(); serveur.close(); serveur.closeAllConnections(); memoire?.fermer(); process.exit(0); };
  const porte = createServer();
  let serveur = porte;
  porte.once('error', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') { console.error(`Port ${PORT} déjà pris.`); process.exit(3); }
    throw e;
  });
  porte.listen(PORT, '127.0.0.1', () => {
    try { memoire = new Memoire(BASE, { encodeur: () => chargerEncodeur(nom, MODELES_CACHE) }); }
    catch (e) { console.error(new Date().toISOString(), 'La base ne s’ouvre pas :', e); process.exit(BASE_ILLISIBLE); }
    const m = memoire, sauvegardes = new Sauvegardes(SAUVEGARDES);
    // À l'ouverture, puis toutes les demi-heures : la première occasion de la journée compte, un échec est retenté.
    const sauver = () => void sauvegardes.auBesoin(m.db).then((s) => {
      if (s) console.log(`${new Date().toISOString()} Sauvegarde : ${s.nom}`); else if (sauvegardes.erreur) console.error(new Date().toISOString(), 'Sauvegarde :', sauvegardes.erreur);
    });
    sauver();
    setInterval(sauver, 30 * 60_000).unref();
    const api = creerServeur({ memoire, jeton: jeton(), port: PORT, sauvegardes, arreter, extras: { jarvis, oreille: () => chargerOreille(process.env.OBLIVION_VOIX ?? VOIX_DEFAUT, MODELES_CACHE) } });
    // Une interface ouverte garde une connexion : elle compte comme une activité tant qu'elle dure.
    porte.on('request', (q, r) => {
      dernier = Infinity; enCours++;
      r.once('close', () => { if (!--enCours) dernier = Date.now(); });
      api.emit('request', q, r);
    });
    serveur = porte;
    console.log(`${new Date().toISOString()} Oblivion ${VERSION} écoute sur http://127.0.0.1:${PORT}`);
    void memoire.prechauffer().then((e) => {
      if (!e) return console.error('Modèle indisponible :', memoire!.erreurModele);
      console.log('Modèle prêt :', e.id);
      return memoire!.indexer().then(() => undefined);
    });
  });
  // Sans demande pendant une heure, on rend la mémoire vive ; le prochain appel relance tout.
  if (REPOS_MS > 0) setInterval(() => { if (Date.now() - dernier > REPOS_MS && !jarvis.occupe) arreter(); }, 60_000).unref();
  process.on('SIGINT', arreter);
  process.on('SIGTERM', arreter);
}

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Alerte, ECHANTILLONS, ErreurOblivion, lireRef, poidsEffectif, type Evenement, type Memoire, type Neurone, type Oreille, type Synapse } from '@oblivion/core';
import { z } from 'zod';
import type { Jarvis } from './jarvis.js';
import { OUTILS } from './outils.js';

const APP = fileURLToPath(new URL('../../app/dist', import.meta.url));
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
};
const DUREE_CODE = 120_000;
const MOI = { auteur: 'moi' };
/** Écritures permises depuis l'interface. L'export, l'import et l'arrêt restent à la ligne de commande. */
const ECRITURES = new Set(['revise', 'forget', 'connect']);

const bref = (n: Neurone) => ({
  id: n.id, titre: n.titre, zone: n.zone, statut: n.statut, importance: n.importance, remplace_par: n.remplace_par,
  valide_au: n.valide_au, cree_le: n.cree_le, rappele_le: n.rappele_le, rappels: n.rappels, supprime: !!n.supprime_le,
});
const brefLien = (s: Synapse) => ({ id: s.id, de: s.de, vers: s.vers, type: s.type, poids: Math.round(poidsEffectif(s, new Date()) * 1000) / 1000, supprime: !!s.supprime_le });
const brefEvenement = (e: Evenement) => ({
  id: e.id, le: e.le, auteur: e.auteur, action: e.action, resume: e.resume, neurones: e.neurones, synapses: e.synapses,
  tokens: e.tokens, annulable: e.changements.length > 0 && !e.annule_par, annule: !!e.annule_par,
});

type Lire = (q: IncomingMessage) => Promise<Record<string, unknown>>;
type Envoyer = (code: number, corps: unknown) => void;

/** Jarvis et l'oreille sont absents des tests qui ne les visent pas. */
export interface Extras { jarvis?: Jarvis; oreille?: () => Promise<Oreille>; alerte?: () => Alerte | null }

export function creerInterface(m: Memoire, jeton: string, dossier = APP, extras: Extras = {}) {
  const jarvis = () => { if (!extras.jarvis) throw new ErreurOblivion('Jarvis n’est pas disponible.'); return extras.jarvis; };
  // La clé du navigateur découle du jeton sans le révéler, et n'ouvre que /ui/.
  const cle = createHmac('sha256', jeton).update('interface').digest('hex');
  const attendu = Buffer.from(`Bearer ${cle}`);
  const codes = new Map<string, number>();
  const synapse = (id: number) => m.db.prepare('SELECT * FROM synapses WHERE id = ?').get(id) as Synapse | undefined;
  const dernierEvenement = () => (m.db.prepare('SELECT max(id) FROM events').pluck().get() as number | null) ?? 0;

  let enOreille: Promise<Oreille> | undefined;
  const oreille = () => {
    if (!extras.oreille) throw new ErreurOblivion('L’écoute n’est pas disponible.');
    return (enOreille ??= extras.oreille().catch((e: unknown) => {
      enOreille = undefined;
      console.error(new Date().toISOString(), 'Oreille :', e);
      throw new ErreurOblivion('Le modèle de reconnaissance vocale ne se charge pas. Vérifie la connexion, puis réessaie.');
    }));
  };

  // Seuls les fichiers trouvés ici sont servis : aucun chemin reçu n'est lu sur le disque.
  let fichiers: Map<string, string> | undefined;
  const lister = () => {
    const l = new Map<string, string>();
    if (existsSync(dossier)) for (const f of readdirSync(dossier, { recursive: true }) as string[]) {
      const c = join(dossier, f);
      if (statSync(c).isFile()) l.set('/' + relative(dossier, c).split(sep).join('/'), c);
    }
    return l;
  };

  const actions: Record<string, (p: Record<string, unknown>) => unknown> = {
    graphe() {
      const { neurones, synapses, tokens_memoire } = m.mesures();
      const rappel = m.db.prepare(`SELECT id FROM events WHERE action = 'recall' ORDER BY id DESC LIMIT 1`).pluck().get() as number | undefined;
      const derniers = m.journal(1);
      return {
        neurones: (m.db.prepare('SELECT * FROM neurons WHERE supprime_le IS NULL').all() as Neurone[]).map(bref),
        synapses: (m.db.prepare(`SELECT s.* FROM synapses s JOIN neurons a ON a.id = s.de JOIN neurons b ON b.id = s.vers
          WHERE s.supprime_le IS NULL AND a.supprime_le IS NULL AND b.supprime_le IS NULL`).all() as Synapse[]).map(brefLien),
        total: { neurones, synapses, tokens: tokens_memoire },
        rappel: rappel ? brefEvenement(m.evenement(rappel)!) : null,
        dernier: derniers[0] ? brefEvenement(derniers[0]) : null,
        alerte: extras.alerte?.() ?? null,
      };
    },
    fiche(p) {
      const n = m.neurone(lireRef(String(p.id)));
      if (!n) throw new ErreurOblivion('Ce souvenir n’existe pas.');
      const liens = m.liensDe(n.id).map((s) => ({ ...brefLien(s), raison: s.raison, auteur: s.auteur, autre: bref(m.neurone(s.de === n.id ? s.vers : s.de)!) }))
        .sort((a, b) => b.poids - a.poids);
      const anciennes: Neurone[] = [];
      const avant = m.db.prepare('SELECT * FROM neurons WHERE remplace_par = ? AND supprime_le IS NULL ORDER BY id DESC');
      for (let file = [n.id]; file.length && anciennes.length < 30;) {
        const suite = file.flatMap((id) => avant.all(id) as Neurone[]);
        anciennes.push(...suite);
        file = suite.map((x) => x.id);
      }
      const evenements = (m.db.prepare(`SELECT id FROM events WHERE changements <> '[]'
        AND EXISTS (SELECT 1 FROM json_each(events.neurones) WHERE value = ?) ORDER BY id DESC LIMIT 20`).pluck().all(n.id) as number[])
        .map((id) => {
          const e = m.evenement(id)!, c = e.changements.find((x) => x.table === 'neurons' && x.id === n.id && x.avant);
          const change = c ? ['titre', 'contenu'].filter((k) => c.avant![k] !== c.apres![k]).map((k) => ({ champ: k, avant: String(c.avant![k]) })) : [];
          return { ...brefEvenement(e), change };
        });
      return { neurone: n, liens, anciennes: anciennes.map((a) => ({ ...bref(a), contenu: a.contenu, valide_du: a.valide_du })), evenements };
    },
    async chercher(p) {
      const q = String(p.question ?? '').trim().slice(0, 500);
      if (!q) return { resultats: [] };
      const { resultats, parSens } = await m.chercher(q);
      return { parSens, resultats: resultats.slice(0, 20).map((r) => ({ id: r.n.id, extrait: r.n.contenu.slice(0, 180) })) };
    },
    async ecrire(p) {
      const nom = String(p.outil);
      if (!ECRITURES.has(nom)) throw new ErreurOblivion('Action inconnue.');
      const outil = OUTILS[nom]!;
      const lu = outil.entree.safeParse(p.parametres ?? {});
      if (!lu.success) throw new ErreurOblivion(z.prettifyError(lu.error));
      const r = await outil.faire(m, MOI, lu.data);
      return { neurones: r.neurones, evenement: dernierEvenement() };
    },
    'jarvis-dire': (p) => { jarvis().demander(String(p.texte ?? '')); return {}; },
    'jarvis-repondre': (p) => { jarvis().repondre(String(p.id), p.accord === true, { voix: p.voix === true, tache: p.tache === true }); return {}; },
    'jarvis-arreter': async () => { await jarvis().arreter(); return {}; },
    'jarvis-nouveau': () => { jarvis().nouveau(); return {}; },
    'jarvis-dossier': (p) => { jarvis().choisirDossier(String(p.dossier ?? '')); return {}; },
    /** Charge l'oreille ; la réponse arrive quand elle est prête. */
    async 'jarvis-oreille'() { await oreille(); return {}; },
    async 'jarvis-ecouter'(p) {
      const b = Buffer.from(String(p.son ?? ''), 'base64');
      if (b.length < ECHANTILLONS / 2) return { texte: '' };
      if (b.length > 120 * ECHANTILLONS) throw new ErreurOblivion('Une minute au plus à la fois.');
      const son = Float32Array.from({ length: b.length >> 1 }, (_, i) => b.readInt16LE(i * 2) / 32768);
      return { texte: await (await oreille()).transcrire(son) };
    },
    async annuler(p) { await m.annuler(MOI, Number(p.id)); return { evenement: dernierEvenement() }; },
  };

  const flux = (req: IncomingMessage, res: ServerResponse) => {
    res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    const dire = (o: unknown) => res.write(JSON.stringify(o) + '\n');
    dire({ type: 'pret' });
    const fin = m.ecouter((e) => {
      const { neurones, synapses, tokens_memoire } = m.mesures();
      dire({
        type: 'evenement', evenement: brefEvenement(e), total: { neurones, synapses, tokens: tokens_memoire },
        neurones: e.neurones.flatMap((id) => m.neurone(id) ?? []).map(bref),
        // Une annulation ou un retrait touche aussi des liens absents de la liste principale.
        synapses: [...new Set([...e.synapses, ...e.changements.filter((c) => c.table === 'synapses').map((c) => c.id)])].flatMap((id) => synapse(id) ?? []).map(brefLien),
      });
    });
    const j = extras.jarvis, finJ = j?.ecouter((etat) => dire({ type: 'jarvis', etat }));
    if (j) dire({ type: 'jarvis', etat: j.etat() });
    const battement = setInterval(() => dire({ type: 'battement' }), 15_000);
    res.once('close', () => { fin(); finJ?.(); clearInterval(battement); });
  };

  return {
    nouveauCode(): string {
      const maintenant = Date.now();
      for (const [c, fin] of codes) if (fin < maintenant) codes.delete(c);
      const code = randomBytes(24).toString('hex');
      codes.set(code, maintenant + DUREE_CODE);
      return code;
    },
    fichier(chemin: string, res: ServerResponse): boolean {
      if (chemin === '/') { chemin = '/index.html'; fichiers = lister(); }
      const f = (fichiers ??= lister()).get(chemin);
      if (!f) {
        if (chemin !== '/index.html') return false;
        res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' }).end('L’interface n’est pas construite. Lance « npm run build » dans le dossier d’Oblivion.');
        return true;
      }
      res.writeHead(200, {
        'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
        'cache-control': chemin.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      }).end(readFileSync(f));
      return true;
    },
    async traiter(nom: string, req: IncomingMessage, res: ServerResponse, lire: Lire, envoyer: Envoyer): Promise<void> {
      if (req.method !== 'POST') return envoyer(405, { erreur: 'POST attendu.' });
      if (nom === 'entrer') {
        const code = String((await lire(req)).code ?? '');
        const fin = codes.get(code);
        codes.delete(code);
        return fin && fin > Date.now() ? envoyer(200, { cle }) : envoyer(401, { erreur: 'Ce lien a déjà servi ou a expiré.' });
      }
      const recu = Buffer.from(req.headers.authorization ?? '');
      if (recu.length !== attendu.length || !timingSafeEqual(recu, attendu)) return envoyer(401, { erreur: 'Navigateur inconnu.' });
      const p = await lire(req);
      if (nom === 'flux') return flux(req, res);
      if (!Object.hasOwn(actions, nom)) return envoyer(404, { erreur: 'Chemin inconnu.' });
      envoyer(200, await actions[nom]!(p));
    },
  };
}

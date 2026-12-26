#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { type Alerte, ErreurOblivion, heureLocale, type Evenement, type Memoire, type Sauvegarde } from '@oblivion/core';

const AIDE = `Oblivion, la mémoire de Claude

  installer [--appliquer]          prépare Claude Code et Claude Desktop
  mcp                              serveur MCP en stdio (lancé par Claude)
  ouvrir [--sans-navigateur]       ouvre le cerveau dans le navigateur
  serveur                          serveur local au premier plan
  arreter                          arrête le serveur local
  etat                             taille de la mémoire et tokens servis
  wake | recall "question"         ce que Claude reçoit
  journal [--limite 30]            dernières actions
  annuler <numéro>                 annule une action du journal
  exporter <fichier.json|.md>      export complet
  importer <fichier.json> [--remplacer]
  sauvegarder                      copie vérifiée, en plus de celle de chaque jour
  restaurer                        liste les sauvegardes
  restaurer <derniere|2026-12-26|fichier.db>

Données dans ~/.oblivion, ou dans OBLIVION_DOSSIER.`;

async function lireEntree(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const l: Buffer[] = [];
  for await (const m of process.stdin as AsyncIterable<Buffer>) l.push(m);
  return Buffer.concat(l).toString('utf8');
}

async function principal(): Promise<void> {
  const { positionals: [commande, ...reste], values } = parseArgs({
    allowPositionals: true,
    options: { appliquer: { type: 'boolean' }, remplacer: { type: 'boolean' }, 'sans-navigateur': { type: 'boolean' }, limite: { type: 'string' }, budget: { type: 'string' } },
  });
  // Imports à la demande : le relais MCP et le hook ne chargent que le nécessaire.
  const client = () => import('./client.js');
  const exigerArg = (quoi: string) => { if (!reste[0]) throw new ErreurOblivion(`Il manque ${quoi}.`); return reste[0]; };

  switch (commande) {
    case 'mcp': return (await import('./mcp.js')).lancerMcp();
    case 'serveur': return (await import('./serveur.js')).lancerServeur();
    case 'ouvrir': {
      const c = await client();
      const url = await c.adresseInterface();
      if (!values['sans-navigateur']) c.ouvrirNavigateur(url);
      return console.log(`Le cerveau est ici : ${url}\nCe lien marche une seule fois, pendant deux minutes. Ensuite, ce navigateur s'en souvient.`);
    }
    case 'installer': return console.log((await import('./installer.js')).installer(!!values.appliquer));
    case 'hook': {
      // Une panne d'Oblivion ne doit jamais gêner l'ouverture d'une session.
      try {
        const e = JSON.parse((await lireEntree()) || '{}') as { session_id?: string };
        console.log((await (await client()).appeler('wake', { session: e.session_id, client: 'claude-code' }, {})).texte);
      } catch (e) { console.log(`Oblivion indisponible : ${e instanceof Error ? e.message : String(e)}`); }
      return;
    }
    case 'wake': return console.log((await (await client()).appeler('wake', { auteur: 'moi' }, {})).texte);
    case 'recall': return console.log((await (await client()).appeler('recall', { auteur: 'moi' },
      { question: reste.length ? reste.join(' ') : exigerArg('la question'), ...(values.budget ? { budget_tokens: Number(values.budget) } : {}) })).texte);
    case 'arreter': {
      const c = await client();
      if (!(await c.sante())) return console.log('Le serveur ne tourne pas.');
      await c.admin('arreter');
      return console.log('Serveur arrêté.');
    }
    case 'etat': {
      const m = await (await client()).admin<ReturnType<Memoire['mesures']> & { sauvegarde: Sauvegarde | null; alerte: Alerte | null }>('mesures');
      console.log(`${m.neurones} neurones, ${m.synapses} synapses, ${m.historique} à l'historique, ${m.corbeille} à la corbeille`);
      console.log(`Mémoire entière : ~${m.tokens_memoire} tokens`);
      console.log(`Modèle : ${m.modele ?? (m.erreur_modele ? `indisponible (${m.erreur_modele})` : 'en cours de chargement')}`);
      console.log(`Dernière sauvegarde : ${m.sauvegarde ? `${m.sauvegarde.jour} ${m.sauvegarde.heure}` : 'aucune'}`);
      if (m.alerte) console.log(m.alerte.type === 'vide' ? 'Attention : la mémoire est vide, mais une sauvegarde existe. « restaurer derniere » la remet.' : `Attention : la dernière sauvegarde a échoué (${m.alerte.raison}).`);
      for (const s of m.sessions) console.log(`  ${heureLocale(s.dernier)}  ${(s.client ?? '?').padEnd(16)} ${String(s.appels).padStart(4)} appels  ~${s.tokens} tokens servis`);
      return;
    }
    case 'journal': {
      const j = await (await client()).admin<Evenement[]>('journal', { limite: values.limite });
      for (const e of j) console.log(`${String(e.id).padStart(5)}  ${heureLocale(e.le)}  ${e.action.padEnd(10)} ${e.resume}${e.annule_par ? '  [annulé]' : ''}`);
      return;
    }
    case 'annuler': await (await client()).admin('annuler', { id: Number(exigerArg('le numéro de l’action (voir journal)')) }); return console.log('Action annulée.');
    case 'exporter': {
      const f = exigerArg('le fichier de sortie');
      if (existsSync(f)) throw new ErreurOblivion(`${f} existe déjà. Choisis un autre nom.`);
      const md = f.endsWith('.md');
      const d = await (await client()).admin<unknown>('exporter', { format: md ? 'markdown' : 'json' });
      writeFileSync(f, md ? (d as string) : JSON.stringify(d, null, 1), { mode: 0o600 });
      return console.log(`Export écrit : ${f}`);
    }
    case 'importer': {
      const donnees = JSON.parse(readFileSync(exigerArg('le fichier JSON'), 'utf8')) as unknown;
      const r = await (await client()).admin<{ neurones: number; synapses: number; copie: string | null }>('importer', { donnees, remplacer: !!values.remplacer });
      return console.log(`${r.neurones} neurones et ${r.synapses} synapses importés.${r.copie ? ` Ancienne base : ${r.copie}` : ''}`);
    }
    case 'sauvegarder': {
      const { sauvegarde: s } = await (await client()).admin<{ sauvegarde: Sauvegarde | null }>('sauvegarder');
      return console.log(s ? `Sauvegarde vérifiée : ${s.fichier}` : 'La mémoire est vide : rien à sauvegarder.');
    }
    case 'restaurer': {
      const { restaurerBase, Sauvegardes } = await import('@oblivion/core');
      const { BASE, SAUVEGARDES } = await import('./chemins.js');
      const liste = new Sauvegardes(SAUVEGARDES).lister(), choix = reste[0];
      if (!choix) {
        for (const s of liste) console.log(`${s.jour} ${s.heure}  ${(s.taille / 1e6).toFixed(1).padStart(6)} Mo  ${s.nom}`);
        return console.log(liste.length ? '\nPour en remettre une : restaurer derniere, restaurer <date> ou restaurer <nom>.' : `Aucune sauvegarde dans ${SAUVEGARDES}.`);
      }
      const source = choix === 'derniere' ? liste[0]?.fichier : liste.find((s) => s.nom === choix || s.jour === choix)?.fichier ?? (existsSync(choix) ? choix : undefined);
      if (!source) throw new ErreurOblivion(`Aucune sauvegarde ne correspond à « ${choix} ». « restaurer » seul affiche la liste.`);
      const r = await (await client()).sansServeur(() => restaurerBase(source, BASE));
      return console.log(`Mémoire restaurée depuis ${source} : ${r.neurones} neurones, ${r.synapses} synapses.${r.ancienne ? `\nL’ancienne base est gardée ici : ${r.ancienne}` : ''}`);
    }
    default: console.log(AIDE); if (commande && commande !== 'aide') process.exitCode = 1;
  }
}

principal().catch((e: unknown) => {
  console.error(e instanceof ErreurOblivion ? e.message : e);
  process.exitCode = 1;
});

# Oblivion

Le second cerveau de Claude : une mémoire locale où il écrit ses souvenirs et leurs liens, puis va chercher seulement ce qui lui sert.

L'application montre cette mémoire comme un cerveau en 3D : une zone par type de souvenir, qui s'éclaire en direct quand Claude se souvient.

État : mémoire, outils MCP et interface 3D terminés. Restent la sauvegarde quotidienne, un démarrage plus simple sous Windows et le curseur temporel.

## Installer sous Windows 11

Il faut [Node.js](https://nodejs.org) 22.12 ou plus et Git. Dans PowerShell :

```powershell
git clone https://github.com/SyanCode/Oblivion.git
cd Oblivion
npm install
npm run build
npm run oblivion -- installer
```

La dernière commande montre ce qui changerait, sans rien modifier. Pour appliquer :

```powershell
node packages/server/dist/cli.js installer --appliquer
```

Elle ajoute un bloc à `~/.claude/CLAUDE.md`, un hook de début de session à `~/.claude/settings.json` et, si Claude Desktop est installé, le serveur dans sa configuration. Chaque fichier modifié est d'abord copié en `.avant-oblivion`. Elle affiche enfin la commande `claude mcp add` à lancer une fois pour Claude Code. Redémarre ensuite Claude Desktop.

Au premier lancement, le modèle de langue se télécharge (environ 200 Mo). En attendant, la recherche se fait par mots seuls.

### Texte à coller dans les préférences de l'app Claude

> J'ai une mémoire durable, Oblivion. Au début d'une conversation, appelle `wake`. Dès que j'évoque un projet, une personne ou une décision, appelle `recall` avant de me demander des explications. Enregistre de toi-même avec `remember` mes décisions et leurs raisons, mes préférences, les faits durables et les méthodes qui marchent, en les reliant à l'existant. Si une info change, utilise `revise`. Ignore le bavardage et n'enregistre jamais de secret.

## Ouvrir le cerveau

```powershell
npm run ouvrir
```

Le navigateur s'ouvre sur `http://127.0.0.1:4747` avec un lien valable une fois. Il reste relié ensuite. `Ctrl+K` cherche un souvenir, `Échap` remonte, « Voir en liste » donne tout au clavier sans la 3D. Chaque action faite depuis l'interface s'annule.

## Outils donnés à Claude

| Outil | Rôle |
|---|---|
| `wake` | Identité, préférences fortes, projets actifs. 600 tokens au plus |
| `recall` | Recherche par sens et par mots, puis le long des liens. 1 200 tokens par défaut |
| `open` | Un neurone en entier et ses voisins |
| `remember` | Crée des neurones et leurs liens, repère les doublons |
| `connect` | Crée, modifie ou retire un lien |
| `revise` | Corrige un neurone, ou le remplace en gardant l'ancien à l'historique |
| `forget` | Corbeille, restaurable |

## Commandes

`node packages/server/dist/cli.js` suivi de : `etat`, `journal`, `annuler <n°>`, `recall "question"`, `exporter <fichier.json ou .md>`, `importer <fichier.json> --remplacer`, `arreter`.

## Fonctionnement

Claude lance un relais MCP léger. Il transmet au serveur local unique, qu'il démarre au besoin et qui s'arrête après une heure sans demande. Le serveur n'écoute que sur `127.0.0.1` et exige un jeton local.

| Variable | Défaut |
|---|---|
| `OBLIVION_DOSSIER` | `~/.oblivion` (base, jeton, modèle, `serveur.log`) |
| `OBLIVION_PORT` | `4747` |
| `OBLIVION_MODELE` | `gemma` ; `e5-base` et `e5-small` sont moins bons en français |
| `OBLIVION_REPOS_MIN` | `60` ; `0` pour ne jamais s'arrêter |

Le modèle est [EmbeddingGemma](https://ai.google.dev/gemma/terms), soumis aux conditions d'utilisation de Gemma.

La détection de secrets repose sur des motifs : elle peut en laisser passer.

## Mesures

Dans un conteneur Linux à 4 cœurs, le 24 décembre 2026.

| Critère | Objectif | Mesuré |
|---|---|---|
| Bon neurone dans les 5 premiers, 50 questions, 83 neurones | 45 | 49 |
| Bon neurone en premier | | 45 |
| Questions sans réponse laissées vides | | 10 sur 10 |
| `recall` avec 5 000 neurones et 20 000 synapses | 300 ms | médiane 86 ms, p95 149 ms |

Question ratée : « Est-ce qu'on installe une bibliothèque pour ça ? », trop vague hors contexte. Les questions et la mémoire de test ont été écrites par la même main : l'usage réel sera plus dur. Les dix questions sans réponse ont servi à régler le seuil, leur score est donc optimiste.

Interface avec 5 000 neurones et 20 000 synapses, dans le même conteneur : prête en 7 s, 6 ms de calcul processeur par image. La fluidité sur une vraie carte graphique n'a pas été mesurée.

Les données d'anatomie viennent de FreeSurfer et de l'atlas ICBM ; leurs licences sont dans [LICENCES.txt](packages/app/anatomie/LICENCES.txt).

```bash
npm test
npm run eval
npm run perf
```

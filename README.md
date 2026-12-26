# Oblivion

Le second cerveau de Claude : une mémoire locale où il écrit ses souvenirs et leurs liens, puis va chercher seulement ce qui lui sert.

L'application montre cette mémoire comme un cerveau en 3D : une zone par type de souvenir, qui s'éclaire en direct quand Claude se souvient.

Jarvis, intégré à l'application, exécute des tâches sur l'ordinateur à la voix ou au clavier, avec cette mémoire.

État : mémoire, outils MCP, interface 3D, Jarvis et application de bureau écrits. À chaque envoi sur `main`, GitHub installe l'application sous Windows, l'ouvre et y fait travailler Jarvis au clavier et à la voix, face à un faux Claude local. Un vrai micro et la lecture en français restent à essayer. La mémoire est sauvegardée chaque jour. Le journal complet et le curseur temporel sont en place.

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

## Mettre à jour

Quitte Oblivion (clic droit sur l'icône près de l'horloge). Puis, dans le dossier du projet :

```powershell
node packages/server/dist/cli.js arreter
git pull
npm install
npm run build
```

Redémarre ensuite Claude Desktop. La mémoire est dans `~/.oblivion`, à part du code : une mise à jour n'y touche pas.

## Ouvrir l'application

```powershell
npm run app
```

Au premier lancement, Electron se télécharge (environ 120 Mo) et Oblivion s'ajoute au menu Démarrer. Fermer la fenêtre la range près de l'horloge ; un clic droit sur l'icône permet de lancer Oblivion au démarrage de Windows ou de le quitter. `Ctrl+Alt+J` appelle Jarvis depuis n'importe quel logiciel.

`npm run ouvrir` ouvre la même interface dans le navigateur, qui s'ouvre sur `http://127.0.0.1:4747` avec un lien valable une fois. Il reste relié ensuite. `Ctrl+K` cherche un souvenir, `Échap` remonte, « Voir en liste » donne tout au clavier sans la 3D. Chaque action faite depuis l'interface s'annule.

## Journal et curseur temporel

**Journal** montre tout ce que Claude a lu et écrit, par jour et par session, avec les tokens servis comparés à la taille de la mémoire. Chaque écriture s'y annule en un clic. Les 1 000 dernières actions s'y affichent ; l'export contient tout.

**Remonter le temps** (`T`) rouvre le cerveau tel qu'il était à la fin d'un jour passé : souvenirs, textes et liens d'alors, sans rien modifier. Une règle porte un trait par jour. Les flèches gauche et droite reculent et avancent d'un jour, `Page suiv.` et `Page préc.` de trente. **Rejouer** déroule toute la mémoire.

Le passé est relu dans le journal, qui garde l'avant et l'après de chaque écriture. Une seule chose y manque : le renforcement des liens par l'usage. La force d'un lien ancien peut donc être un peu sous-estimée.

## Jarvis

Jarvis pilote Claude Code avec le compte Claude déjà connecté sur l'ordinateur. Sinon, crée un jeton avec ton abonnement, puis range-le dans une variable Windows :

```powershell
claude setup-token
```

```powershell
[Environment]::SetEnvironmentVariable('CLAUDE_CODE_OAUTH_TOKEN', (Read-Host 'Jeton'), 'User')
```

Rouvre ensuite la session Windows. Oblivion n'enregistre pas ce jeton : Claude Code le lit dans la variable. Une clé `ANTHROPIC_API_KEY` présente est ignorée, pour ne pas être facturée à part. Cet usage est personnel : pour partager Oblivion, il faudrait une clé d'API.

- **Parler** (`Espace`) écoute une phrase. **Veille** écoute en continu et ne réagit qu'à « Jarvis » en début de phrase.
- La voix est transcrite sur l'ordinateur par Whisper (environ 250 Mo au premier usage). Le son n'est ni envoyé ni gardé ; le texte de la demande part chez Anthropic, comme dans Claude Code.
- Les réponses sont lues par une voix française de Windows, si elle est installée.
- Lire dans le dossier de travail, chercher sur le web et utiliser la mémoire se font sans demander, comme les commandes de simple lecture. Le reste attend un accord. Effacer, écraser, déplacer, envoyer sur internet, installer ou toucher au système demande un clic : un oui à la voix ne suffit pas.
- Le repérage des actions délicates repose sur des motifs : lis le détail affiché avant d'autoriser.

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

## Sauvegardes

Chaque jour où Oblivion tourne, il copie la mémoire dans `~/.oblivion/sauvegardes`, puis relit la copie en entier avant de la garder. Il conserve les 14 derniers jours et une copie par mois pendant un an. Un échec s'affiche à l'ouverture de l'application et dans `etat`.

```powershell
npm run oblivion -- restaurer
```

affiche la liste. Pour remettre la plus récente, ou celle d'un jour précis :

```powershell
npm run oblivion -- restaurer derniere
```

```powershell
npm run oblivion -- restaurer 2026-12-26
```

L'ancienne base est mise de côté, jamais effacée. Ce qui a été retenu après la copie n'est plus dans la mémoire restaurée.

Par défaut, les copies sont sur le même disque que la mémoire : elles ne protègent pas d'une panne de ce disque. Pour les placer ailleurs, règle `OBLIVION_SAUVEGARDES`, puis rouvre la session Windows. Elles ne sont pas chiffrées, et un souvenir retiré y reste jusqu'à ce qu'elles soient remplacées.

## Commandes

`node packages/server/dist/cli.js` suivi de : `etat`, `journal`, `annuler <n°>`, `recall "question"`, `exporter <fichier.json ou .md>`, `importer <fichier.json> --remplacer`, `sauvegarder`, `restaurer`, `arreter`.

## Fonctionnement

Claude lance un relais MCP léger. Il transmet au serveur local unique, qu'il démarre au besoin et qui s'arrête après une heure sans demande. Le serveur n'écoute que sur `127.0.0.1` et exige un jeton local.

| Variable | Défaut |
|---|---|
| `OBLIVION_DOSSIER` | `~/.oblivion` (base, jeton, modèle, `serveur.log`) |
| `OBLIVION_PORT` | `4747` |
| `OBLIVION_MODELE` | `gemma` ; `e5-base` et `e5-small` sont moins bons en français |
| `OBLIVION_VOIX` | `small` ; `base` est plus rapide et comprend moins bien |
| `OBLIVION_SAUVEGARDES` | `~/.oblivion/sauvegardes` |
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

Interface avec 5 000 neurones et 20 000 synapses, dans un conteneur du même type, le 26 décembre 2026 : prête en 7 s, 5 ms de calcul processeur par image. Changer de jour avec le curseur demande environ 30 ms au serveur et 85 ms à l'interface, après une première lecture du journal d'environ 100 ms. L'objectif de 60 images par seconde sur une RTX 2060 n'a pas été vérifié : le conteneur n'a pas de carte graphique. Si la carte ne suit pas, l'application dessine moins de pixels plutôt que moins d'images.

Les données d'anatomie viennent de FreeSurfer et de l'atlas ICBM ; leurs licences sont dans [LICENCES.txt](packages/app/anatomie/LICENCES.txt).

```bash
npm test
npm run eval
npm run perf
```

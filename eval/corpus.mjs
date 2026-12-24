// Mémoire fictive. Format : clé | zone | statut | titre | contenu | liens (type>clé, séparés par des virgules)
const brut = `
moi|tronc||Qui je suis|Camille Verdier, développeuse web indépendante à Nantes, travaille surtout seule.|
langue|tronc||Langue de travail|Échanger en français, garder le code et les commits en anglais.|
horaires|tronc||Rythme de travail|Travaille le matin de 7 h à 13 h. L'après-midi est réservé aux enfants.|
materiel|tronc||Machine principale|Portable Framework 13 sous Fedora, écran 27 pouces, clavier Bépo.|
fournil|prefrontal|actif|Projet Fournil|Site de commande en ligne pour la boulangerie de Marc. Catalogue terminé, le paiement reste à brancher. Ouverture visée mi-mars.|
sentier|prefrontal|actif|Projet Sentier|Application mobile de randonnée hors ligne. Les cartes se téléchargent, le suivi GPS consomme trop de batterie.|
atlas|prefrontal|en_pause|Projet Atlas|Tableau de bord énergie pour la mairie de Rezé. En attente du budget, rien à faire avant septembre.|
partition|prefrontal|termine|Projet Partition|Bibliothèque de partitions pour la chorale. Livré en juin, aucune maintenance prévue.|
ruche|prefrontal|actif|Projet Ruche|Capteurs de poids et de température pour les ruches de Hélène, avec alertes. Prototype posé sur deux ruches.|
f-stripe|prefrontal||Fournil : paiement par Stripe|Choix de Stripe plutôt que PayPal : frais plus clairs et remboursements partiels possibles.|fait_partie_de>fournil
f-retrait|prefrontal||Fournil : retrait en boutique seulement|Pas de livraison au lancement, Marc n'a personne pour conduire. À réétudier après l'été.|fait_partie_de>fournil,concerne>marc
f-astro|prefrontal||Fournil : site généré avec Astro|Astro retenu car les pages sont presque toutes statiques et le téléphone de Marc est lent.|fait_partie_de>fournil
f-stock|prefrontal||Fournil : stock compté par fournée|On ne suit pas chaque pain : Marc saisit une quantité par fournée, matin et soir.|fait_partie_de>fournil
s-flutter|prefrontal||Sentier : abandon de React Native pour Flutter|Le rendu des cartes saccadait avec React Native. Flutter tient la fluidité sur les vieux Android.|fait_partie_de>sentier
s-osm|prefrontal||Sentier : fonds de carte OpenStreetMap|Les cartes IGN coûtaient trop cher en usage mobile. OpenStreetMap suffit avec les courbes de niveau ajoutées.|fait_partie_de>sentier
s-prix|prefrontal||Sentier : achat unique à 9 euros|Pas d'abonnement : les randonneurs interrogés le refusent. Un seul achat débloque toutes les régions.|fait_partie_de>sentier
r-lora|prefrontal||Ruche : liaison LoRa|Le rucher n'a ni Wi-Fi ni 4G stable. LoRa porte jusqu'à la ferme et la pile tient un an.|fait_partie_de>ruche
r-pas-camera|prefrontal||Ruche : pas de caméra|Une caméra viderait la batterie en deux jours et Hélène n'en voit pas l'intérêt.|fait_partie_de>ruche
a-grafana|prefrontal||Atlas : Grafana plutôt que du sur mesure|La mairie veut modifier ses graphiques elle-même, sans repasser par moi.|fait_partie_de>atlas
objectif-an|prefrontal||Objectif de l'année|Tirer la moitié des revenus de produits à moi plutôt que de prestations.|
tarif|prefrontal||Tarif journalier|520 euros la journée depuis janvier, 450 pour les associations.|
refus-pub|prefrontal||Jamais de publicité dans mes produits|Refus de financer Sentier par la pub : contraire à l'idée d'une app calme.|concerne>sentier
ep-gps|hippocampe||Session batterie du 3 février|Mesuré 18 % de batterie par heure. Passer le GPS à un point toutes les 10 secondes descend à 7 %.|fait_partie_de>sentier
ep-marc|hippocampe||Appel avec Marc du 12 février|Marc veut pouvoir fermer les commandes en un clic les jours de panne de four.|fait_partie_de>fournil,concerne>marc
ep-panne|hippocampe||Panne du serveur du 20 janvier|Disque plein à cause des journaux de Docker. Deux heures d'arrêt, rotation des journaux ajoutée ensuite.|
ep-ruche|hippocampe||Pose des capteurs chez Hélène|Deux balances installées le 8 février. Le vent fausse la mesure de poids d'environ 300 grammes.|fait_partie_de>ruche,concerne>helene
ep-mairie|hippocampe||Réunion à la mairie de Rezé|Démonstration appréciée, mais le vote du budget est repoussé à la rentrée.|fait_partie_de>atlas
ep-conf|hippocampe||Conférence à Rennes|Présenté le travail hors ligne de Sentier devant 60 personnes. Deux contacts intéressés, dont une fédération.|concerne>sentier
ep-migration|hippocampe||Migration de la base de Fournil|Passage de SQLite à PostgreSQL le 1er février, sans perte, en vingt minutes.|fait_partie_de>fournil
ep-chorale|hippocampe||Livraison à la chorale|Remise du site des partitions le 14 juin, formation d'une heure pour deux bénévoles.|fait_partie_de>partition
ep-client|hippocampe||Refus du client immobilier|Mission déclinée en novembre : délais irréalistes et cahier des charges flou.|
wal|temporal||SQLite en mode WAL|Le mode WAL permet de lire pendant une écriture, mais ne fonctionne pas sur un partage réseau.|
tva|temporal||Seuil de TVA|Au-delà du seuil de franchise, la TVA s'applique dès le premier jour du dépassement.|
webp|temporal||Formats d'image|AVIF pèse environ 30 % de moins que WebP mais s'encode bien plus lentement.|
lora-debit|temporal||Limites de LoRa|Débit très faible et temps d'émission limité à 1 % : envoyer des messages courts et rares.|concerne>r-lora
abeilles|temporal||Essaimage des abeilles|Une chute brutale de poids au printemps signale souvent le départ d'un essaim.|concerne>ruche
osm-licence|temporal||Licence OpenStreetMap|Il faut citer les contributeurs sur chaque carte affichée, même hors ligne.|concerne>s-osm
rgpd-logs|temporal||Conservation des journaux|Les adresses IP des visiteurs sont gardées six mois au plus.|
index-pg|temporal||Index partiels PostgreSQL|Un index avec une clause WHERE réduit fortement la taille quand peu de lignes sont actives.|
http-cache|temporal||Cache des fichiers versionnés|Un fichier dont le nom contient une empreinte peut être mis en cache un an avec immutable.|
farine|temporal||Allergènes en boulangerie|Les quatorze allergènes doivent être affichés avant la commande, y compris en ligne.|concerne>fournil
gps-froid|temporal||Batterie par temps froid|Un téléphone perd vite en autonomie sous 0 °C : prévoir une marge de 30 %.|concerne>sentier
marc|parietal||Marc Aubin|Boulanger à Clisson, client de Fournil. Préfère le téléphone au mail, injoignable avant 11 h.|concerne>fournil
helene|parietal||Hélène Roy|Apicultrice près de Vertou, vingt ruches. Amie de longue date, projet fait contre du miel.|concerne>ruche
yanis|parietal||Yanis|Graphiste à Lyon. Fait les logos et les illustrations, compter deux semaines de délai.|
sofia|parietal||Sofia Lemaire|Comptable. Envoyer les factures avant le 5 du mois.|
nadia|parietal||Nadia Ferhat|Responsable énergie à la mairie de Rezé, interlocutrice d'Atlas.|concerne>atlas
paul|parietal||Paul|Frère de Camille, teste les versions de Sentier pendant ses sorties dans les Pyrénées.|concerne>sentier
ines|parietal||Inès|Ancienne collègue, experte Flutter. Répond volontiers aux questions précises, une fois par mois au plus.|concerne>s-flutter
proprio|parietal||Propriétaire du bureau|Madame Collet. Le bail du bureau se renouvelle en octobre.|
v-fournil|occipital||Charte de Fournil|Fond crème, brun croûte, titres en Recoleta. Photos du fournil réelles, aucune image de banque.|fait_partie_de>fournil
v-sentier|occipital||Style de Sentier|Vert mousse et gris ardoise, gros boutons utilisables avec des gants.|fait_partie_de>sentier
v-ref|occipital||Références d'interface|Aime la sobriété des guides de randonnée suisses et des instruments Braun.|
v-ruche|occipital||Logo de Ruche|Hexagone ouvert dessiné par Yanis, une seule couleur miel.|fait_partie_de>ruche,concerne>yanis
v-perso|occipital||Identité de mon site|Noir sur blanc, police Söhne, aucune animation.|
v-icones|occipital||Icônes|Jeu Phosphor en trait fin dans tous les projets.|
t-webhook|moteur|actif|Brancher les webhooks Stripe|Confirmer la commande seulement quand Stripe signale le paiement réussi.|fait_partie_de>fournil,dépend_de>f-stripe
t-allerg|moteur|actif|Saisir les allergènes des 40 produits|Marc doit envoyer la liste, relance prévue lundi.|fait_partie_de>fournil,concerne>marc
t-gps|moteur|actif|Adapter la fréquence GPS à la vitesse|Moins de points à l'arrêt, plus en descente. Suite de la mesure de batterie.|fait_partie_de>sentier,dépend_de>ep-gps
t-vent|moteur|actif|Filtrer l'effet du vent sur la balance|Moyenne glissante sur quinze minutes, à tester avec les relevés de février.|fait_partie_de>ruche,dépend_de>ep-ruche
t-store|moteur|actif|Préparer la fiche du Play Store|Captures, texte court et politique de confidentialité pour Sentier.|fait_partie_de>sentier
t-urssaf|moteur|actif|Déclaration URSSAF|À faire avant la fin du mois, chaque trimestre.|
t-logo|moteur|termine|Commander le logo de Ruche|Fait, livré par Yanis fin janvier.|fait_partie_de>ruche
t-bail|moteur|en_pause|Négocier le bail du bureau|Attendre septembre pour appeler Madame Collet.|concerne>proprio
c-deploy|cervelet||Déployer un site statique|Lancer npm run build puis rsync vers /var/www, et recharger nginx seulement si la configuration a changé.|
c-docker|cervelet||Nettoyer Docker quand le disque est plein|docker system prune puis vérifier la taille de /var/lib/docker/containers. La rotation des journaux évite la récidive.|concerne>ep-panne
c-dump|cervelet||Sauvegarder PostgreSQL|pg_dump au format custom chaque nuit, restauration essayée une fois par mois sur une base vide.|concerne>ep-migration
c-android|cervelet||Signer une version Android|flutter build appbundle avec le keystore rangé dans le gestionnaire de mots de passe.|concerne>sentier
c-lora|cervelet||Flasher un capteur LoRa|Maintenir BOOT, brancher l'USB, lancer esptool, puis relâcher après deux secondes.|fait_partie_de>ruche
c-facture|cervelet||Faire une facture|Dupliquer le modèle du mois, numéro à la suite, envoyer en PDF à Sofia et au client.|concerne>sofia
c-perf|cervelet||Trouver une requête lente|Activer pg_stat_statements, trier par temps total, puis EXPLAIN ANALYZE sur la première.|
c-cert|cervelet||Renouveler un certificat bloqué|Vérifier que le port 80 répond, puis certbot renew avec --force-renewal une seule fois.|
c-test|cervelet||Tester une app sans réseau|Mode avion, puis tuer l'app et la relancer : c'est là que les bugs de cache apparaissent.|concerne>sentier
c-git|cervelet||Annuler un commit déjà poussé|Utiliser git revert, jamais de push forcé sur la branche principale.|
p-tests|amygdale||Tests avant refactorisation|Refuse qu'on réorganise du code non couvert par des tests.|
p-court|amygdale||Réponses courtes|Veut la conclusion d'abord, puis les détails si elle les demande.|
p-dep|amygdale||Peu de dépendances|Préfère vingt lignes maison à un paquet de plus.|
p-violet|amygdale||Déteste les dégradés violets|Refuse le style générique des sites faits par IA : dégradés, cartes identiques, emojis.|
p-tail|amygdale||Pas de Tailwind|Écrit son CSS à la main, avec des variables.|
p-mail|amygdale||Ne jamais envoyer de mail à sa place|Rédiger un brouillon et attendre son accord.|
p-reunion|amygdale||Pas de réunion l'après-midi|Refuse les rendez-vous après 13 h, sauf urgence client.|concerne>horaires
p-cloud|amygdale||Hébergement en Europe|Refuse les hébergeurs américains pour les données des clients.|
p-sombre|amygdale||Éditeur en thème clair|Trouve les thèmes sombres fatigants en plein jour.|
`;
export const corpus = brut.trim().split('\n').map((l) => {
  const [cle, zone, statut, titre, contenu, liens] = l.split('|');
  return { cle, zone, statut: statut || undefined, titre, contenu, liens: (liens || '').split(',').filter(Boolean).map((x) => { const [type, vers] = x.split('>'); return { type, vers }; }) };
});
const q = (t) => t.trim().split('\n').map((l) => { const [question, cles] = l.split('|'); return { question, attendus: cles.split(',') }; });

// Réglage : sert à choisir le modèle et les poids. Jamais compté dans le score annoncé.
export const reglage = q(`
Pourquoi on n'a pas pris PayPal ?|f-stripe
comment on libère de la place sur le serveur|c-docker
Elle habite où et elle fait quoi dans la vie ?|moi
quelle techno pour l'app de rando|s-flutter
Qui s'occupe des dessins ?|yanis
combien je facture par jour|tarif
le client de la boulangerie est joignable quand ?|marc
que faire quand le https a expiré|c-cert
sur quoi avancer pour les ruches|t-vent
on peut livrer les clients à domicile ?|f-retrait
quelles couleurs pour le site du boulanger|v-fournil
est-ce que je peux proposer un call à 16h|p-reunion
revenir en arrière sur un commit publié|c-git
où en est le dossier de la mairie|atlas
j'ai le droit d'utiliser les cartes libres sans mention ?|osm-licence
ça s'est passé comment la conf|ep-conf
quel clavier et quel ordi|materiel
restaurer la base de données|c-dump
faut-il mettre de la pub|refus-pub
date limite pour les papiers de la comptable|sofia
`);
// Mesure : 50 questions, écrites avant le premier essai de réglage.
export const mesure = q(`
Où on en est sur Fournil ?|fournil
Il reste quoi à faire avant d'ouvrir la boutique du boulanger ?|t-webhook,t-allerg,fournil
Pourquoi a-t-on laissé tomber React Native ?|s-flutter
L'appli de marche vide le téléphone, on avait mesuré quoi ?|ep-gps
Comment les capteurs envoient leurs données sans internet ?|r-lora
Combien coûte l'application de randonnée ?|s-prix
Pourquoi pas les cartes de l'IGN ?|s-osm
On reprend le projet des abeilles, c'est quoi l'état ?|ruche
Est-ce que je peux utiliser Tailwind ici ?|p-tail
Quel ton et quelle longueur pour mes réponses ?|p-court
Je peux envoyer ce message au client directement ?|p-mail
Qui contacter à la mairie ?|nadia
Quelle est la procédure pour mettre un site en ligne ?|c-deploy
Le site est tombé en janvier, à cause de quoi ?|ep-panne
Comment on publie une nouvelle version sur Android ?|c-android
Quelle police pour les titres de la boulangerie ?|v-fournil
Quel jeu d'icônes utiliser ?|v-icones
Est-ce qu'on installe une bibliothèque pour ça ?|p-dep
Ma base est lente, par où commencer ?|c-perf
Marc avait demandé quoi au téléphone ?|ep-marc
Quand arrive l'argent pour le tableau de bord énergie ?|atlas,ep-mairie
La balance donne des poids bizarres, pourquoi ?|ep-ruche,t-vent
Comment savoir si une colonie est partie ?|abeilles
Où héberger les données des clients ?|p-cloud
En quelle langue j'écris les commits ?|langue
À quelle heure elle travaille ?|horaires
Qui peut m'aider sur Flutter ?|ines
Qui teste l'application en montagne ?|paul
Quel est le cap pour cette année côté revenus ?|objectif-an
Quel format d'image est le plus léger ?|webp
Combien de temps garder les logs avec les IP ?|rgpd-logs
Pourquoi Astro pour ce site ?|f-astro
Comment gère-t-on les quantités de pain disponibles ?|f-stock
A-t-on prévu de filmer les ruches ?|r-pas-camera
La chorale, c'est fini ou pas ?|partition
Que doit-on afficher sur les ingrédients avant l'achat ?|farine
Comment programmer un nouveau capteur ?|c-lora
Je dois payer mes cotisations quand ?|t-urssaf
Il se passe quoi quand le bail se termine ?|proprio,t-bail
Quelle ambiance visuelle elle aime ?|v-ref
Peut-on refactoriser ce module maintenant ?|p-tests
Quel style graphique éviter absolument ?|p-violet
Quelle base de données utilise la boulangerie maintenant ?|ep-migration
Pourquoi avoir dit non à l'agence immobilière ?|ep-client
Comment vérifier que l'app marche en mode avion ?|c-test
Quels textes préparer pour la publication sur le store ?|t-store
On peut lire la base pendant qu'un autre processus écrit ?|wal
Qui est Hélène ?|helene
Pourquoi la mairie n'a pas un outil développé sur mesure ?|a-grafana
Comment envoyer une facture ?|c-facture
`);
export const sansReponse = [
  'Quel est le nom de mon chien ?', 'Quelle recette de lasagnes je préfère ?', 'Quand part mon vol pour Tokyo ?',
  'Quel est le score du match de rugby ?', 'Comment accorder une guitare ?', 'Quelle voiture ai-je achetée ?',
  'Qui a gagné les élections au Brésil ?', 'Quel est mon groupe sanguin ?', 'Combien de calories dans un avocat ?', 'Quel film voir ce soir ?',
];
// [clé existante, titre, contenu, est-ce le même souvenir ?]
export const doublons = [
  ['f-stripe', 'Stripe choisi pour Fournil', 'Stripe a été préféré à PayPal : frais plus lisibles et remboursements partiels.', true],
  ['p-tail', 'Ne pas utiliser Tailwind', 'Elle écrit son CSS elle-même avec des variables, pas de Tailwind.', true],
  ['marc', 'Marc Aubin, boulanger', 'Boulanger à Clisson et client de Fournil. Préfère être appelé, pas avant 11 h.', true],
  ['c-git', 'Annuler un commit poussé', 'Passer par git revert, ne jamais forcer le push sur main.', true],
  ['tarif', 'Tarif à la journée', '520 euros par jour depuis janvier, 450 euros pour une association.', true],
  ['r-lora', 'LoRa pour Ruche', 'Pas de Wi-Fi ni de 4G au rucher : LoRa atteint la ferme et la pile dure un an.', true],
  ['langue', 'Français pour parler, anglais pour coder', 'Discuter en français ; code et commits en anglais.', true],
  ['s-prix', 'Prix de Sentier', 'Un seul achat à 9 euros pour toutes les régions, sans abonnement.', true],
  ['f-stripe', 'Fournil : commission de Stripe', 'Stripe prélève 1,5 % plus 25 centimes par paiement européen.', false],
  ['f-retrait', 'Fournil : horaires de retrait', 'Les commandes se retirent entre 7 h et 9 h ou après 16 h 30.', false],
  ['v-fournil', 'Charte de Sentier Pro', 'Fond blanc, orange vif, titres en Inter.', false],
  ['marc', 'Marc Lenoir', 'Photographe à Clisson, disponible le week-end.', false],
  ['c-dump', 'Restaurer PostgreSQL', 'pg_restore avec --clean sur une base vide, puis vérifier le nombre de lignes.', false],
  ['ruche', 'Projet Serre', 'Capteurs d’humidité et de température pour la serre de Paul, avec alertes.', false],
  ['s-osm', 'Sentier : relief depuis les données SRTM', 'Les courbes de niveau viennent des relevés SRTM, à 30 mètres de précision.', false],
  ['t-store', 'Préparer la fiche de l’App Store', 'Captures iPhone et texte court pour Sentier.', false],
];

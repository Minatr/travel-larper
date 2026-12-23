# CLAUDE.md — Travel Larper

## 1. Le projet en bref

- **Travel Larper** : application web pour préparer, vivre et faire le bilan de ses voyages, seul ou à plusieurs.
- **Accroche** : Avec l'appli, n'importe qui peut « larper » l'organisateur de voyage chevronné.
- **Double objectif** : un outil réellement utilisé pendant le voyage, et un projet portfolio solide.
- **Ambition** : usage personnel d'abord, ouvert à d'autres personnes sur validation d'un admin. Un éventuel aspect commercial ne viendra que très tard.

## 2. Principes directeurs

1. **Usage d'abord, commerce bien plus tard.**
2. **Coûts minimaux** : uniquement des API gratuites ; plus tard, un hébergement à petit prix (~5 €/mois) pour tout centraliser.
3. **Flexibilité maximale** : aucune règle imposée à l'utilisateur, des valeurs par défaut qu'il peut ignorer, et tout champ non essentiel reste optionnel.
4. **Saisie manuelle, aide automatique** : l'utilisateur ajoute ses lieux et ses estimations de prix ; les API servent à placer le pin et à estimer les trajets.
5. **Toutes les fonctionnalités sur toutes les plateformes** : tout doit être faisable sur ordinateur comme sur téléphone.
6. **Avancer petit à petit** : on construit une fonctionnalité à la fois et on n'anticipe pas trop (pas de routes, tables ou code d'exemple définis « au cas où »).

---

## 3. Fonctionnalités (décidées)

### Comptes et accès
- Inscription ouverte (e-mail + mot de passe). Un nouveau compte est **en attente** : il peut se connecter, mais ne peut rien faire tant qu'un admin ne l'a pas validé et voit un message l'invitant à patienter ou à contacter l'admin. Seule exception : il peut supprimer son inscription.
- **Sans compte, on peut déjà découvrir l'appli** : globe, carte et fiche d'un pays, `/status`, inscription et connexion sont publics. La connexion n'est demandée qu'au moment où elle devient nécessaire : enregistrer des données (lieux, voyages…) ou appeler une API externe **à quota ou payante**. Une route publique peut appeler une source sans quota ni risque de payer, à condition qu'un cache borne ses appels quel que soit le trafic et qu'elle ait sa propre limite par IP : c'est le cas du résumé Wikivoyage de la fiche pays. Côté backend, **toute route exige une session sauf celles listées dans `publicRoutes`** (`router.go`) : une route oubliée est fermée plutôt qu'ouverte, et un test vérifie que cette liste correspond aux routes sans `security` d'`openapi.yaml`. Sur une route publique, un cookie de session valide est lu pour savoir qui demande (comptage des appels aux API externes), sans jamais refuser la requête : cookie absent, expiré ou invalide, ou base injoignable, c'est un visiteur. Côté frontend, la page de connexion ramène à la page d'origine (`/login?redirect=…`, chemin du site uniquement) ; se déconnecter depuis une page qui exige un compte (admin, compte, profil) ramène au globe (`afterLogout`), ailleurs on reste sur place. Ouvertes depuis la carte d'un pays, les étiquettes (connexion, inscription, compte non actif) s'y posent par-dessus : la carte reste derrière, assombrie et inerte, sans vol du globe ni rechargement ; le pays d'origine voyage dans l'état du lien (`lib/authLinkState.ts`, toujours revérifié à la lecture) . Les pages réservées aux comptes actifs passent par le garde `RequireActiveAccount` (`routes.ts`) : un visiteur va à la connexion (puis revient), un compte en attente, refusé ou suspendu va à `/account`.
- **Un admin est un utilisateur avec des droits en plus** : il utilise toute l'appli comme n'importe quel compte et accède aussi au panneau d'administration (colonne `role` de `users` : `user` ou `admin`). Un seul compte par personne. Les comptes admin sont créés et supprimés à la main (`make create-admin`, `make delete-admin`), jamais via l'inscription ni l'API.
- **Échecs de connexion par compte** : après 10 échecs en une heure sur un même e-mail, quelle que soit l'IP, la connexion est refusée (`rate_limited`) jusqu'à la fin de l'heure, sans calculer le hash. Les e-mails inconnus sont comptés de la même façon, pour ne pas révéler quels comptes existent. Compteur en mémoire (un seul serveur). Un admin pourra débloquer un compte depuis le panneau d'administration.
- **Suppression de son compte** (`DELETE /account`, mot de passe demandé) : définitive, avec ses lieux, ses notes et ses sessions ; ses appels aux API externes restent comptés, sans lui. Possible pour un compte actif ou en attente ; un compte refusé ou suspendu reste, pour que la décision tienne (son e-mail reste pris), et un admin passe par `make delete-admin`.
- **Mot de passe** : changé depuis les Réglages, avec l'actuel et le nouveau tapé deux fois ; les autres sessions du compte sont fermées. Un mauvais mot de passe, ici comme pour la suppression, compte comme un échec de connexion sur le compte.
- Double authentification **obligatoire** pour ouvrir le panneau d'administration, par code TOTP (Microsoft Authenticator, Google Authenticator, Aegis…) : la session de l'appli ne change pas, mais l'accès au panneau dure 15 minutes fixes après la saisie du code. Le téléphone s'associe **uniquement sur le serveur** (`make create-admin`, `make reset-admin-2fa`), jamais depuis le site. Elle sera optionnelle plus tard pour les utilisateurs.
- « Connexion avec Google » : idée pour un avenir lointain.

### Panneau d'administration
- **Structure** : `/admin`, une barre de sections en texte (Aperçu, Comptes, API ; une section n'apparaît qu'une fois faite), la flèche de retour au globe, et l'écran du code posé sur le panneau scellé. Le panneau tient dans l'écran : seule la section défile (pour les comptes, seulement leur liste).
- **Aperçu** (page d'arrivée) : « À traiter » (comptes à valider, services avec 10 échecs ou plus en 24 h ; chaque ligne mène à sa section) et « Dernières 24 h », en deux groupes : comptes (inscriptions) et services externes (requêtes, part du cache, échecs). Les alertes, blocages et le journal viendront s'y ajouter.
- **Comptes** : valider, refuser, suspendre, remettre à zéro le plafond du jour d'un compte (pas de quota personnalisé par compte tant que l'appli reste à usage restreint). Les comptes admin apparaissent aussi, mais la seule action possible sur eux est de les débloquer ; le reste (suspendre, rôle…) se fait sur le serveur (`make create-admin`…). **Toute action qui donne un accès redemande le code TOTP juste avant** (valider un compte, débloquer un compte admin ou non, et plus tard augmenter un quota), par une route à part qui a la limite par IP des routes vérifiant un code ; celles qui en retirent un (refuser, suspendre) demandent seulement une confirmation.
- **Quotas des API** : les limites de chaque service (plafond par compte sur 24 h, par minute, par IP, ou aucune) passent par un seul mécanisme (`services/dailylimit.go` pour le plafond du jour) et seront réglables depuis le panneau ; en attendant, dans `internal/config`.
- **Consommation des API externes** : une carte par service, puis sa page de détail : requêtes par résultat (réussies, depuis le cache sans appel, freinées, échouées), évolution (courbe sur 24 h ou 30 jours, en tranches qui glissent depuis maintenant), échecs par type, temps de réponse, part des visiteurs. La jauge « requêtes vs quota » n'apparaît que pour un service qui publie un quota (le premier : OpenRouteService). Les services comptent en requêtes, pas en tokens. **Toute nouvelle API externe apparaît dans le panneau dès le ticket qui l'ajoute.**
- **Consommation par utilisateur** : tableau avec les requêtes du jour, des 7 et 30 derniers jours et le total, l'espace photo et les quotas. Il est triable, avec une mini-courbe et le détail par service.
- **Alertes** : pic inhabituel sur la dernière heure, quota à 80 %.
- **Blocage temporaire automatique et progressif** des comptes à l'activité douteuse : ralentissement, puis 15 min, 1 h, 24 h. L'utilisateur voit un message avec l'heure de fin ; l'admin reçoit une alerte et peut lever, prolonger ou suspendre. Les seuils sont réglables, avec un historique par compte. Les comptes admin suivent les mêmes règles : bloqués, ils perdent tout accès, panneau compris, et l'autre admin les débloque.
- **Journal des actions admin** (qui, quoi, quand).
- Alternative « pro » notée pour plus tard : Prometheus + Grafana.

### Profil
- **Passeport de compte** (ordinateur ; absent du panneau d'administration, dont l'en-tête occupe ce coin et ramène à l'appli) : la tranche d'un passeport dépasse du bord droit de l'écran, avec la photo (ou l'initiale). Survolée (après un court délai), cliquée ou ouverte au clavier, elle sort le passeport en entier, la tranche restant collée à son bord gauche, sur un fond assombri : nom, « Voyage depuis », bouton « Mon profil », puis Mes voyages, Mes lieux, Pays visités, Réglages, Administration (admin seulement) et Se déconnecter. Il se range quand la souris le quitte, sur Échap, sur un clic à côté ou une fois une ligne choisie. Sur téléphone, l'icône de compte mène directement au profil. Un compte non actif a le même passeport, avec une marque de son statut sur la photo et moins de lignes : un bouton vers sa page de statut, l'administration (admin) et la déconnexion ; sur téléphone, son icône mène à sa page de statut.
- **Page de profil** (`/profile`, comptes actifs) : un passeport ouvert posé de travers sur le fond sombre, couverture bleu nuit. Chaque rubrique (Aperçu, Voyages, Lieux, Pays, Réglages) ouvre sur une double page numérotée ; on en change par des intercalaires en carton qui dépassent de la tranche (en haut du livret sur téléphone, où une seule page s'affiche et où l'on glisse d'un onglet à l'autre). Sur ordinateur, changer de rubrique tourne la page, vers l'avant ou l'arrière selon l'ordre des onglets, avec une feuille blanche qui défile pour chaque onglet sauté (trois au plus) ; sur téléphone, les deux pages n'en font qu'une, sans numéro, et elle glisse simplement depuis le côté de l'onglet choisi ; aucune animation si le navigateur en demande moins. Le retour au globe est un onglet de la couverture bleu nuit, qui dépasse en haut à gauche du livret (sur téléphone, le premier des intercalaires, flèche seule). L'Aperçu montre la page d'identité (photo tamponnée, nom, qu'un crayon à côté permet de changer sur place avec les règles de l'inscription, « Voyage depuis » ; sur ordinateur seulement, numéro de passeport, langue, signature en code-barres et lignes lisibles par machine), puis le prochain départ (en attente des voyages) et « En chiffres » : voyages, lieux et pays visités, en volets de tableau d'aéroport (un volet par chiffre, deux au moins), tirés de la bibliothèque et non cliquables. **Lieux** : le registre de toute la bibliothèque (`GET /places` sans pays), regroupé par pays (ou trié par nom, ou les plus récents d'abord), avec une recherche (nom, ville, adresse, sans tenir compte des accents) et des filtres (pays, catégories, « à faire absolument », « cacher les visités ») ; une ligne par lieu, sa case pour le cocher visité, et son nom qui l'ouvre sur la carte de son pays après confirmation (`/countries/<code>?place=<id>`). Sur ordinateur, des lignes de hauteur fixe remplissent la page de gauche puis celle de droite, et « Page suivante » tourne la page comme un intercalaire (le pays continué reprend son intertitre) ; les numéros de page restent ceux de l'onglet, le registre compte ses doubles pages à part (« 2 / 3 ») ; sur téléphone, la liste défile. **Pays**, tiré de la bibliothèque (rien n'est stocké à part) : un pays est **visité** si l'un de ses lieux est coché visité, **à visiter** s'il n'a que des lieux non visités ; on ne marque pas un pays à la main. À gauche, une carte du monde à plat (SVG tiré des formes du globe, projection Natural Earth, sans MapLibre) où les pays visités sont pleins et ceux à visiter hachurés ; une image, pas une porte d'entrée (le globe ouvre les pays). À droite, le registre : les pays visités puis ceux à visiter, triés par nom ou par nombre de lieux, chacun avec son drapeau, ses lieux visités et son nom qui ouvre sa carte après confirmation. Les Réglages : la langue (enregistrée dès qu'on la choisit), l'e-mail, le changement de mot de passe (un bouton, qui ouvre le formulaire), l'administration (admin), la déconnexion et la suppression du compte (pas pour un admin). **Photo de profil** : changée depuis l'Aperçu, par un bouton appareil photo dans un coin de la photo ; on choisit une image puis on la cadre dans le carré (glisser, flèches du clavier, zoom), ou on retire la photo. Le navigateur l'envoie en JPEG carré de 512 px (un fond transparent devient couleur papier, le JPEG n'ayant pas de transparence) ; le serveur la décode et la réencode (plus aucune métadonnée, GPS compris), la garde sur R2 (`avatars/<compte>/<photo>.jpg`, l'ancienne supprimée) et la sert lui-même, à une adresse qui change avec la photo (cache du navigateur sans fin). Elle remplace l'initiale partout (Aperçu, passeport de compte, icône sur téléphone). R2 ne sait pas se plafonner : au-delà de 9 Go de photos, l'appli refuse les nouvelles ; le panneau admin montre une jauge du stockage utilisé sur cette limite (carte de R2 et sa page) et avertit dès 80 %. « Voyage depuis » est la date de la première validation du compte (`users.activated_at`, la création pour un admin), qui ne bouge pas après une suspension.

### Voyages solo et partagés
- Un voyage = destination (pays ou ville), dates optionnelles, membres, sélection de lieux, itinéraire, dépenses.
- Solo (un membre) ou partagé : on invite d'autres comptes, et tous les membres voient et modifient lieux, itinéraire, estimations et dépenses.
- **Bibliothèque** : tous les lieux d'un utilisateur, tous voyages confondus. Hors voyage, la carte affiche la bibliothèque. Dans un voyage, elle n'affiche que les lieux du voyage, avec un bouton « afficher aussi ma bibliothèque ».
- Un lieu peut appartenir à plusieurs voyages. Dans un voyage partagé, on ne voit pas le reste de la bibliothèque des autres membres.
- Filtre « voyages solo / partagés ».

### Globe 3D et cartes
- Globe 3D : au survol, le pays se soulève en turquoise (couleur de sélection) ; un clic ouvre le pays (sur écran tactile, un panneau de confirmation d'abord). La recherche de pays est une alternative. Version allégée sur téléphone.
- Au clic : zoom, puis carte 2D détaillée où vivent les lieux. Ouvert depuis son adresse (rechargement, lien), un pays s'affiche sans globe : le fond sombre de la carte tout de suite, la carte en fondu, et le globe construit dessous une fois la carte affichée, pour le retour. On ne change de pays depuis la carte que pour un lieu là-bas (TL-89) : un point posé chez un voisin (« Ouvrir sa carte », le lieu en cours suit) ou un résultat de recherche d'un autre pays (après confirmation) ; la même carte glisse vers le nouveau pays, sans recharger, et « Précédent » ramène au pays d'avant. Le globe reste le seul moyen de circuler librement. Les noms des pays voisins s'affichent, discrets, sur leur terre assombrie.
- **Territoires lointains** (`frontend/src/lib/territories.ts`, liste décidée pays par pays) : un territoire habité à plus de 300 km du territoire principal est un **encart** (carte d'embarquement en bas de la carte du pays : silhouette du territoire, nom et distance à vol d'oiseau depuis le lieu affiché, capitale ou territoire ; un clic y fait glisser la carte, `?territory=<id>` dans l'adresse ; sur ordinateur, dans un tiroir sombre flottant en bas à gauche, que son onglet « Territoires lointains » replie jusqu'à l'onglet seul, choix mémorisé dans le navigateur ; sur téléphone, dans l'onglet « Territoires » du tiroir de la fiche pays) ; un territoire inhabité ou fermé aux voyageurs est **ignoré : il n'est pas dessiné** et ne compte pas dans le cadrage. Le reste est cadré avec le pays. Les États archipels suivent la même règle : le cadre autour du groupe de la capitale, les groupes éloignés en encarts (Kiribati : îles de la Ligne et Phoenix ; Micronésie : Yap, Chuuk, Kosrae ; Fidji : Rotuma ; Tonga : Niuas). Zoomé loin, la côte du pays est soulignée de quelques pixels, pour qu'un atoll reste visible. Depuis le globe, survoler, cliquer ou chercher un territoire (« Guyane ») ouvre le pays directement sur lui. **Retour au globe** : il part de la vue actuelle de la carte et recule au-dessus du lieu affiché (le pays, ou le territoire où la page a fini), d'autant plus que le lieu est petit (`returnZoom` dans `globeFlight.ts`) : un micro-État reste visible au milieu de sa région, la France recule de deux niveaux, la Russie un peu, un petit pays ne finit jamais plus loin qu'un grand, et pas plus loin que le globe entier (au demi-niveau près : le retour recule toujours d'au moins un demi-niveau).

### Fiche pays
- Un panneau crème sur la carte du pays : retour au globe, drapeau, nom, puis les infos. Une fois la carte déplacée ou zoomée, une pastille « Recadrer » apparaît en bas à droite de la carte (au-dessus du tiroir sur téléphone) et ramène la vue d'ensemble du pays ou du territoire affiché. En haut à gauche sur ordinateur ; sur téléphone, un tiroir en bas, replié jusqu'à l'essentiel, avec des onglets « Aperçu » et « Territoires » (et plus tard les lieux).
- Automatique : drapeau (`flag-icons`), monnaie et langues (instantané versionné, `make country-data`), résumé Wikivoyage (en direct, mis en cache par le backend, sans repli sur une autre langue).
- Manuelle : « Mes notes », une note libre et privée par utilisateur et par pays (moyens de transport, prix constatés ou estimés, conseils), dans l'Aperçu, enregistrée automatiquement. Un visiteur est invité à se connecter. Il n'y a pas de barème de coûts.

### Lieux
- Ajout **manuel** uniquement, aucun lieu affiché par défaut.
- Trois façons d'ajouter : recherche par nom ou adresse (autocomplétion), lien Google Maps collé, clic sur la carte. Le **pin reste toujours déplaçable** pour confirmer la position.
- **Recherche** : une barre sur la carte du pays trouve d'abord ses propres lieux, puis de nouveaux lieux en ligne (Photon, dès 3 lettres, autour du centre de la carte) ; ceux d'un autre pays sont affichés à part, et en choisir un ouvre son pays après confirmation. Un lien Google Maps collé dans la barre est reconnu (lien court du bouton « Partager », lien long, pin posé) et donne une seule proposition. Un lieu a une **adresse** optionnelle : celle du lieu trouvé, ou l'adresse postale la plus proche du pin (100 m), numéro placé selon l'usage du pays.
- Obligatoire : nom, position, catégorie. Optionnel : « à faire absolument » (« must-do », une étoile ; sans elle, le lieu compte comme « peut-être »), prix estimé, moyens de paiement (carte, liquide), horaires, site web, téléphone, notes, photos, statut « visité » + note.
- **Infos d'OpenStreetMap** : pour un lieu venu de la recherche ou d'un lien, le formulaire propose dans un encadré ce qu'OSM connaît (site, téléphone, gratuité, moyens de paiement) ; « Tout utiliser » ne remplit que les champs vides, rien n'est pré-rempli d'office. Les horaires sont cherchés après l'ajout, avec la date de leur dernière vérification dans OSM.
- Horaires : simple information (OSM ou saisie), utilisée seulement pour alerter si un lieu risque d'être fermé. Une semaine type, ou une semaine par saison quand OSM en donne plusieurs (`Oct-May …; Jun-Sep …`) : la fiche montre la saison du jour et permet de voir les autres. La saisie à la main reste une seule semaine.
- **Filtres** (bouton « Filtrer » de l'onglet Lieux) : catégories, « à faire absolument » et « cacher les visités », appliqués à la liste comme à la carte ; sur ordinateur, « seulement la zone visible » (à droite du panneau), qui ne touche que la liste et suit la carte à la fin de chaque déplacement. Le lieu ouvert reste affiché, et les filtres repartent de zéro à chaque pays.
- **Tri** de la liste : par défaut (« à faire absolument » d'abord, puis l'ordre d'ajout), par nom (retenu dans le navigateur), les plus proches de moi (géolocalisation du navigateur) d'un point choisi sur la carte (repère turquoise déplaçable) ou d'un de ses lieux (choisi dans le menu, la carte se centre dessus), avec la distance à vol d'oiseau.
- **Y aller** et **Explorer autour**, dans la fiche d'un lieu : des liens Google Maps (gratuits, sans API ni clé, nouvel onglet ou appli sur téléphone). « Y aller » ouvre l'itinéraire vers les coordonnées du lieu ; « Explorer autour » déplie huit pastilles (restaurants, cafés, bars, supermarchés, pharmacies, distributeurs, musées, parcs), chacune ouvrant sa recherche centrée sur le lieu (`/maps/search/<terme>/@<lat>,<lon>,15z`, forme non documentée), Google Maps ne cherchant qu'un texte à la fois.

### Planner d'activités (à l'échelle d'une ville)
- **Pas de planning à l'heure** (abandonné : il faudrait des durées et des horaires qu'on n'a pas).
- L'utilisateur choisit les lieux et un **nombre d'activités par jour** ; l'algorithme forme des **groupes de lieux géographiquement proches** (un groupe = une journée).
- **Plusieurs propositions** (2 ou 3 regroupements) à chaque requête ; l'utilisateur en choisit une puis la retouche par glisser-déposer.
- Contraintes optionnelles : les lieux « à faire absolument » avant les autres, épingler un lieu à un jour, garder deux lieux ensemble. Le nombre de jours est choisi ou calculé.
- Ordre conseillé dans la journée : chemin le plus court + règle souple par catégorie (visites en journée, restos aux heures des repas, clubs en fin de soirée).
- Moyens de transport suggérés entre deux activités (pied, transports, vélo, taxi) avec durée et coût. Préférences : modes autorisés, distance de marche maximale par jour.
- Indicateurs par journée : distance, temps de trajet, alerte de fermeture.
- Les formats courts (week-end) sont aussi bien gérés.
- Algorithme envisagé : k-means équilibré (groupes de taille N), plusieurs départs pour proposer des options, ordre par plus proche voisin + 2-opt ; on ne demande les vrais temps de trajet que pour l'ordre final.
- Trajets entre villes (trains, bus, ferries) : plus tard.

### Budget et dépenses
- Estimations de prix saisies par l'utilisateur (repas, trajet, nuit…) au niveau du pays ou du voyage ; un prix précis sur un lieu remplace l'estimation.
- Estimation possible à partir d'un ancien voyage dans le même pays.
- Coût estimé ventilé par jour, par catégorie et par lieu.
- Dépenses réelles : montant, devise, catégorie, jour, payeur, lieu optionnel. Catégories : repas, logement, transport, activités, sorties, courses, autre.
- **Filtres par catégorie et/ou par jour** partout.
- Partage façon **Tricount** (qui doit combien à qui).
- Multi-devises : devise d'origine + taux du jour ; **devise d'affichage configurable** en un clic.
- **Plafond de budget optionnel** par voyage. Avec plafond : « tu dépasses de 20 % sur les repas, il te reste 35 €/jour ». Sans plafond : « à ce rythme, le voyage coûtera 470 € ».

### Bilan financier
- Dépense moyenne par jour et par personne ; écart estimé/réel par catégorie et catégorie qui dérape le plus ; coût moyen par activité ; graphique des dépenses par jour (filtrable) ; comparaison avec les voyages précédents, dans le même pays et entre pays (« en Espagne 30 €/jour en repas, en Italie 45 €/jour »).

### Album photo partagé
- Un album par voyage, alimenté par tous les membres ; une photo peut être rattachée à un jour ou à un lieu.
- Compression dans le navigateur avant envoi (WebP/AVIF, ~2000 px, 300-500 Ko) + miniatures.
- La compression est irréversible : par défaut, seule la version compressée est envoyée (les originaux restent dans Google Photos ou iCloud). Une option « garder l'original », par photo ou par album, compte dans le quota.
- Stockage sur Cloudflare R2 (10 Go gratuits, sans frais de téléchargement). Les métadonnées GPS sont supprimées.

### Langue
- Anglais par défaut, français disponible. **Aucun texte affiché en dur** : tout passe par react-i18next.
- Les textes sont dans `frontend/src/i18n/locales/en.json` (la référence) et `fr.json`, rangés par écran (`health.title`, `notFound.message`…). Chaque nouveau texte est ajouté **dans les deux langues** : un test vérifie que les deux fichiers ont les mêmes clés, et les clés sont typées (une clé inexistante ne compile pas). **Pas de sélecteur de langue à l'écran** : un visiteur a la langue de son navigateur, avec repli sur l'anglais ; un utilisateur connecté la choisit dans les Réglages de son profil (`users.language`), et elle remplace celle du navigateur dès qu'il est connu (au chargement comme à la connexion) ; à la déconnexion, on revient à celle du navigateur.
- **Tutoiement** dans tous les textes français : interface, erreurs et e-mails.

---

## 4. Stack technique

| Couche | Choix |
| --- | --- |
| Frontend | React + TypeScript + Vite (SPA, installable en PWA) |
| Style | Tailwind CSS + shadcn/ui (Radix) ; icônes Lucide (`lucide-react`) |
| Traduction | react-i18next (anglais par défaut, français) |
| Navigation | React Router |
| Carte 2D | MapLibre GL + tuiles OpenFreeMap |
| Globe | MapLibre seul d'abord (globe natif depuis la v5) ; repli : react-globe.gl |
| Backend | Go, architecture **MVC + couche services** ; chi, sqlc, pgx |
| Base de données | PostgreSQL 17 + PostGIS 3 : image maison `db/Dockerfile` (`postgres:17` + paquet PGDG `postgresql-17-postgis-3`), compatible amd64 et arm64. `postgis/postgis` écartée car publiée en amd64 seulement (la CI, en amd64, l'utilise quand même). L'extension est créée dans le schéma `public` par la migration des lieux, pour que chaque schéma la trouve (les tests en utilisent un chacun). |
| Contrat d'API | OpenAPI (`api/openapi.yaml`), écrit **avant** le code ; types générés avec oapi-codegen (Go) et openapi-typescript (TS) |
| Auth | Maison : argon2id + sessions côté serveur |
| Hébergement (plus tard) | VPS ~5 €/mois (Hetzner), Docker Compose, reverse proxy à choisir (Caddy, Nginx ou Traefik) ; photos et sauvegardes sur R2 |

SQLite et MongoDB ont été écartés. Le module Go sera `github.com/Minatr/travel-larper/backend`.

### Services externes (tous gratuits, aucune API Google payante)

| Besoin | Source |
| --- | --- |
| Infos pays | REST Countries (monnaies et langues, par `make country-data` : forfait gratuit de 1 000 requêtes par mois), Wikidata (titres des articles), Wikivoyage (résumé, en direct) |
| Frontières (globe et cartes) | Natural Earth (GeoJSON) : 1:110m + petits pays et îles manquantes (20 km² ou plus) du 1:50m pour le globe, 1:10m pays par pays pour la carte d'un pays ; frontières alignées sur Google Maps (Sahara occidental séparé, Crimée en Ukraine, Somaliland et Chypre du Nord rattachés). Masque de la carte d'un pays : frontières d'OpenStreetMap avec les eaux territoriales (geo-maps, précises à 10 m, simplifiées à 40 m sauf pour les pays de moins d'un degré), les mêmes que les tuiles ; Natural Earth là où elles s'écartent de Google Maps (Maroc avec le Sahara occidental, Russie avec la Crimée). Micro-États (Andorre, Liechtenstein, Monaco, Saint-Marin, Vatican, `src/lib/microstates.ts`) : sur le globe, forme OpenStreetMap terre seule simplifiée en polygone d'une dizaine de points comme les pays voisins (bien placée, contrairement au 1:50m), dessinée au-dessus de leurs frontières, et cadrés de près (2 km au minimum, 20 km pour les autres pays) |
| Géocodage | Photon (instance publique de komoot, sans clé) : recherche de lieux et adresse sous un pin ; 500 requêtes par compte sur 24 h, 60 par minute, cache 7 jours |
| Horaires et infos pratiques d'un lieu | OpenStreetMap via Nominatim (`lookup` avec `extratags` : horaires, site, téléphone, gratuité, paiement ; 1 requête/s, cache 7 jours) ou saisie |
| Trajets pied/vélo/voiture | OpenRouteService |
| Transports en commun | Transitous (couverture variable selon les pays) |
| Taux de change | Frankfurter (BCE) |
| Carte d'un pays | Tuiles vectorielles OpenFreeMap (style sombre recoloré), sans clé |
| Lien Google Maps collé | Lu dans le lien ; pour un lien court, le serveur lit seulement la redirection de Google (sans API) : 100 liens courts par compte sur 24 h, 60 par minute, cache 30 jours ; catégorie et adresse par Photon |
| Explorer autour | Liens Google Maps (sans API) |
| Photos | Cloudflare R2 (API S3, `minio-go`) : un bucket et une clé par environnement (`travel-larper-dev`, `travel-larper-prod`) ; photos de profil pour l'instant, servies par le backend |

Pour les pays à alphabet non latin, on privilégie la recherche par nom et le lien Google Maps.

---

## 5. Architecture et arborescence

```
travel-larper/
├── api/openapi.yaml          # contrat d'API (source de vérité)
├── backend/
│   ├── cmd/server/           # point d'entrée (main)
│   ├── internal/
│   │   ├── config/           # lecture des variables d'environnement
│   │   ├── router/           # déclaration des routes (chi)
│   │   ├── middleware/       # auth, limitation de débit, logs, en-têtes de sécurité
│   │   ├── controllers/      # HTTP : lit la requête, appelle un service, renvoie une vue
│   │   ├── services/         # logique métier, ne connaît pas HTTP
│   │   ├── models/           # données + accès base (code sqlc)
│   │   ├── views/            # mise en forme du JSON de réponse
│   │   └── db/               # connexion pgx, transactions
│   ├── queries/              # requêtes SQL pour sqlc
│   └── migrations/           # migrations SQL versionnées
├── frontend/
│   ├── public/geo/           # formes des pays (versionnées) : countries.json pour le globe ; maps/<CODE>.json (cadre, zone des noms, vignettes), <CODE>.islands.json (côte) et <CODE>.mask.json (masque) pour la carte d'un pays, préparés au make geo (scripts/build-country-maps.mjs, à partir des formes détaillées et des frontières que build-country-shapes.mjs et build-country-borders.mjs écrivent dans data/geo/, non versionné)
│   ├── scripts/              # scripts de préparation des données
│   └── src/{pages,components,hooks,services,models,i18n}/
└── data/{geo,reference,seeds}/   # GeoJSON (non versionné), données de référence, jeux de test
```

### Règles MVC (strictes)
- Un **contrôleur ne parle jamais directement à la base** : il appelle un service.
- Un **service** contient la logique métier et **ne connaît pas HTTP** (pas de `http.Request`, pas de codes de statut).
- Un **modèle** = données + accès base.
- Une **vue** = mise en forme du JSON. **Rien de privé ne sort d'une vue** (hash de mot de passe, jetons, données d'autres utilisateurs…) : on construit explicitement la réponse, on ne sérialise jamais un modèle tel quel.
- Côté React : `models/` = types, `pages/` et `components/` = vues, `hooks/` = contrôleurs, `services/` = appels à l'API.

### Conventions de données
- **UUID** pour tous les identifiants.
- **Dates en UTC** en base et dans l'API ; conversion en heure locale uniquement à l'affichage.
- **Montants en centimes entiers (`int64`) + code devise ISO 4217. Jamais de float** pour de l'argent (0.1 + 0.2 = 0.30000000000000004, et les erreurs s'accumulent sur les soldes Tricount).
- Les routes et les tables sont définies **dans le ticket qui en a besoin**, jamais à l'avance.
- Tables prévues, créées au fil des tickets : `users`, `sessions`, `country_notes`, `trips`, `trip_members`, `places`, `trip_places`, `audit_log`, `api_calls` (agrégée par jour après 30 jours) ; `categories` et `geocode_cache` sont optionnelles (liste dans le code et cache mémoire au début).

---

## 6. Sécurité (non négociable)

- Mots de passe hachés en **argon2id**. Sessions en cookie **httpOnly, Secure, SameSite** (protection CSRF), stockées côté serveur pour pouvoir les couper : jeton aléatoire dont seul le SHA-256 est en base, session glissante (14 jours sans activité par défaut), `Secure` en production seulement (le dev local tourne en HTTP). Mauvais e-mail et mauvais mot de passe donnent la même erreur, en temps comparable.
- **Vérifier à chaque requête que l'utilisateur est membre du voyage.** Un voyage auquel on n'appartient pas renvoie **la même erreur qu'un voyage inexistant** (404), pour ne rien révéler.
- Limitation des requêtes par utilisateur et par IP, renforcée sur la connexion, l'inscription et les routes qui appellent des API externes. Quotas par utilisateur, cache serveur, file d'attente pour les services limités.
- **Clés API uniquement côté serveur**, secrets en variables d'environnement. **Jamais de secret dans le code ni dans Git** (`.env` est ignoré ; `.env.example` ne contient que des valeurs factices).
- **Un secret ne s'affiche jamais** : tout secret ajouté à la configuration (clé, mot de passe) est masqué quand elle est affichée (méthode `String()`, comme `R2Settings`), pour qu'aucun log, erreur ou test en échec ne le montre ; et le test de la configuration vide sa variable, pour que les vraies valeurs de `.env`, chargées par `make test`, ne changent rien.
- HTTPS, en-têtes CSP et HSTS. Validation de **toutes** les entrées et des fichiers photo (type réel, taille).
- Requêtes SQL **toujours paramétrées** (sqlc) : jamais de concaténation de chaînes dans du SQL.
- Sauvegardes automatiques (base + photos) avec tests de restauration.
- Analyse des dépendances : Dependabot, govulncheck, npm audit.
- Bonus non prioritaire : chiffrement de quelques champs sensibles. Pas de chiffrement de bout en bout (incompatible avec le partage et le planner).

---

## 7. Règles de code

### Général
- **Code, noms, commentaires, commits et messages de log en anglais.** Textes affichés à l'utilisateur via i18n (anglais par défaut, français disponible). Documentation du projet (README, ce fichier, PR) en français.
- Respecter `.editorconfig` : UTF-8, fins de ligne LF, 2 espaces (tabulations pour Go et Makefile), retour à la ligne final.
- **120 caractères par ligne au maximum**, partout (une tabulation compte pour 4). Prettier et golines coupent le code au `make format` ; les commentaires se coupent à la main à 120 (Prettier ne les touche pas ; `lll` les signale en Go, la règle ESLint `@stylistic/max-len` en TypeScript). Seules exceptions : ce qu'on ne peut pas couper sans changer le code (classes Tailwind, URL, commandes shell).
- Des noms explicites plutôt que des abréviations ; des fonctions courtes qui font une seule chose.
- **Pas de code mort ni de code commenté** : Git garde l'historique.
- **Pas de `TODO` orphelin** : toujours lié à un ticket, par exemple `// TODO(TL-12): handle expired invitations`.
- Pas de nombre ou de chaîne « magique » : les extraire en constantes nommées.
- **Valeurs de réglage regroupées** (délais, limites, tailles) : côté backend, elles vivent dans `internal/config` (valeur par défaut en constante, surchargeable par variable d'environnement si utile), pas dans le code qui les utilise. Quand un fichier de constantes grossit, le découper par thème (ex. `config/server.go`, `config/limits.go`).
- Ne pas ajouter de dépendance sans raison : la justifier dans la PR.
- **Suivre les ressources** : un ticket qui ajoute un cache en mémoire, une table ou des fichiers (statiques, photos) met à jour `docs/ressources.md` (où, borne, taille au pire), pour dimensionner le serveur au déploiement sans surprise.

### Commentaires
- **Tout ce qui est exporté est commenté** : en Go, le commentaire commence par le nom de l'élément (`// TripService manages…`), comme l'impose la règle `exported` de revive ; en TypeScript, JSDoc sur les fonctions, hooks, composants et types exportés.
- Un commentaire explique **le pourquoi**, pas le quoi : le code dit déjà ce qu'il fait. Commenter les choix non évidents, les contraintes externes (ex. « Nominatim limite à 1 req/s ») et les compromis.
- **Court et seulement si nécessaire** : on ne commente que ce qui aide à comprendre, en une ou deux lignes. Un mini-exemple seulement si ce n'est vraiment pas clair. Pas de paragraphe qui raconte tout le raisonnement : le détail va dans la PR ou le ticket.
- Les algorithmes (planner notamment) ont un commentaire d'en-tête qui décrit l'approche et sa complexité.
- **Commentaire en tête de fichier** quand son rôle ne se devine pas à son nom ou à son contenu : fichiers de configuration, de types (`.d.ts`), de préparation des tests, mécanismes propres à une bibliothèque. Deux à cinq lignes : à quoi sert le fichier, quand il intervient, comment il s'articule avec le reste. Pas pour un composant ou une fonction dont le JSDoc suffit. En Go, ce rôle est tenu par le commentaire de package.

### Go
- Formatage `gofmt`/`goimports`, lint `golangci-lint` (avec revive).
- **Erreurs** : toujours traitées, jamais ignorées avec `_`. Les envelopper avec du contexte : `fmt.Errorf("create trip: %w", err)`. Erreurs métier définies comme variables (`ErrTripNotFound`) et comparées avec `errors.Is`. Pas de `panic` en dehors du démarrage.
- `context.Context` en premier paramètre de toute fonction qui fait de l'I/O, propagé jusqu'à la base.
- Les services reçoivent leurs dépendances par le constructeur (injection), pour pouvoir les tester. Pas de variable globale mutable.
- Les erreurs internes ne sont jamais renvoyées telles quelles au client : on les journalise et on renvoie un message générique.

### TypeScript / React
- TypeScript en mode **strict**, **pas de `any`** (utiliser `unknown` puis affiner).
- Lint ESLint (+ eslint-plugin-jsdoc), formatage Prettier.
- Composants fonctionnels et hooks uniquement. La logique (appels API, état) vit dans des hooks, pas dans les composants d'affichage.
- Les types de l'API viennent du code généré depuis `openapi.yaml` : on ne les réécrit pas à la main.
- Mobile d'abord : chaque écran est vérifié sur une largeur de téléphone.
- **Découpage du build** (`vite.config.ts`) : MapLibre, React et les autres bibliothèques ont chacun leur fichier, qui reste en cache d'une mise en ligne à l'autre. Le globe (et donc MapLibre) et le panneau d'administration sont chargés à la demande (`routes.ts`, `lazy`), pour que les pages sans carte restent légères ; une nouvelle page légère s'importe directement. L'avertissement de taille (500 Ko) vaut pour tous les fichiers sauf celui de MapLibre.

### Tests
- Chaque fonctionnalité arrive avec ses tests : **le cas nominal et les accès refusés** (non connecté, compte en attente, non-membre du voyage, mauvais rôle).
- En Go, tests en tableau (table-driven) quand il y a plusieurs cas.
- La logique métier (services, planner, calculs Tricount et budget) est testée en priorité.
- **Où va un test frontend** : la logique pure dans `src/lib/` ou `src/services/`, testée sous Node (projet `unit`), sans `window`, `document`, `localStorage` ni `requestAnimationFrame` ; ce qui en a besoin va ailleurs (projet `dom`, jsdom). Un module qui charge MapLibre s'exclut de `unit` dans `vite.config.ts`.
- **Sortie des tests propre** : aucun `stderr`. Chaque appel réseau est simulé (`test/fetch.ts` : `stubFetch`, `ME_URL`, `visitorResponse()`) ; une erreur attendue masque son `console.error` dans le test. Pour afficher l'en-tête sans autre appel, ouvrir une adresse inconnue (`/does-not-exist`), pas `/status`, qui interroge `/api/health`.
- **Après le merge de `main` dans une branche** : vérifier que ses nouveaux tests suivent ces règles.

### Qualité automatisée
- **Backend** : golangci-lint v2 (`backend/.golangci.yml`) avec revive, errorlint, gosec, lll et les formateurs gofmt/goimports/golines.
- **Frontend** : ESLint avec eslint-plugin-jsdoc et `@stylistic/max-len` pour la longueur des commentaires (`frontend/eslint.config.js`), Prettier (`frontend/.prettierrc.json`) et tests Vitest + Testing Library (`npm test`, lancés aussi par `make test`). Deux projets Vitest (`vite.config.ts`) : `unit` sous Node pour la logique pure (`src/lib/`, `src/services/`), `dom` sous jsdom pour le reste ; un nouveau test de logique n'a besoin d'aucun navigateur simulé.
- **Avant chaque commit** : Lefthook (`lefthook.yml`) formate et vérifie les fichiers modifiés. Les outils sont installés sur la machine (voir README), pas dans Docker, pour que le commit reste instantané.
- **Sur chaque PR** : `.github/workflows/ci.yml` (jobs `backend` : lint, build, tests ; `frontend` : lint, formatage, types et build ; `generated` : vérifie que le code généré est à jour). Les jobs `backend` et `frontend` cherchent aussi les failles connues des dépendances (govulncheck ; `npm audit` sur les dépendances livrées, gravité élevée ou critique).
- **Dépendances** : Dependabot (`.github/dependabot.yml`) ouvre une PR uniquement quand une dépendance a une faille connue et qu'une version corrigée existe ; pas de mise à jour de version de routine.

---

## 8. Direction artistique

**Des objets de voyage en papier posés sur l'espace sombre.** Le globe et les cartes restent sombres comme l'espace (**mode sombre uniquement** : un cadre clair autour du globe ne collait pas) ; par-dessus, les panneaux sont des **étiquettes de bagage** couleur crème : forme découpée, œillet, liseré et détails imprimés à l'encre. Beaucoup d'espace, typographie forte, animations courtes. Composants Radix/shadcn + Tailwind. Maquettes de référence : canevas « Travel Larper – pistes d'interface » (rangées « Option 3 » et « Sur ordinateur »).

### Rôles des couleurs

| Rôle | Où | Couleur |
| --- | --- | --- |
| **Fond** | espace, globe, cartes, pages | graphite et bleu nuit (tableaux ci-dessous) |
| **Papier** | étiquettes, panneaux, en-tête (logo, compte, recherche), formulaires | crème `#efe9dc`, texte `#17191e`, texte secondaire `#6a6252` |
| **Encre** | détails imprimés **décoratifs** : petites étiquettes en capitales, étoile de priorité, œillet, liseré, code-barres | orange brûlé `#a8450f` (contraste 5:1 sur le papier : lisible pour les petites mentions) |
| **Action** | boutons | noir `#0d0f13`, texte crème ; la flèche éventuelle prend l'encre |
| **Sélection** | pays soulevé, contour de focus clavier, élément actif sur une carte | turquoise `#2dd4bf` |

Règles :
- L'encre ne sert **jamais** à un élément cliquable : ce qui est cliquable est noir (action) ; ce qui est choisi est turquoise (sélection).
- Les couleurs des catégories de lieux, choisies dans leur ticket, n'utilisent ni la teinte de l'encre ni le turquoise.
- Pas de panneau en verre flouté : un panneau est un objet papier.

### Typographie

Polices hébergées avec l'appli (paquets `@fontsource`), jamais chargées depuis Google Fonts (CSP, et l'IP des utilisateurs n'est pas envoyée à Google) :
- **Archivo** condensé (largeur 75 %, graisse 800) : logo, titres, noms de pays, en capitales ;
- **Inter** : tout le reste du texte ;
- **Libre Barcode 39 Text** : code-barres décoratif des étiquettes, uniquement (le navigateur ne la télécharge que si elle est affichée).

### Globe : ordinateur et téléphone

- **Ordinateur** : au survol, l'étiquette du pays apparaît, reliée au pays par une ficelle ; **un clic ouvre directement la carte**.
- **Toucher** : un appui affiche le panneau de confirmation (étiquette en bas de l'écran) avec le bouton « Ouvrir la carte ».
- Les noms longs (« Royaume-Uni ») doivent tenir : taille réduite ou retour à la ligne.

### Valeurs

Les valeurs vivent dans `frontend/src/index.css` (variables shadcn/ui), `frontend/src/lib/globeStyle.ts`, `frontend/src/lib/countryMapTheme.ts` (MapLibre demande des couleurs brutes) et `frontend/src/lib/worldMap.ts` (SVG) : on les modifie là, et ces tableaux en même temps. Changer l'encre ne touche qu'une variable.

| Rôle | Couleur |
| --- | --- |
| Fond (`--background`) | `#0d0f13` |
| Texte sur fond (`--foreground`) | `#e8eaee` |
| Texte secondaire sur fond (`--muted-foreground`) | `#9aa3b2` |
| Bordure sur fond (`--border`) | blanc à 10 % |
| Papier (`--card`) | `#efe9dc` |
| Texte sur papier (`--card-foreground`) | `#17191e` |
| Texte secondaire sur papier (`--card-muted-foreground`) | `#6a6252` |
| Champ de saisie sur papier (`--field`) | `#fbf8f1` (papier plus clair) |
| Erreur sur papier (`--destructive`) | `#b42318` (rouge, distinct de l'encre ; 5,6:1 sur le papier) |
| « Ouvert » sur la fiche d'un lieu (`--success`) | `#18693f` (vert, 5,5:1 sur le papier) |
| Encre (`--ink`) | `#a8450f` |
| Action (`--primary`) | `#0d0f13`, texte `#efe9dc` (`--primary-foreground`) |
| Sélection (`--ring`, `--selection`) | `#2dd4bf`, texte `#04201c` |

Globe :

| Élément | Couleur |
| --- | --- |
| Espace autour (`--globe-space`) | dégradé radial graphite, `#1a1d24` → `#040506` (neutre, pour que le globe bleu ressorte), deux nuages très légers violet et ambre, et de petites étoiles pâles couleur papier (`Starfield`) : jamais de bleu |
| Océan et frontières | `#0a1a33` |
| Pays (7 nuances, une par groupe Natural Earth) | `#2b5080` `#2f5788` `#284b78` `#335d8f` `#2d5384` `#264872` `#376396` |
| Pays soulevé | `#2dd4bf` (sélection) |
| Pays sans carte survolé (Antarctique) | `#1a3354` assombri, curseur « interdit » |

Carte d'un pays (style sombre d'OpenFreeMap recoloré, détail couche par couche dans `countryMapTheme.ts`) :

| Élément | Couleur |
| --- | --- |
| Mer, rivières | `#0a1a33` (l'océan du globe) |
| Terre du pays | `#26354f` (plus claire que les terres autour, pour que le pays ressorte) |
| Terre des autres pays (masque) | `#111823`, sans noms ni routes |
| Routes | `#32425e` (petites) → `#465c80` (autoroutes) |
| Frontières de pays | `#5a6b85` (terrestres seulement, sans les eaux territoriales) |
| Noms (dans la langue de l'appli) | `#9aa3b2`, grandes villes `#c3cad6` ; noms des pays voisins `#3b475d`, à peine visibles sur leur terre assombrie, dans la langue de l'appli (sans les plus petits pays) |
| Vignettes des territoires lointains | terre `#376396` (la nuance de pays la plus claire du globe) sur la mer `#0a1a33` |

Carte du monde du profil (`lib/worldMap.ts`, SVG) :

| Élément | Couleur |
| --- | --- |
| Mer | `#0a1a33` |
| Pays | `#26354f` |
| Pays visité | `#4a7bb8` |
| Pays à visiter | hachures `#4a7bb8` sur `#26354f` |

---

## 9. Organisation et Git

- **Dépôt** : `github.com/Minatr/travel-larper`. Branche `main` protégée par le ruleset `protect-main` : PR obligatoire, 1 approbation, approbations annulées après un nouveau commit, conversations résolues, pas de force-push ni de suppression, aucune exception.
- **Tickets** : Jira (clé **TL**), relié au dépôt par l'app « GitHub for Atlassian » (ex-« GitHub for Jira ») : la branche, la PR et le commit de squash apparaissent dans le panneau *Développement* du ticket, grâce à la clé `TL-<numéro>` présente dans leur nom. Le numéro `TL-0` a servi à la mise en place de base, avant Jira : on ne l'utilise plus.
- **Description des tickets** : quand on prend un ticket, on complète sa description Jira avec ce qu'il faut pour le réaliser sans deviner : objectif, étapes, critères d'acceptation, hors périmètre. Court et précis, pas un roman.
- **Branches et titres de PR : même format** `<type>/TL-<numéro>_<description-courte>`, **en anglais**, en minuscules avec des tirets, par exemple `feat/TL-12_user-login`. Types autorisés (les mêmes que pour les commits) : `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `ci`. Le titre de la PR reprend en général le nom de la branche ; le type et le numéro de ticket doivent être identiques. Seule exception : les PR de Dependabot, sans ticket, pour lesquelles `check-title` et `check-branch` sont ignorés.
- **Vérifications** : le job `check-title` vérifie le titre, le job `check-branch` vérifie la branche et sa cohérence avec le titre. Un nom de branche ne se renomme pas sur une PR ouverte : en cas d'erreur, recréer la branche et ouvrir une nouvelle PR (le titre, lui, se corrige directement sur GitHub).
- **Commits** : Conventional Commits, en anglais (`feat: add trip invitation`, `fix: …`, `chore: …`, `docs: …`, `test: …`, `refactor: …`, `ci: …`).
- **Fusion** : squash merge uniquement, titre de la PR comme message, branche supprimée automatiquement.
- **Assignation automatique** : à l'ouverture d'une PR, le job `assign-author` assigne son auteur, et `.github/CODEOWNERS` (`@Minatr`, `@gonpass08`) demande la revue à l'autre développeur (GitHub n'ajoute jamais l'auteur comme reviewer). Le ruleset exige l'approbation d'un code owner.
- **Workflows** : `.github/workflows/pull-request.yml` regroupe `check-title`, `check-branch` et `assign-author` ; `.github/workflows/ci.yml` regroupe `backend`, `frontend` et `generated`. Vérifications obligatoires du ruleset : `check-title`, `check-branch`, `backend`, `frontend`, `generated`.
- **Une PR = un ticket = une fonctionnalité complète** (backend + frontend). Chaque ticket commence par ajouter ses routes à `api/openapi.yaml`.
- Avant d'ouvrir une PR : `make generate`, `make check` (lint, tests, failles, types et build), `make dev` qui démarre sans étape manuelle (voir `.github/pull_request_template.md`).
- **Description des PR** : toujours rédigée en suivant `.github/pull_request_template.md`, sans retirer de section :
  - *Ticket* : numéro et lien.
  - *Ce que fait cette PR* : une ou deux phrases de résumé, puis si besoin le détail par partie (contrat, backend, frontend, Docker, doc), les nouvelles dépendances avec leur justification, et un « À savoir » qui liste les écarts aux règles et les limites connues.
  - *Vérifications* : cocher ce qui passe ; pour une case non cochée, dire en quelques mots pourquoi (ex. « pas encore configuré »).

### Commandes
`make help` liste tout. L'application tourne dans Docker (Compose Watch pour le rechargement) : `make dev`, `down`, `backend`, `frontend`, `db-up`, `db-down`, `db-logs`, `db-psql`, `db-reset`, `db-seed`, `create-admin`, `reset-admin-2fa`, `delete-admin`. `make lint`, `make format`, `make generate`, `make audit` (failles connues des dépendances) et `make test` utilisent les outils installés sur la machine ; `make test` démarre la base dans Docker et lance les tests Go sur la machine, comme la CI (`make test-docker` : tout dans le conteneur, pour une machine sans Go) ; `make check` enchaîne toutes les vérifications de la CI (lint, tests, failles, types et build du frontend). `make geo` régénère les formes des pays (globe et cartes) depuis Natural Earth et OpenStreetMap, puis prépare les cartes des pays (plus aucun calcul au clic) ; il lit le code TypeScript de l'appli, d'où Node 23.6 ou plus. Un test fait échouer `make check` si ce code (territoires, cadrage, masque…) a changé depuis le dernier `make geo`. `make country-data` régénère les données des fiches pays (clé REST Countries dans `.env`, une ou deux fois par an). `make migrate-new name=…` crée une migration ; les migrations s'appliquent au démarrage du backend. Détails et passage en production : `docs/environnement.md`.

---

## 10. Comment travailler avec Claude sur ce projet

- **Répondre en français**, de façon concise, en **justifiant les choix** et en expliquant les termes techniques (« à quoi ça sert ? »).
- **Corriger franchement** les idées et proposer des améliorations, puis laisser l'équipe trancher. Ne pas prendre de décision d'architecture à sa place.
- **Une courte spec avant chaque fonctionnalité** (routes, tables, cas d'erreur), validée avant d'écrire le code.
- **Une maquette avant le front** : quand un ticket touche à l'interface et qu'on veut s'en occuper vraiment, maquetter d'abord les écrans (ordinateur et téléphone, états vides, d'erreur et de chargement), la faire valider, puis coder. Demander au début du ticket si on veut s'investir dans le front : on peut aussi ne faire que le back, avec un écran minimal, et revenir sur le front plus tard.
- Avancer **petit à petit** : ne faire que ce que le ticket demande, sans sur-anticiper (pas de routes, de tables, de dépendances ou de code d'exemple « pour plus tard »).
- **Vérifier vite, tester chez le développeur** : après une modification, Claude ne lance que les vérifications rapides sur les fichiers touchés (types, Prettier, ESLint) ; les tests passent par `make check`, lancé par le développeur avant chaque commit (bien plus rapide sur sa machine que dans l'environnement de Claude), qui colle seulement le bloc d'un échec. Claude ne lance un test lui-même que pour ce que ces vérifications ne voient pas (sortie `stderr`, comportement précis), en prévenant que ça prend une ou deux minutes.
- **Ne jamais modifier la configuration Git globale, les clés SSH ni les comptes** : les développeurs s'en occupent eux-mêmes. Proposer plutôt des réglages au niveau du dépôt.
- Ne jamais committer de secret ; ne jamais pousser directement sur `main`.
- Respecter toutes les règles ci-dessus (MVC, centimes entiers, vérification d'appartenance au voyage, i18n, commentaires) et le signaler quand une demande les contredit.
- Quand on commence un ticket, compléter d'abord sa description Jira (voir section 9), puis le passer en **To Do** s'il est prêt, ou directement en **In Progress** si on le commence tout de suite ; quand Claude rédige une PR, la description suit le modèle.
- Mettre à jour ce fichier quand une décision change.

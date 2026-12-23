# Ressources : mémoire et stockage

Ce que l'appli garde en mémoire, en base et en fichiers, avec un ordre de grandeur, pour dimensionner le serveur au déploiement et choisir la bonne solution avant d'être surpris. **Chaque ticket qui ajoute un cache, une table ou des fichiers met ce document à jour** (voir `CLAUDE.md`, section 7).

Les chiffres sont des estimations au pire (caches pleins), sauf mention contraire. Cible actuelle : un VPS d'environ 5 €/mois (2 à 4 Go de mémoire, 40 Go de disque).

## Mémoire du serveur (backend)

Tout est perdu au redémarrage : ce sont des caches et des compteurs, jamais des données de l'utilisateur.

| Quoi | Où | Borne | Au pire |
| --- | --- | --- | --- |
| Hachage des mots de passe (argon2id) | `config/auth.go` | 4 hachages à la fois × 19 Mo | ~76 Mo, seulement pendant les connexions |
| Échecs de connexion et de double authentification | `services/login_attempts.go` | 10 000 comptes suivis chacun | ~2 Mo |
| Limites de débit (par IP, par compte) | `middleware/ratelimit.go` (httprate) | un compteur par IP ou compte actif dans la fenêtre | < 1 Mo |
| Liste des pays (monnaies, langues, articles) | `models/countries.json`, embarqué | fixe | ~0,1 Mo |
| Cache des résumés Wikivoyage | `services/countryinfo.go` | pays × 2 langues (~500 entrées) | ~1 Mo |
| Cache des recherches de lieux (Photon) | `services/placesearch.go` | 10 000 recherches, 7 jours | ~25-30 Mo |
| Cache des adresses sous le pin (Photon) | `services/placesearch.go` | 10 000 positions, 7 jours | ~1-2 Mo |
| Cache des liens courts Google Maps (lien court → lien long) | `services/placelink.go` | 10 000 liens, 30 jours | ~3-5 Mo |
| Cache des recherches d'horaires et d'infos pratiques (Nominatim, commun aux deux) | `services/placehours.go` | 10 000 lieux, 7 jours | ~2-5 Mo |
| Photo de profil, le temps de la vérifier et de la réencoder | `services/profile_photo.go` | 300 Ko reçus, une image de 1024 px au plus décodée (~4 Mo), par envoi en cours | ~4 Mo par envoi simultané, limité à 10 envois par heure et par compte |
| Fuseaux horaires (tzf, frontières embarquées dans le binaire) | `services/timezone.go` | fixe, chargé au premier lieu enregistré | ~13 Mo + ~10 Mo de données en lecture seule |

**Total au pire : ~145 Mo**, dont 76 Mo seulement pendant des connexions simultanées. Le processus Go lui-même ajoute quelques dizaines de Mo.

## Base de données (PostgreSQL)

| Table | Croissance | Ordre de grandeur |
| --- | --- | --- |
| `users`, `sessions` | par compte, par connexion | quelques Ko par compte (la photo n'y est que nommée : son fichier est sur R2) |
| `country_notes` | une note par compte et par pays, 5 000 caractères au plus | ~5 Ko par note au pire |
| `places` | par lieu ajouté | ~0,4 Ko par lieu avec son adresse, index compris ; jusqu'à ~8 Ko avec des notes pleines (5 000 caractères), ~0,5 Ko d'horaires |
| `api_calls` | **une ligne par appel à un service externe ou par réponse du cache** | ~0,15 Ko par ligne, index compris |

**À surveiller : `api_calls`**, la seule table qui grossit toute seule avec l'usage. Avec le plafond de 500 appels à Photon par compte et par jour, 10 comptes très actifs feraient au plus ~5 000 lignes par jour (réponses du cache en plus), soit ~1 Mo par jour. `CLAUDE.md` prévoit de l'agréger par jour après 30 jours : à faire avant que la base dépasse quelques centaines de Mo.

## Fichiers statiques (frontend)

Servis par le reverse proxy, sur disque, jamais en mémoire du backend.

| Quoi | Taille |
| --- | --- |
| `public/geo/maps/` (cadre, côte et masque de la carte de chaque pays) | ~27 Mo |
| `public/geo/countries.json` (globe) | ~0,3 Mo |
| Code de l'appli (`npm run build`) | quelques Mo |

Un visiteur ne télécharge que ce qu'il ouvre : le globe, puis les fichiers de la carte d'un pays à la fois.

## Stockage externe

| Quoi | Où | Borne |
| --- | --- | --- |
| Photos de profil | Cloudflare R2 (10 Go gratuits), `avatars/<compte>/<photo>.jpg` | une par compte, JPEG de 512 px (~30-80 Ko) ; l'ancienne est supprimée quand elle est remplacée ou retirée, et avec le compte. 1 000 comptes : ~80 Mo. Espace total dans le panneau admin (service R2) |
| Photos des voyages (à venir) | Cloudflare R2 (10 Go gratuits) | quota par compte, à définir |
| Sauvegardes de la base et des photos (TL-72) | Cloudflare R2 | à définir |

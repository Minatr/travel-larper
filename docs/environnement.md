# Environnement : développement et base de déploiement

Ce document décrit comment l'environnement de développement est construit (ticket TL-0) et ce qu'il faudra changer pour le déployer. La configuration de production n'est **pas** écrite : elle viendra avec le ticket de déploiement.

## 1. Vue d'ensemble

Tout tourne dans Docker. Sur la machine, il suffit d'avoir Docker Desktop (et `make`, facultatif) : ni Go, ni Node ne sont nécessaires.

```
Navigateur ──► frontend (Vite, :5173) ──/api──► backend (Go, :8080) ──► db (PostgreSQL + PostGIS, :5432)
```

| Service | Image | Rôle en dev |
| --- | --- | --- |
| `db` | `db/Dockerfile` (`postgres:17` + PostGIS 3) | Base de données, données conservées dans le volume `db-data` |
| `backend` | `backend/Dockerfile.dev` (Go 1.27) | `go run ./cmd/server`, recompilé à chaque redémarrage |
| `frontend` | `frontend/Dockerfile.dev` (Node 24) | Serveur Vite avec rechargement à chaud |

### Pourquoi un proxy `/api` ?

Le navigateur ne parle qu'au serveur Vite, qui transmet les appels `/api/*` au backend. Front et API partagent donc la même origine : **pas de CORS à configurer**, et les futurs cookies de session (`SameSite`) fonctionnent sans réglage particulier. En production, le reverse proxy jouera exactement le même rôle (voir section 4).

### Pourquoi Compose Watch plutôt qu'un montage de dossier ?

Sous Windows, un dossier monté dans un conteneur ne transmet pas les événements « fichier modifié » : ni Vite ni un outil de rechargement Go ne verraient les changements. Compose Watch (`docker compose up --watch`) copie lui-même les fichiers modifiés dans le conteneur :

| Fichiers modifiés | Action |
| --- | --- |
| `backend/**/*.go` | copie + redémarrage du backend (`go run` recompile, ~quelques secondes) |
| `backend/go.mod`, `go.sum` | reconstruction de l'image |
| `frontend/src/**` | copie, Vite recharge la page à chaud |
| `frontend/package.json`, `package-lock.json` | reconstruction de l'image |

Pendant la recompilation du backend, Vite affiche `http proxy error ... ECONNREFUSED` : c'est normal, l'API revient dès que le log `server listening` apparaît.

## 2. Lancer et vérifier

```bash
cp .env.example .env
make dev            # ou, sans make : docker compose up --build --watch
```

Puis ouvrir http://localhost:5173 : la page affiche l'état de l'API et de la base. La route de santé est aussi joignable directement :

```bash
curl http://localhost:8080/api/health
# {"status":"ok","database":"up"}         -> HTTP 200
# {"status":"degraded","database":"down"} -> HTTP 503 (base arrêtée)
```

`Ctrl+C` arrête la surveillance ; `make down` arrête les conteneurs (les données restent).

### Migrations

Le schéma évolue par fichiers numérotés dans `backend/migrations/` (format goose), appliqués par le backend à son démarrage ; s'il n'y arrive pas, il s'arrête. `make migrate-new name=…` crée le fichier suivant. Une migration déjà fusionnée ne se modifie plus : on en ajoute une nouvelle. En local, `make db-reset` repart d'une base vide, et `make db-seed` (backend démarré) ajoute les comptes de dev `dev@gmail.com` (utilisateur) et `admin@gmail.com` (admin), mot de passe `12345678`, déjà actifs, et une dizaine de lieux en France pour `dev@` avec leur adresse (Paris, Marseille, Martinique ; ajoutés une seule fois, tant que `dev@` n'a aucun lieu ; relancer la commande complète l'adresse des lieux créés avant qu'elle existe). Ces comptes n'existent jamais en production : ils ne passent pas par les migrations, et `make db-seed` refuse de tourner quand `APP_ENV=production` (à bien définir dans le `.env` du serveur).

### Comptes admin

Un admin est un utilisateur qui accède aussi au panneau d'administration. Aucune route de l'API ne peut en créer un : `make create-admin` lance la commande `backend/cmd/create-admin`, qui demande l'e-mail puis deux fois le mot de passe, sans l'afficher (rien ne reste dans l'historique du shell). Le compte est créé actif. Seule une personne qui a accès au serveur et à sa base peut donc créer un admin.

Le panneau d'administration demande en plus un code de double authentification (TOTP), avec n'importe quelle appli d'authentification (Microsoft Authenticator, Google Authenticator, Aegis…). Le téléphone s'associe **uniquement sur le serveur**, pour qu'un mot de passe volé ne suffise pas à associer celui d'un attaquant : `make create-admin` affiche un QR code dans le terminal (ou la clé à saisir), que l'admin scanne avant de taper un premier code. Ensuite, chaque code ouvre le panneau pour 15 minutes fixes (`ADMIN_VERIFICATION_MINUTES`). Un admin qui a perdu son téléphone : `make reset-admin-2fa` (demande son e-mail) efface sa double authentification et associe le nouveau téléphone de la même façon. Pour supprimer définitivement un compte admin : `make delete-admin` (demande son e-mail deux fois) ; aucune route de l'API ne le permet. En local, l'admin du seed a déjà la double authentification, avec la clé publique `JBSWY3DPEHPK3PXP` à saisir dans l'appli (pour une base créée avant cette clé : `make db-reset` puis `make db-seed`).

### PostGIS

L'image contient PostGIS mais l'extension n'est pas activée d'office : la première migration qui stocke des positions l'active avec `CREATE EXTENSION IF NOT EXISTS postgis`. Ainsi, son activation est versionnée avec le reste du schéma.

Un volume créé par l'ancienne image `postgis/postgis` n'est pas compatible avec la nouvelle (version de PostGIS et de la bibliothèque système différentes) : lancer `make db-reset` une fois après la mise à jour (perte des données locales, qui ne contenaient rien d'utile à ce stade).

### `make` sous Windows

`make` s'installe avec `winget install ezwinports.make` (rouvrir le terminal ensuite). Les commandes Docker (`make dev`, `make test`, `make db-psql`…) marchent depuis PowerShell. `make help` utilise `grep` et `awk` : le lancer depuis **Git Bash**. Chaque commande `make` correspond à une commande `docker compose` visible dans le `Makefile`, utilisable directement si besoin.

## 3. Variables d'environnement

| Variable | Utilisée par | Remarque |
| --- | --- | --- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | `db`, et pour construire l'URL du backend | |
| `POSTGRES_PORT`, `API_PORT`, `FRONTEND_PORT` | ports **exposés sur la machine** | à l'intérieur de Docker, les ports restent 5432, 8080 et 5173 |
| `DATABASE_URL` (`.env`) | outils lancés **sur la machine** (`localhost`) | le conteneur backend reçoit sa propre URL, qui vise l'hôte `db` |
| `API_PROXY_TARGET` | Vite | fixé par `docker-compose.yml` à `http://backend:8080` |
| `APP_ENV` | backend | vide ou `production` (active l'en-tête HSTS et les cookies `Secure`, HTTPS obligatoire) ; toute autre valeur empêche le démarrage |
| `RATE_LIMIT_PER_MINUTE`, `MAX_BODY_BYTES` | backend | limite de requêtes par IP (défaut 100/min) et taille max d'un corps (défaut 1 Mo) ; vides = défaut |
| `REGISTER_RATE_LIMIT_PER_HOUR` | backend | limite d'inscriptions par IP, plus stricte car chaque inscription calcule un hash argon2id coûteux (défaut 10/h) ; vide = défaut |
| `LOGIN_RATE_LIMIT_PER_MINUTE` | backend | limite de tentatives de connexion par IP, contre les essais de mots de passe en série (défaut 5/min) ; vide = défaut |
| `LOGIN_FAILURES_PER_ACCOUNT_PER_HOUR` | backend | échecs de connexion tolérés par compte en une heure, toutes IP confondues ; au-delà, le compte est bloqué jusqu'à la fin de l'heure, contre les essais depuis de nombreuses IP (défaut 10) ; vide = défaut |
| `SESSION_IDLE_TIMEOUT_HOURS` | backend | une session expire après cette durée sans activité ; elle est prolongée à chaque utilisation (défaut 336 h, soit 14 jours) ; vide = défaut |
| `ADMIN_VERIFICATION_MINUTES` | backend | durée d'accès au panneau d'administration après un code de double authentification, fixe et jamais prolongée (défaut 15 min) ; vide = défaut |
| `R2_ACCOUNT_ID`, `R2_BUCKET` | backend | compte Cloudflare et bucket R2 des photos de profil (`travel-larper-dev` en local, `travel-larper-prod` en production) ; pas secrets |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | backend | clé d'un jeton d'API R2 limité au bucket de l'environnement (lecture et écriture d'objets) : **secrets**, seulement dans `.env` ; sans les quatre variables R2, les photos sont désactivées |

## 4. Vers la production

### Ce qui change entre dev et prod

| | Dev (aujourd'hui) | Prod (ticket de déploiement) |
| --- | --- | --- |
| Backend | `go run`, image Go complète (~300 Mo) | build multi-étapes : binaire statique (`CGO_ENABLED=0`) dans une image minimale (~20 Mo) |
| Frontend | serveur Vite | `npm run build` → fichiers statiques servis par le reverse proxy ; plus de Node en prod |
| Proxy `/api` | Vite | reverse proxy (Caddy, Nginx ou Traefik, à choisir), qui gère aussi HTTPS |
| Base | port 5432 ouvert sur la machine | port **non exposé** : seul le backend y accède par le réseau Docker |
| Secrets | `.env` local avec valeurs factices | variables d'environnement du serveur, mots de passe forts, jamais dans Git |
| Photos (R2) | bucket `travel-larper-dev`, sa propre clé | bucket `travel-larper-prod`, une autre clé : une fuite de la clé de dev ne touche pas aux photos des utilisateurs |
| Fichiers | `Dockerfile.dev`, `docker-compose.yml` | `Dockerfile` (prod) par service + un fichier Compose de prod séparé |

Le code applicatif n'a rien à changer : il lit sa configuration depuis l'environnement (`DATABASE_URL`, `API_PORT`) et le frontend appelle `/api` en chemin relatif.

### Hébergement gratuit : points d'attention

- **Une VM (ex. Oracle Cloud « Always Free ») est la cible la plus simple** : on y installe Docker et on lance le même type de Compose, base comprise. Les offres « conteneur » (Fly.io, Render, Cloud Run…) hébergent bien le backend, mais une base PostgreSQL gratuite et durable y est rarement incluse. Les conditions des offres gratuites changent souvent : à revérifier au moment du ticket.
- **Architecture ARM** : les VM gratuites les plus généreuses d'Oracle (Ampere A1) sont en ARM (`arm64`). L'image `postgis/postgis` n'existant qu'en `amd64` (vérifié le 10/10/2026), la base utilise une image maison (`db/Dockerfile`) : `postgres:17` officielle + paquet PostGIS du dépôt officiel PostgreSQL. Elle a été testée en `amd64` et en `arm64` (émulation). Les autres images (`golang`, `node`, `caddy`) existent aussi en `arm64`.
- **Mémoire** : prévoir le build des images sur la machine de dev ou en CI (GitHub Actions), puis les pousser sur un registre (ex. GitHub Container Registry). Une petite VM n'a pas à compiler elle-même.
- **Mémoire et disque** : ce que l'appli garde en mémoire, en base et en fichiers, avec la taille au pire, est tenu à jour dans `docs/ressources.md`.
- **Sauvegardes** : la base vit dans un volume Docker ; les sauvegardes automatiques vers R2 (voir CLAUDE.md, section Sécurité) sont à mettre en place avant d'y stocker de vraies données.

# Commandes du projet. `make help` pour la liste.

-include .env
export

COMPOSE := docker compose

# Valeurs par défaut si .env est absent (mêmes que docker-compose.yml).
POSTGRES_USER ?= travel
POSTGRES_PASSWORD ?= travel
POSTGRES_DB ?= travel
POSTGRES_PORT ?= 5432
# Base des tests Go lancés sur la machine : celle du conteneur db, par son port publié.
TEST_DATABASE_URL ?= postgres://$(POSTGRES_USER):$(POSTGRES_PASSWORD)@localhost:$(POSTGRES_PORT)/$(POSTGRES_DB)?sslmode=disable

.DEFAULT_GOAL := help
.PHONY: help dev down db-up db-down db-logs db-psql db-reset db-seed create-admin reset-admin-2fa delete-admin backend frontend test test-docker lint format audit check generate geo country-data migrate-new

help: ## Affiche cette aide
	@grep -hE '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

dev: ## Lance base + backend + frontend avec rechargement automatique (Ctrl+C pour arrêter)
	$(COMPOSE) up --build --watch

down: ## Arrête tous les services (les données sont conservées)
	$(COMPOSE) down

db-up: ## Démarre PostgreSQL + PostGIS seul et attend qu'il soit prêt
	$(COMPOSE) up -d --build --wait db

db-down: ## Arrête PostgreSQL (les données sont conservées)
	$(COMPOSE) stop db

db-logs: ## Affiche les logs de PostgreSQL
	$(COMPOSE) logs -f db

db-psql: ## Ouvre un terminal SQL dans la base
	$(COMPOSE) exec db psql -U $(POSTGRES_USER) -d $(POSTGRES_DB)

db-reset: ## Supprime et recrée la base (perte des données locales)
	$(COMPOSE) down -v
	$(COMPOSE) up -d --build --wait db

# Les tables viennent des migrations, appliquées au démarrage du backend.
db-seed: ## Comptes de dev (dev@, pending@, admin@ ; @gmail.com / 12345678), 150 autres, des lieux ; après make dev
	$(if $(filter production,$(APP_ENV)),$(error make db-seed refuse de tourner en production (APP_ENV=production)))
	$(COMPOSE) exec -T db psql -U $(POSTGRES_USER) -d $(POSTGRES_DB) -v ON_ERROR_STOP=1 < data/seeds/dev_accounts.sql
	$(COMPOSE) exec -T db psql -U $(POSTGRES_USER) -d $(POSTGRES_DB) -v ON_ERROR_STOP=1 < data/seeds/dev_crowd.sql
	$(COMPOSE) exec -T db psql -U $(POSTGRES_USER) -d $(POSTGRES_DB) -v ON_ERROR_STOP=1 < data/seeds/dev_places.sql

# Aucune route de l'API ne crée ni ne supprime d'admin : seul qui a accès au serveur et à sa base le peut.
create-admin: ## Crée un compte admin actif, puis associe son téléphone (QR code dans le terminal)
	$(COMPOSE) run --rm --build backend go run ./cmd/create-admin

reset-admin-2fa: ## Associe un nouveau téléphone à un admin qui a perdu le sien (QR code dans le terminal)
	$(COMPOSE) run --rm --build backend go run ./cmd/reset-admin-2fa

delete-admin: ## Supprime définitivement un compte admin (e-mail demandé deux fois)
	$(COMPOSE) run --rm --build backend go run ./cmd/delete-admin

backend: ## Lance la base et le backend Go seuls
	$(COMPOSE) up --build --watch backend

frontend: ## Lance la pile complète, frontend compris (il a besoin de l'API)
	$(COMPOSE) up --build --watch frontend

# Les tests d'intégration travaillent dans des schémas temporaires de la base de dev : les données locales ne sont pas
# touchées. Les tests Go tournent sur la machine, comme en CI, avec la base dans Docker : sans image à reconstruire et
# avec le cache de compilation de Go, environ 3 s au lieu de 17.
test: ## Lance les tests du backend (outils locaux, base dans Docker) et du frontend (outils locaux)
	$(COMPOSE) up -d --build --wait db
	cd backend && go test ./...
	cd frontend && npm test

# Secours pour une machine sans Go : les tests du backend dans le conteneur, plus lents (image vérifiée, tout recompilé).
# Le contrat y est monté en lecture seule pour le test qui compare les routes publiques à openapi.yaml.
test-docker: ## Lance les tests du backend dans Docker (sans Go installé), puis ceux du frontend
	$(COMPOSE) run --rm --build --volume ./api:/api:ro backend sh -c 'TEST_DATABASE_URL="$$DATABASE_URL" go test ./...'
	cd frontend && npm test

# lint et format utilisent les outils installés sur la machine (voir README), comme les vérifications Lefthook avant
# chaque commit.
lint: ## Vérifie lint et formatage, backend et frontend (outils locaux)
	cd backend && golangci-lint run ./...
	cd frontend && npm run lint && npm run format:check

format: ## Formate le code, backend et frontend (outils locaux)
	cd backend && golangci-lint fmt
	cd frontend && npm run format

audit: ## Cherche les failles connues dans les dépendances (outils locaux)
	cd backend && go tool govulncheck ./...
	cd frontend && npm audit --omit=dev --audit-level=high

# Les mêmes vérifications que la CI, à lancer avant d'ouvrir une PR. Le build du frontend est le seul à vérifier les
# types TypeScript.
check: lint test audit ## Lance toutes les vérifications de la CI : lint, tests, failles, types et build
	cd frontend && npm run build

generate: ## Génère le code depuis api/openapi.yaml et les requêtes SQL (outils locaux)
	cd backend && go generate ./... && go tool sqlc generate
	cd frontend && npm run generate

# Les sources (Natural Earth, environ 30 Mo, et les frontières d'OpenStreetMap, 200 Mo) sont téléchargées une seule fois
# dans data/geo/ (non versionné), à la version qui a produit les fichiers versionnés de frontend/public/geo/ : la
# commande redonne exactement les mêmes.
geo: ## Régénère les formes des pays du globe et des cartes (télécharge ~250 Mo la première fois)
	cd frontend && node scripts/download-geo-sources.mjs
	cd frontend && node scripts/build-countries.mjs ../data/geo/ne_110m_admin_0_countries.geojson ../data/geo/ne_50m_admin_0_countries.geojson ../data/geo/countries-land-10m.geo.json
	cd frontend && node scripts/build-country-shapes.mjs ../data/geo/ne_10m_admin_0_countries.geojson ../data/geo/ne_10m_admin_0_countries_gbr.geojson
	cd frontend && node scripts/build-country-borders.mjs ../data/geo/countries-maritime-10m.geo.json ../data/geo/ne_10m_admin_0_countries.geojson
	cd frontend && node --experimental-strip-types scripts/build-country-maps.mjs

# Une ou deux fois par an : demande la clé REST Countries de .env (forfait gratuit de 1 000 requêtes par mois). Le
# résultat, backend/internal/models/countries.json, est versionné.
country-data: ## Régénère les données des fiches pays : monnaies, langues, articles Wikivoyage
	cd frontend && node scripts/build-country-data.mjs

# Les migrations s'appliquent au démarrage du backend : cette cible crée seulement le fichier, numéroté à la suite du
# dernier.
migrate-new: ## Crée une migration vide : make migrate-new name=add_role
	@echo "$(name)" | grep -qE '^[a-z0-9_]+$$' || { echo "Usage : make migrate-new name=<minuscules_chiffres_underscores>"; exit 1; }
	@last=$$(ls backend/migrations | grep -E '^[0-9]+_.*\.sql$$' | sort | tail -n 1 | cut -d_ -f1); \
	file=backend/migrations/$$(printf '%05d' $$(expr $${last:-0} + 1))_$(name).sql; \
	printf -- '-- +goose Up\n\n-- +goose Down\n' > $$file; \
	echo "Créé : $$file"

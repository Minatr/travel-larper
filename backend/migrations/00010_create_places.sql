-- +goose Up
-- PostGIS, for the positions: once per database, in public, where every schema finds it (the tests use one schema
-- each). The test packages migrate their own schemas at the same time: the lock keeps two of them from creating it at
-- once, the second one then finds it there.
SELECT pg_advisory_xact_lock(hashtext('create extension postgis'));
CREATE EXTENSION IF NOT EXISTS postgis SCHEMA public;

-- The places of a user's library, whatever the trip. The category is checked by the service, not here: a new category
-- then needs no migration.
CREATE TABLE places (
  id           uuid                   PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid                   NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  country_code text                   NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  name         text                   NOT NULL CHECK (name <> ''),
  category     text                   NOT NULL,
  must_do      boolean                NOT NULL DEFAULT false,
  visited      boolean                NOT NULL DEFAULT false,
  location     geography(Point, 4326) NOT NULL,
  created_at   timestamptz            NOT NULL DEFAULT now(),
  updated_at   timestamptz            NOT NULL DEFAULT now()
);

-- A user's places on a country's map.
CREATE INDEX places_user_country_idx ON places (user_id, country_code);

-- +goose Down
-- PostGIS stays: it is shared by the whole database, and other schemas may use it.
DROP TABLE places;

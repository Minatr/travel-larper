-- +goose Up
-- A user's private note on a country, in free text: one per user and country. A blank note is deleted, not stored.
CREATE TABLE country_notes (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  country_code text        NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  note         text        NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, country_code)
);

-- +goose Down
DROP TABLE country_notes;

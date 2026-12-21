-- +goose Up
-- The language chosen in the profile, which wins over the browser's at login. NULL until the user picks one.
ALTER TABLE users ADD COLUMN language text CHECK (language IN ('en', 'fr'));

-- +goose Down
ALTER TABLE users DROP COLUMN language;

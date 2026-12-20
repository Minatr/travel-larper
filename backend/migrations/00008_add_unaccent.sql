-- +goose Up
-- unaccent lets the admin account search ignore accents ("lea" finds "Léa"). The test packages migrate their own
-- schemas at the same time, and the extension is shared by the whole database: the lock keeps two of them from creating
-- it at once, the second one then finds it there.
SELECT pg_advisory_xact_lock(hashtext('create extension unaccent'));
CREATE EXTENSION IF NOT EXISTS unaccent SCHEMA public;

-- +goose Down
-- The extension stays: it belongs to the whole database, and the test packages migrating their own schemas at the
-- same time still use it (dropping it here broke their account search while the migration test ran down).
SELECT 1;

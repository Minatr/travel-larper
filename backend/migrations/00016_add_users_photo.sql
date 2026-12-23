-- +goose Up
-- The profile photo, a file in Cloudflare R2 named after photo_id (see ProfilePhotoService); photo_bytes is its size,
-- for the space the photos take in the admin panel. Both empty without a photo.
ALTER TABLE users
  ADD COLUMN photo_id text CHECK (photo_id ~ '^[0-9a-f]{32}$'),
  ADD COLUMN photo_bytes integer CHECK (photo_bytes > 0),
  ADD CONSTRAINT users_photo_complete CHECK ((photo_id IS NULL) = (photo_bytes IS NULL));

-- +goose Down
ALTER TABLE users DROP CONSTRAINT users_photo_complete, DROP COLUMN photo_bytes, DROP COLUMN photo_id;

-- +goose Up
-- An admin is a user who can also open the admin panel. Registration never sets the role: admins are created by
-- hand (make create-admin).
ALTER TABLE users
  ADD COLUMN role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'));

-- +goose Down
ALTER TABLE users DROP COLUMN role;

-- +goose Up
-- Two-factor authentication of the admins (TOTP). A secret without totp_enabled_at is an enrollment not confirmed yet.
-- totp_last_step is the 30-second time step of the last accepted code: an older or equal step is refused, so a code
-- cannot be replayed.
ALTER TABLE users
  ADD COLUMN totp_secret text,
  ADD COLUMN totp_enabled_at timestamptz,
  ADD COLUMN totp_last_step bigint;

-- When a code was last entered on this session: the admin routes stay open for a fixed time after it.
ALTER TABLE sessions
  ADD COLUMN admin_verified_at timestamptz;

-- +goose Down
ALTER TABLE sessions DROP COLUMN admin_verified_at;

ALTER TABLE users
  DROP COLUMN totp_last_step,
  DROP COLUMN totp_enabled_at,
  DROP COLUMN totp_secret;

-- name: CreateUser :one
INSERT INTO users (email, password_hash)
VALUES ($1, $2)
ON CONFLICT ((lower(email))) DO NOTHING
RETURNING *;

-- name: CreateAdmin :one
INSERT INTO users (email, password_hash, role, status)
VALUES ($1, $2, 'admin', 'active')
ON CONFLICT ((lower(email))) DO NOTHING
RETURNING *;

-- name: GetUserByEmail :one
SELECT * FROM users
WHERE lower(email) = lower(sqlc.arg(email));

-- name: GetUserByID :one
SELECT * FROM users
WHERE id = $1;

-- name: StartTotpEnrollment :execrows
-- Starting the enrollment again before its confirmation replaces the secret; once enabled, nothing changes.
UPDATE users SET totp_secret = $2, updated_at = now()
WHERE id = $1 AND totp_enabled_at IS NULL;

-- name: EnableTotp :execrows
UPDATE users SET totp_enabled_at = now(), totp_last_step = $2, updated_at = now()
WHERE id = $1 AND totp_secret IS NOT NULL AND totp_enabled_at IS NULL;

-- name: UseTotpStep :execrows
-- A single statement, so two requests with the same code cannot both pass.
UPDATE users SET totp_last_step = $2, updated_at = now()
WHERE id = $1 AND totp_enabled_at IS NOT NULL AND (totp_last_step IS NULL OR totp_last_step < $2);

-- name: ResetTotp :one
-- Also clears the verification of the admin sessions, in the same statement: both happen or neither does.
WITH reset AS (
  UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL, updated_at = now()
  WHERE lower(email) = lower(sqlc.arg(email)) AND role = 'admin'
  RETURNING id
), cleared AS (
  UPDATE sessions SET admin_verified_at = NULL
  WHERE user_id IN (SELECT id FROM reset)
)
SELECT id FROM reset;

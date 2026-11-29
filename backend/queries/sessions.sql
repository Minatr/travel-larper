-- name: CreateSession :one
INSERT INTO sessions (user_id, token_hash, expires_at)
VALUES ($1, $2, $3)
RETURNING id;

-- name: GetSessionUser :one
SELECT sessions.id AS session_id, sessions.expires_at, sessions.admin_verified_at,
  users.id AS user_id, users.email, users.status, users.role, users.totp_enabled_at
FROM sessions
JOIN users ON users.id = sessions.user_id
WHERE sessions.token_hash = $1 AND sessions.expires_at > now();

-- name: ExtendSession :exec
UPDATE sessions SET expires_at = $2
WHERE id = $1;

-- name: VerifyAdminSession :exec
UPDATE sessions SET admin_verified_at = now()
WHERE id = $1;

-- name: ClearAdminVerifications :exec
UPDATE sessions SET admin_verified_at = NULL
WHERE user_id = $1;

-- name: DeleteSession :exec
DELETE FROM sessions
WHERE token_hash = $1;

-- name: DeleteExpiredSessions :exec
DELETE FROM sessions
WHERE expires_at <= now();

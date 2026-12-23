-- name: CreateUser :one
INSERT INTO users (email, password_hash, display_name)
VALUES ($1, $2, $3)
ON CONFLICT ((lower(email))) DO NOTHING
RETURNING *;

-- name: CreateAdmin :one
-- An admin only opens the admin panel, where nobody sees its name: the start of its email, as for the accounts that
-- existed before names.
INSERT INTO users (email, password_hash, display_name, role, status, activated_at)
VALUES ($1, $2, left(split_part($1, '@', 1), 30), 'admin', 'active', now())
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

-- name: ListAccounts :many
-- Grouped by status (pending, active, suspended, refused: status_order 3 to 0), the newest first in each group. Keyset
-- paging: with a cursor, only the accounts after it in this order, so that accounts changing status meanwhile do not
-- shift the next page. row_limit is one more than a page, to tell
-- whether a next page exists. search is a LIKE pattern, its wildcards already escaped by the caller; case and accents
-- aside. unaccent and its dictionary are named with their schema: the tests' search_path holds only their own schema,
-- and the one-argument unaccent looks its dictionary up there.
SELECT id, email, display_name, status, role, created_at, status_changed_at,
  (CASE status WHEN 'pending' THEN 3 WHEN 'active' THEN 2 WHEN 'suspended' THEN 1 ELSE 0 END)::int AS status_order
FROM users
WHERE (sqlc.narg(status)::text IS NULL OR status = sqlc.narg(status))
  AND (
    sqlc.narg(search)::text IS NULL
    OR public.unaccent('public.unaccent', email)
      ILIKE '%' || public.unaccent('public.unaccent', sqlc.narg(search)) || '%'
    OR public.unaccent('public.unaccent', display_name)
      ILIKE '%' || public.unaccent('public.unaccent', sqlc.narg(search)) || '%'
  )
  AND (
    NOT sqlc.arg(has_cursor)::boolean
    OR ((CASE status WHEN 'pending' THEN 3 WHEN 'active' THEN 2 WHEN 'suspended' THEN 1 ELSE 0 END), created_at, id)
      < (sqlc.arg(after_status_order)::int, sqlc.arg(after_created_at)::timestamptz, sqlc.arg(after_id)::uuid)
  )
ORDER BY status_order DESC, created_at DESC, id DESC
LIMIT sqlc.arg(row_limit)::bigint;

-- name: ChangeAccountStatus :one
-- The status only changes if it is still from_status, so two admins cannot apply conflicting actions. The sessions are
-- closed in the same statement when asked: both happen or neither does. activated_at keeps the first approval: a
-- suspended account made active again keeps its "travelling since".
WITH changed AS (
  UPDATE users SET status = sqlc.arg(to_status), status_changed_at = now(), updated_at = now(),
    activated_at = CASE WHEN sqlc.arg(to_status) = 'active' THEN coalesce(users.activated_at, now())
      ELSE users.activated_at END
  WHERE users.id = sqlc.arg(account_id) AND users.status = sqlc.arg(from_status)
  RETURNING users.id, users.email, users.display_name, users.status, users.role, users.created_at,
    users.status_changed_at
), closed AS (
  DELETE FROM sessions
  WHERE sqlc.arg(close_sessions)::boolean AND user_id IN (SELECT id FROM changed)
)
SELECT id, email, display_name, status, role, created_at, status_changed_at FROM changed;

-- name: CountAccountsByStatus :many
-- The number of accounts of each status; a status without any account has no row.
SELECT status, count(*) AS accounts FROM users
GROUP BY status;

-- name: GetOldestPendingSignup :one
-- When the account waiting the longest for approval signed up.
SELECT created_at FROM users
WHERE status = 'pending'
ORDER BY created_at
LIMIT 1;

-- name: CountSignupsSince :one
-- The accounts created after since; the admins, created by hand, do not count.
SELECT count(*) FROM users
WHERE role = 'user' AND created_at > sqlc.arg(since)::timestamptz;

-- name: CountPendingAccounts :one
-- How many accounts wait for approval.
SELECT count(*) FROM users
WHERE status = 'pending';

-- name: SetUserLanguage :exec
UPDATE users SET language = $2, updated_at = now()
WHERE id = $1;

-- name: SetUserDisplayName :exec
UPDATE users SET display_name = $2, updated_at = now()
WHERE id = $1;

-- name: ReplacePassword :exec
-- Closes the account's other sessions in the same statement: whoever else held one is logged out with the old
-- password, and both happen or neither does.
WITH changed AS (
  UPDATE users SET password_hash = sqlc.arg(password_hash), updated_at = now()
  WHERE users.id = sqlc.arg(user_id)
  RETURNING users.id
)
DELETE FROM sessions
WHERE sessions.user_id IN (SELECT id FROM changed) AND sessions.id <> sqlc.arg(kept_session_id);

-- name: DeleteOwnAccount :execrows
-- A user deletes an active or pending account only: a refused or suspended account stays, as the trace of the
-- decision, and an admin is deleted on the server. Checked here too, so an admin's action meanwhile wins. The sessions,
-- notes and places go with it (ON DELETE CASCADE); its calls to the external services stay counted, without it.
DELETE FROM users
WHERE id = $1 AND role = 'user' AND status IN ('active', 'pending');

-- name: DeleteAdmin :one
-- Only make delete-admin calls it: no API route deletes an admin. Returns its photo, whose file goes too.
DELETE FROM users
WHERE lower(email) = lower(sqlc.arg(email)) AND role = 'admin'
RETURNING id, photo_id;

-- name: ReplaceUserPhoto :one
-- Returns the photo replaced, NULL without one, so that its file can be deleted: "old" is the row before the update.
UPDATE users SET photo_id = sqlc.arg(photo_id), photo_bytes = sqlc.arg(photo_bytes), updated_at = now()
FROM users AS old
WHERE users.id = sqlc.arg(user_id) AND old.id = users.id
RETURNING old.photo_id AS previous_photo_id;

-- name: ClearUserPhoto :one
-- Returns the photo removed, NULL without one, so that its file can be deleted.
UPDATE users SET photo_id = NULL, photo_bytes = NULL, updated_at = now()
FROM users AS old
WHERE users.id = $1 AND old.id = users.id
RETURNING old.photo_id AS previous_photo_id;

-- name: SumPhotoBytes :one
-- The space all the profile photos take in R2.
SELECT coalesce(sum(photo_bytes), 0)::bigint AS bytes FROM users;

-- name: GetCountryNote :one
SELECT note, updated_at FROM country_notes
WHERE user_id = $1 AND country_code = $2;

-- name: UpsertCountryNote :one
INSERT INTO country_notes (user_id, country_code, note)
VALUES ($1, $2, $3)
ON CONFLICT (user_id, country_code) DO UPDATE SET note = EXCLUDED.note, updated_at = now()
RETURNING note, updated_at;

-- name: DeleteCountryNote :exec
DELETE FROM country_notes
WHERE user_id = $1 AND country_code = $2;

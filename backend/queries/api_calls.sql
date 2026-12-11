-- name: CreateAPICall :exec
INSERT INTO api_calls (service, user_id, outcome, error_kind, http_status, duration_ms)
VALUES ($1, $2, $3, $4, $5, $6);

-- name: CountUserAPICallsSince :one
-- The calls an account made to a service since a time, not those its cache answered: for its daily limit.
SELECT count(*) FROM api_calls
WHERE user_id = sqlc.arg(user_id) AND service = sqlc.arg(service) AND outcome <> 'cache_hit'
  AND created_at >= sqlc.arg(since);

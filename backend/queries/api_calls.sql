-- name: CreateAPICall :exec
INSERT INTO api_calls (service, user_id, outcome, error_kind, http_status, duration_ms)
VALUES ($1, $2, $3, $4, $5, $6);

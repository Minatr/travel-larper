-- name: CreateAPICall :exec
INSERT INTO api_calls (service, user_id, outcome, error_kind, http_status, duration_ms)
VALUES ($1, $2, $3, $4, $5, $6);

-- name: CountUserAPICallsSince :one
-- The calls an account made to a service since a time, not those its cache answered: for its daily limit.
SELECT count(*) FROM api_calls
WHERE user_id = sqlc.arg(user_id) AND service = sqlc.arg(service) AND outcome <> 'cache_hit'
  AND created_at >= sqlc.arg(since);

-- name: CountAPICallsBySlice :many
-- The calls of each service by outcome, in slices of slice_seconds counted back from until: slice 0 holds the most
-- recent ones. Only the calls after since, which is a whole number of slices before until.
SELECT
  service,
  floor(extract(epoch FROM (sqlc.arg(until)::timestamptz - created_at)) / sqlc.arg(slice_seconds)::float8)::int
    AS slice,
  count(*) FILTER (WHERE outcome = 'ok') AS ok,
  count(*) FILTER (WHERE outcome = 'cache_hit') AS cache_hit,
  count(*) FILTER (WHERE outcome = 'error') AS failed,
  count(*) FILTER (WHERE outcome = 'rate_limited') AS rate_limited
FROM api_calls
WHERE created_at > sqlc.arg(since)::timestamptz AND created_at <= sqlc.arg(until)::timestamptz
GROUP BY service, slice;

-- name: CountAPIErrorKinds :many
-- The failures of a service between since and until, by kind, the most frequent first.
SELECT error_kind, count(*) AS calls
FROM api_calls
WHERE service = sqlc.arg(service) AND outcome = 'error'
  AND created_at > sqlc.arg(since)::timestamptz AND created_at <= sqlc.arg(until)::timestamptz
GROUP BY error_kind
ORDER BY calls DESC, error_kind;

-- name: GetLastAPIError :one
-- The last failure of a service between since and until.
SELECT created_at, error_kind, http_status
FROM api_calls
WHERE service = sqlc.arg(service) AND outcome = 'error'
  AND created_at > sqlc.arg(since)::timestamptz AND created_at <= sqlc.arg(until)::timestamptz
ORDER BY created_at DESC
LIMIT 1;

-- name: GetAPICallStats :one
-- The response times of a service's real calls between since and until (the cache hits have none), rounded to the
-- millisecond, and how many requests came from visitors. timed_calls tells whether the times mean anything: they are 0
-- without any real call. The outer ::int tells sqlc the type, which it cannot infer through coalesce.
SELECT
  count(duration_ms) AS timed_calls,
  coalesce(round(percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms))::int, 0)::int AS median_ms,
  coalesce(round(percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms))::int, 0)::int AS slow_ms,
  count(*) FILTER (WHERE user_id IS NULL) AS visitor_requests
FROM api_calls
WHERE service = sqlc.arg(service)
  AND created_at > sqlc.arg(since)::timestamptz AND created_at <= sqlc.arg(until)::timestamptz;

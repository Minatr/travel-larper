-- +goose Up
-- One row per call to an external service, and one per answer its cache gave instead: what the admin dashboards will
-- count. user_id is empty for a visitor, and becomes empty when the account is deleted. No IP address is kept.
CREATE TABLE api_calls (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  service     text        NOT NULL,
  user_id     uuid        REFERENCES users (id) ON DELETE SET NULL,
  outcome     text        NOT NULL CHECK (outcome IN ('ok', 'cache_hit', 'error', 'rate_limited')),
  error_kind  text        CHECK (error_kind IN ('timeout', 'network', 'http', 'invalid_response', 'rate_limited')),
  http_status integer,
  duration_ms integer,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX api_calls_service_created_at_idx ON api_calls (service, created_at);
CREATE INDEX api_calls_user_id_created_at_idx ON api_calls (user_id, created_at);

-- +goose Down
DROP TABLE api_calls;

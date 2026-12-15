-- +goose Up
-- When the account got its current status: shown by the admin panel ("suspended on 3 Dec"). updated_at would not do:
-- it changes with any other change of the account. Existing accounts take their sign-up time while pending, else their
-- last update, the closest known.
ALTER TABLE users ADD COLUMN status_changed_at timestamptz;
UPDATE users SET status_changed_at = CASE status WHEN 'pending' THEN created_at ELSE updated_at END;
ALTER TABLE users ALTER COLUMN status_changed_at SET NOT NULL, ALTER COLUMN status_changed_at SET DEFAULT now();

-- +goose Down
ALTER TABLE users DROP COLUMN status_changed_at;

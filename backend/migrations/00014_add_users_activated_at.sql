-- +goose Up
-- When an admin first approved the account: the "travelling since" of the profile. Unlike status_changed_at, it does
-- not move when the account is suspended then made active again. Existing accounts: the admins, created active by
-- hand, take their creation; the other approved accounts their last status change, the closest known.
ALTER TABLE users ADD COLUMN activated_at timestamptz;
UPDATE users SET activated_at = CASE WHEN role = 'admin' THEN created_at ELSE status_changed_at END
WHERE status IN ('active', 'suspended');

-- +goose Down
ALTER TABLE users DROP COLUMN activated_at;

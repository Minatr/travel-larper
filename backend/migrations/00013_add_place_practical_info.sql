-- +goose Up
-- Practical details of a place, read in OpenStreetMap or typed: a phone number, the means of payment accepted (none
-- listed: not known), and the day OpenStreetMap's hours were last checked by a mapper, shown beside them. The
-- service checks the phone's characters; the means of payment are a fixed list.
ALTER TABLE places
  ADD COLUMN phone text CHECK (phone <> ''),
  ADD COLUMN payment_methods text[] NOT NULL DEFAULT '{}' CHECK (payment_methods <@ ARRAY['card', 'cash']),
  ADD COLUMN hours_checked_on date;

-- +goose Down
ALTER TABLE places
  DROP COLUMN phone,
  DROP COLUMN payment_methods,
  DROP COLUMN hours_checked_on;

-- +goose Up
-- The details of a place, all optional. The price is in integer cents with its currency, never a float. The hours
-- are the week Monday first, each day a list of at most two {opens, closes} ranges, checked by the service; their
-- status tells hours read in OpenStreetMap from hours set by hand, which a lookup never replaces. NULL status: never
-- looked up. osm_ref is the OpenStreetMap object the place was found as; time_zone is computed from the position.
ALTER TABLE places
  ADD COLUMN price_cents bigint CHECK (price_cents >= 0),
  ADD COLUMN price_currency text CHECK (price_currency ~ '^[A-Z]{3}$'),
  ADD COLUMN website text CHECK (website <> ''),
  ADD COLUMN notes text CHECK (notes <> ''),
  ADD COLUMN hours jsonb,
  ADD COLUMN hours_status text CHECK (hours_status IN ('found', 'manual', 'missing', 'unreadable')),
  ADD COLUMN osm_ref text CHECK (osm_ref ~ '^(node|way|relation)/[0-9]+$'),
  ADD COLUMN time_zone text CHECK (time_zone <> ''),
  ADD CONSTRAINT places_price_check CHECK ((price_cents IS NULL) = (price_currency IS NULL)),
  ADD CONSTRAINT places_hours_check CHECK ((hours IS NOT NULL) = (hours_status IN ('found', 'manual')));

-- +goose Down
ALTER TABLE places
  DROP COLUMN price_cents,
  DROP COLUMN price_currency,
  DROP COLUMN website,
  DROP COLUMN notes,
  DROP COLUMN hours,
  DROP COLUMN hours_status,
  DROP COLUMN osm_ref,
  DROP COLUMN time_zone;

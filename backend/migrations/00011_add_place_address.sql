-- +goose Up
-- The address of a place, found from its position when it is placed (Photon): the full one for its sheet, the town
-- alone for the lists. Optional: a peak, a beach or a point placed while the search was down has none.
ALTER TABLE places
  ADD COLUMN address text CHECK (address <> ''),
  ADD COLUMN city text CHECK (city <> '');

-- +goose Down
ALTER TABLE places
  DROP COLUMN address,
  DROP COLUMN city;

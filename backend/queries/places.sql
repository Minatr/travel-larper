-- name: ListPlaces :many
-- The position is stored as a PostGIS geography and read back as latitude and longitude. Every place query returns
-- these columns in this order, so that the service converts one row type into another.
SELECT id, country_code, name, category, must_do, visited,
  ST_Y(location::geometry)::float8 AS latitude, ST_X(location::geometry)::float8 AS longitude,
  address, city, price_cents, price_currency, website, notes, hours, hours_status, time_zone, osm_ref, phone,
  payment_methods, hours_checked_on, created_at, updated_at
FROM places
WHERE user_id = $1 AND country_code = $2
ORDER BY created_at, id;

-- name: ListAllPlaces :many
-- The whole library, for the profile's register: the same columns as ListPlaces.
SELECT id, country_code, name, category, must_do, visited,
  ST_Y(location::geometry)::float8 AS latitude, ST_X(location::geometry)::float8 AS longitude,
  address, city, price_cents, price_currency, website, notes, hours, hours_status, time_zone, osm_ref, phone,
  payment_methods, hours_checked_on, created_at, updated_at
FROM places
WHERE user_id = $1
ORDER BY country_code, created_at, id;

-- name: CreatePlace :one
INSERT INTO places (
  user_id, country_code, name, category, must_do, location, address, city, price_cents, price_currency, website,
  notes, osm_ref, time_zone, phone, payment_methods
)
VALUES (
  sqlc.arg(user_id), sqlc.arg(country_code), sqlc.arg(name), sqlc.arg(category), sqlc.arg(must_do),
  ST_SetSRID(ST_MakePoint(sqlc.arg(longitude)::float8, sqlc.arg(latitude)::float8), 4326)::geography,
  sqlc.narg(address), sqlc.narg(city), sqlc.narg(price_cents), sqlc.narg(price_currency), sqlc.narg(website),
  sqlc.narg(notes), sqlc.narg(osm_ref), sqlc.narg(time_zone), sqlc.narg(phone),
  COALESCE(sqlc.narg(payment_methods)::text[], '{}')
)
RETURNING id, country_code, name, category, must_do, visited,
  ST_Y(location::geometry)::float8 AS latitude, ST_X(location::geometry)::float8 AS longitude,
  address, city, price_cents, price_currency, website, notes, hours, hours_status, time_zone, osm_ref, phone,
  payment_methods, hours_checked_on, created_at, updated_at;

-- name: UpdatePlace :one
-- A null argument leaves its column as it is; the position changes when a latitude is given, the service sending the
-- longitude with it. An empty address or city clears it: the place moved where none is known. The price changes when
-- a currency is given, the service sending the amount with it; an empty currency clears the price. An empty website,
-- notes or phone clears them; the means of payment are replaced when given, an empty list clearing them.
UPDATE places SET
  name = COALESCE(sqlc.narg(name)::text, name),
  category = COALESCE(sqlc.narg(category)::text, category),
  must_do = COALESCE(sqlc.narg(must_do)::boolean, must_do),
  visited = COALESCE(sqlc.narg(visited)::boolean, visited),
  location = CASE
    WHEN sqlc.narg(latitude)::float8 IS NULL THEN location
    ELSE ST_SetSRID(ST_MakePoint(sqlc.narg(longitude)::float8, sqlc.narg(latitude)::float8), 4326)::geography
  END,
  address = CASE WHEN sqlc.narg(address)::text IS NULL THEN address ELSE NULLIF(sqlc.narg(address)::text, '') END,
  city = CASE WHEN sqlc.narg(city)::text IS NULL THEN city ELSE NULLIF(sqlc.narg(city)::text, '') END,
  price_cents = CASE
    WHEN sqlc.narg(price_currency)::text IS NULL THEN price_cents
    WHEN sqlc.narg(price_currency)::text = '' THEN NULL
    ELSE sqlc.narg(price_cents)::bigint
  END,
  price_currency = CASE
    WHEN sqlc.narg(price_currency)::text IS NULL THEN price_currency
    ELSE NULLIF(sqlc.narg(price_currency)::text, '')
  END,
  website = CASE WHEN sqlc.narg(website)::text IS NULL THEN website ELSE NULLIF(sqlc.narg(website)::text, '') END,
  notes = CASE WHEN sqlc.narg(notes)::text IS NULL THEN notes ELSE NULLIF(sqlc.narg(notes)::text, '') END,
  phone = CASE WHEN sqlc.narg(phone)::text IS NULL THEN phone ELSE NULLIF(sqlc.narg(phone)::text, '') END,
  payment_methods = COALESCE(sqlc.narg(payment_methods)::text[], payment_methods),
  time_zone = COALESCE(sqlc.narg(time_zone)::text, time_zone),
  updated_at = now()
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id)
RETURNING id, country_code, name, category, must_do, visited,
  ST_Y(location::geometry)::float8 AS latitude, ST_X(location::geometry)::float8 AS longitude,
  address, city, price_cents, price_currency, website, notes, hours, hours_status, time_zone, osm_ref, phone,
  payment_methods, hours_checked_on, created_at, updated_at;

-- name: DeletePlace :execrows
DELETE FROM places
WHERE id = $1 AND user_id = $2;

-- name: GetPlace :one
-- A place of the user: none for someone else's, like an unknown one.
SELECT id, country_code, name, category, must_do, visited,
  ST_Y(location::geometry)::float8 AS latitude, ST_X(location::geometry)::float8 AS longitude,
  address, city, price_cents, price_currency, website, notes, hours, hours_status, time_zone, osm_ref, phone,
  payment_methods, hours_checked_on, created_at, updated_at
FROM places
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id);

-- name: SetPlaceHours :one
-- Sets the hours of a place of the user, their status and the day OpenStreetMap's were last checked (NULL for hours
-- set by hand or none); NULL hours and status forget them. A NULL time zone keeps the one it has. With keep_manual, hours set by hand are left alone and no row comes back: a lookup never replaces them,
-- even when the user sets them while it runs.
UPDATE places SET
  hours = sqlc.narg(hours)::jsonb,
  hours_status = sqlc.narg(hours_status)::text,
  hours_checked_on = sqlc.narg(hours_checked_on)::date,
  time_zone = COALESCE(sqlc.narg(time_zone)::text, time_zone),
  updated_at = now()
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id)
  AND (NOT sqlc.arg(keep_manual)::boolean OR hours_status IS DISTINCT FROM 'manual')
RETURNING id, country_code, name, category, must_do, visited,
  ST_Y(location::geometry)::float8 AS latitude, ST_X(location::geometry)::float8 AS longitude,
  address, city, price_cents, price_currency, website, notes, hours, hours_status, time_zone, osm_ref, phone,
  payment_methods, hours_checked_on, created_at, updated_at;

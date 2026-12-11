-- name: ListPlaces :many
-- The position is stored as a PostGIS geography and read back as latitude and longitude. Every place query returns
-- these columns in this order, so that the service converts one row type into another.
SELECT id, country_code, name, category, must_do, visited,
  ST_Y(location::geometry)::float8 AS latitude, ST_X(location::geometry)::float8 AS longitude,
  address, city, created_at, updated_at
FROM places
WHERE user_id = $1 AND country_code = $2
ORDER BY created_at, id;

-- name: CreatePlace :one
INSERT INTO places (user_id, country_code, name, category, must_do, location, address, city)
VALUES (
  sqlc.arg(user_id), sqlc.arg(country_code), sqlc.arg(name), sqlc.arg(category), sqlc.arg(must_do),
  ST_SetSRID(ST_MakePoint(sqlc.arg(longitude)::float8, sqlc.arg(latitude)::float8), 4326)::geography,
  sqlc.narg(address), sqlc.narg(city)
)
RETURNING id, country_code, name, category, must_do, visited,
  ST_Y(location::geometry)::float8 AS latitude, ST_X(location::geometry)::float8 AS longitude,
  address, city, created_at, updated_at;

-- name: UpdatePlace :one
-- A null argument leaves its column as it is; the position changes when a latitude is given, the service sending the
-- longitude with it. An empty address or city clears it: the place moved where none is known.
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
  updated_at = now()
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id)
RETURNING id, country_code, name, category, must_do, visited,
  ST_Y(location::geometry)::float8 AS latitude, ST_X(location::geometry)::float8 AS longitude,
  address, city, created_at, updated_at;

-- name: DeletePlace :execrows
DELETE FROM places
WHERE id = $1 AND user_id = $2;

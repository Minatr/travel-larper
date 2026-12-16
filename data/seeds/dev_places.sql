-- Places of dev@gmail.com, to see the pins and the "Places" tab without adding them one by one: Paris (clustered when
-- zoomed out), Marseille and Martinique (a distant territory), with each category, must-do and visited, and their
-- address as Photon gives it (none for the calanques, out in nature).
-- Loaded by `make db-seed` after the accounts; only once: nothing is added while dev@ already has places.
CREATE TEMPORARY TABLE dev_places (
  name text, category text, must_do boolean, visited boolean, longitude float8, latitude float8, address text, city text
);
INSERT INTO dev_places VALUES
  ('Louvre', 'visit', true, false, 2.3376, 48.8606, 'Rue de Rivoli, Paris', 'Paris'),
  ('Tour Eiffel', 'visit', false, true, 2.2945, 48.8584, '5 Avenue Anatole France, Paris', 'Paris'),
  ('Le Comptoir du Relais', 'food', true, true, 2.3387, 48.8517, '9 Carrefour de l''Odéon, Paris', 'Paris'),
  ('Rex Club', 'nightlife', false, false, 2.3477, 48.8707, '5 Boulevard Poissonnière, Paris', 'Paris'),
  ('Canal Saint-Martin', 'nature', false, false, 2.3662, 48.8710, 'Quai de Valmy, Paris', 'Paris'),
  ('Galeries Lafayette', 'shopping', false, false, 2.3320, 48.8738, '40 Boulevard Haussmann, Paris', 'Paris'),
  ('Hôtel du Centre', 'lodging', false, false, 2.3470, 48.8640, '13 Rue Saint-Denis, Paris', 'Paris'),
  ('Point de vue de Belleville', 'other', false, false, 2.3849, 48.8716, 'Rue Piat, Paris', 'Paris'),
  ('Calanques de Marseille', 'nature', true, false, 5.4500, 43.2100, NULL, NULL),
  ('Plage des Salines', 'nature', false, false, -60.8800, 14.4000, 'Route des Salines, Sainte-Anne', 'Sainte-Anne');

INSERT INTO places (user_id, country_code, name, category, must_do, visited, location, address, city)
SELECT users.id, 'FR', place.name, place.category, place.must_do, place.visited,
  ST_MakePoint(place.longitude, place.latitude)::geography, place.address, place.city
FROM users, dev_places AS place
WHERE lower(users.email) = 'dev@gmail.com'
  AND NOT EXISTS (SELECT 1 FROM places WHERE places.user_id = users.id);

-- Places seeded before they had an address get it, matched by name and position: one renamed or moved since is left
-- alone.
UPDATE places SET address = place.address, city = place.city
FROM users, dev_places AS place
WHERE places.user_id = users.id AND lower(users.email) = 'dev@gmail.com'
  AND places.name = place.name AND places.address IS NULL AND place.address IS NOT NULL
  AND ST_DWithin(places.location, ST_MakePoint(place.longitude, place.latitude)::geography, 100);

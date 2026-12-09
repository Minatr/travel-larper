-- Places of dev@gmail.com, to see the pins and the "Places" tab without adding them one by one: Paris (clustered when
-- zoomed out), Marseille and Martinique (a distant territory), with each category, must-do and visited.
-- Loaded by `make db-seed` after the accounts; only once: nothing is added while dev@ already has places.
INSERT INTO places (user_id, country_code, name, category, must_do, visited, location)
SELECT users.id, 'FR', place.name, place.category, place.must_do, place.visited,
  ST_MakePoint(place.longitude, place.latitude)::geography
FROM users, (VALUES
  ('Louvre', 'visit', true, false, 2.3376, 48.8606),
  ('Tour Eiffel', 'visit', false, true, 2.2945, 48.8584),
  ('Le Comptoir du Relais', 'food', true, true, 2.3387, 48.8517),
  ('Rex Club', 'nightlife', false, false, 2.3477, 48.8707),
  ('Canal Saint-Martin', 'nature', false, false, 2.3662, 48.8710),
  ('Galeries Lafayette', 'shopping', false, false, 2.3320, 48.8738),
  ('Hôtel du Centre', 'lodging', false, false, 2.3470, 48.8640),
  ('Point de vue de Belleville', 'other', false, false, 2.3849, 48.8716),
  ('Calanques de Marseille', 'nature', true, false, 5.4500, 43.2100),
  ('Plage des Salines', 'nature', false, false, -60.8800, 14.4000)
) AS place(name, category, must_do, visited, longitude, latitude)
WHERE lower(users.email) = 'dev@gmail.com'
  AND NOT EXISTS (SELECT 1 FROM places WHERE places.user_id = users.id);

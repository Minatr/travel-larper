-- Places of dev@gmail.com, to see the pins and the "Places" tab without adding them one by one: Paris (clustered when
-- zoomed out), Marseille and Martinique (a distant territory), with each category, must-do and visited, and their
-- address as Photon gives it (none for the calanques, out in nature). Some have details, to see each state of a place's
-- sheet: hours found (with the day they were checked), set by hand, overnight, missing, unreadable, or never looked up.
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

-- The details, for the places seeded without any: one edited by hand since is left alone.
CREATE TEMPORARY TABLE dev_place_details (
  name text, price_cents bigint, price_currency text, website text, notes text, hours_status text, hours jsonb,
  time_zone text
);
INSERT INTO dev_place_details VALUES
  ('Louvre', 2200, 'EUR', 'https://www.louvre.fr', 'Book a time slot online. Free on the first Friday evening.',
    'found', '{"days": [
      [{"opens": "09:00", "closes": "18:00"}], [],
      [{"opens": "09:00", "closes": "21:00"}], [{"opens": "09:00", "closes": "18:00"}],
      [{"opens": "09:00", "closes": "21:00"}], [{"opens": "09:00", "closes": "18:00"}],
      [{"opens": "09:00", "closes": "18:00"}]]}', 'Europe/Paris'),
  ('Tour Eiffel', 3600, 'EUR', NULL, NULL, 'found', '{"days": [
      [{"opens": "09:30", "closes": "23:45"}], [{"opens": "09:30", "closes": "23:45"}],
      [{"opens": "09:30", "closes": "23:45"}], [{"opens": "09:30", "closes": "23:45"}],
      [{"opens": "09:30", "closes": "23:45"}], [{"opens": "09:30", "closes": "23:45"}],
      [{"opens": "09:30", "closes": "23:45"}]]}', 'Europe/Paris'),
  ('Le Comptoir du Relais', 4500, 'EUR', 'https://www.hotel-paris-relais-saint-germain.com',
    E'No booking at lunch.\nTry the pâté.',
    'manual', '{"days": [
      [{"opens": "12:00", "closes": "14:30"}, {"opens": "19:00", "closes": "23:00"}],
      [{"opens": "12:00", "closes": "14:30"}, {"opens": "19:00", "closes": "23:00"}],
      [{"opens": "12:00", "closes": "14:30"}, {"opens": "19:00", "closes": "23:00"}],
      [{"opens": "12:00", "closes": "14:30"}, {"opens": "19:00", "closes": "23:00"}],
      [{"opens": "12:00", "closes": "14:30"}, {"opens": "19:00", "closes": "23:00"}],
      [{"opens": "12:00", "closes": "14:30"}, {"opens": "19:00", "closes": "23:00"}],
      []]}', 'Europe/Paris'),
  ('Rex Club', 1500, 'EUR', NULL, NULL, 'found', '{"days": [[], [], [],
      [{"opens": "23:00", "closes": "06:00"}], [{"opens": "23:00", "closes": "06:00"}],
      [{"opens": "23:00", "closes": "06:00"}], []]}', 'Europe/Paris'),
  ('Galeries Lafayette', NULL, NULL, 'https://haussmann.galerieslafayette.com', NULL, 'unreadable', NULL, NULL),
  ('Calanques de Marseille', 0, 'EUR', NULL, 'Closed on red alert days (fire risk): check the morning before.',
    'missing', NULL, NULL),
  ('Plage des Salines', NULL, NULL, NULL, NULL, 'missing', NULL, NULL);

UPDATE places SET price_cents = detail.price_cents, price_currency = detail.price_currency,
  website = detail.website, notes = detail.notes, hours_status = detail.hours_status, hours = detail.hours,
  time_zone = detail.time_zone
FROM users, dev_place_details AS detail
WHERE places.user_id = users.id AND lower(users.email) = 'dev@gmail.com' AND places.name = detail.name
  AND places.price_cents IS NULL AND places.website IS NULL AND places.notes IS NULL AND places.hours_status IS NULL;

-- The practical details, for the places seeded without any: the phone, the means of payment and the day the hours
-- found were checked. One edited by hand since is left alone.
CREATE TEMPORARY TABLE dev_place_practical (
  name text, phone text, payment_methods text[], hours_checked_on date
);
INSERT INTO dev_place_practical VALUES
  ('Louvre', '+33 1 40 20 53 17', '{card,cash}', '2026-10-02'),
  ('Tour Eiffel', NULL, '{card}', NULL),
  ('Le Comptoir du Relais', '+33 1 44 27 07 50', '{card,cash}', NULL),
  ('Rex Club', NULL, '{cash}', '2025-06-14');

UPDATE places SET phone = practical.phone, payment_methods = practical.payment_methods,
  hours_checked_on = practical.hours_checked_on
FROM users, dev_place_practical AS practical
WHERE places.user_id = users.id AND lower(users.email) = 'dev@gmail.com' AND places.name = practical.name
  AND places.phone IS NULL AND places.payment_methods = '{}' AND places.hours_checked_on IS NULL;

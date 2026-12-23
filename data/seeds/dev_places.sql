-- Places of dev@gmail.com, to see the pins and the "Places" tab without adding them one by one: Paris (clustered when
-- zoomed out), Marseille and Martinique (a distant territory), with each category, must-do and visited, and their
-- address as Photon gives it (none for the calanques, out in nature); then places across Europe and the world, for the
-- profile's register (several countries, pages to turn). Some have details, to see each state of a place's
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

-- Places across Europe and the world, for the profile's register: a few per country, added over the last months so
-- that "latest first" has an order. Each is added once, by name: one deleted by hand comes back at the next seed.
CREATE TEMPORARY TABLE dev_world_places (
  country text, name text, category text, must_do boolean, visited boolean, longitude float8, latitude float8,
  city text, days_ago integer
);
INSERT INTO dev_world_places VALUES
  ('IT', 'Colisée', 'visit', true, true, 12.4922, 41.8902, 'Rome', 120),
  ('IT', 'Trastevere', 'nature', false, true, 12.4700, 41.8890, 'Rome', 119),
  ('IT', 'Da Enzo al 29', 'food', true, false, 12.4776, 41.8885, 'Rome', 118),
  ('IT', 'Galerie des Offices', 'visit', true, false, 11.2553, 43.7678, 'Florence', 90),
  ('IT', 'Mercato Centrale', 'food', false, false, 11.2536, 43.7764, 'Florence', 89),
  ('ES', 'Sagrada Família', 'visit', true, true, 2.1744, 41.4036, 'Barcelone', 200),
  ('ES', 'Park Güell', 'nature', false, true, 2.1527, 41.4145, 'Barcelone', 199),
  ('ES', 'La Boqueria', 'shopping', false, true, 2.1716, 41.3818, 'Barcelone', 198),
  ('ES', 'Bunkers del Carmel', 'other', false, false, 2.1617, 41.4189, 'Barcelone', 60),
  ('ES', 'Alhambra', 'visit', true, false, -3.5881, 37.1761, 'Grenade', 30),
  ('PT', 'Tour de Belém', 'visit', false, true, -9.2160, 38.6916, 'Lisbonne', 250),
  ('PT', 'Time Out Market', 'food', false, true, -9.1459, 38.7071, 'Lisbonne', 249),
  ('PT', 'LX Factory', 'shopping', false, false, -9.1786, 38.7036, 'Lisbonne', 248),
  ('PT', 'Palais de Pena', 'visit', true, false, -9.3904, 38.7876, 'Sintra', 247),
  ('DE', 'Porte de Brandebourg', 'visit', false, false, 13.3777, 52.5163, 'Berlin', 45),
  ('DE', 'Berghain', 'nightlife', true, false, 13.4430, 52.5111, 'Berlin', 44),
  ('DE', 'Mauerpark', 'nature', false, false, 13.4022, 52.5433, 'Berlin', 43),
  ('GB', 'British Museum', 'visit', true, true, -0.1270, 51.5194, 'Londres', 400),
  ('GB', 'Borough Market', 'food', false, true, -0.0910, 51.5055, 'Londres', 399),
  ('GB', 'Hyde Park', 'nature', false, true, -0.1657, 51.5073, 'Londres', 398),
  ('NL', 'Rijksmuseum', 'visit', true, false, 4.8852, 52.3600, 'Amsterdam', 15),
  ('NL', 'Vondelpark', 'nature', false, false, 4.8680, 52.3580, 'Amsterdam', 14),
  ('GR', 'Acropole', 'visit', true, false, 23.7257, 37.9715, 'Athènes', 10),
  ('GR', 'Oia', 'nature', true, false, 25.3753, 36.4618, 'Santorin', 9),
  ('CH', 'Chapelle du pont de Lucerne', 'visit', false, false, 8.3075, 47.0517, 'Lucerne', 70),
  ('JP', 'Fushimi Inari', 'visit', true, false, 135.7727, 34.9671, 'Kyoto', 5),
  ('JP', 'Arashiyama', 'nature', false, false, 135.6720, 35.0170, 'Kyoto', 5),
  ('JP', 'Nishiki Market', 'food', false, false, 135.7650, 35.0050, 'Kyoto', 4),
  ('JP', 'Shibuya Crossing', 'other', false, false, 139.7005, 35.6595, 'Tokyo', 3),
  ('JP', 'Golden Gai', 'nightlife', false, false, 139.7046, 35.6940, 'Tokyo', 3),
  ('US', 'Central Park', 'nature', false, true, -73.9654, 40.7829, 'New York', 600),
  ('US', 'The Met', 'visit', true, true, -73.9632, 40.7794, 'New York', 599),
  ('US', 'Katz''s Delicatessen', 'food', false, true, -73.9874, 40.7223, 'New York', 598),
  ('US', 'Golden Gate Bridge', 'visit', false, false, -122.4783, 37.8199, 'San Francisco', 25),
  ('CA', 'Vieux-Québec', 'visit', true, true, -71.2075, 46.8123, 'Québec', 700),
  ('CA', 'Parc national de Banff', 'nature', true, false, -115.5708, 51.1784, 'Banff', 35),
  ('MA', 'Jemaa el-Fna', 'visit', false, false, -7.9891, 31.6258, 'Marrakech', 50),
  ('MA', 'Jardin Majorelle', 'nature', false, false, -8.0031, 31.6417, 'Marrakech', 49),
  ('TH', 'Wat Pho', 'visit', false, false, 100.4930, 13.7465, 'Bangkok', 20),
  ('MX', 'Chichén Itzá', 'visit', true, false, -88.5686, 20.6843, 'Tinum', 12),
  ('AU', 'Opéra de Sydney', 'visit', false, false, 151.2153, -33.8568, 'Sydney', 8),
  ('BR', 'Pain de Sucre', 'nature', false, false, -43.1566, -22.9486, 'Rio de Janeiro', 7);

INSERT INTO places (user_id, country_code, name, category, must_do, visited, location, city, created_at, updated_at)
SELECT users.id, place.country, place.name, place.category, place.must_do, place.visited,
  ST_MakePoint(place.longitude, place.latitude)::geography, place.city,
  now() - make_interval(days => place.days_ago), now() - make_interval(days => place.days_ago)
FROM users, dev_world_places AS place
WHERE lower(users.email) = 'dev@gmail.com'
  AND NOT EXISTS (SELECT 1 FROM places WHERE places.user_id = users.id AND places.name = place.name);

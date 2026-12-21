-- A crowd of 150 local development accounts, to see the admin panel with a lot to show: three pages of accounts,
-- every status, names with accents and long ones. Same password as the other dev accounts (12345678).
-- Loaded by `make db-seed` after dev_accounts.sql; the unaccent extension comes from the migrations. Both lists have
-- a prime length (31 and 13): every status, one account in ten, still gets a mix of names.
INSERT INTO users (
  email, display_name, password_hash, status, role, created_at, updated_at, status_changed_at, activated_at
)
SELECT
  format(
    '%s.%s%s@example.com',
    lower(unaccent(first_names[1 + n % array_length(first_names, 1)])),
    lower(unaccent(last_names[1 + n % array_length(last_names, 1)])),
    n
  ),
  first_names[1 + n % array_length(first_names, 1)],
  '$argon2id$v=19$m=19456,t=2,p=1$bnwqT8+hMMei5SktY0o0Lw$lAQBIXcGdkbFjqoQj2ZwBye9ocNRYuUJO5XNXmVR7YM',
  -- About one in ten waits for approval, one in ten is suspended, one in ten refused; the others are active.
  CASE n % 10 WHEN 0 THEN 'pending' WHEN 1 THEN 'suspended' WHEN 2 THEN 'refused' ELSE 'active' END,
  'user',
  now() - n * interval '13 hours',
  now() - n * interval '13 hours',
  -- Approved, suspended or refused a few days after signing up, never in the future.
  CASE WHEN n % 10 = 0 THEN now() - n * interval '13 hours'
    ELSE least(now(), now() - n * interval '13 hours' + (n % 5) * interval '1 day') END,
  -- The approval of the active and suspended accounts: the same day, the only status change they had.
  CASE WHEN n % 10 IN (0, 2) THEN NULL
    ELSE least(now(), now() - n * interval '13 hours' + (n % 5) * interval '1 day') END
FROM
  generate_series(1, 150) AS n,
  (
    SELECT
      ARRAY[
        'Léa', 'Chloé', 'Inès', 'Zoé', 'Noé', 'Élodie', 'Hélène', 'Jérôme', 'François', 'Maëlle', 'Anaïs', 'Gaël',
        'José', 'Tomás', 'Björn', 'Søren', 'Renée', 'Céline', 'Benoît', 'Raphaël', 'Émile', 'Marie-Amélie', 'Hugo',
        'Camille', 'Yuki', 'Lucas', 'Sarah', 'Nathan', 'Emma', 'Maximilien-Alexandre', 'Juliette'
      ] AS first_names,
      ARRAY[
        'moreau', 'dubois', 'garcía', 'müller', 'lefèvre', 'nguyen', 'rossi', 'kowalski', 'martin', 'bernard',
        'de-la-villardiere-montgolfier', 'tanaka', 'silva'
      ] AS last_names
  ) AS names
ON CONFLICT ((lower(email))) DO NOTHING;

-- Local development accounts, password 12345678, already active: dev@gmail.com (user) and admin@gmail.com (admin).
-- The admin has two-factor authentication with the public key JBSWY3DPEHPK3PXP, to type in an authenticator app.
-- Loaded by `make db-seed`, never by the migrations, so production stays empty: a production admin is created with
-- `make create-admin`.
INSERT INTO users (email, password_hash, status, role, totp_secret, totp_enabled_at)
VALUES
  (
    'dev@gmail.com',
    '$argon2id$v=19$m=19456,t=2,p=1$bnwqT8+hMMei5SktY0o0Lw$lAQBIXcGdkbFjqoQj2ZwBye9ocNRYuUJO5XNXmVR7YM',
    'active',
    'user',
    NULL,
    NULL
  ),
  (
    'admin@gmail.com',
    '$argon2id$v=19$m=19456,t=2,p=1$bnwqT8+hMMei5SktY0o0Lw$lAQBIXcGdkbFjqoQj2ZwBye9ocNRYuUJO5XNXmVR7YM',
    'active',
    'admin',
    'JBSWY3DPEHPK3PXP',
    now()
  )
ON CONFLICT ((lower(email))) DO NOTHING;

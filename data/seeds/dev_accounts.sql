-- Local development accounts, password 12345678: dev@gmail.com (user, active), pending@gmail.com (user, waiting for an
-- admin's approval) and admin@gmail.com (admin, active).
-- The admin has two-factor authentication with the public key JBSWY3DPEHPK3PXP, to type in an authenticator app.
-- Loaded by `make db-seed`, never by the migrations, so production stays empty: a production admin is created with
-- `make create-admin`.
INSERT INTO users (email, display_name, password_hash, status, role, totp_secret, totp_enabled_at, activated_at)
VALUES
  (
    'dev@gmail.com',
    'Dev',
    '$argon2id$v=19$m=19456,t=2,p=1$bnwqT8+hMMei5SktY0o0Lw$lAQBIXcGdkbFjqoQj2ZwBye9ocNRYuUJO5XNXmVR7YM',
    'active',
    'user',
    NULL,
    NULL,
    now()
  ),
  (
    'pending@gmail.com',
    'Pending',
    '$argon2id$v=19$m=19456,t=2,p=1$bnwqT8+hMMei5SktY0o0Lw$lAQBIXcGdkbFjqoQj2ZwBye9ocNRYuUJO5XNXmVR7YM',
    'pending',
    'user',
    NULL,
    NULL,
    NULL
  ),
  (
    'admin@gmail.com',
    'Admin',
    '$argon2id$v=19$m=19456,t=2,p=1$bnwqT8+hMMei5SktY0o0Lw$lAQBIXcGdkbFjqoQj2ZwBye9ocNRYuUJO5XNXmVR7YM',
    'active',
    'admin',
    'JBSWY3DPEHPK3PXP',
    now(),
    now()
  )
ON CONFLICT ((lower(email))) DO NOTHING;

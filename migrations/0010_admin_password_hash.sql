-- Store PBKDF2-SHA256 hashed admin password so password can be rotated directly from the UI
ALTER TABLE company_settings ADD COLUMN admin_password_hash TEXT NOT NULL DEFAULT '';

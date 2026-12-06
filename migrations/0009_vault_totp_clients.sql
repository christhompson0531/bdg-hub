-- Upgrade Secret Vault with Client/Project linkage (for unmanaged/client-wide accounts) + Encrypted TOTP 2FA Seeds & Backup Codes
ALTER TABLE domain_secrets ADD COLUMN client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL;
ALTER TABLE domain_secrets ADD COLUMN totp_secret_enc TEXT NOT NULL DEFAULT '';
ALTER TABLE domain_secrets ADD COLUMN has_totp INTEGER NOT NULL DEFAULT 0;
ALTER TABLE domain_secrets ADD COLUMN backup_codes_enc TEXT NOT NULL DEFAULT '';
ALTER TABLE domain_secrets ADD COLUMN has_backup_codes INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_domain_secrets_client ON domain_secrets(client_id);

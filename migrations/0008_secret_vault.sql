-- Encrypted Domain Secret Vault (AES-256-GCM ciphertext stored in password_enc / notes_enc)
CREATE TABLE IF NOT EXISTS domain_secrets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id INTEGER REFERENCES sites(id) ON DELETE SET NULL,
  domain TEXT NOT NULL,
  customer_group TEXT NOT NULL DEFAULT '',
  account_label TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'cms',
  login_url TEXT NOT NULL DEFAULT '',
  username TEXT NOT NULL DEFAULT '',
  password_enc TEXT NOT NULL DEFAULT '',
  notes_enc TEXT NOT NULL DEFAULT '',
  has_password INTEGER NOT NULL DEFAULT 0,
  has_notes INTEGER NOT NULL DEFAULT 0,
  twofa_hint TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_domain_secrets_domain ON domain_secrets(domain, category);
CREATE INDEX IF NOT EXISTS idx_domain_secrets_site ON domain_secrets(site_id);

-- Security audit log + optional Admin TOTP 2FA + configurable session lifetime
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action);

ALTER TABLE company_settings ADD COLUMN admin_totp_secret_enc TEXT NOT NULL DEFAULT '';
ALTER TABLE company_settings ADD COLUMN admin_totp_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE company_settings ADD COLUMN session_ttl_days INTEGER NOT NULL DEFAULT 7;

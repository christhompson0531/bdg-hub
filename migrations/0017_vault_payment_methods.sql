-- Track monitored registrar/hosting billing accounts and non-sensitive payment method expiry metadata (brand, last4, exp MM/YYYY)
ALTER TABLE domain_secrets ADD COLUMN billing_monitored INTEGER NOT NULL DEFAULT 0;
ALTER TABLE domain_secrets ADD COLUMN payment_cards_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE domain_secrets ADD COLUMN payment_verified_at TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_domain_secrets_billing_monitored ON domain_secrets(billing_monitored);

CREATE TABLE IF NOT EXISTS client_intake_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL UNIQUE,
  company_name TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  domain TEXT NOT NULL DEFAULT '',
  lead_id INTEGER,
  inquiry_id INTEGER,
  project_summary TEXT NOT NULL DEFAULT '',
  payment_link_url TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL,
  submitted_at TEXT,
  submitted_ip TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_client_intake_tokens_domain ON client_intake_tokens(domain);

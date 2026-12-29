ALTER TABLE sites ADD COLUMN uptime_checks_total INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sites ADD COLUMN uptime_checks_ok INTEGER NOT NULL DEFAULT 0;

UPDATE sites
SET uptime_checks_total = 1,
    uptime_checks_ok = CASE WHEN uptime_status = 'up' THEN 1 ELSE 0 END
WHERE COALESCE(is_inactive, 0) = 0 AND uptime_status IN ('up', 'down') AND uptime_checks_total = 0;

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  company_name TEXT NOT NULL DEFAULT '',
  client_id INTEGER,
  source TEXT NOT NULL DEFAULT 'auto_client',
  status TEXT NOT NULL DEFAULT 'subscribed',
  unsubscribe_token TEXT NOT NULL DEFAULT '',
  subscribed_at TEXT NOT NULL DEFAULT (datetime('now')),
  unsubscribed_at TEXT
);

CREATE TABLE IF NOT EXISTS newsletter_editions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  edition_key TEXT NOT NULL UNIQUE,
  subject TEXT NOT NULL DEFAULT '',
  html_content TEXT NOT NULL DEFAULT '',
  text_content TEXT NOT NULL DEFAULT '',
  recipient_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  sent_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO newsletter_subscribers (email, name, company_name, client_id, source, status, unsubscribe_token)
SELECT LOWER(TRIM(billing_email)), name, name, id, 'existing_client_backfill', 'subscribed', lower(hex(randomblob(16)))
FROM clients
WHERE status = 'active' AND TRIM(COALESCE(billing_email, '')) LIKE '%@%.%';

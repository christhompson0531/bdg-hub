-- Track Brevo transactional email delivery & engagement signals on leads + idempotent Brevo event log
ALTER TABLE leads ADD COLUMN brevo_status TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN delivered_at TEXT DEFAULT NULL;
ALTER TABLE leads ADD COLUMN opened_at TEXT DEFAULT NULL;
ALTER TABLE leads ADD COLUMN last_opened_at TEXT DEFAULT NULL;
ALTER TABLE leads ADD COLUMN open_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN clicked_at TEXT DEFAULT NULL;
ALTER TABLE leads ADD COLUMN click_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN bounced_at TEXT DEFAULT NULL;
ALTER TABLE leads ADD COLUMN bounce_type TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN bounce_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN unsubscribed_at TEXT DEFAULT NULL;
ALTER TABLE leads ADD COLUMN brevo_last_event TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN brevo_last_event_at TEXT DEFAULT NULL;
ALTER TABLE leads ADD COLUMN brevo_synced_at TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_brevo_msg_id ON leads(brevo_message_id);
CREATE INDEX IF NOT EXISTS idx_leads_brevo_status ON leads(brevo_status);

CREATE TABLE IF NOT EXISTS brevo_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_key TEXT NOT NULL UNIQUE,
  lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  message_id TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL,
  event_at TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'poll',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_brevo_events_lead_id ON brevo_events(lead_id, event_at DESC);
CREATE INDEX IF NOT EXISTS idx_brevo_events_msg_id ON brevo_events(message_id);

-- Migration 0019: Per-email outreach attempt history, unsubscribe links/opt-outs, reply tracking, and DNC guardrails

ALTER TABLE leads ADD COLUMN unsubscribe_token TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN unsubscribe_source TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN unsubscribe_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN replied_at TEXT DEFAULT NULL;
ALTER TABLE leads ADD COLUMN reply_snippet TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN outreach_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN last_blocked_attempt_at TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_unsub_token ON leads(unsubscribe_token);
CREATE INDEX IF NOT EXISTS idx_leads_contact_email ON leads(LOWER(contact_email));

CREATE TABLE IF NOT EXISTS lead_outreach_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  campaign TEXT NOT NULL DEFAULT 'bdg-local',
  root_domain TEXT NOT NULL DEFAULT '',
  to_email TEXT NOT NULL,
  from_email TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  brevo_message_id TEXT NOT NULL DEFAULT '',
  is_test_mode INTEGER NOT NULL DEFAULT 0,
  delivery_status TEXT NOT NULL DEFAULT 'sent',
  status_detail TEXT NOT NULL DEFAULT '',
  sent_at TEXT NOT NULL DEFAULT (datetime('now')),
  status_updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_outreach_attempts_email ON lead_outreach_attempts(LOWER(to_email), is_test_mode, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_outreach_attempts_lead ON lead_outreach_attempts(lead_id, is_test_mode, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_outreach_attempts_msgid ON lead_outreach_attempts(brevo_message_id);

-- Dedicated prospect opt-out / Request No Contact guardrail registry (distinct from directory exclusions in lead_blocklist)
CREATE TABLE IF NOT EXISTS lead_do_not_contact (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL DEFAULT '',
  root_domain TEXT NOT NULL DEFAULT '',
  lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  reason TEXT NOT NULL DEFAULT '',
  blocked_attempts INTEGER NOT NULL DEFAULT 0,
  last_blocked_at TEXT DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_lead_dnc_email ON lead_do_not_contact(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_lead_dnc_domain ON lead_do_not_contact(LOWER(root_domain));

-- Backfill outreach_count and initial attempt history from already-sent leads
UPDATE leads SET outreach_count = 1 WHERE sent_at IS NOT NULL AND outreach_count = 0;
UPDATE leads SET replied_at = COALESCE(replied_at, updated_at) WHERE status IN ('replied', 'won') AND replied_at IS NULL;

INSERT INTO lead_outreach_attempts (
  lead_id, campaign, root_domain, to_email, from_email, subject, brevo_message_id, is_test_mode, delivery_status, status_detail, sent_at, status_updated_at
)
SELECT
  id,
  campaign,
  root_domain,
  LOWER(TRIM(contact_email)),
  COALESCE(NULLIF(sent_from, ''), 'sales@bootstrapdigitalgroup.com'),
  COALESCE(draft_subject, ''),
  COALESCE(brevo_message_id, ''),
  0,
  CASE
    WHEN unsubscribed_at IS NOT NULL OR brevo_status IN ('unsubscribed', 'spam') THEN 'unsubscribed'
    WHEN status = 'replied' THEN 'replied'
    WHEN status = 'won' THEN 'won'
    WHEN brevo_status != '' THEN brevo_status
    ELSE 'sent'
  END,
  COALESCE(bounce_reason, ''),
  sent_at,
  COALESCE(brevo_last_event_at, updated_at, sent_at)
FROM leads
WHERE sent_at IS NOT NULL AND TRIM(contact_email) != '';

INSERT INTO lead_do_not_contact (email, root_domain, lead_id, source, reason, created_at)
SELECT
  LOWER(TRIM(contact_email)),
  LOWER(TRIM(root_domain)),
  id,
  CASE WHEN brevo_status IN ('unsubscribed', 'spam') THEN 'brevo' ELSE 'manual' END,
  CASE WHEN bounce_reason != '' THEN bounce_reason ELSE 'Marked Do Not Contact' END,
  COALESCE(unsubscribed_at, updated_at, datetime('now'))
FROM leads
WHERE status = 'do_not_contact' OR unsubscribed_at IS NOT NULL;

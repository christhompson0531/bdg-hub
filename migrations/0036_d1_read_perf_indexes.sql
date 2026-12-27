-- Reduce Cloudflare D1 daily row reads sharply across hot 15m crons & dashboard queries
CREATE INDEX IF NOT EXISTS idx_leads_campaign_status_ready
  ON leads (campaign, status, outreach_count, mx_valid, revenue_score DESC, issue_count DESC);

CREATE INDEX IF NOT EXISTS idx_leads_root_domain_lower
  ON leads (LOWER(root_domain));

CREATE INDEX IF NOT EXISTS idx_leads_contact_email_lower
  ON leads (LOWER(contact_email));

CREATE INDEX IF NOT EXISTS idx_leads_sent_at
  ON leads (sent_at);

CREATE INDEX IF NOT EXISTS idx_leads_pool_email_kind
  ON leads (pool_status, email_kind, mx_valid);

CREATE INDEX IF NOT EXISTS idx_outreach_attempts_sent_at
  ON lead_outreach_attempts (is_test_mode, sent_at, campaign);

CREATE INDEX IF NOT EXISTS idx_brevo_events_lead_type
  ON brevo_events (lead_id, event_type);

CREATE INDEX IF NOT EXISTS idx_dnc_email_lower
  ON lead_do_not_contact (LOWER(email));

CREATE INDEX IF NOT EXISTS idx_dnc_domain_lower
  ON lead_do_not_contact (LOWER(root_domain));

CREATE INDEX IF NOT EXISTS idx_spam_prospects_status_ready
  ON spam_prospects (status, pitched_at, unsubscribed_at);

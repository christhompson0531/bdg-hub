-- Fix expression index mismatch (queries use LOWER(TRIM(...)), not LOWER(...))
-- and add covering sort/lookup indexes for GET /api/leads and POST /api/leads/upsert
CREATE INDEX IF NOT EXISTS idx_dnc_email_lower_trim
  ON lead_do_not_contact (LOWER(TRIM(email)));

CREATE INDEX IF NOT EXISTS idx_dnc_domain_lower_trim
  ON lead_do_not_contact (LOWER(TRIM(root_domain)));

CREATE INDEX IF NOT EXISTS idx_leads_domain_lower_trim
  ON leads (LOWER(TRIM(root_domain)));

CREATE INDEX IF NOT EXISTS idx_leads_email_lower_trim
  ON leads (LOWER(TRIM(contact_email)));

CREATE INDEX IF NOT EXISTS idx_leads_campaign_domain
  ON leads (campaign, root_domain);

CREATE INDEX IF NOT EXISTS idx_leads_score_order
  ON leads (revenue_score DESC, issue_count DESC);

CREATE INDEX IF NOT EXISTS idx_leads_campaign_status_score
  ON leads (campaign, status, revenue_score DESC, issue_count DESC);

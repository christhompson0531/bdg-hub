-- Lead Discovery, Audit & Outreach Engine (multi-campaign: bdg-local, bdg-openclaw, scr-dealers)
-- Enforces strict UNIQUE(campaign, root_domain) to eliminate duplicates permanently.

CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign TEXT NOT NULL DEFAULT 'bdg-local',
  root_domain TEXT NOT NULL,
  company_name TEXT NOT NULL DEFAULT '',
  website_url TEXT NOT NULL,
  city TEXT DEFAULT '',
  state TEXT DEFAULT '',
  country TEXT DEFAULT 'US',
  geo_ring TEXT NOT NULL DEFAULT 'local' CHECK (geo_ring IN ('local', 'state', 'national', 'global')),
  category TEXT DEFAULT '',
  source TEXT NOT NULL DEFAULT 'osm',
  issues_json TEXT NOT NULL DEFAULT '[]',
  issue_count INTEGER NOT NULL DEFAULT 0,
  has_ssl_issue INTEGER NOT NULL DEFAULT 0,
  has_mobile_issue INTEGER NOT NULL DEFAULT 0,
  stale_copyright_year INTEGER DEFAULT NULL,
  broken_links_count INTEGER NOT NULL DEFAULT 0,
  ttfb_ms INTEGER DEFAULT NULL,
  revenue_score INTEGER NOT NULL DEFAULT 50,
  contact_email TEXT DEFAULT '',
  contact_form_url TEXT DEFAULT '',
  mx_valid INTEGER NOT NULL DEFAULT 0,
  draft_subject TEXT DEFAULT '',
  draft_body TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'qualified', 'approved', 'sent', 'replied', 'won', 'dismissed', 'do_not_contact')),
  sent_at TEXT DEFAULT NULL,
  sent_from TEXT DEFAULT '',
  brevo_message_id TEXT DEFAULT '',
  converted_client_id INTEGER REFERENCES clients(id),
  audited_at TEXT DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(campaign, root_domain)
);

CREATE INDEX IF NOT EXISTS idx_leads_campaign_status ON leads(campaign, status);
CREATE INDEX IF NOT EXISTS idx_leads_issues ON leads(issue_count DESC, revenue_score DESC);
CREATE INDEX IF NOT EXISTS idx_leads_geo ON leads(geo_ring, state, city);

CREATE TABLE IF NOT EXISTS lead_blocklist (
  root_domain TEXT PRIMARY KEY,
  reason TEXT DEFAULT 'directory_or_excluded',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO lead_blocklist (root_domain, reason) VALUES
  ('yelp.com', 'directory'), ('indeed.com', 'directory'), ('linkedin.com', 'social'),
  ('facebook.com', 'social'), ('instagram.com', 'social'), ('twitter.com', 'social'),
  ('x.com', 'social'), ('youtube.com', 'social'), ('tiktok.com', 'social'),
  ('bbb.org', 'directory'), ('yellowpages.com', 'directory'), ('angi.com', 'directory'),
  ('houzz.com', 'directory'), ('thumbtack.com', 'directory'), ('nextdoor.com', 'social'),
  ('designrush.com', 'directory'), ('clutch.co', 'directory'), ('mapquest.com', 'directory'),
  ('wikipedia.org', 'reference'), ('google.com', 'platform'), ('apple.com', 'enterprise'),
  ('amazon.com', 'enterprise'), ('walmart.com', 'enterprise'), ('target.com', 'enterprise'),
  ('homedepot.com', 'enterprise'), ('lowes.com', 'enterprise'), ('costco.com', 'enterprise'),
  ('starbucks.com', 'enterprise'), ('mcdonalds.com', 'enterprise'), ('subway.com', 'enterprise'),
  ('turnerconstruction.com', 'enterprise'), ('bootstrapdigitalgroup.com', 'own_domain');

CREATE TABLE IF NOT EXISTS lead_campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  campaign_type TEXT NOT NULL DEFAULT 'outbound_leads' CHECK (campaign_type IN ('outbound_leads', 'spam_to_buyer')),
  target_audience TEXT NOT NULL DEFAULT '',
  offer_summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  daily_cap INTEGER NOT NULL DEFAULT 25,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO lead_campaigns (slug, name, campaign_type, target_audience, offer_summary, status, daily_cap, notes) VALUES
  ('bdg-local', 'BDG Local (San Jose / South Bay)', 'outbound_leads', 'Bay Area & Silicon Valley independent SMBs with website/SSL/speed issues', 'Website redesign, SSL/Cloudflare edge hardening, and AI automation', 'active', 25, 'Automated 2x/day discovery via bootpie lead_scanner.py v3.0'),
  ('bdg-openclaw', 'BDG Recycled (OpenClaw)', 'outbound_leads', 'Previously discovered SMB websites with verified technical gaps', 'Website performance, security, and SSL remediation', 'active', 25, 'Imported legacy OpenClaw prospect pool'),
  ('scr-dealers', 'SCR Dealers', 'outbound_leads', 'Short Circuit Repair prospective dealer network', 'Electronic repair & dealer partnership outreach', 'paused', 25, 'Planned dealer outreach campaign for SCR'),
  ('bdg-spam-buyers', 'BDG Spam-to-Buyer Email Packs', 'spam_to_buyer', 'Inbound SEO, web-bug, PPC, white-label, and lead-gen agencies pitching BDG', 'Pre-audited MX-verified SMB telemetry packs ($125/50-SMB pack or $149/mo subscription)', 'active', 15, 'Auto-harvested every 15m via bootpie sync_spam_buyers.py; managed in Lead Monetization');

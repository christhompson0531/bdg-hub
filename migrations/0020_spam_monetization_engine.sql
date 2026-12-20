-- Migration 0020: BDG First-Look Contact Exclusivity & Inbound Spam-to-Customer Monetization Engine

-- 1. Track BDG First-Look exclusivity window & partner-pool release state on discovered SMB leads
--    pool_status values:
--      'bdg_first_look'  : Reserved exclusively for BDG web/SSL/speed outreach (default for leads with bugs)
--      'partner_pool'    : Released for non-competing agency packs (default for 0-bug clean SMB sites, or after BDG releases/skips)
--      'bdg_protected'   : Active BDG outreach, replied, won client, or Do-Not-Contact (NEVER exported/sold)
ALTER TABLE leads ADD COLUMN pool_status TEXT NOT NULL DEFAULT 'bdg_first_look';
ALTER TABLE leads ADD COLUMN bdg_first_look_until TEXT DEFAULT NULL;
ALTER TABLE leads ADD COLUMN email_kind TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN exported_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_leads_pool_status ON leads(pool_status, mx_valid, category);

-- Backfill email_kind ('role_desk' vs 'named_corp' vs 'freemail') and pool_status on existing leads
UPDATE leads SET
  email_kind = CASE
    WHEN TRIM(COALESCE(contact_email, '')) = '' THEN ''
    WHEN LOWER(contact_email) LIKE '%@gmail.com' OR LOWER(contact_email) LIKE '%@yahoo.com' OR LOWER(contact_email) LIKE '%@hotmail.com' OR LOWER(contact_email) LIKE '%@outlook.com' OR LOWER(contact_email) LIKE '%@aol.com' OR LOWER(contact_email) LIKE '%@icloud.com' OR LOWER(contact_email) LIKE '%@sbcglobal.net' OR LOWER(contact_email) LIKE '%@comcast.net' THEN 'freemail'
    WHEN LOWER(contact_email) LIKE 'info@%' OR LOWER(contact_email) LIKE 'contact@%' OR LOWER(contact_email) LIKE 'office@%' OR LOWER(contact_email) LIKE 'sales@%' OR LOWER(contact_email) LIKE 'hello@%' OR LOWER(contact_email) LIKE 'service@%' OR LOWER(contact_email) LIKE 'support@%' OR LOWER(contact_email) LIKE 'admin@%' OR LOWER(contact_email) LIKE 'appointments@%' OR LOWER(contact_email) LIKE 'team@%' THEN 'role_desk'
    ELSE 'named_corp'
  END,
  bdg_first_look_until = COALESCE(bdg_first_look_until, datetime(created_at, '+21 days')),
  pool_status = CASE
    WHEN status IN ('sent', 'replied', 'won', 'do_not_contact') OR unsubscribed_at IS NOT NULL THEN 'bdg_protected'
    WHEN status = 'dismissed' THEN 'partner_pool'
    WHEN status = 'new' AND issue_count = 0 THEN 'partner_pool'
    ELSE 'bdg_first_look'
  END;

-- 2. Inbound Spammers -> Tagged Agency/Vendor Prospects ("Sell Leads Back to Spammers" CRM)
CREATE TABLE IF NOT EXISTS spam_prospects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_email TEXT NOT NULL UNIQUE,
  sender_name TEXT NOT NULL DEFAULT '',
  sender_domain TEXT NOT NULL DEFAULT '',
  company_name TEXT NOT NULL DEFAULT '',
  is_freemail INTEGER NOT NULL DEFAULT 0,
  pitch_category TEXT NOT NULL DEFAULT 'other_b2b' CHECK (
    pitch_category IN (
      'seo_backlinks',
      'web_bugs_redesign',
      'lead_gen_lists',
      'social_ppc_ads',
      'white_label_dev',
      'ai_saas_tools',
      'scam_phishing',
      'other_b2b'
    )
  ),
  tags_json TEXT NOT NULL DEFAULT '[]',
  source_channel TEXT NOT NULL DEFAULT 'imap_junk',
  pitch_count INTEGER NOT NULL DEFAULT 1,
  last_subject TEXT NOT NULL DEFAULT '',
  pitch_snippet TEXT NOT NULL DEFAULT '',
  buyer_fit_score INTEGER NOT NULL DEFAULT 50,
  recommended_offer TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'qualified_buyer' CHECK (
    status IN (
      'captured',
      'qualified_buyer',
      'counter_offered',
      'replied',
      'customer',
      'do_not_contact',
      'ignored_scam'
    )
  ),
  draft_subject TEXT NOT NULL DEFAULT '',
  draft_body TEXT NOT NULL DEFAULT '',
  unsubscribe_token TEXT NOT NULL DEFAULT '',
  unsubscribed_at TEXT DEFAULT NULL,
  pitched_at TEXT DEFAULT NULL,
  brevo_message_id TEXT NOT NULL DEFAULT '',
  replied_at TEXT DEFAULT NULL,
  reply_snippet TEXT NOT NULL DEFAULT '',
  revenue_earned REAL NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  first_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_spam_prospects_cat_status ON spam_prospects(pitch_category, status, buyer_fit_score DESC);
CREATE INDEX IF NOT EXISTS idx_spam_prospects_unsub ON spam_prospects(unsubscribe_token);

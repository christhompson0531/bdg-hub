-- AI Auto-Reply Drafts + Confidence/Age Auto-Send Settings
ALTER TABLE leads ADD COLUMN ai_reply_subject TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN ai_reply_draft TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN ai_reply_sentiment TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN ai_reply_confidence INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN ai_reply_status TEXT NOT NULL DEFAULT '';

ALTER TABLE company_settings ADD COLUMN ai_auto_reply_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE company_settings ADD COLUMN ai_auto_reply_min_confidence INTEGER NOT NULL DEFAULT 85;
ALTER TABLE company_settings ADD COLUMN ai_auto_reply_delay_min INTEGER NOT NULL DEFAULT 120;

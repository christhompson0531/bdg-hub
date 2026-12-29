ALTER TABLE lead_outreach_attempts ADD COLUMN direction TEXT NOT NULL DEFAULT 'outbound';
ALTER TABLE lead_outreach_attempts ADD COLUMN body_text TEXT NOT NULL DEFAULT '';

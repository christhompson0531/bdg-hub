CREATE INDEX IF NOT EXISTS idx_spam_prospects_email_trim ON spam_prospects(lower(trim(sender_email)));
CREATE INDEX IF NOT EXISTS idx_dnc_email_lower ON lead_do_not_contact(lower(email));
CREATE INDEX IF NOT EXISTS idx_dnc_domain_lower ON lead_do_not_contact(lower(root_domain));

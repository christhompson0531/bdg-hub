-- Seed cf-retire-cold-leads service & backfill historical hard_bounce/invalid leads into email-only DNC
INSERT OR IGNORE INTO automation_services (service_key, name, runtime, category, schedule, expected_interval_min)
VALUES ('cf-retire-cold-leads', 'Auto-Retire Cold Leads (14d)', 'cloudflare_worker', 'leads', 'Daily 01:00 PST', 1560);

INSERT OR IGNORE INTO lead_do_not_contact (email, root_domain, lead_id, source, reason, created_at)
SELECT LOWER(TRIM(contact_email)), '', id, 'brevo_hard_bounce', COALESCE(NULLIF(bounce_reason, ''), 'Brevo ' || brevo_status), datetime('now')
FROM leads
WHERE brevo_status IN ('hard_bounce', 'invalid')
  AND TRIM(COALESCE(contact_email, '')) != ''
  AND status != 'won';

UPDATE leads
SET status = 'do_not_contact',
    unsubscribe_source = CASE WHEN COALESCE(unsubscribe_source, '') = '' THEN 'brevo_hard_bounce' ELSE unsubscribe_source END,
    unsubscribe_reason = CASE WHEN COALESCE(unsubscribe_reason, '') = '' THEN COALESCE(NULLIF(bounce_reason, ''), 'Brevo ' || brevo_status) ELSE unsubscribe_reason END,
    updated_at = datetime('now')
WHERE brevo_status IN ('hard_bounce', 'invalid')
  AND status NOT IN ('won', 'do_not_contact');

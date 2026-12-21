-- Allow humans to mark any Vault item/group active or inactive (even unlinked groups without client_id)
ALTER TABLE domain_secrets ADD COLUMN is_inactive INTEGER NOT NULL DEFAULT 0;

-- Mark Bluefin Realty & Amioco Agency inactive by default
UPDATE domain_secrets
SET is_inactive = 1, updated_at = datetime('now')
WHERE client_id = 1
   OR LOWER(customer_group) LIKE '%bluefin%'
   OR LOWER(customer_group) LIKE '%amioco%'
   OR LOWER(domain) LIKE '%aimco%';

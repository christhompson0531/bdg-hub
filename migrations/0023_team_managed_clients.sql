ALTER TABLE team_members ADD COLUMN managed_client_ids TEXT NOT NULL DEFAULT '[]';

-- Admin, Director, and Koushik's Partner account get access to all clients
UPDATE team_members SET managed_client_ids = '["all"]'
WHERE role IN ('admin', 'director')
   OR (role = 'partner' AND LOWER(name) LIKE '%koushik%');

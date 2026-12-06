-- Enforce case-insensitive unique non-empty emails on team_members at the database layer
CREATE UNIQUE INDEX IF NOT EXISTS idx_team_members_email_unique
  ON team_members (LOWER(TRIM(email)))
  WHERE TRIM(email) != '';

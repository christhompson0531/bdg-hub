-- Add per-employee PBKDF2-SHA256 password hash column so team members can set/reset passwords after magic-link login
ALTER TABLE team_members ADD COLUMN password_hash TEXT NOT NULL DEFAULT '';

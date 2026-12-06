-- Single-use SHA-256 hashed tokens for Magic Link email login & Forgot Password reset (15-min TTL)
CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('magic_login', 'password_reset')),
  email TEXT NOT NULL,
  username TEXT NOT NULL DEFAULT 'admin',
  role TEXT NOT NULL DEFAULT 'admin',
  expires_at INTEGER NOT NULL,
  used_at INTEGER DEFAULT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_email ON auth_tokens(email, created_at DESC);

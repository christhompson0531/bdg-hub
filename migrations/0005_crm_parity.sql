-- Full Cakeboot v2.0 CRM Parity Tables: Inquiries, Applicants, Team (Directors/Partners/Associates), Service Catalog
-- Zero legacy password hashes or plaintext hints are migrated.

CREATE TABLE IF NOT EXISTS inquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_contact_id INTEGER UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT DEFAULT '',
  requirement TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'converted', 'spam', 'archived')),
  is_viewed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_inquiries_status ON inquiries(status, created_at DESC);

CREATE TABLE IF NOT EXISTS applicants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_applicant_id INTEGER UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  mobile TEXT DEFAULT '',
  city TEXT DEFAULT '',
  state TEXT DEFAULT '',
  profile_link TEXT DEFAULT '',
  heard_from TEXT DEFAULT '',
  schedule TEXT DEFAULT '',
  comment TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'hired', 'spam', 'archived')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_applicants_status ON applicants(status, created_at DESC);

CREATE TABLE IF NOT EXISTS team_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_user_id INTEGER UNIQUE,
  role TEXT NOT NULL DEFAULT 'associate' CHECK (role IN ('admin', 'director', 'partner', 'associate', 'candidate')),
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  mobile TEXT DEFAULT '',
  city TEXT DEFAULT '',
  state TEXT DEFAULT '',
  profile_link TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_team_role ON team_members(role, status);

CREATE TABLE IF NOT EXISTS service_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_service_id INTEGER UNIQUE,
  category_name TEXT NOT NULL DEFAULT 'General',
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive'))
);

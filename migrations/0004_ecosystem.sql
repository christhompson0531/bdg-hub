-- Living Ecosystem Registry: tracks every BDG department, automated process, tool, and autonomy level.
-- Auto-updated by Bootpie n8n sync & AI tooling so the 1-page Ecosystem Map never goes stale.

CREATE TABLE IF NOT EXISTS ecosystem_processes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  process_key TEXT NOT NULL UNIQUE,
  department TEXT NOT NULL CHECK (department IN ('sales', 'finance', 'operations', 'inbox', 'security', 'delivery')),
  name TEXT NOT NULL,
  tool_stack TEXT NOT NULL DEFAULT '',
  autonomy TEXT NOT NULL DEFAULT 'planned' CHECK (autonomy IN ('autopilot', 'approval', 'manual', 'planned')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('live', 'paused', 'planned')),
  schedule TEXT DEFAULT '',
  n8n_workflow_id TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  last_synced_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_eco_dept ON ecosystem_processes(department, status);

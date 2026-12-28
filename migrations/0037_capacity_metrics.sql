-- Single-pane Capacities & Quotas dashboard table
CREATE TABLE IF NOT EXISTS capacity_metrics (
  metric_key TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  label TEXT NOT NULL,
  used_value REAL NOT NULL DEFAULT 0,
  limit_value REAL NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT '',
  pct REAL NOT NULL DEFAULT 0,
  reset_note TEXT NOT NULL DEFAULT '',
  warn_pct REAL NOT NULL DEFAULT 75,
  crit_pct REAL NOT NULL DEFAULT 85,
  upgrade_hint TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'bootpie',
  alerted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

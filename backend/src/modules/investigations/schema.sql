-- Investigations module tables (ADR-0008), in the shared database. Which ranger investigates which case.
-- incident_id, ranger_id and assigned_by are ids owned by the incidents and identity modules (not foreign keys, see incidents/schema.sql).
CREATE TABLE IF NOT EXISTS assignments (
  id          TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL,
  ranger_id   TEXT NOT NULL,
  assigned_by TEXT NOT NULL,
  status      TEXT NOT NULL,
  findings    TEXT,
  revoked     INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assignments_incident ON assignments(incident_id, revoked);

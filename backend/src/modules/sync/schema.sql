-- Sync module tables (ADR-0008). Per-ranger change feed that the Android app pulls with GET /sync (Q3).
-- seq is the cursor. Entries are written by the incidents and investigations modules, through this
-- module's record() API, in the same transaction as the change they describe.
CREATE TABLE IF NOT EXISTS change_log (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  ranger_id   TEXT NOT NULL,
  record_type TEXT NOT NULL CHECK (record_type IN ('INCIDENT','ASSIGNMENT')),
  record_id   TEXT NOT NULL,
  operation   TEXT NOT NULL CHECK (operation IN ('UPSERT','REMOVE')),
  at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_change_log_ranger ON change_log(ranger_id, seq);

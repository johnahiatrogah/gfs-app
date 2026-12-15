-- Sync service database (ADR-0008). Per-ranger change feed that the Android app pulls with GET /sync (Q3).
-- seq is the cursor. event_id is the outbox message id from the service that sent it (`incidents:42`);
-- UNIQUE means a message delivered twice is stored once (idempotent receiver, zero duplicates).
CREATE TABLE IF NOT EXISTS change_log (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id    TEXT NOT NULL UNIQUE,
  ranger_id   TEXT NOT NULL,
  record_type TEXT NOT NULL CHECK (record_type IN ('INCIDENT','ASSIGNMENT')),
  record_id   TEXT NOT NULL,
  operation   TEXT NOT NULL CHECK (operation IN ('UPSERT','REMOVE')),
  at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_change_log_ranger ON change_log(ranger_id, seq);

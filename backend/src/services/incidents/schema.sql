-- Incidents service database (ADR-0008). Only the incidents service opens this file.
--
-- Ids of users, posts and sectors (reporter_id, post_id, sector_id, actor_id) come from the identity
-- service, and assignment ids from the investigations service. They are plain text, not foreign keys,
-- because those rows live in other databases. Each service checks them through the other's API.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS incidents (
  seq               INTEGER PRIMARY KEY AUTOINCREMENT,
  id                TEXT NOT NULL UNIQUE,
  reporter_id       TEXT NOT NULL,
  reporter_role     TEXT NOT NULL CHECK (reporter_role IN ('PUBLIC','RANGER')),
  post_id           TEXT NOT NULL,
  threat_type       TEXT NOT NULL CHECK (threat_type IN ('MINING','LOGGING','FIRE')),
  description       TEXT NOT NULL,
  latitude          REAL,                     -- NULL when GPS was unavailable
  longitude         REAL,
  location_accuracy_m REAL,
  location_source   TEXT CHECK (location_source IN ('GPS','MANUAL')),
  location_flag     TEXT NOT NULL CHECK (location_flag IN ('OK','WEAK','MISSING')),
  sector_id         TEXT,
  landmark          TEXT,
  confirmed_latitude  REAL,                   -- site marked by the investigating ranger
  confirmed_longitude REAL,
  outcome           TEXT CHECK (outcome IN ('CONFIRMED','NOT_CONFIRMED','DISMISSED')),
  duplicate_of      TEXT REFERENCES incidents(id),
  observed_at       TEXT NOT NULL,
  status            TEXT NOT NULL,
  version           INTEGER NOT NULL,
  -- Copy of the case's current assignment, owned by the investigations service. It is written in the same
  -- transaction as the status change that goes with it, so access checks never need a call to another service.
  assignment_id        TEXT,
  assigned_ranger_id   TEXT,
  assigned_ranger_name TEXT,
  assignment_status    TEXT,
  assignment_findings  TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_incidents_post_status ON incidents(post_id, status, seq);
CREATE INDEX IF NOT EXISTS idx_incidents_reporter ON incidents(reporter_id, seq);

-- actor_name and actor_role are saved with each entry, so showing the history needs no call to identity.
CREATE TABLE IF NOT EXISTS case_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_id TEXT NOT NULL REFERENCES incidents(id),
  actor_id    TEXT NOT NULL,
  actor_name  TEXT NOT NULL,
  actor_role  TEXT NOT NULL,
  event       TEXT NOT NULL,
  from_status TEXT,
  to_status   TEXT,
  version     INTEGER NOT NULL,
  note        TEXT,
  at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS photos (
  id          TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id),
  uploader_id TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  mime_type   TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL,
  created_at  TEXT NOT NULL
);

-- Status changes asked for by the investigations service, by operation id (idempotent receiver).
-- If investigations retries a change after a timeout, it gets the first answer back instead of a 409.
CREATE TABLE IF NOT EXISTS applied_operations (
  operation_id TEXT PRIMARY KEY,
  incident_id  TEXT NOT NULL,
  result       TEXT NOT NULL,
  at           TEXT NOT NULL
);

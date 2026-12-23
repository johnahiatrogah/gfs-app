-- GFS App schema (SQLite for the prototype; portable to PostgreSQL)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS posts (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sectors (
  id      TEXT PRIMARY KEY,
  name    TEXT NOT NULL,
  post_id TEXT NOT NULL REFERENCES posts(id)
);

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('PUBLIC','RANGER','SUPERVISOR','ADMIN')),
  post_id       TEXT REFERENCES posts(id),   -- NULL for PUBLIC and ADMIN
  contact       TEXT,                        -- optional, PUBLIC only (Act 843: collect less)
  active        INTEGER NOT NULL DEFAULT 1,
  pending       INTEGER NOT NULL DEFAULT 0,  -- 1 = requested on the sign-up page, waiting for an admin
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS incidents (
  seq               INTEGER PRIMARY KEY AUTOINCREMENT,
  id                TEXT NOT NULL UNIQUE,
  reporter_id       TEXT NOT NULL REFERENCES users(id),
  reporter_role     TEXT NOT NULL CHECK (reporter_role IN ('PUBLIC','RANGER')),
  post_id           TEXT NOT NULL REFERENCES posts(id),
  threat_type       TEXT NOT NULL CHECK (threat_type IN ('MINING','LOGGING','FIRE')),
  description       TEXT NOT NULL,
  latitude          REAL,                     -- NULL when GPS was unavailable
  longitude         REAL,
  location_accuracy_m REAL,
  location_source   TEXT CHECK (location_source IN ('GPS','MANUAL')),
  location_flag     TEXT NOT NULL CHECK (location_flag IN ('OK','WEAK','MISSING')),
  sector_id         TEXT REFERENCES sectors(id),
  landmark          TEXT,
  confirmed_latitude  REAL,                   -- site marked by the investigating ranger
  confirmed_longitude REAL,
  outcome           TEXT CHECK (outcome IN ('CONFIRMED','NOT_CONFIRMED','DISMISSED')),
  duplicate_of      TEXT REFERENCES incidents(id),
  observed_at       TEXT NOT NULL,
  status            TEXT NOT NULL,
  version           INTEGER NOT NULL,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_incidents_post_status ON incidents(post_id, status, seq);
CREATE INDEX IF NOT EXISTS idx_incidents_reporter ON incidents(reporter_id, seq);

CREATE TABLE IF NOT EXISTS assignments (
  id          TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id),
  ranger_id   TEXT NOT NULL REFERENCES users(id),
  assigned_by TEXT NOT NULL REFERENCES users(id),
  status      TEXT NOT NULL,
  findings    TEXT,
  revoked     INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assignments_incident ON assignments(incident_id, revoked);

CREATE TABLE IF NOT EXISTS case_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_id TEXT NOT NULL REFERENCES incidents(id),
  actor_id    TEXT NOT NULL REFERENCES users(id),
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
  uploader_id TEXT NOT NULL REFERENCES users(id),
  stored_name TEXT NOT NULL,
  mime_type   TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL,
  created_at  TEXT NOT NULL
);

-- Write retries: one row per (user, key). Stores the first outcome.
CREATE TABLE IF NOT EXISTS idempotency_keys (
  user_id       TEXT NOT NULL,
  key           TEXT NOT NULL,
  operation     TEXT NOT NULL,
  request_hash  TEXT NOT NULL,
  status_code   INTEGER NOT NULL,
  response_body TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);

-- Per-user change feed (rangers sync with it) for offline sync. seq is the cursor.
CREATE TABLE IF NOT EXISTS change_log (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  ranger_id   TEXT NOT NULL,
  record_type TEXT NOT NULL CHECK (record_type IN ('INCIDENT','ASSIGNMENT')),
  record_id   TEXT NOT NULL,
  operation   TEXT NOT NULL CHECK (operation IN ('UPSERT','REMOVE')),
  at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_change_log_ranger ON change_log(ranger_id, seq);

-- Public news on the homepage (ADR-0006). Written by admins; readable by anyone.
CREATE TABLE IF NOT EXISTS news (
  seq          INTEGER PRIMARY KEY AUTOINCREMENT,
  id           TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  summary      TEXT NOT NULL,
  body         TEXT NOT NULL,
  category     TEXT NOT NULL CHECK (category IN ('MINING','LANDS','FORESTS','COMMUNITIES')),
  source_name  TEXT,
  source_url   TEXT,
  published_at TEXT NOT NULL,
  created_by   TEXT NOT NULL REFERENCES users(id),
  updated_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_published ON news(published_at, seq);

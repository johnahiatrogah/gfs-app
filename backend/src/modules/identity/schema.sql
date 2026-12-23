-- Identity module tables (ADR-0008), in the shared database. Only identity/repository.js has SQL for them.
-- Other modules ask for users, posts and sectors through the identity module's API (identity/index.js), not by joining these tables.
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

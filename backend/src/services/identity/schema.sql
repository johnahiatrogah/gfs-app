-- Identity service database (ADR-0008). Only the identity service opens this file.
-- Other services ask for users, posts and sectors through GET /internal/... instead of joining these tables.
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

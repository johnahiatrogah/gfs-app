-- News module table (ADR-0008), in the shared database. Public homepage news (ADR-0006), written by admins.
-- created_by holds the admin's user id from the identity module. It is not a foreign key: no table points into
-- another module's tables, and a news article must survive even if that account is later removed.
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
  created_by   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_published ON news(published_at, seq);

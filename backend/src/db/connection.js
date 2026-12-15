const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

/**
 * Opens the database with Node's built-in SQLite (node:sqlite), so `npm install` needs no C++ build
 * tools on Windows, macOS or Linux.
 *
 * The rest of the code talks to the small interface returned here (Adapter pattern):
 *   prepare(sql) -> { get, all, run },  exec(sql),  transaction(fn) -> wrapped fn
 * Repositories never touch node:sqlite directly, so changing the driver (or moving to PostgreSQL)
 * means changing this file, not every module (Dependency Inversion).
 */
function openDatabase(file = ':memory:') {
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL');
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec('PRAGMA busy_timeout = 5000');
  raw.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  migrate(raw);
  return sqliteAdapter(raw);
}

/**
 * Small, ordered upgrades for databases created by an older version of schema.sql
 * (CREATE TABLE IF NOT EXISTS does not add new columns to an existing table).
 */
function migrate(raw) {
  const hasColumn = (table, column) => raw.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  // 2026-12-15: account requests (ADR-0005)
  if (!hasColumn('users', 'pending')) raw.exec('ALTER TABLE users ADD COLUMN pending INTEGER NOT NULL DEFAULT 0');
}

// Rows come back as plain objects, like any other JavaScript object.
const plain = (row) => (row ? { ...row } : row);

function sqliteAdapter(raw) {
  let depth = 0; // nested transaction() calls join the outer transaction
  return {
    exec: (sql) => raw.exec(sql),
    prepare(sql) {
      const statement = raw.prepare(sql);
      return {
        get: (...params) => plain(statement.get(...params)),
        all: (...params) => statement.all(...params).map(plain),
        run: (...params) => statement.run(...params),
      };
    },
    // Returns a function that runs `fn` inside BEGIN ... COMMIT, and rolls back if it throws.
    transaction(fn) {
      return (...args) => {
        if (depth > 0) return fn(...args);
        raw.exec('BEGIN IMMEDIATE');
        depth += 1;
        try {
          const result = fn(...args);
          raw.exec('COMMIT');
          return result;
        } catch (err) {
          raw.exec('ROLLBACK');
          throw err;
        } finally {
          depth -= 1;
        }
      };
    },
    close: () => raw.close(),
  };
}

module.exports = { openDatabase };

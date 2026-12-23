const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

/**
 * Opens THE database of the GFS backend with Node's built-in SQLite (node:sqlite), so `npm install`
 * needs no C++ build tools on Windows, macOS or Linux (no node-gyp).
 *
 * One shared database (ADR-0009): every module's schema.sql is applied to the same file. Each module
 * still owns its tables: only that module's repository writes SQL for them, and other modules ask
 * through the module's public API (an ordinary function call, in the same process).
 *
 * The rest of the code talks to the small interface returned here (Adapter pattern):
 *   prepare(sql) -> { get, all, run },  exec(sql),  transaction(fn) -> wrapped fn
 * Repositories never touch node:sqlite directly, so moving to PostgreSQL means changing this
 * file, not every repository (Dependency Inversion).
 */
function openDatabase(file, schemaFiles = []) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL');
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec('PRAGMA busy_timeout = 5000');
  for (const schema of schemaFiles) raw.exec(fs.readFileSync(schema, 'utf8'));
  return sqliteAdapter(raw);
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
    /**
     * Returns a function that runs `fn` inside BEGIN ... COMMIT, and rolls back if it throws.
     * `fn` must be synchronous. A nested call joins the outer transaction, so one module can call
     * another module's write inside its own transaction and both commit, or neither does.
     */
    transaction(fn) {
      return (...args) => {
        if (depth > 0) return fn(...args);
        raw.exec('BEGIN IMMEDIATE');
        depth += 1;
        try {
          const result = fn(...args);
          if (result && typeof result.then === 'function') throw new Error('transaction(fn): fn must not be async.');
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

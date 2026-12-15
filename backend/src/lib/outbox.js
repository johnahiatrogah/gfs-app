const { now } = require('./ids');

/**
 * Transactional outbox (ADR-0008): how the incidents and investigations services tell the sync
 * service "this record changed for this ranger" without losing a message (Q3: zero loss).
 *
 *   1. record(...) is called INSIDE the service's own database transaction, so the change and the
 *      message are saved together, or not at all.
 *   2. After the commit, flush() posts the waiting messages to the sync service and deletes them.
 *   3. If the sync service is down, the messages stay in the table and a timer retries every few
 *      seconds. Reports and assignments keep working while sync is down; phones catch up later.
 *
 * Each message has an id (`<service>:<seq>`), and the sync service ignores an id it already has
 * (idempotent receiver), so a message sent twice after a timeout is still stored once.
 */
function outbox(db, { source, sync, batchSize = 200 }) {
  db.exec(`CREATE TABLE IF NOT EXISTS outbox (
    seq         INTEGER PRIMARY KEY AUTOINCREMENT,
    ranger_id   TEXT NOT NULL,
    record_type TEXT NOT NULL CHECK (record_type IN ('INCIDENT','ASSIGNMENT')),
    record_id   TEXT NOT NULL,
    operation   TEXT NOT NULL CHECK (operation IN ('UPSERT','REMOVE')),
    at          TEXT NOT NULL)`);
  const insert = db.prepare('INSERT INTO outbox (ranger_id, record_type, record_id, operation, at) VALUES (?, ?, ?, ?, ?)');
  const pending = db.prepare('SELECT * FROM outbox ORDER BY seq LIMIT ?');
  const sent = db.prepare('DELETE FROM outbox WHERE seq <= ?');
  const count = db.prepare('SELECT COUNT(*) AS n FROM outbox');

  let running = null;
  let again = false;
  let timer = null;

  async function sendAll() {
    for (;;) {
      const rows = pending.all(batchSize);
      if (!rows.length) return;
      await sync.post('/internal/changes', {
        changes: rows.map((r) => ({ eventId: `${source}:${r.seq}`, rangerId: r.ranger_id, recordType: r.record_type,
          recordId: r.record_id, operation: r.operation, at: r.at })),
      });
      sent.run(rows[rows.length - 1].seq);
    }
  }

  const box = {
    // Same signature as the monolith's change feed, so the service code barely changed.
    record(rangerIds, recordType, recordId, operation = 'UPSERT') {
      const at = now();
      for (const rangerId of new Set(rangerIds.filter(Boolean))) insert.run(rangerId, recordType, recordId, operation, at);
    },

    // Deliver what is waiting. Never throws: if sync is down, the timer tries again later.
    flush() {
      if (running) { again = true; return running; }
      running = (async () => {
        try {
          do { again = false; await sendAll(); } while (again);
        } catch {
          /* sync service unreachable: keep the messages, retry on the timer */
        } finally {
          running = null;
        }
      })();
      return running;
    },

    waiting: () => count.get().n,

    start(intervalMs = 2000) {
      timer = setInterval(() => { if (box.waiting()) box.flush(); }, intervalMs);
      timer.unref(); // the retry timer alone must not keep the process (or a test run) alive
      return box;
    },
    stop: () => clearInterval(timer),
  };
  return box;
}

module.exports = { outbox };

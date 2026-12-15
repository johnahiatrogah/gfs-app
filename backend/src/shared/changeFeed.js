const { now } = require('./ids');

/**
 * Per-ranger change feed that the Android app pulls with GET /sync (Q3).
 * Other modules only call `record(...)`; only the sync module reads pages.
 */
function changeFeed(db) {
  const insert = db.prepare(`INSERT INTO change_log (ranger_id, record_type, record_id, operation, at)
    VALUES (?, ?, ?, ?, ?)`);
  const page = db.prepare('SELECT * FROM change_log WHERE ranger_id = ? AND seq > ? ORDER BY seq LIMIT ?');
  return {
    record(rangerIds, recordType, recordId, operation = 'UPSERT') {
      const at = now();
      for (const rangerId of new Set(rangerIds.filter(Boolean))) {
        insert.run(rangerId, recordType, recordId, operation, at);
      }
    },
    pageFor: (rangerId, afterSeq, limit) => page.all(rangerId, afterSeq, limit),
  };
}

module.exports = { changeFeed };

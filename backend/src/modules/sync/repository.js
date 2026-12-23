const { now } = require('../../shared/ids');

// Data access for the change feed. The only file with SQL for the change_log table.
function changeLogRepository(db) {
  const insert = db.prepare(`INSERT INTO change_log (ranger_id, record_type, record_id, operation, at)
    VALUES (?, ?, ?, ?, ?)`);
  const page = db.prepare('SELECT * FROM change_log WHERE ranger_id = ? AND seq > ? ORDER BY seq LIMIT ?');
  return {
    // One entry per ranger; empty ids (no ranger) and repeats in the list are skipped.
    record(rangerIds, recordType, recordId, operation = 'UPSERT') {
      const at = now();
      for (const rangerId of new Set(rangerIds.filter(Boolean))) insert.run(rangerId, recordType, recordId, operation, at);
    },
    pageFor: (rangerId, afterSeq, limit) => page.all(rangerId, afterSeq, limit),
  };
}

module.exports = { changeLogRepository };

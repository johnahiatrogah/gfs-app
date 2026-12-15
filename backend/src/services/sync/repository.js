// Data access for the change feed. The only file with SQL for the change_log table.
function changeLogRepository(db) {
  const insert = db.prepare(`INSERT OR IGNORE INTO change_log (event_id, ranger_id, record_type, record_id, operation, at)
    VALUES (@eventId, @rangerId, @recordType, @recordId, @operation, @at)`);
  const page = db.prepare('SELECT * FROM change_log WHERE ranger_id = ? AND seq > ? ORDER BY seq LIMIT ?');
  return {
    // Returns how many were new (the rest were repeats and are ignored).
    append: db.transaction((changes) => changes.reduce((n, c) => n + insert.run(c).changes, 0)),
    pageFor: (rangerId, afterSeq, limit) => page.all(rangerId, afterSeq, limit),
  };
}

module.exports = { changeLogRepository };

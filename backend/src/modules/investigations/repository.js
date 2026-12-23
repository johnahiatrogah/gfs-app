// Data access for assignments (which ranger investigates which case). The only file with SQL for this table.
function assignmentRepository(db) {
  const q = {
    findById: db.prepare('SELECT * FROM assignments WHERE id = ?'),
    activeForIncident: db.prepare('SELECT * FROM assignments WHERE incident_id = ? AND revoked = 0'),
    forIncident: db.prepare('SELECT * FROM assignments WHERE incident_id = ? ORDER BY created_at, rowid'),
    activeForRanger: db.prepare('SELECT * FROM assignments WHERE ranger_id = ? AND revoked = 0 ORDER BY created_at DESC LIMIT 100'),
    // OR IGNORE: a retried assignment (same id, see service.js) is stored once.
    insert: db.prepare(`INSERT OR IGNORE INTO assignments (id, incident_id, ranger_id, assigned_by, status, created_at, updated_at)
      VALUES (@id, @incident_id, @ranger_id, @assigned_by, @status, @created_at, @updated_at)`),
    revoke: db.prepare('UPDATE assignments SET revoked = 1, updated_at = ? WHERE id = ?'),
    updateProgress: db.prepare('UPDATE assignments SET status = ?, findings = COALESCE(?, findings), updated_at = ? WHERE id = ?'),
  };
  return {
    findById: (id) => q.findById.get(id),
    activeForIncident: (incidentId) => q.activeForIncident.get(incidentId),
    activeForRanger: (rangerId) => q.activeForRanger.all(rangerId),
    forIncident: (incidentId) => q.forIncident.all(incidentId),
    insert: (assignment) => q.insert.run(assignment),
    revoke: (id, at) => q.revoke.run(at, id),
    updateProgress: (id, status, findings, at) => q.updateProgress.run(status, findings, at, id),
  };
}

module.exports = { assignmentRepository };

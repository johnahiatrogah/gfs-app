// Data access for incidents, their history and photos. The only file with SQL for these tables.
// The case's current assignment is a copy kept on the incident row (see schema.sql); the
// investigations service owns the real assignment records.
function incidentRepository(db) {
  const summaryColumns = `seq, id, threat_type, status, version, observed_at, created_at, latitude, longitude,
    location_flag, sector_id, reporter_role, substr(description, 1, 120) AS summary,
    (SELECT COUNT(*) FROM photos p WHERE p.incident_id = incidents.id) AS photo_count`;

  const q = {
    insert: db.prepare(`INSERT INTO incidents
      (id, reporter_id, reporter_role, post_id, threat_type, description, latitude, longitude, location_accuracy_m,
       location_source, location_flag, sector_id, landmark, observed_at, status, version, created_at, updated_at)
      VALUES (@id, @reporter_id, @reporter_role, @post_id, @threat_type, @description, @latitude, @longitude,
       @location_accuracy_m, @location_source, @location_flag, @sector_id, @landmark, @observed_at, @status,
       @version, @created_at, @updated_at)`),
    findById: db.prepare('SELECT * FROM incidents WHERE id = ?'),
    updateStatus: db.prepare(`UPDATE incidents
      SET status = @status, version = version + 1, updated_at = @updatedAt,
          outcome = COALESCE(@outcome, outcome), duplicate_of = COALESCE(@duplicateOf, duplicate_of),
          confirmed_latitude = COALESCE(@confirmedLatitude, confirmed_latitude),
          confirmed_longitude = COALESCE(@confirmedLongitude, confirmed_longitude)
      WHERE id = @id AND version = @expectedVersion`),
    setAssignment: db.prepare(`UPDATE incidents SET assignment_id = @id, assigned_ranger_id = @rangerId,
      assigned_ranger_name = @rangerName, assignment_status = @status, assignment_findings = @findings
      WHERE id = @incidentId`),
    listForPost: db.prepare(`SELECT ${summaryColumns} FROM incidents
      WHERE post_id = @postId AND (@status IS NULL OR status = @status)
        AND (@threatType IS NULL OR threat_type = @threatType)
        AND (@locationFlag IS NULL OR location_flag = @locationFlag)
        AND (@afterSeq IS NULL OR seq < @afterSeq)
      ORDER BY seq DESC LIMIT @limit`),
    listForReporter: db.prepare(`SELECT seq, id, threat_type, status, created_at, substr(description, 1, 120) AS summary
      FROM incidents WHERE reporter_id = @reporterId AND (@afterSeq IS NULL OR seq < @afterSeq)
      ORDER BY seq DESC LIMIT @limit`),
    openSimilar: db.prepare(`SELECT ${summaryColumns} FROM incidents
      WHERE post_id = ? AND threat_type = ? AND id <> ? AND status NOT IN ('DUPLICATE','CLOSED')
        AND observed_at BETWEEN ? AND ? ORDER BY seq DESC LIMIT 200`),
    addHistory: db.prepare(`INSERT INTO case_history
      (incident_id, actor_id, actor_name, actor_role, event, from_status, to_status, version, note, at)
      VALUES (@incident_id, @actor_id, @actor_name, @actor_role, @event, @from_status, @to_status, @version, @note, @at)`),
    history: db.prepare(`SELECT event, from_status AS fromStatus, to_status AS toStatus, version, note, at,
        actor_name AS actor, actor_role AS actorRole
      FROM case_history WHERE incident_id = ? ORDER BY id`),
    insertPhoto: db.prepare(`INSERT INTO photos (id, incident_id, uploader_id, stored_name, mime_type, size_bytes, created_at)
      VALUES (@id, @incident_id, @uploader_id, @stored_name, @mime_type, @size_bytes, @created_at)`),
    photos: db.prepare(`SELECT id, mime_type AS mimeType, size_bytes AS sizeBytes, created_at AS createdAt
      FROM photos WHERE incident_id = ? ORDER BY created_at`),
    findPhoto: db.prepare('SELECT * FROM photos WHERE incident_id = ? AND id = ?'),
    countsForPost: db.prepare(`SELECT status, threat_type, location_flag, COUNT(*) AS n FROM incidents
      WHERE post_id = ? GROUP BY status, threat_type, location_flag`),
    findOperation: db.prepare('SELECT result FROM applied_operations WHERE operation_id = ?'),
    saveOperation: db.prepare('INSERT INTO applied_operations (operation_id, incident_id, result, at) VALUES (?, ?, ?, ?)'),
  };

  return {
    insert: (incident) => q.insert.run(incident),
    findById: (id) => q.findById.get(id),

    // Optimistic concurrency: only succeeds if nobody changed the case since `expectedVersion`.
    updateStatus: (id, expectedVersion, status, updatedAt, extra = {}) => q.updateStatus.run({
      id, expectedVersion, status, updatedAt, outcome: null, duplicateOf: null,
      confirmedLatitude: null, confirmedLongitude: null, ...extra,
    }).changes === 1,
    setAssignment: (incidentId, a) => q.setAssignment.run({ incidentId, findings: null, ...a }),

    // Keyset pagination, newest first: afterSeq is the seq of the last row the client has seen.
    listForPost: (postId, filters, afterSeq, limit) => q.listForPost.all({
      postId, afterSeq, limit, status: null, threatType: null, locationFlag: null, ...filters,
    }),
    listForReporter: (reporterId, afterSeq, limit) => q.listForReporter.all({ reporterId, afterSeq, limit }),

    // Open cases of the same threat at the same post within a time window: duplicate candidates.
    openSimilar: (incident, fromIso, toIso) => q.openSimilar.all(incident.post_id, incident.threat_type, incident.id, fromIso, toIso),

    addHistory: (entry) => q.addHistory.run(entry),
    history: (incidentId) => q.history.all(incidentId),
    insertPhoto: (photo) => q.insertPhoto.run(photo),
    photos: (incidentId) => q.photos.all(incidentId),
    findPhoto: (incidentId, photoId) => q.findPhoto.get(incidentId, photoId),
    countsForPost: (postId) => q.countsForPost.all(postId),

    // The case's current assignment, from the copy on the incident row, in the shape access.js expects.
    activeAssignment(incidentOrId) {
      const i = typeof incidentOrId === 'string' ? q.findById.get(incidentOrId) : incidentOrId;
      if (!i || !i.assignment_id) return undefined;
      return { id: i.assignment_id, ranger_id: i.assigned_ranger_id, ranger_name: i.assigned_ranger_name,
        status: i.assignment_status, findings: i.assignment_findings };
    },

    findOperation: (operationId) => {
      const row = q.findOperation.get(operationId);
      return row ? JSON.parse(row.result) : null;
    },
    saveOperation: (operationId, incidentId, result) =>
      q.saveOperation.run(operationId, incidentId, JSON.stringify(result), new Date().toISOString()),
  };
}

module.exports = { incidentRepository };

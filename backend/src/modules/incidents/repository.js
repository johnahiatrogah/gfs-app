// Data access for incidents, their history and photos. The only file with SQL for these tables.
// It also reads the case's current assignment (read-only) because the access policy needs it;
// creating and changing assignments belongs to the investigations module.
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
    findSector: db.prepare('SELECT * FROM sectors WHERE id = ?'),
    updateStatus: db.prepare(`UPDATE incidents
      SET status = @status, version = version + 1, updated_at = @updatedAt,
          outcome = COALESCE(@outcome, outcome), duplicate_of = COALESCE(@duplicateOf, duplicate_of),
          confirmed_latitude = COALESCE(@confirmedLatitude, confirmed_latitude),
          confirmed_longitude = COALESCE(@confirmedLongitude, confirmed_longitude)
      WHERE id = @id AND version = @expectedVersion`),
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
    addHistory: db.prepare(`INSERT INTO case_history (incident_id, actor_id, event, from_status, to_status, version, note, at)
      VALUES (@incident_id, @actor_id, @event, @from_status, @to_status, @version, @note, @at)`),
    history: db.prepare(`SELECT h.event, h.from_status AS fromStatus, h.to_status AS toStatus,
        h.version, h.note, h.at, u.name AS actor, u.role AS actorRole
      FROM case_history h JOIN users u ON u.id = h.actor_id WHERE incident_id = ? ORDER BY h.id`),
    insertPhoto: db.prepare(`INSERT INTO photos (id, incident_id, uploader_id, stored_name, mime_type, size_bytes, created_at)
      VALUES (@id, @incident_id, @uploader_id, @stored_name, @mime_type, @size_bytes, @created_at)`),
    photos: db.prepare(`SELECT id, mime_type AS mimeType, size_bytes AS sizeBytes, created_at AS createdAt
      FROM photos WHERE incident_id = ? ORDER BY created_at`),
    findPhoto: db.prepare('SELECT * FROM photos WHERE incident_id = ? AND id = ?'),
    countsForPost: db.prepare(`SELECT status, threat_type, location_flag, COUNT(*) AS n FROM incidents
      WHERE post_id = ? GROUP BY status, threat_type, location_flag`),
    reporter: db.prepare('SELECT id, name, role, contact FROM users WHERE id = ?'),
    activeAssignment: db.prepare(`SELECT a.*, u.name AS ranger_name FROM assignments a
      JOIN users u ON u.id = a.ranger_id WHERE incident_id = ? AND revoked = 0`),
  };

  return {
    insert: (incident) => q.insert.run(incident),
    findById: (id) => q.findById.get(id),
    findSector: (id) => q.findSector.get(id),

    // Optimistic concurrency: only succeeds if nobody changed the case since `expectedVersion`.
    updateStatus: (id, expectedVersion, status, updatedAt, extra = {}) => q.updateStatus.run({
      id, expectedVersion, status, updatedAt, outcome: null, duplicateOf: null,
      confirmedLatitude: null, confirmedLongitude: null, ...extra,
    }).changes === 1,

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
    reporter: (id) => q.reporter.get(id),
    activeAssignment: (incidentId) => q.activeAssignment.get(incidentId),
  };
}

module.exports = { incidentRepository };

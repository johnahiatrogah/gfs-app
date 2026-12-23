const { canSeeReporterIdentity } = require('./access');

// Mappers from database rows to API responses (camelCase, no internal columns).
// Kept apart from the service so the shape the clients see is defined in one place.

function toSummary(r) {
  return {
    id: r.id, threatType: r.threat_type, status: r.status, version: r.version, observedAt: r.observed_at,
    createdAt: r.created_at, latitude: r.latitude, longitude: r.longitude, locationFlag: r.location_flag,
    sectorId: r.sector_id, source: r.reporter_role, summary: r.summary, photoCount: r.photo_count,
  };
}

// Rangers never learn who a public reporter is, not even from the history (Q5).
function toHistory(user, incident, history) {
  const showReporter = canSeeReporterIdentity(user) || incident.reporter_id === user.id;
  return history
    .map((h) => (!showReporter && h.actorRole === 'PUBLIC' ? { ...h, actor: 'Member of the public' } : h))
    .map(({ actorRole, ...h }) => h);
}

function toCaseView(user, i, assignment, history, photos, reporter) {
  const showReporter = canSeeReporterIdentity(user) || i.reporter_id === user.id;
  return {
    id: i.id, threatType: i.threat_type, status: i.status, version: i.version, description: i.description,
    latitude: i.latitude, longitude: i.longitude, locationAccuracyM: i.location_accuracy_m,
    locationSource: i.location_source, locationFlag: i.location_flag, sectorId: i.sector_id, landmark: i.landmark,
    confirmedLatitude: i.confirmed_latitude, confirmedLongitude: i.confirmed_longitude,
    observedAt: i.observed_at, createdAt: i.created_at, updatedAt: i.updated_at,
    outcome: i.outcome, duplicateOf: i.duplicate_of, postId: i.post_id,
    source: i.reporter_role,
    reporter: showReporter
      ? { id: i.reporter_id, name: reporter ? reporter.name : 'Unknown account', contact: reporter ? reporter.contact : null }
      : null,
    assignment: assignment
      ? { id: assignment.id, rangerId: assignment.ranger_id, rangerName: assignment.ranger_name,
        status: assignment.status, findings: assignment.findings }
      : null,
    photos,
    history: toHistory(user, i, history),
  };
}

module.exports = { toSummary, toCaseView, toHistory };

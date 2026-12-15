const { canViewCase } = require('../incidents/access');
const { encodeCursor, decodeCursor } = require('../../shared/cursor');

/**
 * Pull-based sync for the Android app (Q3).
 * The phone keeps the last nextCursor it applied. Each page lists the records that changed for this
 * ranger since then, with their current state, or a REMOVE marker when the ranger lost access
 * (for example, the case was reassigned).
 *
 * Dependencies (injected by app.js): incidents and assignments repositories, change feed reader { pageFor }.
 */
function syncService({ incidents, assignments, feed, pageSize = 50 }) {
  function incidentState(ranger, row) {
    const incident = incidents.findById(row.record_id);
    const assignment = incident && incidents.activeAssignment(incident.id);
    if (row.operation === 'REMOVE' || !canViewCase(ranger, incident, assignment)) return null;
    return {
      version: incident.version,
      data: {
        id: incident.id, threatType: incident.threat_type, status: incident.status, version: incident.version,
        description: incident.description, latitude: incident.latitude, longitude: incident.longitude,
        locationFlag: incident.location_flag, sectorId: incident.sector_id, landmark: incident.landmark,
        confirmedLatitude: incident.confirmed_latitude, confirmedLongitude: incident.confirmed_longitude,
        observedAt: incident.observed_at, outcome: incident.outcome, source: incident.reporter_role,
        // A ranger never receives a public reporter's identity (Q5).
        reportedByMe: incident.reporter_id === ranger.id,
        assignmentId: assignment ? assignment.id : null,
        photoIds: incidents.photos(incident.id).map((p) => p.id),
      },
    };
  }

  function assignmentState(ranger, row) {
    const a = assignments.findById(row.record_id);
    if (row.operation === 'REMOVE' || !a || a.revoked || a.ranger_id !== ranger.id) return null;
    const incident = incidents.findById(a.incident_id);
    return {
      version: incident.version,
      data: { id: a.id, incidentId: a.incident_id, status: a.status, findings: a.findings, assignedAt: a.created_at },
    };
  }

  const STATE_OF = { INCIDENT: incidentState, ASSIGNMENT: assignmentState };

  return {
    pull(ranger, cursor) {
      const after = cursor ? decodeCursor(cursor) : 0;
      const rows = feed.pageFor(ranger.id, after, pageSize + 1);
      const page = rows.slice(0, pageSize);
      // Keep only the latest entry per record within the page.
      const latest = new Map();
      for (const row of page) latest.set(`${row.record_type}:${row.record_id}`, row);
      const changes = [...latest.values()].map((row) => {
        const state = STATE_OF[row.record_type](ranger, row);
        return state
          ? { recordType: row.record_type, recordId: row.record_id, operation: 'UPSERT', version: state.version, data: state.data }
          : { recordType: row.record_type, recordId: row.record_id, operation: 'REMOVE' };
      });
      const lastSeq = page.length ? page[page.length - 1].seq : after;
      return { changes, nextCursor: encodeCursor(lastSeq), hasMore: rows.length > pageSize };
    },
  };
}

module.exports = { syncService };

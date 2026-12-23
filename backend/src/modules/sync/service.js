const { encodeCursor, decodeCursor } = require('../../shared/cursor');

/**
 * Pull-based sync for the Android app (Q3).
 * The phone keeps the last nextCursor it applied. Each page lists the records that changed for this
 * ranger since then, with their current state, or a REMOVE marker when the ranger lost access
 * (for example, the case was reassigned).
 *
 * The incidents and investigations modules record "record X changed for ranger Y" in the change log
 * (through this module's record() API). At pull time this module asks them for the current state of
 * the records on the page, in one batch call each, and the incidents module says which cases this
 * ranger may still see (it owns that rule).
 *
 * Dependencies (injected by index.js):
 *   feed:          change log repository { record, pageFor }
 *   incidentsApi:  { lookup(ids, viewer) }
 *   assignmentsApi:{ lookup(ids) }
 */
function syncService({ feed, incidentsApi, assignmentsApi, pageSize = 50 }) {
  function incidentData(ranger, incident) {
    return {
      id: incident.id, threatType: incident.threat_type, status: incident.status, version: incident.version,
      description: incident.description, latitude: incident.latitude, longitude: incident.longitude,
      locationFlag: incident.location_flag, sectorId: incident.sector_id, landmark: incident.landmark,
      confirmedLatitude: incident.confirmed_latitude, confirmedLongitude: incident.confirmed_longitude,
      observedAt: incident.observed_at, outcome: incident.outcome, source: incident.reporter_role,
      // A ranger never receives a public reporter's identity (Q5).
      reportedByMe: incident.reporter_id === ranger.id,
      assignmentId: incident.assignment_id || null,
      photoIds: incident.photo_ids,
    };
  }

  return {
    pull(ranger, cursor) {
      const after = cursor ? decodeCursor(cursor) : 0;
      const rows = feed.pageFor(ranger.id, after, pageSize + 1);
      const page = rows.slice(0, pageSize);
      // Keep only the latest entry per record within the page.
      const latest = new Map();
      for (const row of page) latest.set(`${row.record_type}:${row.record_id}`, row);
      const entries = [...latest.values()];
      const idsOf = (type) => [...new Set(entries.filter((r) => r.record_type === type && r.operation === 'UPSERT').map((r) => r.record_id))];

      // One batch lookup in each module, not one per record (Q1/Q3: few queries).
      const assignments = new Map(assignmentsApi.lookup(idsOf('ASSIGNMENT')).map((a) => [a.id, a]));
      const incidentIds = new Set([...idsOf('INCIDENT'), ...[...assignments.values()].map((a) => a.incident_id)]);
      const incidents = new Map(incidentsApi.lookup([...incidentIds], ranger).map((i) => [i.id, i]));

      const stateOf = {
        INCIDENT(row) {
          const incident = incidents.get(row.record_id);
          if (!incident || !incident.visible) return null;
          return { version: incident.version, data: incidentData(ranger, incident) };
        },
        ASSIGNMENT(row) {
          const a = assignments.get(row.record_id);
          if (!a || a.revoked || a.ranger_id !== ranger.id) return null;
          const incident = incidents.get(a.incident_id);
          return {
            version: incident ? incident.version : null,
            data: { id: a.id, incidentId: a.incident_id, status: a.status, findings: a.findings, assignedAt: a.created_at },
          };
        },
      };

      const changes = entries.map((row) => {
        const state = row.operation === 'REMOVE' ? null : stateOf[row.record_type](row);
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

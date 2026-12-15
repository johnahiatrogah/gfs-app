const { badRequest } = require('../../lib/errors');
const { encodeCursor, decodeCursor } = require('../../lib/cursor');

const RECORD_TYPES = ['INCIDENT', 'ASSIGNMENT'];
const OPERATIONS = ['UPSERT', 'REMOVE'];

/**
 * Pull-based sync for the Android app (Q3).
 * The phone keeps the last nextCursor it applied. Each page lists the records that changed for this
 * ranger since then, with their current state, or a REMOVE marker when the ranger lost access
 * (for example, the case was reassigned).
 *
 * The incidents and investigations services send "record X changed for ranger Y" messages to
 * receive() (through their outboxes). At pull time this service asks them for the current state of
 * the records on the page, in one batch call each, and the incidents service says which cases this
 * ranger may still see (it owns that rule).
 *
 * Dependencies (injected by index.js):
 *   feed:          change log repository { append, pageFor }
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
    receive(changes) {
      if (!Array.isArray(changes)) throw badRequest('changes must be a list.');
      for (const c of changes) {
        if (!c.eventId || !c.rangerId || !c.recordId || !c.at
          || !RECORD_TYPES.includes(c.recordType) || !OPERATIONS.includes(c.operation)) {
          throw badRequest('Each change needs eventId, rangerId, recordType, recordId, operation and at.');
        }
      }
      return { received: changes.length, stored: feed.append(changes) };
    },

    async pull(ranger, cursor) {
      const after = cursor ? decodeCursor(cursor) : 0;
      const rows = feed.pageFor(ranger.id, after, pageSize + 1);
      const page = rows.slice(0, pageSize);
      // Keep only the latest entry per record within the page.
      const latest = new Map();
      for (const row of page) latest.set(`${row.record_type}:${row.record_id}`, row);
      const entries = [...latest.values()];
      const idsOf = (type) => [...new Set(entries.filter((r) => r.record_type === type && r.operation === 'UPSERT').map((r) => r.record_id))];

      // One batch call to each service, not one call per record (Q1/Q3: few round trips).
      const assignments = new Map((await assignmentsApi.lookup(idsOf('ASSIGNMENT'))).map((a) => [a.id, a]));
      const incidentIds = new Set([...idsOf('INCIDENT'), ...[...assignments.values()].map((a) => a.incident_id)]);
      const incidents = new Map((await incidentsApi.lookup([...incidentIds], ranger)).map((i) => [i.id, i]));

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

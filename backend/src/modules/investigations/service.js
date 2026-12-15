const { newId, now } = require('../../shared/ids');
const { badRequest, notFound, conflict } = require('../../shared/errors');
const { TRANSITIONS, ACTION_FOR_STATUS, OUTCOMES_FROM, canTransition } = require('./workflow');

/**
 * Investigation management: assign rangers, supervisor review (duplicate, dismiss, outcome),
 * and ranger progress (start, submit findings).
 *
 * Dependencies (injected by app.js):
 *   incidents:    incident repository (findById, updateStatus, addHistory, activeAssignment)
 *   assignments:  assignment repository
 *   users:        identity repository (findById, activeRangersAtPost)
 *   feed:         change feed writer { record }
 *   transactions: { inTransaction(fn) }
 */
function investigationService({ incidents, assignments, users, feed, transactions }) {
  // Only rangers sync; public reporters follow progress through /me/reports.
  const rangerReporter = (incident) => (incident.reporter_role === 'RANGER' ? incident.reporter_id : null);

  function requireVersion(v) {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1) throw badRequest('expectedVersion (the case version you loaded) is required.');
    return n;
  }

  function optionalNote(n) {
    if (n === undefined || n === null || n === '') return null;
    if (typeof n !== 'string' || n.length > 1000) throw badRequest('note must be at most 1000 characters.');
    return n.trim();
  }

  // A supervisor may act only on cases at their own post. Others look missing (404).
  function supervisorCase(supervisor, incidentId) {
    const incident = incidents.findById(incidentId);
    if (!incident || incident.post_id !== supervisor.postId) throw notFound('Incident not found.');
    return incident;
  }

  /**
   * The one place a case changes status. Checks the version (409 VERSION_CONFLICT if stale) and the
   * workflow table (409 INVALID_TRANSITION), updates the case and writes a history row.
   * Callers run it inside a transaction, so the update and the history row are saved together.
   */
  function advanceCase(incident, expectedVersion, action, actorId, note, extra) {
    if (incident.version !== expectedVersion) throw conflict('VERSION_CONFLICT', 'Reload the case before changing it.');
    if (!canTransition(action, incident.status)) {
      throw conflict('INVALID_TRANSITION', `A case in status ${incident.status} cannot be changed this way.`);
    }
    const to = TRANSITIONS[action].to;
    const ts = now();
    if (!incidents.updateStatus(incident.id, expectedVersion, to, ts, extra)) {
      throw conflict('VERSION_CONFLICT', 'Reload the case before changing it.');
    }
    const version = expectedVersion + 1;
    incidents.addHistory({ incident_id: incident.id, actor_id: actorId, event: action, from_status: incident.status,
      to_status: to, version, note: note || null, at: ts });
    return { status: to, version, ts };
  }

  /**
   * Supervisor review actions, one function per target status (Strategy pattern).
   * To add a new review action, add an entry here and a row in workflow.js; review() itself
   * does not change (Open/Closed principle).
   */
  const REVIEW_ACTIONS = {
    DUPLICATE(supervisor, incident, version, body, note) {
      const original = body.duplicateOf && incidents.findById(body.duplicateOf);
      if (!original || original.post_id !== supervisor.postId || original.id === incident.id) {
        throw badRequest('duplicateOf must be another case from your post.');
      }
      if (original.status === 'DUPLICATE') throw badRequest('duplicateOf must point at the original case, not another duplicate.');
      return advanceCase(incident, version, 'MARK_DUPLICATE', supervisor.id, note || `Duplicate of ${original.id}`,
        { duplicateOf: original.id });
    },
    CLOSED(supervisor, incident, version, body, note) {
      // Only check the outcome when the close itself is allowed, so a stale or wrong-status request
      // gets the more useful 409 from advanceCase instead.
      const allowed = OUTCOMES_FROM[incident.status];
      if (incident.version === version && allowed && !allowed.includes(body.outcome)) {
        throw badRequest(`outcome must be one of ${allowed.join(', ')} for a ${incident.status} case.`);
      }
      return advanceCase(incident, version, 'CLOSE', supervisor.id, note || `Outcome: ${body.outcome}`, { outcome: body.outcome });
    },
  };

  return {
    assign: transactions.inTransaction((supervisor, incidentId, body) => {
      const incident = supervisorCase(supervisor, incidentId);
      const expectedVersion = requireVersion(body.expectedVersion);
      const ranger = body.rangerId && users.findById(body.rangerId);
      if (!ranger || ranger.role !== 'RANGER' || !ranger.active || ranger.post_id !== supervisor.postId) {
        throw badRequest('rangerId must be an active ranger from your post.');
      }
      const previous = incidents.activeAssignment(incidentId);
      const result = advanceCase(incident, expectedVersion, 'ASSIGN', supervisor.id, `Assigned to ${ranger.name}`);

      if (previous) {
        assignments.revoke(previous.id, result.ts);
        // Removal markers so the previous ranger's phone drops the cached case (M2 section 8.2).
        feed.record([previous.ranger_id], 'ASSIGNMENT', previous.id, 'REMOVE');
        if (previous.ranger_id !== incident.reporter_id && previous.ranger_id !== ranger.id) {
          feed.record([previous.ranger_id], 'INCIDENT', incidentId, 'REMOVE');
        }
      }
      const assignment = { id: newId('asg'), incident_id: incidentId, ranger_id: ranger.id, assigned_by: supervisor.id,
        status: 'ASSIGNED', created_at: result.ts, updated_at: result.ts };
      assignments.insert(assignment);
      feed.record([ranger.id], 'ASSIGNMENT', assignment.id);
      feed.record([ranger.id, rangerReporter(incident)], 'INCIDENT', incidentId);
      return { assignmentId: assignment.id, status: result.status, version: result.version };
    }),

    review: transactions.inTransaction((supervisor, incidentId, body) => {
      const incident = supervisorCase(supervisor, incidentId);
      const action = Object.hasOwn(REVIEW_ACTIONS, body.status) ? REVIEW_ACTIONS[body.status] : null;
      if (!action) throw badRequest(`status must be ${Object.keys(REVIEW_ACTIONS).join(' or ')}.`);
      const result = action(supervisor, incident, requireVersion(body.expectedVersion), body, optionalNote(body.note));
      const assignee = incidents.activeAssignment(incidentId)?.ranger_id;
      feed.record([assignee, rangerReporter(incident)], 'INCIDENT', incidentId);
      return { incidentId, status: result.status, version: result.version };
    }),

    update: transactions.inTransaction((ranger, assignmentId, body) => {
      const assignment = assignments.findById(assignmentId);
      if (!assignment || assignment.revoked || assignment.ranger_id !== ranger.id) throw notFound('Assignment not found.');
      const action = ACTION_FOR_STATUS[body.status];
      if (!action) throw badRequest('status must be IN_PROGRESS or FINDINGS_SUBMITTED.');
      const expectedVersion = requireVersion(body.expectedVersion);
      let findings = null;
      const extra = {};
      if (action === 'SUBMIT_FINDINGS') {
        findings = typeof body.findings === 'string' ? body.findings.trim() : '';
        if (findings.length < 5 || findings.length > 5000) throw badRequest('findings must be 5 to 5000 characters.');
        // M1 slide 7: the ranger can mark the actual site separately from the reported position.
        if (body.confirmedLatitude !== undefined || body.confirmedLongitude !== undefined) {
          const lat = Number(body.confirmedLatitude);
          const lng = Number(body.confirmedLongitude);
          if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
            throw badRequest('confirmedLatitude and confirmedLongitude must both be valid coordinates.');
          }
          Object.assign(extra, { confirmedLatitude: lat, confirmedLongitude: lng });
        }
      }
      const incident = incidents.findById(assignment.incident_id);
      const result = advanceCase(incident, expectedVersion, action, ranger.id, findings, extra);
      assignments.updateProgress(assignmentId, result.status, findings, result.ts);
      feed.record([ranger.id], 'ASSIGNMENT', assignmentId);
      feed.record([ranger.id, rangerReporter(incident)], 'INCIDENT', incident.id);
      return { assignmentId, status: result.status, version: result.version };
    }),

    rangersForPost: (postId) => users.activeRangersAtPost(postId),

    /**
     * One assignment. The assigned ranger may read their current one; a supervisor may read any
     * assignment on a case at their post (including replaced ones). Everything else looks missing (Q5).
     */
    get(user, assignmentId) {
      const a = assignments.findById(assignmentId);
      if (!a) throw notFound('Assignment not found.');
      if (user.role === 'RANGER') {
        if (a.revoked || a.ranger_id !== user.id) throw notFound('Assignment not found.');
      } else {
        supervisorCase(user, a.incident_id);
      }
      return toAssignment(a);
    },

    // Every assignment a case has had, oldest first: who was sent, and who replaced whom.
    forIncident(supervisor, incidentId) {
      supervisorCase(supervisor, incidentId);
      return { items: assignments.forIncident(incidentId)
        .map((a) => ({ ...toAssignment(a), rangerName: users.findById(a.ranger_id)?.name ?? null })) };
    },

    // The ranger's current assignments, newest first, each with a short summary of its case (ranger web page).
    mine(ranger) {
      return {
        items: assignments.activeForRanger(ranger.id).map((a) => {
          const i = incidents.findById(a.incident_id);
          return i && {
            id: a.id, status: a.status, findings: a.findings, assignedAt: a.created_at,
            incident: { id: i.id, threatType: i.threat_type, status: i.status, version: i.version,
              summary: i.description.slice(0, 120), observedAt: i.observed_at, latitude: i.latitude,
              longitude: i.longitude, locationFlag: i.location_flag, landmark: i.landmark },
          };
        }).filter(Boolean),
      };
    },
  };
}

// Database row -> API shape.
const toAssignment = (a) => ({
  id: a.id, incidentId: a.incident_id, rangerId: a.ranger_id, assignedBy: a.assigned_by, status: a.status,
  findings: a.findings, current: !a.revoked, assignedAt: a.created_at, updatedAt: a.updated_at,
});

module.exports = { investigationService };

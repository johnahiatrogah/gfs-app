const { newId } = require('../../shared/ids');
const { badRequest, notFound } = require('../../shared/errors');

// What a ranger asks for (the status they want) -> the workflow action the incidents module applies.
const ACTION_FOR_STATUS = { IN_PROGRESS: 'START', FINDINGS_SUBMITTED: 'SUBMIT_FINDINGS' };

/**
 * Investigations module: assign rangers, supervisor review (duplicate, dismiss, outcome),
 * and ranger progress (start, submit findings).
 *
 * The case status belongs to the incidents module, which checks the version and the workflow table.
 * This module decides which change to ask for, and owns the assignment records.
 *
 * Dependencies (injected by index.js):
 *   assignments:  assignment repository (this module's own table)
 *   incidentsApi: incidents module API { record(id), transition(id, change), lookup(ids, viewer) }
 *   identity:     identity module API { user(id), rangersAtPost(postId) }
 *   feed:         sync module API { record } (tells rangers' phones what changed)
 *   transactions: { inTransaction(fn) }
 *
 * Every write is ONE database transaction: the status change in the incidents module, this module's
 * assignment row and the change-feed entries commit together, or none of them do (shared database,
 * ADR-0008). A 409 from the status change therefore leaves nothing half-written.
 */
function investigationService({ assignments, incidentsApi, identity, feed, transactions }) {
  // Only rangers sync; public reporters follow progress through /me/reports.
  const rangerReporter = (incident) => (incident.reporter_role === 'RANGER' ? incident.reporter_id : null);
  const actorOf = (user) => ({ id: user.id, name: user.name, role: user.role });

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
    const incident = incidentsApi.record(incidentId);
    if (!incident || incident.post_id !== supervisor.postId) throw notFound('Incident not found.');
    return incident;
  }

  // Assign: status change, assignment row and feed entries in one transaction.
  const commitAssignment = transactions.inTransaction((supervisor, incident, ranger, expectedVersion) => {
    const previous = assignments.activeForIncident(incident.id);
    const result = incidentsApi.transition(incident.id, {
      action: 'ASSIGN', expectedVersion, actor: actorOf(supervisor), note: `Assigned to ${ranger.name}`,
      assignment: { id: newId('asg'), rangerId: ranger.id, rangerName: ranger.name, status: 'ASSIGNED', findings: null },
    });
    const assignment = { id: result.assignmentId, incident_id: incident.id, ranger_id: ranger.id,
      assigned_by: supervisor.id, status: 'ASSIGNED', created_at: result.at, updated_at: result.at };
    if (previous && previous.id !== assignment.id) {
      assignments.revoke(previous.id, assignment.created_at);
      // Removal markers so the previous ranger's phone drops the cached case (M2 section 8.2).
      feed.record([previous.ranger_id], 'ASSIGNMENT', previous.id, 'REMOVE');
      if (previous.ranger_id !== incident.reporter_id && previous.ranger_id !== assignment.ranger_id) {
        feed.record([previous.ranger_id], 'INCIDENT', incident.id, 'REMOVE');
      }
    }
    assignments.insert(assignment);
    feed.record([assignment.ranger_id], 'ASSIGNMENT', assignment.id);
    feed.record([assignment.ranger_id, rangerReporter(incident)], 'INCIDENT', incident.id);
    return result;
  });

  // Ranger progress: status change, assignment row and feed entries in one transaction.
  const commitProgress = transactions.inTransaction((ranger, assignment, incident, change, findings) => {
    const result = incidentsApi.transition(incident.id, change);
    assignments.updateProgress(assignment.id, result.status, findings, result.at);
    feed.record([ranger.id], 'ASSIGNMENT', assignment.id);
    feed.record([ranger.id, rangerReporter(incident)], 'INCIDENT', incident.id);
    return result;
  });

  // Supervisor review: status change and feed entries in one transaction.
  const commitReview = transactions.inTransaction((incident, change) => {
    const result = incidentsApi.transition(incident.id, change);
    feed.record([incident.assigned_ranger_id, rangerReporter(incident)], 'INCIDENT', incident.id);
    return result;
  });

  /**
   * Supervisor review actions, one function per target status (Strategy pattern).
   * Each returns the status change to ask the incidents module for.
   * To add a new review action, add an entry here and a row in the incidents module's workflow.js;
   * review() itself does not change (Open/Closed principle).
   */
  const REVIEW_ACTIONS = {
    DUPLICATE(supervisor, incident, version, body, note) {
      const original = typeof body.duplicateOf === 'string' && body.duplicateOf
        ? incidentsApi.record(body.duplicateOf) : null;
      if (!original || original.post_id !== supervisor.postId || original.id === incident.id) {
        throw badRequest('duplicateOf must be another case from your post.');
      }
      if (original.status === 'DUPLICATE') throw badRequest('duplicateOf must point at the original case, not another duplicate.');
      return { action: 'MARK_DUPLICATE', expectedVersion: version, actor: actorOf(supervisor),
        note: note || `Duplicate of ${original.id}`, extra: { duplicateOf: original.id } };
    },
    // The incidents module checks that the outcome fits the case (DISMISSED from REPORTED, and so on).
    CLOSED(supervisor, incident, version, body, note) {
      return { action: 'CLOSE', expectedVersion: version, actor: actorOf(supervisor),
        note: note || `Outcome: ${body.outcome}`, extra: { outcome: body.outcome ?? null } };
    },
  };

  return {
    assign(supervisor, incidentId, body) {
      const incident = supervisorCase(supervisor, incidentId);
      const expectedVersion = requireVersion(body.expectedVersion);
      const ranger = typeof body.rangerId === 'string' && body.rangerId ? identity.user(body.rangerId) : null;
      if (!ranger || ranger.role !== 'RANGER' || !ranger.active || ranger.postId !== supervisor.postId) {
        throw badRequest('rangerId must be an active ranger from your post.');
      }
      const result = commitAssignment(supervisor, incident, ranger, expectedVersion);
      return { assignmentId: result.assignmentId, status: result.status, version: result.version };
    },

    review(supervisor, incidentId, body) {
      const incident = supervisorCase(supervisor, incidentId);
      const action = Object.hasOwn(REVIEW_ACTIONS, body.status) ? REVIEW_ACTIONS[body.status] : null;
      if (!action) throw badRequest(`status must be ${Object.keys(REVIEW_ACTIONS).join(' or ')}.`);
      const change = action(supervisor, incident, requireVersion(body.expectedVersion), body, optionalNote(body.note));
      const result = commitReview(incident, change);
      return { incidentId, status: result.status, version: result.version };
    },

    update(ranger, assignmentId, body) {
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
      const incident = incidentsApi.record(assignment.incident_id);
      const result = commitProgress(ranger, assignment, incident, {
        action, expectedVersion, actor: actorOf(ranger), note: findings, extra,
        assignment: { id: assignment.id, rangerId: ranger.id, rangerName: ranger.name, status: body.status,
          findings: findings ?? assignment.findings },
      }, findings);
      return { assignmentId, status: result.status, version: result.version };
    },

    rangersForPost: (postId) => identity.rangersAtPost(postId),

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
      const rows = assignments.forIncident(incidentId);
      const names = new Map([...new Set(rows.map((a) => a.ranger_id))].map((id) => [id, identity.user(id)?.name ?? null]));
      return { items: rows.map((a) => ({ ...toAssignment(a), rangerName: names.get(a.ranger_id) })) };
    },

    /**
     * The ranger's current assignments, newest first, each with a short summary of its case, for the
     * ranger's web page. One batch lookup in the incidents module, which also re-checks access (Q5).
     */
    mine(ranger) {
      const own = assignments.activeForRanger(ranger.id);
      const cases = new Map((own.length ? incidentsApi.lookup(own.map((a) => a.incident_id), ranger) : [])
        .filter((i) => i.visible).map((i) => [i.id, i]));
      return {
        items: own.filter((a) => cases.has(a.incident_id)).map((a) => {
          const i = cases.get(a.incident_id);
          return {
            id: a.id, status: a.status, findings: a.findings, assignedAt: a.created_at,
            incident: { id: i.id, threatType: i.threat_type, status: i.status, version: i.version,
              summary: i.description.slice(0, 120), observedAt: i.observed_at, latitude: i.latitude,
              longitude: i.longitude, locationFlag: i.location_flag, landmark: i.landmark },
          };
        }),
      };
    },

    // ---- Public API of the module, for the sync module (see index.js) ----

    lookup: (ids) => ids.map((id) => assignments.findById(id)).filter(Boolean),
  };
}

// Database row -> API shape.
const toAssignment = (a) => ({
  id: a.id, incidentId: a.incident_id, rangerId: a.ranger_id, assignedBy: a.assigned_by, status: a.status,
  findings: a.findings, current: !a.revoked, assignedAt: a.created_at, updatedAt: a.updated_at,
});

module.exports = { investigationService, ACTION_FOR_STATUS };

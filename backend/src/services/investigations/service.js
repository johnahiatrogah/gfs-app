const { newId } = require('../../lib/ids');
const { badRequest, notFound } = require('../../lib/errors');

// What a ranger asks for (the status they want) -> the workflow action the incidents service applies.
const ACTION_FOR_STATUS = { IN_PROGRESS: 'START', FINDINGS_SUBMITTED: 'SUBMIT_FINDINGS' };

/**
 * Investigations service: assign rangers, supervisor review (duplicate, dismiss, outcome),
 * and ranger progress (start, submit findings).
 *
 * The case status lives in the incidents service, which checks the version and the workflow table.
 * This service decides which change to ask for, and owns the assignment records.
 *
 * Dependencies (injected by index.js):
 *   assignments:  assignment repository (this service's own database)
 *   incidentsApi: client for the incidents service { record(id), transition(id, change), lookup(ids, viewer) }
 *   identity:     client for the identity service { user(id), rangersAtPost(postId) }
 *   feed:         outbox { record, flush } (tells rangers' phones what changed, through the sync service)
 *   transactions: { inTransaction(fn) }
 *
 * Each write is a small saga (ADR-0008):
 *   1. read and check (calls to identity and incidents)
 *   2. ask the incidents service to change the status. This is the step that can fail with 409; if it
 *      fails, nothing has been written anywhere.
 *   3. write the assignment and the sync messages in one local transaction
 * Step 2 carries an operation id built from the client's Idempotency-Key. If this service stops between
 * steps 2 and 3, the phone's retry repeats step 2, gets the first answer back (not a 409), and finishes step 3.
 */
function investigationService({ assignments, incidentsApi, identity, feed, transactions }) {
  // Only rangers sync; public reporters follow progress through /me/reports.
  const rangerReporter = (incident) => (incident.reporter_role === 'RANGER' ? incident.reporter_id : null);
  const actorOf = (user) => ({ id: user.id, name: user.name, role: user.role });
  const operationId = (user, key) => (key ? `${user.id}:${key}` : undefined);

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
  async function supervisorCase(supervisor, incidentId) {
    const incident = await incidentsApi.record(incidentId);
    if (!incident || incident.post_id !== supervisor.postId) throw notFound('Incident not found.');
    return incident;
  }

  // Step 3 of each saga: local writes and sync messages together, no awaits inside.
  const saveAssignment = transactions.inTransaction((previous, assignment, incident) => {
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
  });

  const saveProgress = transactions.inTransaction((assignment, ranger, result, findings, incident) => {
    assignments.updateProgress(assignment.id, result.status, findings, result.at);
    feed.record([ranger.id], 'ASSIGNMENT', assignment.id);
    feed.record([ranger.id, rangerReporter(incident)], 'INCIDENT', incident.id);
  });

  const recordReview = transactions.inTransaction((incident) => {
    feed.record([incident.assigned_ranger_id, rangerReporter(incident)], 'INCIDENT', incident.id);
  });

  /**
   * Supervisor review actions, one function per target status (Strategy pattern).
   * To add a new review action, add an entry here and a row in the incidents service's workflow.js;
   * review() itself does not change (Open/Closed principle).
   */
  const REVIEW_ACTIONS = {
    async DUPLICATE(supervisor, incident, version, body, note, opId) {
      const original = typeof body.duplicateOf === 'string' && body.duplicateOf
        ? await incidentsApi.record(body.duplicateOf) : null;
      if (!original || original.post_id !== supervisor.postId || original.id === incident.id) {
        throw badRequest('duplicateOf must be another case from your post.');
      }
      if (original.status === 'DUPLICATE') throw badRequest('duplicateOf must point at the original case, not another duplicate.');
      return incidentsApi.transition(incident.id, { operationId: opId, action: 'MARK_DUPLICATE', expectedVersion: version,
        actor: actorOf(supervisor), note: note || `Duplicate of ${original.id}`, extra: { duplicateOf: original.id } });
    },
    // The incidents service checks that the outcome fits the case (DISMISSED from REPORTED, and so on).
    CLOSED(supervisor, incident, version, body, note, opId) {
      return incidentsApi.transition(incident.id, { operationId: opId, action: 'CLOSE', expectedVersion: version,
        actor: actorOf(supervisor), note: note || `Outcome: ${body.outcome}`, extra: { outcome: body.outcome ?? null } });
    },
  };

  return {
    async assign(supervisor, incidentId, body, idempotencyKey) {
      const incident = await supervisorCase(supervisor, incidentId);
      const expectedVersion = requireVersion(body.expectedVersion);
      const ranger = typeof body.rangerId === 'string' && body.rangerId ? await identity.user(body.rangerId) : null;
      if (!ranger || ranger.role !== 'RANGER' || !ranger.active || ranger.postId !== supervisor.postId) {
        throw badRequest('rangerId must be an active ranger from your post.');
      }
      const previous = assignments.activeForIncident(incidentId);
      const result = await incidentsApi.transition(incidentId, {
        operationId: operationId(supervisor, idempotencyKey), action: 'ASSIGN', expectedVersion,
        actor: actorOf(supervisor), note: `Assigned to ${ranger.name}`,
        assignment: { id: newId('asg'), rangerId: ranger.id, rangerName: ranger.name, status: 'ASSIGNED', findings: null },
      });
      // result.assignmentId is the new id, or the first attempt's id when the incidents service replayed it.
      saveAssignment(previous, { id: result.assignmentId, incident_id: incidentId, ranger_id: ranger.id,
        assigned_by: supervisor.id, status: 'ASSIGNED', created_at: result.at, updated_at: result.at }, incident);
      await feed.flush();
      return { assignmentId: result.assignmentId, status: result.status, version: result.version };
    },

    async review(supervisor, incidentId, body, idempotencyKey) {
      const incident = await supervisorCase(supervisor, incidentId);
      const action = Object.hasOwn(REVIEW_ACTIONS, body.status) ? REVIEW_ACTIONS[body.status] : null;
      if (!action) throw badRequest(`status must be ${Object.keys(REVIEW_ACTIONS).join(' or ')}.`);
      const result = await action(supervisor, incident, requireVersion(body.expectedVersion), body,
        optionalNote(body.note), operationId(supervisor, idempotencyKey));
      recordReview(incident);
      await feed.flush();
      return { incidentId, status: result.status, version: result.version };
    },

    async update(ranger, assignmentId, body, idempotencyKey) {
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
      const incident = await incidentsApi.record(assignment.incident_id);
      const result = await incidentsApi.transition(incident.id, {
        operationId: operationId(ranger, idempotencyKey), action, expectedVersion, actor: actorOf(ranger), note: findings, extra,
        assignment: { id: assignment.id, rangerId: ranger.id, rangerName: ranger.name, status: body.status,
          findings: findings ?? assignment.findings },
      });
      saveProgress(assignment, ranger, result, findings, incident);
      await feed.flush();
      return { assignmentId, status: result.status, version: result.version };
    },

    rangersForPost: (postId) => identity.rangersAtPost(postId),

    /**
     * One assignment. The assigned ranger may read their current one; a supervisor may read any
     * assignment on a case at their post (including replaced ones). Everything else looks missing (Q5).
     */
    async get(user, assignmentId) {
      const a = assignments.findById(assignmentId);
      if (!a) throw notFound('Assignment not found.');
      if (user.role === 'RANGER') {
        if (a.revoked || a.ranger_id !== user.id) throw notFound('Assignment not found.');
      } else {
        await supervisorCase(user, a.incident_id);
      }
      return toAssignment(a);
    },

    // Every assignment a case has had, oldest first: who was sent, and who replaced whom.
    async forIncident(supervisor, incidentId) {
      await supervisorCase(supervisor, incidentId);
      const rows = assignments.forIncident(incidentId);
      const names = new Map(await Promise.all([...new Set(rows.map((a) => a.ranger_id))]
        .map(async (id) => [id, (await identity.user(id))?.name ?? null])));
      return { items: rows.map((a) => ({ ...toAssignment(a), rangerName: names.get(a.ranger_id) })) };
    },

    /**
     * The ranger's current assignments, newest first, each with a short summary of its case, for the
     * ranger's web page. One batch call to the incidents service, which also re-checks access (Q5).
     */
    async mine(ranger) {
      const own = assignments.activeForRanger(ranger.id);
      const cases = new Map((own.length ? await incidentsApi.lookup(own.map((a) => a.incident_id), ranger) : [])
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

    // ---- Internal API, for the sync service ----
    lookup: (ids) => ids.map((id) => assignments.findById(id)).filter(Boolean),
  };
}

// Database row -> API shape.
const toAssignment = (a) => ({
  id: a.id, incidentId: a.incident_id, rangerId: a.ranger_id, assignedBy: a.assigned_by, status: a.status,
  findings: a.findings, current: !a.revoked, assignedAt: a.created_at, updatedAt: a.updated_at,
});

module.exports = { investigationService, ACTION_FOR_STATUS };

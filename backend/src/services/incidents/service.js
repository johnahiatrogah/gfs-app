const { newId, now } = require('../../lib/ids');
const { badRequest, notFound, conflict } = require('../../lib/errors');
const { encodeCursor, decodeCursor, pageSize } = require('../../lib/cursor');
const { canViewCase, canSeeReporterIdentity, PUBLIC_STATUS } = require('./access');
const { validateReport } = require('./validation');
const { duplicateWindow, rankDuplicates } = require('./duplicates');
const { toSummary, toCaseView } = require('./views');
const { TRANSITIONS, OUTCOMES_FROM, canTransition } = require('./workflow');

const ALLOWED_PHOTO_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

/**
 * Incidents service: create reports, list and open cases, suggest duplicates, attach photos, and apply
 * every case status change (the investigations service asks for those through transition()).
 *
 * Dependencies (injected by index.js):
 *   incidents:    incident repository (this service's own database)
 *   identity:     client for the identity service { sector(id), user(id) }
 *   feed:         outbox { record, flush } (tells rangers' phones what changed, through the sync service)
 *   photos:       PhotoStore { save, pathOf }
 *   transactions: { inTransaction(fn) }
 *
 * Pattern used by every write: first `await` what other services know, then write this service's own
 * data in ONE short local transaction (no awaits inside it), then flush the outbox.
 */
function incidentService({ incidents, identity, feed, photos, transactions }) {
  // Loads a case only if this user may see it. Out-of-scope cases look missing (404), so ids cannot be probed (Q5).
  function loadCaseFor(user, id) {
    const incident = incidents.findById(id);
    const assignment = incident && incidents.activeAssignment(incident);
    if (!canViewCase(user, incident, assignment)) throw notFound('Incident not found.');
    return { incident, assignment };
  }

  function page(rows, size, map) {
    const items = rows.slice(0, size);
    return { items: items.map(map), nextCursor: rows.length > size ? encodeCursor(items[items.length - 1].seq) : null };
  }

  const insertReport = transactions.inTransaction((user, input, postId) => {
    const ts = now();
    const incident = {
      id: newId('inc'), reporter_id: user.id, reporter_role: user.role, post_id: postId, ...input,
      status: 'REPORTED', version: 1, created_at: ts, updated_at: ts,
    };
    incidents.insert(incident);
    incidents.addHistory({ incident_id: incident.id, actor_id: user.id, actor_name: user.name, actor_role: user.role,
      event: 'REPORTED', from_status: null, to_status: 'REPORTED', version: 1, note: null, at: ts });
    if (user.role === 'RANGER') feed.record([user.id], 'INCIDENT', incident.id);
    return incident;
  });

  const insertPhoto = transactions.inTransaction((user, incident, file) => {
    const ext = ALLOWED_PHOTO_TYPES[file.mimetype];
    const photo = { id: newId('pho'), incident_id: incident.id, uploader_id: user.id, stored_name: newId('f') + ext,
      mime_type: file.mimetype, size_bytes: file.size, created_at: now() };
    photos.save(photo.stored_name, file.buffer);
    incidents.insertPhoto(photo);
    feed.record([user.role === 'RANGER' ? user.id : null, incidents.activeAssignment(incident.id)?.ranger_id], 'INCIDENT', incident.id);
    return photo;
  });

  /**
   * The one place a case changes status. Checks the version (409 VERSION_CONFLICT if stale), the
   * workflow table (409 INVALID_TRANSITION) and, for CLOSE, the outcome (400). Updates the case, its
   * copy of the current assignment and its history in one transaction.
   *
   * operationId makes it safe to retry (idempotent receiver): the same id returns the first answer.
   */
  const applyTransition = transactions.inTransaction((id, req) => {
    if (req.operationId) {
      const previous = incidents.findOperation(req.operationId);
      if (previous) return previous;
    }
    const incident = incidents.findById(id);
    if (!incident) throw notFound('Incident not found.');
    if (incident.version !== req.expectedVersion) throw conflict('VERSION_CONFLICT', 'Reload the case before changing it.');
    if (!canTransition(req.action, incident.status)) {
      throw conflict('INVALID_TRANSITION', `A case in status ${incident.status} cannot be changed this way.`);
    }
    const extra = req.extra || {};
    if (req.action === 'CLOSE' && !OUTCOMES_FROM[incident.status].includes(extra.outcome)) {
      throw badRequest(`outcome must be one of ${OUTCOMES_FROM[incident.status].join(', ')} for a ${incident.status} case.`);
    }
    const to = TRANSITIONS[req.action].to;
    const ts = now();
    if (!incidents.updateStatus(id, req.expectedVersion, to, ts, extra)) {
      throw conflict('VERSION_CONFLICT', 'Reload the case before changing it.');
    }
    if (req.assignment) incidents.setAssignment(id, req.assignment);
    const version = req.expectedVersion + 1;
    incidents.addHistory({ incident_id: id, actor_id: req.actor.id, actor_name: req.actor.name, actor_role: req.actor.role,
      event: req.action, from_status: incident.status, to_status: to, version, note: req.note || null, at: ts });
    const result = { incidentId: id, fromStatus: incident.status, status: to, version, at: ts,
      assignmentId: req.assignment ? req.assignment.id : incident.assignment_id };
    if (req.operationId) incidents.saveOperation(req.operationId, id, result);
    return result;
  });

  return {
    async create(user, body) {
      const input = validateReport(body);
      let postId = user.postId;
      if (input.sector_id) {
        // The sector list belongs to the identity service: ask it.
        const sector = await identity.sector(input.sector_id);
        if (!sector) throw badRequest('sectorId is not a known sector.');
        if (user.role === 'RANGER' && sector.postId !== user.postId) throw badRequest('sectorId must be in your post.');
        postId = sector.postId;
      }
      // A public tip reaches a ranger post through the sector the reporter picks.
      if (user.role === 'PUBLIC' && !input.sector_id) throw badRequest('sectorId is required so the tip reaches the right ranger post.');
      const incident = insertReport(user, input, postId);
      await feed.flush();
      return { incidentId: incident.id, status: incident.status, version: incident.version, locationFlag: incident.location_flag };
    },

    // Supervisor list: cases at their own post only, newest first, with optional filters.
    list(user, query) {
      const size = pageSize(query.limit);
      const afterSeq = query.cursor ? decodeCursor(query.cursor) : null;
      const filters = { status: query.status || null, threatType: query.threatType || null, locationFlag: query.locationFlag || null };
      return page(incidents.listForPost(user.postId, filters, afterSeq, size + 1), size, toSummary);
    },

    // A reporter's own reports. Members of the public see progress only, not investigation details.
    listOwn(user, query) {
      const size = pageSize(query.limit);
      const afterSeq = query.cursor ? decodeCursor(query.cursor) : null;
      return page(incidents.listForReporter(user.id, afterSeq, size + 1), size, (r) => ({
        id: r.id, threatType: r.threat_type, createdAt: r.created_at, summary: r.summary,
        status: user.role === 'PUBLIC' ? PUBLIC_STATUS[r.status] : r.status,
      }));
    },

    async get(user, id) {
      const { incident, assignment } = loadCaseFor(user, id);
      // The reporter's name and contact live in the identity service. Only ask when this user may see them.
      const showReporter = canSeeReporterIdentity(user) || incident.reporter_id === user.id;
      const reporter = showReporter ? await identity.user(incident.reporter_id) : null;
      return toCaseView(user, incident, assignment, incidents.history(id), incidents.photos(id), reporter);
    },

    possibleDuplicates(user, id) {
      const { incident } = loadCaseFor(user, id);
      const { from, to } = duplicateWindow(incident);
      const ranked = rankDuplicates(incident, incidents.openSimilar(incident, from, to));
      return { items: ranked.map((d) => ({ ...toSummary(d.candidate), distanceM: d.distanceM, sameSector: d.sameSector })) };
    },

    async addPhoto(user, id, file) {
      const incident = incidents.findById(id);
      if (!incident || incident.reporter_id !== user.id) throw notFound('Incident not found.');
      if (!file) throw badRequest('Multipart field "photo" is required.');
      if (!ALLOWED_PHOTO_TYPES[file.mimetype]) throw badRequest('Photo must be JPEG, PNG or WebP.');
      const photo = insertPhoto(user, incident, file);
      await feed.flush();
      return { photoId: photo.id };
    },

    // Photos are private: check access to the parent case first, then hand back the file location.
    photoFile(user, id, photoId) {
      loadCaseFor(user, id);
      const photo = incidents.findPhoto(id, photoId);
      if (!photo) throw notFound('Photo not found.');
      return { path: photos.pathOf(photo.stored_name), mimeType: photo.mime_type };
    },

    // ---- Internal API, for the investigations and sync services ----

    // The raw case record, for the investigations service to check post and version before acting.
    record(id) {
      const incident = incidents.findById(id);
      if (!incident) throw notFound('Incident not found.');
      return incident;
    },

    transition: (id, req) => applyTransition(id, req),

    // Several cases at once, for the sync service. `viewer` is the ranger who is syncing: each item says
    // whether that ranger may see it, using the same rule as GET /incidents/:id (one rule, one owner).
    lookup(ids, viewer) {
      return ids.map((id) => incidents.findById(id)).filter(Boolean).map((incident) => {
        const assignment = incidents.activeAssignment(incident);
        return {
          ...incident,
          visible: viewer ? !!canViewCase(viewer, incident, assignment) : null,
          photo_ids: incidents.photos(incident.id).map((p) => p.id),
        };
      });
    },
  };
}

module.exports = { incidentService };

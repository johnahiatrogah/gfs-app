const { newId, now } = require('../../shared/ids');
const { badRequest, notFound } = require('../../shared/errors');
const { encodeCursor, decodeCursor, pageSize } = require('../../shared/cursor');
const { canViewCase, PUBLIC_STATUS } = require('./access');
const { validateReport } = require('./validation');
const { duplicateWindow, rankDuplicates } = require('./duplicates');
const { toSummary, toCaseView } = require('./views');

const ALLOWED_PHOTO_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

/**
 * Incident reporting: create reports, list and open cases, suggest duplicates, attach photos.
 *
 * Dependencies (injected by app.js):
 *   incidents:    incident repository
 *   feed:         change feed writer { record } (tells rangers' phones what changed)
 *   photos:       PhotoStore { save, pathOf }
 *   transactions: { inTransaction(fn) }
 */
function incidentService({ incidents, feed, photos, transactions }) {
  // Loads a case only if this user may see it. Out-of-scope cases look missing (404), so ids cannot be probed (Q5).
  function loadCaseFor(user, id) {
    const incident = incidents.findById(id);
    const assignment = incident && incidents.activeAssignment(id);
    if (!canViewCase(user, incident, assignment)) throw notFound('Incident not found.');
    return { incident, assignment };
  }

  function page(rows, size, map) {
    const items = rows.slice(0, size);
    return { items: items.map(map), nextCursor: rows.length > size ? encodeCursor(items[items.length - 1].seq) : null };
  }

  return {
    create: transactions.inTransaction((user, body) => {
      const input = validateReport(body);
      let postId = user.postId;
      if (input.sector_id) {
        const sector = incidents.findSector(input.sector_id);
        if (!sector) throw badRequest('sectorId is not a known sector.');
        if (user.role === 'RANGER' && sector.post_id !== user.postId) throw badRequest('sectorId must be in your post.');
        postId = sector.post_id;
      }
      // A public tip reaches a ranger post through the sector the reporter picks.
      if (user.role === 'PUBLIC' && !input.sector_id) throw badRequest('sectorId is required so the tip reaches the right ranger post.');
      const ts = now();
      const incident = {
        id: newId('inc'), reporter_id: user.id, reporter_role: user.role, post_id: postId, ...input,
        status: 'REPORTED', version: 1, created_at: ts, updated_at: ts,
      };
      incidents.insert(incident);
      incidents.addHistory({ incident_id: incident.id, actor_id: user.id, event: 'REPORTED', from_status: null,
        to_status: 'REPORTED', version: 1, note: null, at: ts });
      if (user.role === 'RANGER') feed.record([user.id], 'INCIDENT', incident.id);
      return { incidentId: incident.id, status: incident.status, version: incident.version, locationFlag: incident.location_flag };
    }),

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

    get(user, id) {
      const { incident, assignment } = loadCaseFor(user, id);
      return toCaseView(user, incident, assignment, incidents.history(id), incidents.photos(id), incidents.reporter(incident.reporter_id));
    },

    possibleDuplicates(user, id) {
      const { incident } = loadCaseFor(user, id);
      const { from, to } = duplicateWindow(incident);
      const ranked = rankDuplicates(incident, incidents.openSimilar(incident, from, to));
      return { items: ranked.map((d) => ({ ...toSummary(d.candidate), distanceM: d.distanceM, sameSector: d.sameSector })) };
    },

    addPhoto: transactions.inTransaction((user, id, file) => {
      const incident = incidents.findById(id);
      if (!incident || incident.reporter_id !== user.id) throw notFound('Incident not found.');
      if (!file) throw badRequest('Multipart field "photo" is required.');
      const ext = ALLOWED_PHOTO_TYPES[file.mimetype];
      if (!ext) throw badRequest('Photo must be JPEG, PNG or WebP.');
      const photo = { id: newId('pho'), incident_id: id, uploader_id: user.id, stored_name: newId('f') + ext,
        mime_type: file.mimetype, size_bytes: file.size, created_at: now() };
      photos.save(photo.stored_name, file.buffer);
      incidents.insertPhoto(photo);
      feed.record([user.role === 'RANGER' ? user.id : null, incidents.activeAssignment(id)?.ranger_id], 'INCIDENT', id);
      return { photoId: photo.id };
    }),

    // Photos are private: check access to the parent case first, then hand back the file location.
    photoFile(user, id, photoId) {
      loadCaseFor(user, id);
      const photo = incidents.findPhoto(id, photoId);
      if (!photo) throw notFound('Photo not found.');
      return { path: photos.pathOf(photo.stored_name), mimeType: photo.mime_type };
    },
  };
}

module.exports = { incidentService };

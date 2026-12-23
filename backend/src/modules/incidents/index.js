const path = require('path');
const { incidentRepository } = require('./repository');
const { incidentService } = require('./service');
const { incidentRoutes } = require('./routes');
const { localDiskPhotoStore } = require('./photoStore');

/**
 * Incidents module: reports, case status and history, photos.
 *
 * Public API (for the investigations and sync modules):
 *   record(id)              -> the case row, or null
 *   transition(id, change)  -> apply a status change (version-checked, workflow-checked). Joins the
 *                              caller's transaction, so the caller's own writes commit with it.
 *   lookup(ids, viewer)     -> several cases, each saying whether `viewer` may see it
 *
 * Uses: identity.api (sectors, reporter names), sync.api.record (rangers' change feed).
 */
module.exports = {
  name: 'incidents',
  schema: path.join(__dirname, 'schema.sql'),
  create({ db, config, shared, modules }) {
    const incidents = incidentService({
      incidents: incidentRepository(db),
      identity: modules.identity.api,
      feed: modules.sync.api,
      photos: localDiskPhotoStore(config.uploadDir),
      transactions: shared.transactions,
    });
    const api = { record: incidents.record, transition: incidents.transition, lookup: incidents.lookup };
    return { api, routes: incidentRoutes({ incidents, idempotent: shared.idempotent, maxPhotoBytes: config.maxPhotoBytes }) };
  },
};

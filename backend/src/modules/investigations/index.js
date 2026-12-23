const path = require('path');
const { assignmentRepository } = require('./repository');
const { investigationService } = require('./service');
const { investigationRoutes } = require('./routes');

/**
 * Investigations module: assignments, supervisor review, ranger progress.
 *
 * Public API (for the sync module):
 *   lookup(ids) -> several assignment rows at once
 *
 * Uses: identity.api (rangers), incidents.api (case record and status changes), sync.api.record.
 */
module.exports = {
  name: 'investigations',
  schema: path.join(__dirname, 'schema.sql'),
  create({ db, shared, modules }) {
    const investigations = investigationService({
      assignments: assignmentRepository(db),
      incidentsApi: modules.incidents.api,
      identity: modules.identity.api,
      feed: modules.sync.api,
      transactions: shared.transactions,
    });
    return { api: { lookup: investigations.lookup }, routes: investigationRoutes({ investigations, idempotent: shared.idempotent }) };
  },
};

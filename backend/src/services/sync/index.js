const path = require('path');
const { serviceApp } = require('../../lib/serviceApp');
const { changeLogRepository } = require('./repository');
const { syncService } = require('./service');
const { syncRoutes, syncInternalRoutes } = require('./routes');

/**
 * Sync service (ADR-0008): the per-ranger change feed the Android app pulls when coverage returns.
 * Composition root for this service (ADR-0004).
 */
module.exports = {
  name: 'sync',
  schema: path.join(__dirname, 'schema.sql'),
  create({ db, config, clients }) {
    const lookup = (client, route) => async (ids, viewer) =>
      (ids.length ? (await client.post(route, { ids, viewer })).items : []);
    const sync = syncService({
      feed: changeLogRepository(db),
      incidentsApi: { lookup: lookup(clients.incidents, '/internal/incidents/lookup') },
      assignmentsApi: { lookup: lookup(clients.investigations, '/internal/assignments/lookup') },
    });
    return {
      app: serviceApp({ name: 'sync', internalSecret: config.internalSecret,
        publicRoutes: syncRoutes({ sync }), internalRoutes: syncInternalRoutes({ sync }) }),
    };
  },
};

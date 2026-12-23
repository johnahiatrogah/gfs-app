const path = require('path');
const { changeLogRepository } = require('./repository');
const { syncService } = require('./service');
const { syncRoutes } = require('./routes');

/**
 * Sync module: the per-ranger change feed the Android app pulls when coverage returns (Q3).
 *
 * Public API:
 *   record(rangerIds, recordType, recordId, operation = 'UPSERT')
 *     "this record changed for these rangers". The incidents and investigations modules call it
 *     INSIDE their own transaction, so the change and the feed entry are saved together,
 *     or not at all (one shared database: no outbox or message queue needed).
 *
 * At pull time it reads the current records through the incidents and investigations modules'
 * public APIs, which are created after this one; `modules` is read when a ranger pulls, not now.
 */
module.exports = {
  name: 'sync',
  schema: path.join(__dirname, 'schema.sql'),
  create({ db, modules }) {
    const feed = changeLogRepository(db);
    const sync = syncService({
      feed,
      incidentsApi: { lookup: (ids, viewer) => (ids.length ? modules.incidents.api.lookup(ids, viewer) : []) },
      assignmentsApi: { lookup: (ids) => (ids.length ? modules.investigations.api.lookup(ids) : []) },
    });
    return { api: { record: feed.record }, routes: syncRoutes({ sync }) };
  },
};

const path = require('path');
const { serviceApp } = require('../../lib/serviceApp');
const { idempotency, idempotencyRepository } = require('../../lib/idempotency');
const { outbox } = require('../../lib/outbox');
const { ApiError } = require('../../lib/errors');
const { incidentRepository } = require('./repository');
const { incidentService } = require('./service');
const { incidentRoutes } = require('./routes');
const { incidentInternalRoutes } = require('./internalRoutes');
const { localDiskPhotoStore } = require('./photoStore');

// "Not found" from another service becomes null here, so the service code can say `if (!sector)`.
const orNull = (promise) => promise.catch((err) => {
  if (err instanceof ApiError && err.status === 404) return null;
  throw err;
});

/**
 * Incidents service (ADR-0008): reports, case status and history, photos.
 * Composition root for this service (ADR-0004).
 */
module.exports = {
  name: 'incidents',
  schema: path.join(__dirname, 'schema.sql'),
  create({ db, config, clients }) {
    const feed = outbox(db, { source: 'incidents', sync: clients.sync }).start(config.outboxRetryMs);
    const identity = {
      sector: (id) => orNull(clients.identity.get(`/internal/sectors/${encodeURIComponent(id)}`)),
      user: (id) => orNull(clients.identity.get(`/internal/users/${encodeURIComponent(id)}`)),
    };
    const incidents = incidentService({
      incidents: incidentRepository(db),
      identity,
      feed,
      photos: localDiskPhotoStore(config.uploadDir),
      transactions: { inTransaction: (fn) => db.transaction(fn) },
    });
    const app = serviceApp({
      name: 'incidents',
      internalSecret: config.internalSecret,
      publicRoutes: incidentRoutes({ incidents, idempotent: idempotency(idempotencyRepository(db)), maxPhotoBytes: config.maxPhotoBytes }),
      internalRoutes: incidentInternalRoutes({ incidents }),
    });
    return { app, outbox: feed, stop: () => feed.stop() };
  },
};

const path = require('path');
const { serviceApp } = require('../../lib/serviceApp');
const { idempotency, idempotencyRepository } = require('../../lib/idempotency');
const { outbox } = require('../../lib/outbox');
const { ApiError } = require('../../lib/errors');
const { assignmentRepository } = require('./repository');
const { investigationService } = require('./service');
const { investigationRoutes } = require('./routes');
const { investigationInternalRoutes } = require('./internalRoutes');

const orNull = (promise) => promise.catch((err) => {
  if (err instanceof ApiError && err.status === 404) return null;
  throw err;
});
const enc = encodeURIComponent;

/**
 * Investigations service (ADR-0008): assignments, supervisor review, ranger progress.
 * Composition root for this service (ADR-0004).
 */
module.exports = {
  name: 'investigations',
  schema: path.join(__dirname, 'schema.sql'),
  create({ db, config, clients }) {
    const feed = outbox(db, { source: 'investigations', sync: clients.sync }).start(config.outboxRetryMs);
    const investigations = investigationService({
      assignments: assignmentRepository(db),
      incidentsApi: {
        record: (id) => orNull(clients.incidents.get(`/internal/incidents/${enc(id)}`)),
        transition: (id, change) => clients.incidents.post(`/internal/incidents/${enc(id)}/transitions`, change),
        lookup: async (ids, viewer) => (await clients.incidents.post('/internal/incidents/lookup', { ids, viewer })).items,
      },
      identity: {
        user: (id) => orNull(clients.identity.get(`/internal/users/${enc(id)}`)),
        rangersAtPost: async (postId) => (await clients.identity.get(`/internal/posts/${enc(postId)}/rangers`)).items,
      },
      feed,
      transactions: { inTransaction: (fn) => db.transaction(fn) },
    });
    const app = serviceApp({
      name: 'investigations',
      internalSecret: config.internalSecret,
      publicRoutes: investigationRoutes({ investigations, idempotent: idempotency(idempotencyRepository(db)) }),
      internalRoutes: investigationInternalRoutes({ investigations }),
    });
    return { app, outbox: feed, stop: () => feed.stop() };
  },
};

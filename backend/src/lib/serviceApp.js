const express = require('express');
const compression = require('compression');
const { requireInternal } = require('./userContext');
const { errorHandler, notFound } = require('./errors');

/**
 * The same Express skeleton for every service, so they all behave alike:
 *   GET  /health          is the service alive and is its database open?
 *   /api/v1/...           public endpoints, reached only through the gateway
 *   /internal/...         endpoints for other services (never routed by the gateway)
 * Every request except /health must carry the internal secret (lib/userContext.js).
 */
function serviceApp({ name, internalSecret, publicRoutes, internalRoutes, health = () => true }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(compression()); // every kilobyte costs the user money (data budget)

  app.get('/health', (_req, res) => {
    const ok = health();
    res.status(ok ? 200 : 503).json({ service: name, status: ok ? 'ok' : 'unavailable' });
  });

  app.use(requireInternal(internalSecret));
  app.use(express.json({ limit: '32kb' }));
  if (publicRoutes) app.use('/api/v1', publicRoutes);
  if (internalRoutes) app.use('/internal', internalRoutes);
  app.use((_req, _res, next) => next(notFound('No such endpoint.')));
  app.use(errorHandler);
  return app;
}

module.exports = { serviceApp };

const express = require('express');
const compression = require('compression');
const jwt = require('jsonwebtoken');
const { ApiError, errorHandler, notFound } = require('../lib/errors');
const { serviceFor } = require('./routes');
const { gatewayAuthentication } = require('./authentication');
const { forward } = require('./proxy');

/**
 * API gateway (ADR-0008): the one address the Android app and the dashboard talk to.
 *
 *   /api/v1/...  checked for a token, then forwarded to the service that owns it (routes.js)
 *   /health      is every service up?
 *   /...         the supervisor dashboard's files (same origin as the API, so no CORS)
 *
 * The gateway holds no business rules and no database. If it stops, nothing is lost; restart it.
 */
function createGateway({ config, clients }) {
  const identity = {
    user: (id) => clients.identity.get(`/internal/users/${encodeURIComponent(id)}`).catch((err) => {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }),
  };
  const tokens = { verify: (token) => jwt.verify(token, config.jwtSecret) };
  const identify = gatewayAuthentication({ tokens, identity });

  const app = express();
  app.disable('x-powered-by');

  app.get('/health', async (_req, res) => {
    const entries = await Promise.all(Object.entries(clients).map(async ([name, client]) => {
      try {
        const r = await fetch(new URL('/health', client.baseUrl), { signal: AbortSignal.timeout(2000) });
        return [name, r.ok ? 'ok' : 'unavailable'];
      } catch {
        return [name, 'unavailable'];
      }
    }));
    const services = Object.fromEntries(entries);
    const ok = entries.every(([, s]) => s === 'ok');
    res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'degraded', services });
  });

  app.use('/api/v1', async (req, res, next) => {
    const service = serviceFor(req.method, req.path);
    if (!service) return next(notFound('No such endpoint.'));
    try {
      const who = await identify(req.get('Authorization'));
      return await forward(req, res, clients[service].baseUrl, { internalSecret: config.internalSecret, identity: who });
    } catch (err) {
      return next(err);
    }
  });

  // The supervisor dashboard is static files served from the same origin (no CORS needed).
  // Production may cache the bundle for an hour (Q1). In development the browser must ask every time,
  // or it keeps running old code after you switch branches or edit a file.
  app.use(compression(), express.static(config.webDir, { maxAge: config.production ? '1h' : 0, index: 'index.html' }));
  app.use(errorHandler);
  return app;
}

module.exports = { createGateway };

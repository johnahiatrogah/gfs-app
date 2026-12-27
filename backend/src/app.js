const express = require('express');
const compression = require('compression');
const { identify } = require('./shared/auth');
const { errorHandler, notFound } = require('./shared/errors');
const { idempotency, idempotencyRepository } = require('./shared/idempotency');
const { appReleases, appReleaseRoutes } = require('./appReleases');
const { jwtTokenIssuer } = require('./modules/identity/security');

/**
 * The modules of the GFS backend (ADR-0008), in the order they are created.
 * A module may use the public API of a module listed BEFORE it, at any time. sync is listed before
 * incidents and investigations because they record changes into its feed; sync reads their records
 * back only when a ranger pulls, through the `modules` registry, so there is no start-up cycle.
 */
const MODULES = ['identity', 'news', 'sync', 'incidents', 'investigations'].map((name) => require(`./modules/${name}`));

// Every module's schema.sql, applied to the one shared database by server.js and the tests.
const SCHEMAS = MODULES.map((m) => m.schema);

/**
 * Composition root (ADR-0004): the ONLY place that creates the modules and connects them.
 *
 * Each module's index.js exports { name, schema, seed?, create(context) } and create() returns:
 *   api     its public interface: plain functions the other modules may call (in the same process)
 *   routes  its Express router for /api/v1
 *
 * Rules that keep the monolith modular (checked by test/api/architecture.test.js):
 *   - a module's SQL touches only the tables in its own schema.sql
 *   - a module never require()s files from another module's folder; it gets their api via `modules`
 */
function createApp(db, config) {
  const tokens = jwtTokenIssuer(config.jwtSecret, config.tokenTtlSeconds);
  const shared = {
    tokens,
    idempotent: idempotency(idempotencyRepository(db)),
    transactions: { inTransaction: (fn) => db.transaction(fn) },
  };
  const modules = {};
  for (const m of MODULES) modules[m.name] = m.create({ db, config, shared, modules });

  const app = express();
  app.disable('x-powered-by');
  app.use(compression()); // every kilobyte costs the user money (data budget)

  app.get('/health', (_req, res) => {
    db.prepare('SELECT 1').get(); // throws (500) if the database is not usable
    res.json({ status: 'ok', modules: Object.keys(modules) });
  });

  const api = express.Router();
  api.use(appReleaseRoutes(appReleases(config.appReleasesDir))); // no sign-in needed
  api.use(express.json({ limit: '32kb' }));
  api.use(identify({ tokens, users: modules.identity.api }));
  for (const m of MODULES) api.use(modules[m.name].routes);
  api.use((_req, _res, next) => next(notFound('No such endpoint.')));
  app.use('/api/v1', api);

  // The supervisor dashboard is static files served from the same origin (no CORS needed).
  // Production may cache the bundle for an hour (Q1). In development the browser must ask every time,
  // or it keeps running old code after you switch branches or edit a file.
  app.use(express.static(config.webDir, { maxAge: config.production ? '1h' : 0, index: 'index.html' }));
  app.use(errorHandler);
  return { app, modules };
}

// Demo data from every module that has some. Returns true if anything was added.
function seedAll(db) {
  return MODULES.filter((m) => m.seed).map((m) => m.seed(db)).some(Boolean);
}

module.exports = { createApp, seedAll, SCHEMAS, MODULES };

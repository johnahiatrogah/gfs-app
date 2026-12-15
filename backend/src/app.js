const express = require('express');
const compression = require('compression');
const { authenticate } = require('./shared/auth');
const { errorHandler, notFound } = require('./shared/errors');
const { changeFeed } = require('./shared/changeFeed');
const { idempotency, idempotencyRepository } = require('./shared/idempotency');
const { sqliteTransactions } = require('./shared/transaction');
const { bcryptPasswordHasher, jwtTokenIssuer } = require('./shared/security');
const { identityRepository } = require('./modules/identity/repository');
const { identityService } = require('./modules/identity/service');
const { identityRoutes } = require('./modules/identity/routes');
const { incidentRepository } = require('./modules/incidents/repository');
const { incidentService } = require('./modules/incidents/service');
const { incidentRoutes } = require('./modules/incidents/routes');
const { localDiskPhotoStore } = require('./modules/incidents/photoStore');
const { assignmentRepository } = require('./modules/investigations/repository');
const { investigationService } = require('./modules/investigations/service');
const { investigationRoutes } = require('./modules/investigations/routes');
const { syncService } = require('./modules/sync/service');
const { syncRoutes } = require('./modules/sync/routes');
const { newsRepository } = require('./modules/news/repository');
const { newsService } = require('./modules/news/service');
const { newsRoutes } = require('./modules/news/routes');


/**
 * Composition root (ADR-0004). The ONLY place that creates concrete objects and connects them.
 *
 *   1. Infrastructure: repositories (SQL), security adapters, photo storage, transactions.
 *   2. Services: business rules, each given exactly the dependencies it needs.
 *   3. Routes: HTTP adapters, each given its service and the shared middleware.
 *
 * To swap SQLite for PostgreSQL, or bcrypt for argon2, change step 1 only.
 */
function createApp(db, config) {
  // 1. Infrastructure
  const users = identityRepository(db);
  const incidents = incidentRepository(db);
  const assignments = assignmentRepository(db);
  const feed = changeFeed(db);
  const newsArticles = newsRepository(db);
  const transactions = sqliteTransactions(db);
  const hasher = bcryptPasswordHasher();
  const tokens = jwtTokenIssuer(config.jwtSecret, config.tokenTtlSeconds);
  const photos = localDiskPhotoStore(config.uploadDir);

  // 2. Services
  const services = {
    identity: identityService({ users, hasher, tokens }),
    incidents: incidentService({ incidents, feed, photos, transactions }),
    investigations: investigationService({ incidents, assignments, users, feed, transactions }),
    sync: syncService({ incidents, assignments, feed }),
    news: newsService({ news: newsArticles }),
  };

  // 3. HTTP
  const http = {
    ...services,
    authenticate: authenticate(tokens, users.findById),
    idempotent: idempotency(idempotencyRepository(db)),
    maxPhotoBytes: config.maxPhotoBytes,
  };

  const app = express();
  app.disable('x-powered-by');
  app.use(compression()); // every kilobyte costs the user money (data budget)
  app.use(express.json({ limit: '32kb' }));

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  const api = express.Router();
  api.use(identityRoutes(http));
  api.use(incidentRoutes(http));
  api.use(investigationRoutes(http));
  api.use(syncRoutes(http));
  api.use(newsRoutes(http));
  api.use((_req, _res, next) => next(notFound('No such endpoint.')));
  app.use('/api/v1', api);

  // The supervisor dashboard is static files served from the same origin (no CORS needed).
  // Production may cache the bundle for an hour (Q1). In development the browser must ask every time,
  // or it keeps running old code after you switch branches or edit a file.
  app.use(express.static(config.webDir, { maxAge: config.production ? '1h' : 0, index: 'index.html' }));
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };

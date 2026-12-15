const path = require('path');

/**
 * Settings for the gateway and every service (ADR-0008). Each process reads the same environment
 * variables, so one set of settings describes the whole system.
 *
 *   Service          Port  Database file         Owns
 *   gateway          3000  (none)                routing, token check, dashboard files
 *   identity         3001  data/identity.db       users, ranger posts, sectors, sign-in
 *   incidents        3002  data/incidents.db      reports, case status and history, photos
 *   investigations   3003  data/investigations.db assignments, supervisor review, ranger progress
 *   sync             3004  data/sync.db           per-ranger change feed for the Android app
 *   news             3005  data/news.db           homepage news
 */
const SERVICES = { identity: 3001, incidents: 3002, investigations: 3003, sync: 3004, news: 3005 };
const DEV_JWT_SECRET = 'dev-only-secret-change-me';
const DEV_INTERNAL_SECRET = 'dev-only-internal-secret-change-me';

function loadConfig(overrides = {}) {
  const env = process.env;
  const production = env.NODE_ENV === 'production';
  const dataDir = env.DATA_DIR || path.join(__dirname, '..', 'data');
  const host = env.SERVICE_HOST || '127.0.0.1';
  const ports = Object.fromEntries(Object.entries(SERVICES)
    .map(([name, port]) => [name, Number(env[`${name.toUpperCase()}_PORT`]) || port]));
  const config = {
    gatewayPort: Number(env.PORT) || 3000,
    // Services listen on this host only. 127.0.0.1 means "this computer", so phones and browsers can
    // reach the gateway but not the services behind it.
    serviceHost: host,
    ports,
    urls: Object.fromEntries(Object.keys(SERVICES)
      .map((name) => [name, env[`${name.toUpperCase()}_URL`] || `http://${host}:${ports[name]}`])),
    dbFile: (name) => (overrides.inMemory ? ':memory:' : path.join(dataDir, `${name}.db`)),
    uploadDir: env.UPLOAD_DIR || path.join(dataDir, 'uploads'),
    jwtSecret: env.JWT_SECRET || DEV_JWT_SECRET,
    internalSecret: env.INTERNAL_SECRET || DEV_INTERNAL_SECRET,
    tokenTtlSeconds: Number(env.TOKEN_TTL_SECONDS) || 3600,
    maxPhotoBytes: 5 * 1024 * 1024,
    outboxRetryMs: 2000,
    production,
    // Production serves the bundled dashboard (web/dist, made by `npm run build` in web/, Q1);
    // development serves the source modules so edits show up on refresh with no build step.
    webDir: env.WEB_DIR || path.join(__dirname, '..', '..', 'web', production ? 'dist' : ''),
    seed: env.SEED !== 'false',
    ...overrides,
  };
  if (production && (config.jwtSecret === DEV_JWT_SECRET || config.internalSecret === DEV_INTERNAL_SECRET)) {
    throw new Error('Set JWT_SECRET and INTERNAL_SECRET in production.');
  }
  return config;
}

module.exports = { loadConfig, SERVICE_NAMES: Object.keys(SERVICES) };

const path = require('path');

/**
 * Settings for the GFS backend: ONE Node.js process and ONE database (modular monolith, ADR-0008).
 *
 *   Module           Tables it owns (all in data/gfs.db)
 *   identity         users, posts, sectors
 *   incidents        incidents, case_history, photos
 *   investigations   assignments
 *   sync             change_log
 *   news             news
 *   (shared)         idempotency_keys
 */
const DEV_JWT_SECRET = 'dev-only-secret-change-me';

function loadConfig(overrides = {}) {
  const env = process.env;
  const production = env.NODE_ENV === 'production';
  const dataDir = env.DATA_DIR || path.join(__dirname, '..', 'data');
  const config = {
    port: Number(env.PORT) || 3000,
    dbFile: env.DB_FILE || path.join(dataDir, 'gfs.db'),
    uploadDir: env.UPLOAD_DIR || path.join(dataDir, 'uploads'),
    // Android app versions offered to phones (ADR-0010). Not inside dataDir: deleting that means "fresh database".
    appReleasesDir: env.APP_RELEASES_DIR || path.join(__dirname, '..', 'app-releases'),
    jwtSecret: env.JWT_SECRET || DEV_JWT_SECRET,
    tokenTtlSeconds: Number(env.TOKEN_TTL_SECONDS) || 3600,
    maxPhotoBytes: 5 * 1024 * 1024,
    // Rate limits on sign-in and sign-up (Q5): at most `max` requests per window.
    //   signIn: per address AND email, so one person cannot guess another's password quickly
    //   signUp: per address, for public registration and staff account requests together
    rateLimits: {
      signIn: { windowMs: 15 * 60 * 1000, max: Number(env.SIGN_IN_LIMIT) || 10 },
      signUp: { windowMs: 60 * 60 * 1000, max: Number(env.SIGN_UP_LIMIT) || 20 },
    },

    production,
    // Production serves the bundled dashboard (web/dist, made by `npm run build` in web/, Q1);
    // development serves the source modules so edits show up on refresh with no build step.
    webDir: env.WEB_DIR || path.join(__dirname, '..', '..', 'web', production ? 'dist' : ''),
    seed: env.SEED !== 'false',
    ...overrides,
  };
  if (production && config.jwtSecret === DEV_JWT_SECRET) throw new Error('Set JWT_SECRET in production.');
  return config;
}

module.exports = { loadConfig };

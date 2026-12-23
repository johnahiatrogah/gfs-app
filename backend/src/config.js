const path = require('path');

function loadConfig(overrides = {}) {
  const config = {
    port: Number(process.env.PORT) || 3000,
    dbFile: process.env.DB_FILE || path.join(__dirname, '..', 'data', 'gfs.db'),
    uploadDir: process.env.UPLOAD_DIR || path.join(__dirname, '..', 'data', 'uploads'),
    jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
    tokenTtlSeconds: Number(process.env.TOKEN_TTL_SECONDS) || 3600,
    maxPhotoBytes: 5 * 1024 * 1024,
    production: process.env.NODE_ENV === 'production',
    // Production serves the bundled dashboard (web/dist, made by `npm run build` in web/, Q1);
    // development serves the source modules so edits show up on refresh with no build step.
    webDir: process.env.WEB_DIR || path.join(__dirname, '..', '..', 'web', process.env.NODE_ENV === 'production' ? 'dist' : ''),
    ...overrides,
  };
  if (process.env.NODE_ENV === 'production' && config.jwtSecret === 'dev-only-secret-change-me') {
    throw new Error('Set JWT_SECRET in production.');
  }
  return config;
}
module.exports = { loadConfig };

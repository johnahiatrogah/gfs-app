const crypto = require('crypto');
const { unauthorized, forbidden } = require('./errors');

/**
 * How a service learns who is calling (ADR-0008, "gateway offloading").
 *
 * Only the API gateway checks access tokens. It forwards each request with two headers:
 *   X-GFS-Internal: the internal secret, proving the request came from the gateway or another service
 *   X-GFS-User:     the signed-in user { id, role, postId, name }, base64url JSON (absent if not signed in)
 * The gateway deletes these headers from every client request first, so a phone or browser cannot
 * pretend to be someone else. Services also listen on 127.0.0.1 only (see config.js).
 */
const HEADERS = { internal: 'x-gfs-internal', user: 'x-gfs-user', authError: 'x-gfs-auth-error' };

const encodeUser = (user) => Buffer.from(JSON.stringify(user)).toString('base64url');
const decodeUser = (value) => JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));

function sameSecret(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Every service runs this first: refuse any request that did not come through the gateway.
function requireInternal(secret) {
  return (req, _res, next) => {
    if (!sameSecret(req.get(HEADERS.internal), secret)) {
      return next(forbidden('Call this service through the API gateway.', 'GATEWAY_REQUIRED'));
    }
    if (req.get(HEADERS.user)) {
      try {
        req.user = decodeUser(req.get(HEADERS.user));
      } catch {
        return next(unauthorized('Access token is invalid or expired.'));
      }
    }
    return next();
  };
}

// Why the gateway could not sign the caller in, as the message the client sees.
const AUTH_ERRORS = {
  invalid: 'Access token is invalid or expired.',
  inactive: 'Account is not active.',
};

// Route guard: the caller must be signed in. Same 401 messages as the old monolith.
const authenticate = (req, _res, next) => {
  if (req.user) return next();
  return next(unauthorized(AUTH_ERRORS[req.get(HEADERS.authError)] || 'Missing access token.'));
};

// Route guard: only the listed roles may continue (Q5). Everything else gets 403.
const requireRole = (...roles) => (req, _res, next) =>
  (roles.includes(req.user.role) ? next() : next(forbidden()));

module.exports = { HEADERS, encodeUser, decodeUser, requireInternal, authenticate, requireRole };

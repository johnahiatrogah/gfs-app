const { ApiError } = require('./errors');

/**
 * Fixed-window rate limit, kept in memory (one backend process, ADR-0008).
 * Slows down password guessing and floods of sign-ups (Q5). No extra dependency.
 *
 *   rateLimit({ windowMs, max, key })   key(req) -> string; requests with the same key share a counter
 *
 * The (max + 1)th request inside one window gets 429 RATE_LIMITED with a Retry-After header (seconds).
 * Counters reset when the window ends. Old windows are dropped as new requests arrive, so memory stays
 * small. Several backend instances would need a shared store (Redis) instead.
 */
function rateLimit({ windowMs, max, key }) {
  const windows = new Map(); // key -> { start, count }
  let lastSweep = Date.now();

  return (req, res, next) => {
    const nowMs = Date.now();
    if (nowMs - lastSweep > windowMs) {
      for (const [k, w] of windows) if (nowMs - w.start >= windowMs) windows.delete(k);
      lastSweep = nowMs;
    }
    const k = key(req);
    let w = windows.get(k);
    if (!w || nowMs - w.start >= windowMs) {
      w = { start: nowMs, count: 0 };
      windows.set(k, w);
    }
    w.count += 1;
    if (w.count > max) {
      res.set('Retry-After', String(Math.ceil((w.start + windowMs - nowMs) / 1000)));
      return next(new ApiError(429, 'RATE_LIMITED', 'Too many attempts. Wait a few minutes and try again.'));
    }
    return next();
  };
}

// The caller's address. Behind a reverse proxy, set Express's "trust proxy" so this is the real client.
const clientIp = (req) => req.ip || req.socket.remoteAddress || 'unknown';

module.exports = { rateLimit, clientIp };

const http = require('http');
const { HEADERS, encodeUser } = require('../lib/userContext');

// Headers that describe one network hop and must not be passed on (RFC 9110, section 7.6.1).
const HOP_BY_HOP = ['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer'];
const agent = new http.Agent({ keepAlive: true, maxSockets: 64 }); // reuse connections to the services

/**
 * Forwards one request to a service and streams the answer back, byte for byte.
 * The body is never parsed here, so photo uploads (multipart) and gzip answers pass straight through.
 *
 * Security: every X-GFS-* header from the client is deleted first. Only the gateway may set them.
 */
function forward(req, res, target, { internalSecret, identity, timeoutMs = 15000 }) {
  return new Promise((resolve) => {
    const headers = {};
    for (const [name, value] of Object.entries(req.headers)) {
      if (!HOP_BY_HOP.includes(name) && !name.startsWith('x-gfs-')) headers[name] = value;
    }
    headers[HEADERS.internal] = internalSecret;
    if (identity.user) headers[HEADERS.user] = encodeUser(identity.user);
    if (identity.authError) headers[HEADERS.authError] = identity.authError;
    headers['x-forwarded-for'] = req.socket.remoteAddress;

    const upstream = http.request(new URL(req.originalUrl, target), { method: req.method, headers, agent }, (answer) => {
      const out = { ...answer.headers };
      for (const h of HOP_BY_HOP) delete out[h];
      res.writeHead(answer.statusCode, out);
      answer.pipe(res);
      answer.on('end', resolve);
      answer.on('error', resolve);
    });
    upstream.setTimeout(timeoutMs, () => upstream.destroy(new Error('timeout')));
    upstream.on('error', () => {
      // The service is down or too slow. The client gets the usual error shape and may retry
      // (writes are safe to retry because of the Idempotency-Key).
      if (!res.headersSent) {
        res.status(503).json({ code: 'TEMPORARILY_UNAVAILABLE', message: 'This part of GFS is not responding. Try again shortly.' });
      } else {
        res.destroy();
      }
      resolve();
    });
    req.pipe(upstream);
  });
}

module.exports = { forward };

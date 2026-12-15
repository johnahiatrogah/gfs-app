const crypto = require('crypto');
const { badRequest, conflict } = require('./errors');

/**
 * Safe retries for weak networks (Q3, Lectures 1 and 4).
 * The client sends `Idempotency-Key: <uuid>` with every write, and the same key when it retries.
 *   - First request: run the handler and remember its successful answer.
 *   - Same key, same request: send the remembered answer again; do nothing twice.
 *   - Same key, different request: 409 IDEMPOTENCY_KEY_REUSED.
 * Keys belong to one user. The store is injected, so this middleware has no SQL in it.
 *
 * Note: better-sqlite3 is synchronous, so check -> handler -> save cannot interleave inside one
 * Node process. Several processes would need a unique constraint in a shared database.
 */
function idempotency(store) {
  return (operation) => (req, res, next) => {
    const key = req.get('Idempotency-Key');
    if (!key || key.length < 8 || key.length > 100) {
      return next(badRequest('Idempotency-Key header (a UUID) is required for this request.', 'IDEMPOTENCY_KEY_REQUIRED'));
    }
    const hash = requestHash(operation, req);
    const previous = store.find(req.user.id, key);
    if (previous) {
      if (previous.operation !== operation || previous.request_hash !== hash) {
        return next(conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different request.'));
      }
      res.set('Idempotent-Replayed', 'true');
      return res.status(previous.status_code).json(JSON.parse(previous.response_body));
    }
    // Wrap res.json so the answer is saved on its way out (Decorator pattern).
    const send = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        store.save({ userId: req.user.id, key, operation, requestHash: hash, statusCode: res.statusCode, body });
      }
      return send(body);
    };
    return next();
  };
}

function requestHash(operation, req) {
  const h = crypto.createHash('sha256');
  h.update(operation);
  h.update(req.originalUrl.split('?')[0]);
  h.update(JSON.stringify(req.body || {}));
  if (req.file) h.update(req.file.sha256 || String(req.file.size));
  return h.digest('hex');
}

// SQLite implementation of the idempotency store.
function idempotencyRepository(db) {
  const find = db.prepare('SELECT * FROM idempotency_keys WHERE user_id = ? AND key = ?');
  const insert = db.prepare(`INSERT INTO idempotency_keys
    (user_id, key, operation, request_hash, status_code, response_body, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  return {
    find: (userId, key) => find.get(userId, key),
    save: (r) => insert.run(r.userId, r.key, r.operation, r.requestHash, r.statusCode, JSON.stringify(r.body),
      new Date().toISOString()),
  };
}

module.exports = { idempotency, idempotencyRepository };

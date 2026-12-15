const crypto = require('crypto');
const { badRequest, conflict } = require('./errors');

const IN_PROGRESS = 0; // status_code of a key whose first request has not finished yet
const STALE_AFTER_MS = 60 * 1000; // a reservation this old was left by a crashed request; run it again

/**
 * Safe retries for weak networks (Q3, Lectures 1 and 4).
 * The client sends `Idempotency-Key: <uuid>` with every write, and the same key when it retries.
 *   - First request: reserve the key, run the handler and remember its successful answer.
 *   - Same key, same request: send the remembered answer again; do nothing twice.
 *   - Same key while the first request is still running: 409 REQUEST_IN_PROGRESS (retry shortly).
 *   - Same key, different request: 409 IDEMPOTENCY_KEY_REUSED.
 * Keys belong to one user. Each service that accepts writes keeps its own key table in its own
 * database (ADR-0008), and this middleware has no SQL in it: the store is injected.
 *
 * Why reserve first: handlers now `await` calls to other services, so two copies of the same request
 * could otherwise both pass the check while the first one is waiting. find() and reserve() run with
 * no `await` between them, so inside one Node process only one copy can win the reservation.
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
      if (previous.status_code !== IN_PROGRESS) {
        res.set('Idempotent-Replayed', 'true');
        return res.status(previous.status_code).json(JSON.parse(previous.response_body));
      }
      if (Date.now() - Date.parse(previous.created_at) < STALE_AFTER_MS) {
        return next(conflict('REQUEST_IN_PROGRESS', 'The first request with this Idempotency-Key is still running. Retry shortly.'));
      }
      store.release(req.user.id, key);
    }
    store.reserve({ userId: req.user.id, key, operation, requestHash: hash });
    req.idempotencyKey = key; // lets a service pass the key on to the next service (idempotent receiver)

    // Wrap res.json so the outcome is saved on its way out (Decorator pattern).
    const send = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        store.complete({ userId: req.user.id, key, statusCode: res.statusCode, body });
      } else {
        store.release(req.user.id, key); // failed requests are not remembered: the client may fix and retry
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

// SQLite implementation of the idempotency store. Each service calls it with its own database.
function idempotencyRepository(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS idempotency_keys (
    user_id       TEXT NOT NULL,
    key           TEXT NOT NULL,
    operation     TEXT NOT NULL,
    request_hash  TEXT NOT NULL,
    status_code   INTEGER NOT NULL,   -- 0 while the first request is still running
    response_body TEXT NOT NULL,
    created_at    TEXT NOT NULL,
    PRIMARY KEY (user_id, key))`);
  const find = db.prepare('SELECT * FROM idempotency_keys WHERE user_id = ? AND key = ?');
  const reserve = db.prepare(`INSERT INTO idempotency_keys
    (user_id, key, operation, request_hash, status_code, response_body, created_at) VALUES (?, ?, ?, ?, 0, 'null', ?)`);
  const complete = db.prepare('UPDATE idempotency_keys SET status_code = ?, response_body = ? WHERE user_id = ? AND key = ?');
  const release = db.prepare('DELETE FROM idempotency_keys WHERE user_id = ? AND key = ?');
  return {
    find: (userId, key) => find.get(userId, key),
    reserve: (r) => reserve.run(r.userId, r.key, r.operation, r.requestHash, new Date().toISOString()),
    complete: (r) => complete.run(r.statusCode, JSON.stringify(r.body), r.userId, r.key),
    release: (userId, key) => release.run(userId, key),
  };
}

module.exports = { idempotency, idempotencyRepository };

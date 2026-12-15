const { badRequest } = require('./errors');

// Opaque pagination cursors. Clients treat them as strings and send them back unchanged,
// so the server can change what is inside without breaking the Android app or the dashboard.
const encodeCursor = (seq) => Buffer.from(String(seq)).toString('base64url');

function decodeCursor(cursor) {
  const n = parseInt(Buffer.from(String(cursor), 'base64url').toString(), 10);
  if (!Number.isInteger(n) || n < 0) throw badRequest('cursor is invalid.');
  return n;
}

// Reads ?limit= safely: default 20, never below 1 or above 100 (Q1: small pages on 3G).
const pageSize = (limit) => Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);

module.exports = { encodeCursor, decodeCursor, pageSize };

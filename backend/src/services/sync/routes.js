const express = require('express');
const { authenticate, requireRole } = require('../../lib/userContext');

// HTTP adapter for offline sync. Rangers only.
function syncRoutes({ sync }) {
  const r = express.Router();
  r.get('/sync', authenticate, requireRole('RANGER'), async (req, res) => res.json(await sync.pull(req.user, req.query.cursor)));
  return r;
}

// Messages from the incidents and investigations outboxes. Never routed by the gateway.
function syncInternalRoutes({ sync }) {
  const r = express.Router();
  r.post('/changes', (req, res) => res.json(sync.receive(req.body.changes)));
  return r;
}

module.exports = { syncRoutes, syncInternalRoutes };

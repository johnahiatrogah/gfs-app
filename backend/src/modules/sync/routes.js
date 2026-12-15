const express = require('express');
const { requireRole } = require('../../shared/auth');

// HTTP adapter for offline sync. Rangers only.
function syncRoutes({ sync, authenticate }) {
  const r = express.Router();
  r.get('/sync', authenticate, requireRole('RANGER'), (req, res) => res.json(sync.pull(req.user, req.query.cursor)));
  return r;
}

module.exports = { syncRoutes };

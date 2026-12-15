const express = require('express');
const { badRequest } = require('../../lib/errors');

/**
 * What other services may ask the investigations service (ADR-0008). Never routed by the gateway.
 *   sync: POST /internal/assignments/lookup  several assignments at once
 */
function investigationInternalRoutes({ investigations }) {
  const r = express.Router();
  r.post('/assignments/lookup', (req, res) => {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length > 500) throw badRequest('ids must be a list of at most 500 assignment ids.');
    res.json({ items: investigations.lookup(ids) });
  });
  return r;
}

module.exports = { investigationInternalRoutes };

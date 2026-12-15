const express = require('express');
const { badRequest } = require('../../lib/errors');

/**
 * What other services may ask the incidents service (ADR-0008). Never routed by the gateway.
 *   investigations: GET  /internal/incidents/:id              the case record (post, status, version)
 *                   POST /internal/incidents/:id/transitions  change the status (version-checked)
 *   sync:           POST /internal/incidents/lookup           several cases at once, with visibility
 */
function incidentInternalRoutes({ incidents }) {
  const r = express.Router();
  r.get('/incidents/:id', (req, res) => res.json(incidents.record(req.params.id)));

  r.post('/incidents/lookup', (req, res) => {
    const { ids, viewer } = req.body;
    if (!Array.isArray(ids) || ids.length > 500) throw badRequest('ids must be a list of at most 500 incident ids.');
    res.json({ items: incidents.lookup(ids, viewer) });
  });

  r.post('/incidents/:id/transitions', (req, res) => {
    const { action, expectedVersion, actor } = req.body;
    if (typeof action !== 'string' || !Number.isInteger(expectedVersion) || !actor || !actor.id) {
      throw badRequest('action, expectedVersion and actor are required.');
    }
    res.json(incidents.transition(req.params.id, req.body));
  });
  return r;
}

module.exports = { incidentInternalRoutes };

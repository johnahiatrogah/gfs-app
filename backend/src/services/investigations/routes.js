const express = require('express');
const { authenticate, requireRole } = require('../../lib/userContext');

// HTTP adapter for the investigations service's public API (reached through the gateway).
// req.idempotencyKey is passed on so the incidents service can recognise a retried change.
function investigationRoutes({ investigations, idempotent }) {
  const r = express.Router();
  const supervisor = [authenticate, requireRole('SUPERVISOR')];

  r.post('/incidents/:id/assignments', ...supervisor, idempotent('ASSIGN'), async (req, res) =>
    res.status(201).json(await investigations.assign(req.user, req.params.id, req.body, req.idempotencyKey)));
  r.get('/incidents/:id/assignments', ...supervisor, async (req, res) =>
    res.json(await investigations.forIncident(req.user, req.params.id)));
  r.get('/assignments/:id', authenticate, requireRole('RANGER', 'SUPERVISOR'), async (req, res) =>
    res.json(await investigations.get(req.user, req.params.id)));
  r.patch('/incidents/:id', ...supervisor, idempotent('REVIEW'), async (req, res) =>
    res.json(await investigations.review(req.user, req.params.id, req.body, req.idempotencyKey)));
  // The ranger's web page: what am I assigned to?
  r.get('/me/assignments', authenticate, requireRole('RANGER'), async (req, res) => res.json(await investigations.mine(req.user)));
  r.patch('/assignments/:id', authenticate, requireRole('RANGER'), idempotent('UPDATE_ASSIGNMENT'), async (req, res) =>
    res.json(await investigations.update(req.user, req.params.id, req.body, req.idempotencyKey)));
  // Helper for the dashboard's assign control.
  r.get('/rangers', ...supervisor, async (req, res) => res.json({ items: await investigations.rangersForPost(req.user.postId) }));
  return r;
}

module.exports = { investigationRoutes };

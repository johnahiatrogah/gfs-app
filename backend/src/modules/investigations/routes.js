const express = require('express');
const { authenticate, requireRole } = require('../../shared/auth');

// HTTP adapter for the investigations module.
function investigationRoutes({ investigations, idempotent }) {
  const r = express.Router();
  const supervisor = [authenticate, requireRole('SUPERVISOR')];

  r.post('/incidents/:id/assignments', ...supervisor, idempotent('ASSIGN'),
    (req, res) => res.status(201).json(investigations.assign(req.user, req.params.id, req.body)));
  r.get('/incidents/:id/assignments', ...supervisor, (req, res) => res.json(investigations.forIncident(req.user, req.params.id)));
  r.get('/assignments/:id', authenticate, requireRole('RANGER', 'SUPERVISOR'),
    (req, res) => res.json(investigations.get(req.user, req.params.id)));
  r.patch('/incidents/:id', ...supervisor, idempotent('REVIEW'),
    (req, res) => res.json(investigations.review(req.user, req.params.id, req.body)));
  // The ranger's web page: what am I assigned to?
  r.get('/me/assignments', authenticate, requireRole('RANGER'), (req, res) => res.json(investigations.mine(req.user)));
  r.patch('/assignments/:id', authenticate, requireRole('RANGER'), idempotent('UPDATE_ASSIGNMENT'),
    (req, res) => res.json(investigations.update(req.user, req.params.id, req.body)));
  // Helper for the dashboard's assign control.
  r.get('/rangers', ...supervisor, (req, res) => res.json({ items: investigations.rangersForPost(req.user.postId) }));
  return r;
}

module.exports = { investigationRoutes };

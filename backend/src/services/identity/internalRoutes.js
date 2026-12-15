const express = require('express');
const { notFound } = require('../../lib/errors');

/**
 * What other services may ask the identity service (ADR-0008). Never routed by the gateway.
 *   gateway:         GET /internal/users/:id          is this account still active? (every signed-in request)
 *   incidents:       GET /internal/users/:id          reporter name and contact for a supervisor
 *                    GET /internal/sectors/:id        which ranger post does a sector belong to?
 *   investigations:  GET /internal/users/:id          is the chosen ranger active and at this post?
 *                    GET /internal/posts/:id/rangers  rangers a supervisor can assign
 */
function identityInternalRoutes({ users }) {
  const r = express.Router();
  r.get('/users/:id', (req, res) => {
    const u = users.findById(req.params.id);
    if (!u) throw notFound('User not found.');
    res.json({ id: u.id, name: u.name, role: u.role, postId: u.post_id, contact: u.contact,
      active: !!u.active, pending: !!u.pending });
  });
  r.get('/sectors/:id', (req, res) => {
    const sector = users.sectors().find((s) => s.id === req.params.id);
    if (!sector) throw notFound('Sector not found.');
    res.json(sector);
  });
  r.get('/posts/:id/rangers', (req, res) => res.json({ items: users.activeRangersAtPost(req.params.id) }));
  return r;
}

module.exports = { identityInternalRoutes };

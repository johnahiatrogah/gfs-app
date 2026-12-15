const express = require('express');
const { requireRole } = require('../../shared/auth');

// HTTP adapter for the identity module: translate requests into service calls, nothing more.
function identityRoutes({ identity, authenticate }) {
  const r = express.Router();
  r.post('/auth/login', (req, res) => res.json(identity.login(req.body.email, req.body.password)));
  r.post('/auth/register', (req, res) => {
    const user = identity.register(req.body);
    res.status(201).json({ ...user, ...identity.login(req.body.email, req.body.password) });
  });
  r.get('/sectors', authenticate, (_req, res) => res.json({ items: identity.sectors() }));

  const admin = [authenticate, requireRole('ADMIN')];
  r.get('/admin/users', ...admin, (_req, res) => res.json({ items: identity.listUsers() }));
  r.post('/admin/users', ...admin, (req, res) => res.status(201).json(identity.createUser(req.body)));
  r.patch('/admin/users/:id', ...admin, (req, res) => res.json(identity.setActive(req.params.id, req.body.active)));
  return r;
}

module.exports = { identityRoutes };

const express = require('express');
const { requireRole } = require('../../shared/auth');

// HTTP adapter for the identity module: translate requests into service calls, nothing more.
function identityRoutes({ identity, authenticate }) {
  const r = express.Router();
  r.post('/auth/login', (req, res) => res.json(identity.login(req.body.email, req.body.password, req.body.role)));
  r.post('/auth/register', (req, res) => {
    const user = identity.register(req.body);
    res.status(201).json({ ...user, ...identity.login(req.body.email, req.body.password) });
  });
  r.get('/sectors', authenticate, (_req, res) => res.json({ items: identity.sectors() }));

  // Sign-up page for staff: the list of ranger posts to pick from, and the request itself (ADR-0005).
  r.get('/posts', (_req, res) => res.json({ items: identity.posts() }));
  r.post('/auth/account-requests', (req, res) => res.status(201).json(identity.requestAccount(req.body)));

  // My own account, for every signed-in role.
  r.get('/me', authenticate, (req, res) => res.json(identity.profile(req.user.id)));
  r.patch('/me', authenticate, (req, res) => res.json(identity.updateProfile(req.user.id, req.body)));
  r.put('/me/password', authenticate, (req, res) => res.json(identity.changePassword(req.user.id, req.body)));

  // My own account, for every signed-in role.
  r.get('/me', authenticate, (req, res) => res.json(identity.profile(req.user.id)));
  r.patch('/me', authenticate, (req, res) => res.json(identity.updateProfile(req.user.id, req.body)));
  r.put('/me/password', authenticate, (req, res) => res.json(identity.changePassword(req.user.id, req.body)));

  const admin = [authenticate, requireRole('ADMIN')];
  r.get('/admin/users', ...admin, (_req, res) => res.json({ items: identity.listUsers() }));
  r.get('/admin/users/:id', ...admin, (req, res) => res.json(identity.getUser(req.params.id)));
  r.get('/admin/users/:id', ...admin, (req, res) => res.json(identity.getUser(req.params.id)));
  r.post('/admin/users', ...admin, (req, res) => res.status(201).json(identity.createUser(req.body)));
  r.patch('/admin/users/:id', ...admin, (req, res) => res.json(identity.setActive(req.params.id, req.body.active)));
  r.delete('/admin/users/:id', ...admin, (req, res) => res.json(identity.rejectRequest(req.params.id)));
  return r;
}

module.exports = { identityRoutes };

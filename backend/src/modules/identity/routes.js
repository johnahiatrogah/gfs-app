const express = require('express');
const { authenticate, requireRole } = require('../../shared/auth');
const { rateLimit, clientIp } = require('../../shared/rateLimit');

// HTTP adapter for the identity module: translate requests into service calls, nothing more.
function identityRoutes({ identity, rateLimits }) {
  const r = express.Router();
  const email = (req) => (typeof req.body?.email === 'string' ? req.body.email.toLowerCase() : '');
  const signInLimit = rateLimit({ ...rateLimits.signIn, key: (req) => `${clientIp(req)}|${email(req)}` });
  const signUpLimit = rateLimit({ ...rateLimits.signUp, key: clientIp });

  r.post('/auth/login', signInLimit, (req, res) => res.json(identity.login(req.body.email, req.body.password, req.body.role)));
  r.post('/auth/register', signUpLimit, (req, res) => {
    const user = identity.register(req.body);
    res.status(201).json({ ...user, ...identity.login(req.body.email, req.body.password) });
  });
  r.get('/sectors', authenticate, (_req, res) => res.json({ items: identity.sectors() }));

  // Sign-up page for staff: the list of ranger posts to pick from, and the request itself (ADR-0005).
  r.get('/posts', (_req, res) => res.json({ items: identity.posts() }));
  r.post('/auth/account-requests', signUpLimit, (req, res) =>
 res.status(201).json(identity.requestAccount(req.body)));

  // My own account, for every signed-in role.
  r.get('/me', authenticate, (req, res) => res.json(identity.profile(req.user.id)));
  r.patch('/me', authenticate, (req, res) => res.json(identity.updateProfile(req.user.id, req.body)));
  r.put('/me/password', authenticate, (req, res) => res.json(identity.changePassword(req.user.id, req.body)));

  const admin = [authenticate, requireRole('ADMIN')];
  r.get('/admin/users', ...admin, (_req, res) => res.json(identity.listUsers()));

  r.get('/admin/users/:id', ...admin, (req, res) => res.json(identity.getUser(req.params.id)));
  r.post('/admin/users', ...admin, (req, res) => res.status(201).json(identity.createUser(req.body)));
  r.patch('/admin/users/:id', ...admin, (req, res) => res.json(identity.setActive(req.params.id, req.body.active, req.body.postId)));
  r.delete('/admin/users/:id', ...admin, (req, res) => res.json(identity.rejectRequest(req.params.id)));

  // Supervisors place new rangers at their own post (rangers do not choose a post when they sign up).
  const supervisor = [authenticate, requireRole('SUPERVISOR')];
  r.get('/ranger-requests', ...supervisor, (_req, res) => res.json(identity.rangerRequests()));
  r.post('/ranger-requests/:id/approve', ...supervisor, (req, res) => res.json(identity.approveRanger(req.user, req.params.id)));
  r.delete('/ranger-requests/:id', ...supervisor, (req, res) => res.json(identity.rejectRangerRequest(req.params.id)));

  return r;
}

module.exports = { identityRoutes };

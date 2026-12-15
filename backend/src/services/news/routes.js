const express = require('express');
const { authenticate, requireRole } = require('../../lib/userContext');

// HTTP adapter for news. Reading is public (homepage); writing is for admins.
function newsRoutes({ news }) {
  const r = express.Router();
  r.get('/news', (req, res) => {
    // The browser keeps a copy and asks "has it changed?" (ETag). Unchanged news costs a tiny 304, not the
    // whole list, and an admin's edit shows up immediately.
    res.set('Cache-Control', 'public, no-cache');
    res.json(news.latest(req.query));
  });

  r.get('/news/:id', (req, res) => {
    res.set('Cache-Control', 'public, no-cache');
    res.json(news.get(req.params.id));
  });

  const admin = [authenticate, requireRole('ADMIN')];
  r.post('/admin/news', ...admin, (req, res) => res.status(201).json(news.create(req.user, req.body)));
  r.put('/admin/news/:id', ...admin, (req, res) => res.json(news.update(req.params.id, req.body)));
  r.delete('/admin/news/:id', ...admin, (req, res) => res.json(news.remove(req.params.id)));
  return r;
}

module.exports = { newsRoutes };

const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { authenticate, requireRole } = require('../../lib/userContext');

// HTTP adapter for the incidents service's public API (reached through the gateway). Role checks happen here; case-level checks happen in the service.
function incidentRoutes({ incidents, idempotent, maxPhotoBytes }) {
  const r = express.Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxPhotoBytes, files: 1 } });
  const hashFile = (req, _res, next) => {
    if (req.file) req.file.sha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
    next();
  };

  r.post('/incidents', authenticate, requireRole('RANGER', 'PUBLIC'), idempotent('CREATE_INCIDENT'),
    async (req, res) => res.status(201).json(await incidents.create(req.user, req.body)));

  r.get('/incidents', authenticate, requireRole('SUPERVISOR'),
    (req, res) => res.json(incidents.list(req.user, req.query)));

  r.get('/me/reports', authenticate, requireRole('PUBLIC', 'RANGER'),
    (req, res) => res.json(incidents.listOwn(req.user, req.query)));

  // Before /incidents/:id, so "stats" is not read as an incident id.
  r.get('/incidents/stats', authenticate, requireRole('SUPERVISOR'), (req, res) => res.json(incidents.stats(req.user)));

  r.get('/me/reports/:id', authenticate, requireRole('PUBLIC', 'RANGER'),
    (req, res) => res.json(incidents.ownReport(req.user, req.params.id)));

  r.get('/incidents/:id/history', authenticate, requireRole('RANGER', 'SUPERVISOR'),
    (req, res) => res.json(incidents.history(req.user, req.params.id)));

  r.get('/incidents/:id/photos', authenticate, requireRole('RANGER', 'SUPERVISOR'),
    (req, res) => res.json(incidents.photoList(req.user, req.params.id)));

  r.get('/incidents/:id/possible-duplicates', authenticate, requireRole('SUPERVISOR'),
    (req, res) => res.json(incidents.possibleDuplicates(req.user, req.params.id)));

  r.get('/incidents/:id', authenticate, requireRole('RANGER', 'SUPERVISOR'),
    async (req, res) => res.json(await incidents.get(req.user, req.params.id)));

  r.post('/incidents/:id/photos', authenticate, requireRole('RANGER', 'PUBLIC'), upload.single('photo'), hashFile,
    idempotent('UPLOAD_PHOTO'),
    async (req, res) => res.status(201).json(await incidents.addPhoto(req.user, req.params.id, req.file)));

  r.get('/incidents/:id/photos/:photoId', authenticate, requireRole('RANGER', 'SUPERVISOR'), (req, res) => {
    const file = incidents.photoFile(req.user, req.params.id, req.params.photoId);
    res.set('Cache-Control', 'private, max-age=86400');
    res.type(file.mimeType).sendFile(file.path);
  });
  return r;
}

module.exports = { incidentRoutes };

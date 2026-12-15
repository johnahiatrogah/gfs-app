const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const request = require('supertest');
const { openDatabase } = require('../../src/db/connection');
const { seed } = require('../../src/db/seed');
const { createApp } = require('../../src/app');
const { loadConfig } = require('../../src/config');

const ACCOUNTS = {
  kofi: 'kofi@gfs.test', ama: 'ama@gfs.test', esi: 'esi@gfs.test', yaa: 'yaa@gfs.test',
  sup: 'supervisor.atewa@gfs.test', supBia: 'supervisor.bia@gfs.test', admin: 'admin@gfs.test',
};

async function setup() {
  const db = openDatabase(':memory:');
  seed(db);
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gfs-'));
  const app = createApp(db, loadConfig({ uploadDir, jwtSecret: 'test-secret', maxPhotoBytes: 1024 }));
  const tokens = {};
  for (const [name, email] of Object.entries(ACCOUNTS)) {
    const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'Passw0rd!' });
    tokens[name] = `Bearer ${res.body.accessToken}`;
  }
  const as = (who) => ({
    get: (url) => request(app).get(url).set('Authorization', tokens[who]),
    post: (url, k = crypto.randomUUID()) => request(app).post(url).set('Authorization', tokens[who]).set('Idempotency-Key', k),
    patch: (url, k = crypto.randomUUID()) => request(app).patch(url).set('Authorization', tokens[who]).set('Idempotency-Key', k),
  });
  return { app, db, tokens, as };
}

const report = (extra = {}) => ({ threatType: 'MINING', description: 'Fresh excavation beside a forest track',
  latitude: 6.193, longitude: -0.571, locationAccuracyM: 15, observedAt: '2026-12-09T10:30:00Z', ...extra });

// Evidence files for the milestone write-up (M1 slide 14: log timings, data size, duplicates, access tests).
function writeEvidence(name, data) {
  const dir = path.join(__dirname, '..', '..', 'evidence');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), JSON.stringify({ generatedAt: new Date().toISOString(), ...data }, null, 2));
}

module.exports = { setup, report, writeEvidence };

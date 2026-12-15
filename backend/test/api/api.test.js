const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const request = require('supertest');
const { openDatabase } = require('../../src/db/connection');
const { seed } = require('../../src/db/seed');
const { createApp } = require('../../src/app');
const { loadConfig } = require('../../src/config');

let app;
const tokens = {};
const key = () => crypto.randomUUID();
const report = (extra = {}) => ({ threatType: 'MINING', locationAccuracyM: 15, description: 'Fresh excavation beside a forest track', latitude: 6.193,
  longitude: -1.245, observedAt: '2026-12-09T10:30:00Z', ...extra });

before(async () => {
  const db = openDatabase(':memory:');
  seed(db);
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gfs-'));
  app = createApp(db, loadConfig({ uploadDir, jwtSecret: 'test-secret', maxPhotoBytes: 1024 }));
  for (const [name, email] of Object.entries({ kofi: 'kofi@gfs.test', ama: 'ama@gfs.test', esi: 'esi@gfs.test',
    sup: 'supervisor.atewa@gfs.test', supBia: 'supervisor.bia@gfs.test', admin: 'admin@gfs.test' })) {
    const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'Passw0rd!' });
    assert.equal(res.status, 200);
    tokens[name] = `Bearer ${res.body.accessToken}`;
  }
});

const as = (who) => ({
  get: (url) => request(app).get(url).set('Authorization', tokens[who]),
  post: (url, k = key()) => request(app).post(url).set('Authorization', tokens[who]).set('Idempotency-Key', k),
  patch: (url, k = key()) => request(app).patch(url).set('Authorization', tokens[who]).set('Idempotency-Key', k),
});

test('login rejects a wrong password with 401', async () => {
  const res = await request(app).post('/api/v1/auth/login').send({ email: 'kofi@gfs.test', password: 'nope' });
  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'UNAUTHENTICATED');
});

test('protected endpoints need a token', async () => {
  assert.equal((await request(app).get('/api/v1/incidents')).status, 401);
});

test('ranger creates an incident: 201, REPORTED, version 1', async () => {
  const res = await as('kofi').post('/api/v1/incidents').send(report());
  assert.equal(res.status, 201);
  assert.match(res.body.incidentId, /^inc_/);
  assert.equal(res.body.status, 'REPORTED');
  assert.equal(res.body.version, 1);
});

test('retrying with the same Idempotency-Key does not create a duplicate', async () => {
  const k = key();
  const first = await as('kofi').post('/api/v1/incidents', k).send(report({ description: 'Retry test report' }));
  const second = await as('kofi').post('/api/v1/incidents', k).send(report({ description: 'Retry test report' }));
  assert.equal(second.status, 201);
  assert.equal(second.headers['idempotent-replayed'], 'true');
  assert.equal(second.body.incidentId, first.body.incidentId);
  const list = await as('sup').get('/api/v1/incidents?limit=100');
  assert.equal(list.body.items.filter((i) => i.summary === 'Retry test report').length, 1);
});

test('reusing a key for a different request returns 409', async () => {
  const k = key();
  await as('kofi').post('/api/v1/incidents', k).send(report());
  const res = await as('kofi').post('/api/v1/incidents', k).send(report({ latitude: 7 }));
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'IDEMPOTENCY_KEY_REUSED');
});

test('writes without an Idempotency-Key are rejected', async () => {
  const res = await request(app).post('/api/v1/incidents').set('Authorization', tokens.kofi).send(report());
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'IDEMPOTENCY_KEY_REQUIRED');
});

test('invalid fields return 400', async () => {
  const res = await as('kofi').post('/api/v1/incidents').send(report({ latitude: 200, description: '' }));
  assert.equal(res.status, 400);
  assert.match(res.body.message, /latitude/);
});

test('a supervisor cannot create incidents (403)', async () => {
  assert.equal((await as('sup').post('/api/v1/incidents').send(report())).status, 403);
});

test('access is scoped by post and by reporter', async () => {
  const { body } = await as('kofi').post('/api/v1/incidents').send(report());
  assert.equal((await as('sup').get(`/api/v1/incidents/${body.incidentId}`)).status, 200);
  assert.equal((await as('supBia').get(`/api/v1/incidents/${body.incidentId}`)).status, 404);
  assert.equal((await as('ama').get(`/api/v1/incidents/${body.incidentId}`)).status, 404);
  const other = await as('supBia').get('/api/v1/incidents');
  assert.equal(other.body.items.length, 0);
});

test('list paginates with nextCursor', async () => {
  const page1 = await as('sup').get('/api/v1/incidents?limit=2');
  assert.equal(page1.body.items.length, 2);
  assert.ok(page1.body.nextCursor);
  const page2 = await as('sup').get(`/api/v1/incidents?limit=2&cursor=${page1.body.nextCursor}`);
  assert.notEqual(page2.body.items[0].id, page1.body.items[0].id);
});

test('full workflow: assign, start, submit findings, with version checks', async () => {
  const { body: inc } = await as('kofi').post('/api/v1/incidents').send(report());
  const assign = await as('sup').post(`/api/v1/incidents/${inc.incidentId}/assignments`)
    .send({ rangerId: 'usr_rng_ama', expectedVersion: 1 });
  assert.equal(assign.status, 201);
  assert.equal(assign.body.status, 'ASSIGNED');
  assert.equal(assign.body.version, 2);

  const stale = await as('sup').post(`/api/v1/incidents/${inc.incidentId}/assignments`)
    .send({ rangerId: 'usr_rng_kofi', expectedVersion: 1 });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'VERSION_CONFLICT');

  // Ama can now see the case; Kofi still can because he reported it.
  assert.equal((await as('ama').get(`/api/v1/incidents/${inc.incidentId}`)).status, 200);

  const skip = await as('ama').patch(`/api/v1/assignments/${assign.body.assignmentId}`)
    .send({ status: 'FINDINGS_SUBMITTED', expectedVersion: 2, findings: 'Pits and a water pump found' });
  assert.equal(skip.status, 409);
  assert.equal(skip.body.code, 'INVALID_TRANSITION');

  const start = await as('ama').patch(`/api/v1/assignments/${assign.body.assignmentId}`)
    .send({ status: 'IN_PROGRESS', expectedVersion: 2 });
  assert.equal(start.status, 200);
  assert.equal(start.body.version, 3);

  assert.equal((await as('kofi').patch(`/api/v1/assignments/${assign.body.assignmentId}`)
    .send({ status: 'IN_PROGRESS', expectedVersion: 3 })).status, 404);

  const done = await as('ama').patch(`/api/v1/assignments/${assign.body.assignmentId}`)
    .send({ status: 'FINDINGS_SUBMITTED', expectedVersion: 3, findings: 'Pits and a water pump found' });
  assert.equal(done.status, 200);
  assert.equal(done.body.status, 'FINDINGS_SUBMITTED');

  const view = await as('sup').get(`/api/v1/incidents/${inc.incidentId}`);
  assert.equal(view.body.status, 'FINDINGS_SUBMITTED');
  assert.deepEqual(view.body.history.map((h) => h.event), ['REPORTED', 'ASSIGN', 'START', 'SUBMIT_FINDINGS']);
});

test('cannot assign to a ranger from another post', async () => {
  const { body: inc } = await as('kofi').post('/api/v1/incidents').send(report());
  const res = await as('sup').post(`/api/v1/incidents/${inc.incidentId}/assignments`)
    .send({ rangerId: 'usr_rng_esi', expectedVersion: 1 });
  assert.equal(res.status, 400);
});

test('sync: cursor paging, assignment delivery and removal marker on reassignment', async () => {
  const first = await as('ama').get('/api/v1/sync');
  assert.equal(first.status, 200);
  let cursor = first.body.nextCursor;
  while ((await as('ama').get(`/api/v1/sync?cursor=${cursor}`)).body.hasMore) { /* drain */ }
  cursor = (await as('ama').get(`/api/v1/sync?cursor=${cursor}`)).body.nextCursor;

  const { body: inc } = await as('kofi').post('/api/v1/incidents').send(report());
  const a1 = await as('sup').post(`/api/v1/incidents/${inc.incidentId}/assignments`)
    .send({ rangerId: 'usr_rng_ama', expectedVersion: 1 });
  const got = await as('ama').get(`/api/v1/sync?cursor=${cursor}`);
  const types = got.body.changes.map((c) => `${c.recordType}:${c.operation}`).sort();
  assert.deepEqual(types, ['ASSIGNMENT:UPSERT', 'INCIDENT:UPSERT']);
  cursor = got.body.nextCursor;

  await as('sup').post(`/api/v1/incidents/${inc.incidentId}/assignments`)
    .send({ rangerId: 'usr_rng_kofi', expectedVersion: 2 });
  const after = await as('ama').get(`/api/v1/sync?cursor=${cursor}`);
  const byType = Object.fromEntries(after.body.changes.map((c) => [c.recordType, c]));
  assert.equal(byType.ASSIGNMENT.operation, 'REMOVE');
  assert.equal(byType.ASSIGNMENT.recordId, a1.body.assignmentId);
  assert.equal(byType.INCIDENT.operation, 'REMOVE');
  assert.equal((await as('ama').get(`/api/v1/incidents/${inc.incidentId}`)).status, 404);
});

test('photos: upload, idempotent retry, size limit and authorized download', async () => {
  const { body: inc } = await as('kofi').post('/api/v1/incidents').send(report());
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
  const k = key();
  const up = await as('kofi').post(`/api/v1/incidents/${inc.incidentId}/photos`, k).attach('photo', png, { filename: 'a.png', contentType: 'image/png' });
  assert.equal(up.status, 201);
  const again = await as('kofi').post(`/api/v1/incidents/${inc.incidentId}/photos`, k).attach('photo', png, { filename: 'a.png', contentType: 'image/png' });
  assert.equal(again.body.photoId, up.body.photoId);

  const big = await as('kofi').post(`/api/v1/incidents/${inc.incidentId}/photos`).attach('photo', Buffer.alloc(2048), { filename: 'b.png', contentType: 'image/png' });
  assert.equal(big.status, 413);

  const dl = await as('sup').get(`/api/v1/incidents/${inc.incidentId}/photos/${up.body.photoId}`);
  assert.equal(dl.status, 200);
  assert.equal(dl.headers['content-type'], 'image/png');
  assert.equal((await as('supBia').get(`/api/v1/incidents/${inc.incidentId}/photos/${up.body.photoId}`)).status, 404);
  assert.equal((await as('ama').post(`/api/v1/incidents/${inc.incidentId}/photos`).attach('photo', png, { filename: 'a.png', contentType: 'image/png' })).status, 404);
});

test('admin manages accounts; others cannot', async () => {
  const created = await as('admin').post('/api/v1/admin/users')
    .send({ email: 'new.ranger@gfs.test', password: 'Passw0rd!', name: 'New Ranger', role: 'RANGER', postId: 'post_atewa' });
  assert.equal(created.status, 201);
  assert.equal((await as('sup').get('/api/v1/admin/users')).status, 403);
  const off = await request(app).patch(`/api/v1/admin/users/${created.body.id}`).set('Authorization', tokens.admin).send({ active: false });
  assert.equal(off.body.active, false);
  const login = await request(app).post('/api/v1/auth/login').send({ email: 'new.ranger@gfs.test', password: 'Passw0rd!' });
  assert.equal(login.status, 401);
});

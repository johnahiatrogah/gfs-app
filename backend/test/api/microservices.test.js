// Tests for what the microservices split added (ADR-0008): the gateway, database per service,
// service-to-service calls, the outbox to the sync service, and what happens when a service is down.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup, report } = require('./helpers');

let ctx;
before(async () => { ctx = await setup(); });

const waitFor = async (check, ms = 3000) => {
  const end = Date.now() + ms;
  for (;;) {
    if (await check()) return true;
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 50));
  }
};

test('gateway health lists every service', async () => {
  const res = await request(ctx.app).get('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.services, { identity: 'ok', incidents: 'ok', investigations: 'ok', sync: 'ok', news: 'ok' });
});

test('database per service: each service has only its own tables', () => {
  const tables = (name) => ctx.system.services[name].db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()
    .map((t) => t.name).filter((t) => !t.startsWith('sqlite_')).sort();
  assert.deepEqual(tables('identity'), ['posts', 'sectors', 'users']);
  assert.deepEqual(tables('incidents'), ['applied_operations', 'case_history', 'idempotency_keys', 'incidents', 'outbox', 'photos']);
  assert.deepEqual(tables('investigations'), ['assignments', 'idempotency_keys', 'outbox']);
  assert.deepEqual(tables('sync'), ['change_log']);
  assert.deepEqual(tables('news'), ['news']);
});

test('a service refuses requests that do not come through the gateway', async () => {
  const direct = await request(ctx.system.urls.incidents).get('/api/v1/incidents').set('Authorization', ctx.tokens.sup);
  assert.equal(direct.status, 403);
  assert.equal(direct.body.code, 'GATEWAY_REQUIRED');
  const internal = await request(ctx.system.urls.identity).get('/internal/users/usr_admin');
  assert.equal(internal.status, 403);
});

test('a client cannot pretend to be another user with the gateway-only headers', async () => {
  const fake = Buffer.from(JSON.stringify({ id: 'usr_sup_atewa', role: 'SUPERVISOR', postId: 'post_atewa', name: 'x' })).toString('base64url');
  const res = await request(ctx.app).get('/api/v1/incidents').set('X-GFS-User', fake).set('X-GFS-Internal', 'guess');
  assert.equal(res.status, 401);
});

test('internal service APIs are not reachable through the gateway', async () => {
  for (const url of ['/api/v1/internal/users/usr_admin', '/api/v1/internal/incidents/lookup']) {
    assert.equal((await request(ctx.app).get(url)).status, 404);
  }
});

test('a deactivated account is locked out at once, even with a token that has not expired', async () => {
  const created = await ctx.as('admin').post('/api/v1/admin/users')
    .send({ email: 'temp.ranger@gfs.test', password: 'Passw0rd!', name: 'Temp Ranger', role: 'RANGER', postId: 'post_atewa' });
  const login = await request(ctx.app).post('/api/v1/auth/login').send({ email: 'temp.ranger@gfs.test', password: 'Passw0rd!' });
  const token = `Bearer ${login.body.accessToken}`;
  assert.equal((await request(ctx.app).get('/api/v1/sync').set('Authorization', token)).status, 200);
  await ctx.as('admin').patch(`/api/v1/admin/users/${created.body.id}`).send({ active: false });
  const after = await request(ctx.app).get('/api/v1/sync').set('Authorization', token);
  assert.equal(after.status, 401);
  assert.equal(after.body.message, 'Account is not active.');
});

test('status changes are idempotent between services: a retried transition is applied once', async () => {
  const { body: inc } = await ctx.as('kofi').post('/api/v1/incidents').send(report());
  const incidents = request(ctx.system.urls.incidents);
  const change = { operationId: 'test:retry-1', action: 'CLOSE', expectedVersion: 1, extra: { outcome: 'DISMISSED' },
    actor: { id: 'usr_sup_atewa', name: 'Akosua Mensah', role: 'SUPERVISOR' } };
  const send = () => incidents.post(`/internal/incidents/${inc.incidentId}/transitions`)
    .set('X-GFS-Internal', ctx.system.config.internalSecret).send(change);
  const first = await send();
  const retry = await send(); // same operation id: the first answer, not 409 VERSION_CONFLICT
  assert.equal(first.status, 200);
  assert.deepEqual(retry.body, first.body);
  const view = await ctx.as('sup').get(`/api/v1/incidents/${inc.incidentId}`);
  assert.deepEqual(view.body.history.map((h) => h.event), ['REPORTED', 'CLOSE']);
});

test('sync service down: assigning still works, and the ranger gets the change once sync is back (outbox)', async () => {
  // Move Ama's cursor to the end of her feed.
  let cursor = (await ctx.as('ama').get('/api/v1/sync')).body.nextCursor;
  for (let page; (page = await ctx.as('ama').get(`/api/v1/sync?cursor=${cursor}`)).body.changes.length;) cursor = page.body.nextCursor;

  const { body: inc } = await ctx.as('kofi').post('/api/v1/incidents').send(report());
  await ctx.system.stop('sync');
  const assign = await ctx.as('sup').post(`/api/v1/incidents/${inc.incidentId}/assignments`).send({ rangerId: 'usr_rng_ama', expectedVersion: 1 });
  assert.equal(assign.status, 201, 'the supervisor is not blocked by the sync service');
  assert.equal((await ctx.as('ama').get('/api/v1/sync')).status, 503, 'the feed itself is unavailable');
  assert.ok(ctx.system.services.investigations.outbox.waiting() > 0, 'messages wait in the outbox');

  await ctx.system.restart('sync');
  const delivered = await waitFor(async () => {
    const res = await ctx.as('ama').get(`/api/v1/sync?cursor=${cursor}`);
    return res.body.changes?.some((c) => c.recordType === 'ASSIGNMENT' && c.recordId === assign.body.assignmentId);
  });
  assert.ok(delivered, 'the assignment reached the ranger after sync restarted');
  assert.equal(ctx.system.services.investigations.outbox.waiting(), 0);
});

test('identity service down: signed-in requests get 503, but the public news homepage still works', async () => {
  await ctx.system.stop('identity');
  try {
    const res = await ctx.as('sup').get('/api/v1/incidents');
    assert.equal(res.status, 503);
    assert.equal(res.body.code, 'TEMPORARILY_UNAVAILABLE');
    const news = await request(ctx.app).get('/api/v1/news');
    assert.equal(news.status, 200);
    assert.ok(news.body.items.length > 0);
  } finally {
    await ctx.system.restart('identity');
  }
});

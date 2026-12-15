// Sign in as a chosen role, and the ranger's "my assignments" list (web pages for every role).
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup, report } = require('./helpers');

let ctx;
before(async () => { ctx = await setup(); });

const login = (email, role) => request(ctx.app).post('/api/v1/auth/login').send({ email, password: 'Passw0rd!', role });

test('signing in with the account\'s own role works for all four roles', async () => {
  for (const [email, role] of [['supervisor.atewa@gfs.test', 'SUPERVISOR'], ['kofi@gfs.test', 'RANGER'],
    ['yaa@gfs.test', 'PUBLIC'], ['admin@gfs.test', 'ADMIN']]) {
    const res = await login(email, role);
    assert.equal(res.status, 200, email);
    assert.equal(res.body.role, role);
  }
});

test('choosing a different role is refused with 403 ROLE_MISMATCH and no token', async () => {
  const res = await login('kofi@gfs.test', 'SUPERVISOR');
  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'ROLE_MISMATCH');
  assert.equal(res.body.accessToken, undefined);
  assert.match(res.body.message, /Choose Ranger/);
});

test('a wrong password with a role still gives the same 401 (no account probing)', async () => {
  const res = await request(ctx.app).post('/api/v1/auth/login').send({ email: 'kofi@gfs.test', password: 'nope', role: 'SUPERVISOR' });
  assert.equal(res.status, 401);
});

test('an unknown role is a 400; no role keeps the old behaviour', async () => {
  assert.equal((await login('kofi@gfs.test', 'BOSS')).status, 400);
  assert.equal((await login('kofi@gfs.test', undefined)).status, 200);
});

test('a ranger lists their assignments with a summary of each case; others cannot', async () => {
  const { body: inc } = await ctx.as('kofi').post('/api/v1/incidents').send(report({ description: 'Pits near the stream, ranger page test' }));
  const asg = await ctx.as('sup').post(`/api/v1/incidents/${inc.incidentId}/assignments`).send({ rangerId: 'usr_rng_ama', expectedVersion: 1 });
  const mine = await ctx.as('ama').get('/api/v1/me/assignments');
  assert.equal(mine.status, 200);
  const item = mine.body.items.find((a) => a.id === asg.body.assignmentId);
  assert.equal(item.status, 'ASSIGNED');
  assert.equal(item.incident.id, inc.incidentId);
  assert.equal(item.incident.version, 2);
  assert.match(item.incident.summary, /ranger page test/);
  assert.equal((await ctx.as('kofi').get('/api/v1/me/assignments')).body.items.some((a) => a.id === asg.body.assignmentId), false);
  assert.equal((await ctx.as('sup').get('/api/v1/me/assignments')).status, 403);
  assert.equal((await ctx.as('yaa').get('/api/v1/me/assignments')).status, 403);
});

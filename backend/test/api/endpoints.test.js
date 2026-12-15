// The endpoints that complete each service's REST API: my profile, one account, case statistics,
// history and photo list, one of my reports, one assignment, a case's assignments, one news article.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const request = require('supertest');
const { setup, report } = require('./helpers');

let ctx;
before(async () => { ctx = await setup(); });
const put = (who, url) => request(ctx.app).put(url).set('Authorization', ctx.tokens[who]);

test('identity: GET /me returns my profile without the password hash', async () => {
  const me = await ctx.as('sup').get('/api/v1/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.email, 'supervisor.atewa@gfs.test');
  assert.equal(me.body.postName, 'Atewa Range Forest Post');
  assert.equal(me.body.password_hash, undefined);
  assert.equal((await request(ctx.app).get('/api/v1/me')).status, 401);
});

test('identity: PATCH /me changes my name; role, post and email cannot be changed', async () => {
  const ok = await ctx.as('yaa').patch('/api/v1/me').send({ name: 'Yaa Mensah', contact: '024 000 0000' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.name, 'Yaa Mensah');
  assert.equal(ok.body.contact, '024 000 0000');
  const sneaky = await ctx.as('kofi').patch('/api/v1/me').send({ role: 'SUPERVISOR' });
  assert.equal(sneaky.status, 400);
  assert.equal((await ctx.as('kofi').get('/api/v1/me')).body.role, 'RANGER');
  assert.equal((await ctx.as('kofi').patch('/api/v1/me').send({ contact: 'x' })).status, 400, 'only local users have a contact');
});

test('identity: PUT /me/password needs the current password, and a retry still succeeds', async () => {
  await ctx.as('admin').post('/api/v1/admin/users')
    .send({ email: 'pw.test@gfs.test', password: 'Passw0rd!', name: 'Pw Test', role: 'RANGER', postId: 'post_atewa' });
  const token = `Bearer ${(await request(ctx.app).post('/api/v1/auth/login').send({ email: 'pw.test@gfs.test', password: 'Passw0rd!' })).body.accessToken}`;
  const change = (body) => request(ctx.app).put('/api/v1/me/password').set('Authorization', token).send(body);
  const wrong = await change({ currentPassword: 'nope-nope', newPassword: 'N3wPassw0rd!' });
  assert.equal(wrong.status, 403);
  assert.equal(wrong.body.code, 'WRONG_PASSWORD');
  const body = { currentPassword: 'Passw0rd!', newPassword: 'N3wPassw0rd!' };
  assert.equal((await change(body)).status, 200);
  assert.equal((await change(body)).status, 200, 'retry after the change is safe');
  const login = (password) => request(ctx.app).post('/api/v1/auth/login').send({ email: 'pw.test@gfs.test', password });
  assert.equal((await login('Passw0rd!')).status, 401);
  assert.equal((await login('N3wPassw0rd!')).status, 200);
});

test('identity: GET /admin/users/{id} is for admins only', async () => {
  const one = await ctx.as('admin').get('/api/v1/admin/users/usr_rng_kofi');
  assert.equal(one.status, 200);
  assert.equal(one.body.role, 'RANGER');
  assert.equal(one.body.password_hash, undefined);
  assert.equal((await ctx.as('admin').get('/api/v1/admin/users/usr_nobody')).status, 404);
  assert.equal((await ctx.as('sup').get('/api/v1/admin/users/usr_rng_kofi')).status, 403);
});

test('incidents: GET /incidents/stats counts only my post', async () => {
  await ctx.as('kofi').post('/api/v1/incidents').send(report({ threatType: 'FIRE' }));
  await ctx.as('esi').post('/api/v1/incidents').send(report());
  const atewa = await ctx.as('sup').get('/api/v1/incidents/stats');
  const bia = await ctx.as('supBia').get('/api/v1/incidents/stats');
  assert.equal(atewa.status, 200);
  assert.ok(atewa.body.total >= 1);
  assert.ok(atewa.body.byThreat.FIRE >= 1);
  assert.equal(Object.values(atewa.body.byStatus).reduce((a, b) => a + b, 0), atewa.body.total);
  assert.equal(bia.body.byThreat.FIRE, undefined);
  assert.equal((await ctx.as('kofi').get('/api/v1/incidents/stats')).status, 403);
});

test('incidents: history and photo list follow the case access rules; public reporter stays hidden', async () => {
  const tip = (await ctx.as('yaa').post('/api/v1/incidents').send(report({ sectorId: 'sec_atewa_n' }))).body.incidentId;
  await ctx.as('sup').post(`/api/v1/incidents/${tip}/assignments`).send({ rangerId: 'usr_rng_ama', expectedVersion: 1 });
  const forRanger = await ctx.as('ama').get(`/api/v1/incidents/${tip}/history`);
  assert.equal(forRanger.status, 200);
  assert.deepEqual(forRanger.body.items.map((h) => h.event), ['REPORTED', 'ASSIGN']);
  assert.equal(forRanger.body.items[0].actor, 'Member of the public');
  assert.notEqual((await ctx.as('sup').get(`/api/v1/incidents/${tip}/history`)).body.items[0].actor, 'Member of the public');
  assert.equal((await ctx.as('kofi').get(`/api/v1/incidents/${tip}/history`)).status, 404);
  const photos = await ctx.as('sup').get(`/api/v1/incidents/${tip}/photos`);
  assert.equal(photos.status, 200);
  assert.deepEqual(photos.body.items, []);
  assert.equal((await ctx.as('supBia').get(`/api/v1/incidents/${tip}/photos`)).status, 404);
});

test('incidents: GET /me/reports/{id} shows my report; the public sees progress words only', async () => {
  const tip = (await ctx.as('yaa').post('/api/v1/incidents').send(report({ sectorId: 'sec_atewa_n' }))).body.incidentId;
  const mine = await ctx.as('yaa').get(`/api/v1/me/reports/${tip}`);
  assert.equal(mine.status, 200);
  assert.equal(mine.body.status, 'RECEIVED');
  assert.equal(mine.body.version, undefined);
  assert.equal((await ctx.as('kofi').get(`/api/v1/me/reports/${tip}`)).status, 404, 'not my report');
  const own = (await ctx.as('kofi').post('/api/v1/incidents').send(report())).body.incidentId;
  const ranger = await ctx.as('kofi').get(`/api/v1/me/reports/${own}`);
  assert.equal(ranger.body.status, 'REPORTED');
  assert.equal(ranger.body.version, 1);
});

test('investigations: GET /assignments/{id} and GET /incidents/{id}/assignments', async () => {
  const inc = (await ctx.as('kofi').post('/api/v1/incidents').send(report())).body.incidentId;
  const first = (await ctx.as('sup').post(`/api/v1/incidents/${inc}/assignments`).send({ rangerId: 'usr_rng_ama', expectedVersion: 1 })).body.assignmentId;
  const second = (await ctx.as('sup').post(`/api/v1/incidents/${inc}/assignments`).send({ rangerId: 'usr_rng_kofi', expectedVersion: 2 })).body.assignmentId;

  const kofiReads = await ctx.as('kofi').get(`/api/v1/assignments/${second}`);
  assert.equal(kofiReads.status, 200);
  assert.equal(kofiReads.body.current, true);
  assert.equal((await ctx.as('ama').get(`/api/v1/assignments/${first}`)).status, 404, 'replaced: Ama no longer sees it');
  assert.equal((await ctx.as('sup').get(`/api/v1/assignments/${first}`)).body.current, false);
  assert.equal((await ctx.as('supBia').get(`/api/v1/assignments/${first}`)).status, 404);

  const all = await ctx.as('sup').get(`/api/v1/incidents/${inc}/assignments`);
  assert.equal(all.status, 200);
  assert.deepEqual(all.body.items.map((a) => [a.rangerName, a.current]), [['Ama Owusu', false], ['Kofi Boateng', true]]);
  assert.equal((await ctx.as('kofi').get(`/api/v1/incidents/${inc}/assignments`)).status, 403);
  // POST on the same path still assigns (the gateway sends both methods to investigations).
  const k = crypto.randomUUID();
  assert.equal((await ctx.as('sup').post(`/api/v1/incidents/${inc}/assignments`, k).send({ rangerId: 'usr_rng_ama', expectedVersion: 3 })).status, 201);
});

test('news: GET /news/{id} reads one article without signing in', async () => {
  const first = (await request(ctx.app).get('/api/v1/news?limit=1')).body.items[0];
  const one = await request(ctx.app).get(`/api/v1/news/${first.id}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.title, first.title);
  assert.equal((await request(ctx.app).get('/api/v1/news/nws_missing')).status, 404);
});

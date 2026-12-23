// A post always keeps an active supervisor, and sign-in / sign-up are rate limited (Q5).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup } = require('./helpers');

test('the last active supervisor of a post cannot be deactivated (409 LAST_SUPERVISOR)', async () => {
  const ctx = await setup();
  const res = await ctx.as('admin').patch('/api/v1/admin/users/usr_sup_bia').send({ active: false });
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'LAST_SUPERVISOR');
  // Still signed in and working.
  assert.equal((await ctx.as('supBia').get('/api/v1/incidents')).status, 200);
});

test('with a second supervisor at the post, one of them can be deactivated', async () => {
  const ctx = await setup();
  const second = await ctx.as('admin').post('/api/v1/admin/users')
    .send({ email: 'second.bia@gfs.test', password: 'Passw0rd!', name: 'Second Bia', role: 'SUPERVISOR', postId: 'post_bia' });
  assert.equal(second.status, 201);
  assert.equal((await ctx.as('admin').patch('/api/v1/admin/users/usr_sup_bia').send({ active: false })).status, 200);
  // Now the second one is the last: refused.
  const last = await ctx.as('admin').patch(`/api/v1/admin/users/${second.body.id}`).send({ active: false });
  assert.equal(last.body.code, 'LAST_SUPERVISOR');
});

test('the admin account list names posts with no active supervisor', async () => {
  const ctx = await setup();
  assert.deepEqual((await ctx.as('admin').get('/api/v1/admin/users')).body.postsWithoutSupervisor, []);
  // A supervisor request that is still pending does not count.
  await request(ctx.app).post('/api/v1/auth/account-requests')
    .send({ email: 'new.sup@gfs.test', password: 'Passw0rd!', name: 'New Sup', role: 'SUPERVISOR', postId: 'post_bia' });
  ctx.system.db.prepare("UPDATE users SET active = 0 WHERE id = 'usr_sup_bia'").run(); // as if it happened before this rule
  const list = await ctx.as('admin').get('/api/v1/admin/users');
  assert.deepEqual(list.body.postsWithoutSupervisor.map((p) => p.id), ['post_bia']);
  assert.ok(list.body.items.length > 0);
});

test('sign-in is limited per address and email: the next attempt gets 429 with Retry-After', async () => {
  const ctx = await setup({ rateLimits: { signIn: { windowMs: 60000, max: 3 }, signUp: { windowMs: 60000, max: 100 } } });
  const attempt = (email) => request(ctx.app).post('/api/v1/auth/login').send({ email, password: 'wrong-password' });
  for (let i = 0; i < 2; i += 1) assert.equal((await attempt('kofi@gfs.test')).status, 401); // 1 used by setup
  const blocked = await attempt('kofi@gfs.test');
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.code, 'RATE_LIMITED');
  assert.ok(Number(blocked.headers['retry-after']) > 0);
  // Another account is not blocked by guesses at Kofi's.
  assert.equal((await request(ctx.app).post('/api/v1/auth/login').send({ email: 'ama@gfs.test', password: 'Passw0rd!' })).status, 200);
});

test('sign-up and account requests share one limit per address', async () => {
  const ctx = await setup({ rateLimits: { signIn: { windowMs: 60000, max: 100 }, signUp: { windowMs: 60000, max: 2 } } });
  const reg = (n) => request(ctx.app).post('/api/v1/auth/register').send({ email: `p${n}@gfs.test`, password: 'Passw0rd!', name: `P${n}` });
  assert.equal((await reg(1)).status, 201);
  assert.equal((await request(ctx.app).post('/api/v1/auth/account-requests')
    .send({ email: 'r1@gfs.test', password: 'Passw0rd!', name: 'R1', role: 'RANGER', postId: 'post_bia' })).status, 201);
  assert.equal((await reg(2)).status, 429);
});

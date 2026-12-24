// Rangers do not choose a post when they sign up; a supervisor (own post) or an admin (any post) does.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup } = require('./helpers');

const ranger = (email) => ({ email, password: 'Passw0rd!', name: 'Kwame Asare', role: 'RANGER' });
const signIn = (app, email) => request(app).post('/api/v1/auth/login').send({ email, password: 'Passw0rd!' });

test('ranger sign-up with a post is refused; without one it waits for approval', async () => {
  const { app } = await setup();
  const withPost = await request(app).post('/api/v1/auth/account-requests').send({ ...ranger('a@gfs.test'), postId: 'post_atewa' });
  assert.equal(withPost.status, 400);
  const created = await request(app).post('/api/v1/auth/account-requests').send(ranger('b@gfs.test'));
  assert.equal(created.status, 201);
  assert.equal(created.body.postId, null);
  assert.equal((await signIn(app, 'b@gfs.test')).body.code, 'ACCOUNT_PENDING');
});

test('a supervisor sees ranger requests and approves one into their own post', async () => {
  const { app, as } = await setup();
  const { body: req } = await request(app).post('/api/v1/auth/account-requests').send(ranger('kwame@gfs.test'));
  const list = await as('supBia').get('/api/v1/ranger-requests');
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.items.map((r) => r.email), ['kwame@gfs.test']);

  const approved = await as('supBia').post(`/api/v1/ranger-requests/${req.id}/approve`);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.postId, 'post_bia');
  // Retry gives the same answer; another post's supervisor can no longer take him.
  assert.equal((await as('supBia').post(`/api/v1/ranger-requests/${req.id}/approve`)).status, 200);
  assert.equal((await as('sup').post(`/api/v1/ranger-requests/${req.id}/approve`)).body.code, 'NOT_PENDING');

  assert.equal((await signIn(app, 'kwame@gfs.test')).status, 200);
  // He now appears among the rangers the Bia supervisor can assign, not Atewa's.
  assert.ok((await as('supBia').get('/api/v1/rangers')).body.items.some((r) => r.name === 'Kwame Asare'));
  assert.ok(!(await as('sup').get('/api/v1/rangers')).body.items.some((r) => r.name === 'Kwame Asare'));
  assert.equal((await as('supBia').get('/api/v1/ranger-requests')).body.items.length, 0);
});

test('a supervisor can reject a ranger request; rangers and local users cannot see requests', async () => {
  const { app, as } = await setup();
  const { body: req } = await request(app).post('/api/v1/auth/account-requests').send(ranger('no@gfs.test'));
  assert.equal((await as('kofi').get('/api/v1/ranger-requests')).status, 403);
  assert.equal((await as('yaa').get('/api/v1/ranger-requests')).status, 403);
  assert.equal((await as('sup').delete(`/api/v1/ranger-requests/${req.id}`)).status, 200);
  assert.equal((await signIn(app, 'no@gfs.test')).status, 401);
});

test('an admin approves a ranger request by choosing the post', async () => {
  const { app, as } = await setup();
  const { body: req } = await request(app).post('/api/v1/auth/account-requests').send(ranger('esi2@gfs.test'));
  const noPost = await as('admin').patch(`/api/v1/admin/users/${req.id}`).send({ active: true });
  assert.equal(noPost.status, 400);
  const ok = await as('admin').patch(`/api/v1/admin/users/${req.id}`).send({ active: true, postId: 'post_atewa' });
  assert.equal(ok.status, 200);
  const row = (await as('admin').get('/api/v1/admin/users')).body.items.find((u) => u.id === req.id);
  assert.equal(row.postName, 'Atewa Range Forest Post');
  assert.equal(row.active, true);
});

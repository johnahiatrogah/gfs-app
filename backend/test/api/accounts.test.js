// Staff sign-up with admin approval (ADR-0005), through the real HTTP stack.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup } = require('./helpers');

const form = { email: 'abena@gfs.test', password: 'Forest2026!', name: 'Abena Ofori', role: 'SUPERVISOR', postId: 'post_atewa' };

test('posts are listed for the sign-up form without signing in', async () => {
  const { app } = await setup();
  const res = await request(app).get('/api/v1/posts');
  assert.equal(res.status, 200);
  assert.ok(res.body.items.some((p) => p.id === 'post_atewa'));
});

test('request -> blocked sign-in -> admin approves -> sign-in works', async () => {
  const { app, as } = await setup();
  const created = await request(app).post('/api/v1/auth/account-requests').send(form);
  assert.equal(created.status, 201);
  assert.equal(created.body.pending, true);
  assert.equal(created.body.accessToken, undefined, 'no token for a locked account');

  const blocked = await request(app).post('/api/v1/auth/login').send({ email: form.email, password: form.password });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, 'ACCOUNT_PENDING');

  const list = await as('admin').get('/api/v1/admin/users');
  const row = list.body.items.find((u) => u.email === form.email);
  assert.equal(row.pending, true);
  assert.equal(row.postName, 'Atewa Range Forest Post');

  const approved = await request(app).patch(`/api/v1/admin/users/${row.id}`).set('Authorization', (await tokenFor(app, 'admin@gfs.test'))).send({ active: true });
  assert.equal(approved.status, 200);
  const ok = await request(app).post('/api/v1/auth/login').send({ email: form.email, password: form.password });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.role, 'SUPERVISOR');
});

test('admin can reject a request; supervisors cannot approve anyone', async () => {
  const { app, tokens } = await setup();
  const created = await request(app).post('/api/v1/auth/account-requests').send({ ...form, email: 'kwame@gfs.test', role: 'RANGER', postId: undefined });

  const bySupervisor = await request(app).patch(`/api/v1/admin/users/${created.body.id}`).set('Authorization', tokens.sup).send({ active: true });
  assert.equal(bySupervisor.status, 403);
  const rejected = await request(app).delete(`/api/v1/admin/users/${created.body.id}`).set('Authorization', tokens.admin);
  assert.equal(rejected.status, 200);
  const login = await request(app).post('/api/v1/auth/login').send({ email: 'kwame@gfs.test', password: form.password });
  assert.equal(login.status, 401);
});

test('admin role cannot be requested', async () => {
  const { app } = await setup();
  const res = await request(app).post('/api/v1/auth/account-requests').send({ ...form, email: 'boss@gfs.test', role: 'ADMIN' });
  assert.equal(res.status, 400);
});

async function tokenFor(app, email) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'Passw0rd!' });
  return `Bearer ${res.body.accessToken}`;
}

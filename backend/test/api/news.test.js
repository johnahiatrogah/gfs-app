// Homepage news (ADR-0006): public reading, admin-only writing.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup } = require('./helpers');

const article = { title: 'Rangers clear pits near the river', summary: 'A joint patrol closed six illegal pits.',
  body: 'Full text of the article, long enough to pass validation.', category: 'MINING', sourceName: 'Example', sourceUrl: 'https://example.org/story' };

test('anyone can read the latest news without signing in; samples are seeded', async () => {
  const { app } = await setup();
  const res = await request(app).get('/api/v1/news');
  assert.equal(res.status, 200);
  assert.equal(res.body.items.length, 4);
  assert.ok(res.body.items.every((n) => n.title.startsWith('Sample:')));
  assert.match(res.headers['cache-control'], /no-cache/);
  assert.ok(res.headers.etag, 'ETag lets the browser revalidate cheaply');
});

test('admin creates, edits and deletes an article; it appears first', async () => {
  const { app, tokens } = await setup();
  const created = await request(app).post('/api/v1/admin/news').set('Authorization', tokens.admin).send(article);
  assert.equal(created.status, 201);
  assert.equal((await request(app).get('/api/v1/news')).body.items[0].id, created.body.id);
  const edited = await request(app).put(`/api/v1/admin/news/${created.body.id}`).set('Authorization', tokens.admin)
    .send({ ...article, title: 'Updated headline here' });
  assert.equal(edited.body.title, 'Updated headline here');
  assert.equal((await request(app).delete(`/api/v1/admin/news/${created.body.id}`).set('Authorization', tokens.admin)).status, 200);
});

test('supervisors and the public cannot post news', async () => {
  const { app, tokens } = await setup();
  for (const who of ['sup', 'yaa']) {
    assert.equal((await request(app).post('/api/v1/admin/news').set('Authorization', tokens[who]).send(article)).status, 403);
  }
  assert.equal((await request(app).post('/api/v1/admin/news').send(article)).status, 401);
});

test('a javascript: source link is refused', async () => {
  const { app, tokens } = await setup();
  const res = await request(app).post('/api/v1/admin/news').set('Authorization', tokens.admin).send({ ...article, sourceUrl: 'javascript:alert(1)' });
  assert.equal(res.status, 400);
  assert.match(res.body.message, /sourceUrl/);
});

test('pagination: limit and cursor', async () => {
  const { app } = await setup();
  const first = await request(app).get('/api/v1/news?limit=3');
  assert.equal(first.body.items.length, 3);
  const next = await request(app).get(`/api/v1/news?limit=3&cursor=${first.body.nextCursor}`);
  assert.equal(next.body.items.length, 1);
  assert.equal(next.body.nextCursor, null);
});

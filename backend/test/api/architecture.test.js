// Tests for the modular monolith itself (ADR-0008): one process, one shared database, and the rules
// that keep the modules apart. If one of the boundary tests fails, read ADR-0008 before "fixing" the test.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { setup, report } = require('./helpers');

const MODULES_DIR = path.join(__dirname, '..', '..', 'src', 'modules');
const MODULE_NAMES = fs.readdirSync(MODULES_DIR);
const jsFiles = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => path.join(dir, f));
const tablesOf = (name) => [...fs.readFileSync(path.join(MODULES_DIR, name, 'schema.sql'), 'utf8')
  .matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map((m) => m[1]);

let ctx;
before(async () => { ctx = await setup(); });

test('health check answers from the one process, listing every module', async () => {
  const res = await request(ctx.app).get('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.modules, ['identity', 'news', 'sync', 'incidents', 'investigations']);
});

test('one shared database holds every module\'s tables', () => {
  const tables = ctx.system.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()
    .map((t) => t.name).filter((t) => !t.startsWith('sqlite_')).sort();
  const expected = [...MODULE_NAMES.flatMap(tablesOf), 'idempotency_keys'].sort();
  assert.deepEqual(tables, expected);
});

test('boundary: a module\'s SQL uses only the tables in its own schema.sql', () => {
  const owner = Object.fromEntries(MODULE_NAMES.flatMap((m) => tablesOf(m).map((t) => [t, m])));
  for (const name of MODULE_NAMES) {
    for (const file of jsFiles(path.join(MODULES_DIR, name))) {
      const code = fs.readFileSync(file, 'utf8');
      for (const m of code.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE)\s+(\w+)/g)) {
        const table = m[1];
        if (owner[table]) assert.equal(owner[table], name, `${path.relative(MODULES_DIR, file)} uses ${table}, a table of the ${owner[table]} module`);
      }
    }
  }
});

test('boundary: a module never require()s another module\'s files (it uses their public api)', () => {
  for (const name of MODULE_NAMES) {
    for (const file of jsFiles(path.join(MODULES_DIR, name))) {
      for (const m of fs.readFileSync(file, 'utf8').matchAll(/require\('(\.\.\/[^']+)'\)/g)) {
        const target = path.resolve(path.dirname(file), m[1]);
        const inOtherModule = target.startsWith(MODULES_DIR + path.sep) && !target.startsWith(path.join(MODULES_DIR, name) + path.sep);
        assert.ok(!inOtherModule, `${path.relative(MODULES_DIR, file)} requires ${m[1]}`);
      }
    }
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

test('one transaction: an assignment reaches the ranger\'s sync feed at once, with no message queue', async () => {
  const { body: inc } = await ctx.as('kofi').post('/api/v1/incidents').send(report());
  const assign = await ctx.as('sup').post(`/api/v1/incidents/${inc.incidentId}/assignments`).send({ rangerId: 'usr_rng_ama', expectedVersion: 1 });
  assert.equal(assign.status, 201);
  const feed = ctx.system.db.prepare("SELECT record_type, record_id FROM change_log WHERE ranger_id = 'usr_rng_ama'").all();
  assert.ok(feed.some((r) => r.record_type === 'ASSIGNMENT' && r.record_id === assign.body.assignmentId));
});

test('one transaction: a failed status change (409) leaves no assignment and no feed entry behind', async () => {
  const { body: inc } = await ctx.as('kofi').post('/api/v1/incidents').send(report());
  const count = (sql) => ctx.system.db.prepare(sql).get(inc.incidentId).n;
  const before = { asg: count('SELECT COUNT(*) AS n FROM assignments WHERE incident_id = ?'),
    feed: count('SELECT COUNT(*) AS n FROM change_log WHERE record_id = ?') };
  const stale = await ctx.as('sup').post(`/api/v1/incidents/${inc.incidentId}/assignments`).send({ rangerId: 'usr_rng_ama', expectedVersion: 7 });
  assert.equal(stale.status, 409);
  assert.equal(count('SELECT COUNT(*) AS n FROM assignments WHERE incident_id = ?'), before.asg);
  assert.equal(count('SELECT COUNT(*) AS n FROM change_log WHERE record_id = ?'), before.feed);
});

test('a retried assignment with the same Idempotency-Key is applied once', async () => {
  const { body: inc } = await ctx.as('kofi').post('/api/v1/incidents').send(report());
  const url = `/api/v1/incidents/${inc.incidentId}/assignments`;
  const body = { rangerId: 'usr_rng_ama', expectedVersion: 1 };
  const first = await ctx.as('sup').post(url, 'retry-key-0001').send(body);
  const retry = await ctx.as('sup').post(url, 'retry-key-0001').send(body);
  assert.equal(first.status, 201);
  assert.deepEqual(retry.body, first.body);
  assert.equal(retry.headers['idempotent-replayed'], 'true');
  const view = await ctx.as('sup').get(`/api/v1/incidents/${inc.incidentId}`);
  assert.deepEqual(view.body.history.map((h) => h.event), ['REPORTED', 'ASSIGN']);
});

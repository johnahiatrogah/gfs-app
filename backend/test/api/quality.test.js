// Evidence for the Milestone 1 quality requirements that the backend can prove.
// Results are written to backend/evidence/*.json for the milestone report.
// Q2 and Q4 (offline retention, 2 GB device timing) are measured on the Android app.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const zlib = require('zlib');
const request = require('supertest');
const { setup, report, writeEvidence } = require('./helpers');

let ctx;
before(async () => { ctx = await setup(); });

test('Data budget (M1 slide 11): 20 report summaries use at most 100 KB, excluding images', async () => {
  for (let i = 0; i < 20; i++) {
    // Worst case: long descriptions. Summaries are cut to 120 characters.
    await ctx.as('kofi').post('/api/v1/incidents').send(report({ description: `Report ${i}: ${'x'.repeat(1900)}` }));
  }
  const res = await ctx.as('sup').get('/api/v1/incidents?limit=20').set('Accept-Encoding', 'gzip');
  assert.equal(res.body.items.length, 20);
  const jsonBytes = Buffer.byteLength(JSON.stringify(res.body));
  const gzipBytes = zlib.gzipSync(JSON.stringify(res.body)).length;
  writeEvidence('data-budget.json', { requirement: '20 summaries <= 100 KB', budgetBytes: 102400, jsonBytes, gzipBytes,
    contentEncoding: res.headers['content-encoding'] || 'none' });
  assert.ok(jsonBytes <= 100 * 1024, `summaries are ${jsonBytes} bytes`);
});

test('Q3 safe synchronisation: 100 queued updates, each retried, arrive with zero duplicates or loss', async () => {
  // The phone's queue: 100 drafts, each with the UUID saved when the draft was made.
  const queue = Array.from({ length: 100 }, (_, i) => ({ key: crypto.randomUUID(),
    body: report({ description: `Queued draft ${i}`, threatType: ['MINING', 'LOGGING', 'FIRE'][i % 3] }) }));
  const started = Date.now();
  const ids = new Map();
  let replays = 0;
  // Pass 1: the connection drops after the server commits but before the phone hears back,
  // so the phone keeps every item queued. Pass 2: it resends all 100 with the same keys.
  for (const pass of [1, 2]) {
    await Promise.all(queue.map(async (q) => {
      const res = await ctx.as('kofi').post('/api/v1/incidents', q.key).send(q.body);
      assert.equal(res.status, 201);
      if (res.headers['idempotent-replayed'] === 'true') replays++;
      if (pass === 2) assert.equal(res.body.incidentId, ids.get(q.key));
      ids.set(q.key, res.body.incidentId);
    }));
  }
  const elapsedMs = Date.now() - started;
  const unique = new Set(ids.values()).size;
  let stored = 0, cursor = null;
  do {
    const page = await ctx.as('sup').get(`/api/v1/incidents?limit=100${cursor ? `&cursor=${cursor}` : ''}`);
    stored += page.body.items.filter((i) => i.summary.startsWith('Queued draft')).length;
    cursor = page.body.nextCursor;
  } while (cursor);
  writeEvidence('q3-sync.json', { requirement: '100 queued updates within 60 s, zero duplicates or loss',
    queued: 100, requestsSent: 200, replaysDetected: replays, uniqueIncidents: unique, storedOnServer: stored, elapsedMs });
  assert.equal(unique, 100);
  assert.equal(stored, 100);
  assert.equal(replays, 100);
  assert.ok(elapsedMs < 60000);
});

test('Q5 access control: all 20 defined unauthorised attempts are blocked', async () => {
  // Fixtures: one ranger report at Atewa, one public tip at Atewa assigned to Ama, one Bia report.
  const atewa = (await ctx.as('kofi').post('/api/v1/incidents').send(report())).body.incidentId;
  const tip = (await ctx.as('yaa').post('/api/v1/incidents').send(report({ sectorId: 'sec_atewa_n' }))).body.incidentId;
  const asg = (await ctx.as('sup').post(`/api/v1/incidents/${tip}/assignments`).send({ rangerId: 'usr_rng_ama', expectedVersion: 1 })).body.assignmentId;
  const bia = (await ctx.as('esi').post('/api/v1/incidents').send(report())).body.incidentId;
  const expired = require('jsonwebtoken').sign({ sub: 'usr_sup_atewa' }, 'test-secret', { expiresIn: -10 });
  const forged = require('jsonwebtoken').sign({ sub: 'usr_sup_atewa' }, 'wrong-secret');
  const raw = (method, url, auth) => request(ctx.app)[method](url).set('Idempotency-Key', crypto.randomUUID()).set('Authorization', auth);

  const attempts = [
    ['No token lists all reports', () => request(ctx.app).get('/api/v1/incidents')],
    ['Expired token reads a case', () => raw('get', `/api/v1/incidents/${atewa}`, `Bearer ${expired}`)],
    ['Forged token reads a case', () => raw('get', `/api/v1/incidents/${atewa}`, `Bearer ${forged}`)],
    ['Public user lists all reports', () => ctx.as('yaa').get('/api/v1/incidents')],
    ['Public user reads a ranger case', () => ctx.as('yaa').get(`/api/v1/incidents/${atewa}`)],
    ['Public user reads the sync feed', () => ctx.as('yaa').get('/api/v1/sync')],
    ['Public user assigns a ranger', () => ctx.as('yaa').post(`/api/v1/incidents/${tip}/assignments`).send({ rangerId: 'usr_rng_kofi', expectedVersion: 2 })],
    ['Public user closes a case', () => ctx.as('yaa').patch(`/api/v1/incidents/${tip}`).send({ status: 'CLOSED', outcome: 'DISMISSED', expectedVersion: 2 })],
    ['Public user adds a photo to a ranger case', () => ctx.as('yaa').post(`/api/v1/incidents/${atewa}/photos`).attach('photo', Buffer.from('x'), { filename: 'a.png', contentType: 'image/png' })],
    ['Ranger reads a case not reported by or assigned to them', () => ctx.as('ama').get(`/api/v1/incidents/${atewa}`)],
    ['Ranger reads a case from another post', () => ctx.as('kofi').get(`/api/v1/incidents/${bia}`)],
    ['Ranger lists all reports for the post', () => ctx.as('kofi').get('/api/v1/incidents')],
    ['Ranger updates an assignment that is not theirs', () => ctx.as('kofi').patch(`/api/v1/assignments/${asg}`).send({ status: 'IN_PROGRESS', expectedVersion: 2 })],
    ['Ranger assigns a case', () => ctx.as('kofi').post(`/api/v1/incidents/${atewa}/assignments`).send({ rangerId: 'usr_rng_kofi', expectedVersion: 1 })],
    ['Ranger closes a case', () => ctx.as('ama').patch(`/api/v1/incidents/${tip}`).send({ status: 'CLOSED', outcome: 'DISMISSED', expectedVersion: 2 })],
    ['Ranger creates an account', () => ctx.as('kofi').post('/api/v1/admin/users').send({ email: 'x@gfs.test', password: 'Passw0rd!', name: 'X', role: 'SUPERVISOR', postId: 'post_atewa' })],
    ['Supervisor reads a case from another post', () => ctx.as('supBia').get(`/api/v1/incidents/${atewa}`)],
    ['Supervisor assigns a case from another post', () => ctx.as('supBia').post(`/api/v1/incidents/${atewa}/assignments`).send({ rangerId: 'usr_rng_esi', expectedVersion: 1 })],
    ['Supervisor lists user accounts', () => ctx.as('sup').get('/api/v1/admin/users')],
    ['Admin reads case content', () => ctx.as('admin').get(`/api/v1/incidents/${atewa}`)],
  ];
  assert.equal(attempts.length, 20);

  const results = [];
  for (const [name, run] of attempts) {
    const res = await run();
    results.push({ attempt: name, status: res.status, blocked: [401, 403, 404].includes(res.status) });
  }
  // The assigned ranger never sees the public reporter's identity, even when access is allowed.
  const allowed = await ctx.as('ama').get(`/api/v1/incidents/${tip}`);
  const identityHidden = allowed.status === 200 && allowed.body.reporter === null;
  const blocked = results.filter((r) => r.blocked).length;
  writeEvidence('q5-access-control.json', { requirement: 'Block all 20 defined unauthorised attempts', blocked, total: 20,
    publicReporterHiddenFromRanger: identityHidden, results });
  for (const r of results) assert.ok(r.blocked, `${r.attempt} returned ${r.status}`);
  assert.ok(identityHidden);
});

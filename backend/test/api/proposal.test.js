// Tests for the Milestone 1 proposal scope: public tips, three threats, location quality,
// duplicate flagging and outcomes.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup, report } = require('./helpers');

let ctx;
before(async () => { ctx = await setup(); });

test('three threat types are accepted, anything else is rejected', async () => {
  for (const threatType of ['MINING', 'LOGGING', 'FIRE']) {
    assert.equal((await ctx.as('kofi').post('/api/v1/incidents').send(report({ threatType }))).status, 201);
  }
  const bad = await ctx.as('kofi').post('/api/v1/incidents').send(report({ threatType: 'POACHING' }));
  assert.equal(bad.status, 400);
  const fires = await ctx.as('sup').get('/api/v1/incidents?threatType=FIRE');
  assert.ok(fires.body.items.length >= 1);
  assert.ok(fires.body.items.every((i) => i.threatType === 'FIRE'));
});

test('a member of the public registers and submits a tip routed by sector', async () => {
  const reg = await request(app()).post('/api/v1/auth/register')
    .send({ email: 'citizen@gfs.test', password: 'Passw0rd!', name: 'Citizen', contact: '+233200000000' });
  assert.equal(reg.status, 201);
  assert.equal(reg.body.role, 'PUBLIC');
  const sectors = await ctx.as('yaa').get('/api/v1/sectors');
  assert.ok(sectors.body.items.find((s) => s.id === 'sec_bia_e'));

  const noSector = await ctx.as('yaa').post('/api/v1/incidents').send(report());
  assert.equal(noSector.status, 400);

  const tip = await ctx.as('yaa').post('/api/v1/incidents').send(report({ sectorId: 'sec_bia_e', threatType: 'LOGGING' }));
  assert.equal(tip.status, 201);
  // Routed to the Bia post, not Atewa.
  assert.equal((await ctx.as('supBia').get(`/api/v1/incidents/${tip.body.incidentId}`)).status, 200);
  assert.equal((await ctx.as('sup').get(`/api/v1/incidents/${tip.body.incidentId}`)).status, 404);
});

test('location quality: missing GPS accepted with a landmark, weak positions flagged', async () => {
  const missing = await ctx.as('kofi').post('/api/v1/incidents')
    .send(report({ latitude: null, longitude: null, landmark: 'Near the old Kibi road bridge' }));
  assert.equal(missing.status, 201);
  assert.equal(missing.body.locationFlag, 'MISSING');
  const weak = await ctx.as('kofi').post('/api/v1/incidents').send(report({ locationAccuracyM: 350 }));
  assert.equal(weak.body.locationFlag, 'WEAK');
  const manual = await ctx.as('kofi').post('/api/v1/incidents').send(report({ locationSource: 'MANUAL' }));
  assert.equal(manual.body.locationFlag, 'WEAK');
  const ok = await ctx.as('kofi').post('/api/v1/incidents').send(report());
  assert.equal(ok.body.locationFlag, 'OK');
  const nothing = await ctx.as('kofi').post('/api/v1/incidents').send(report({ latitude: null, longitude: null }));
  assert.equal(nothing.status, 400);
  const flagged = await ctx.as('sup').get('/api/v1/incidents?locationFlag=MISSING');
  assert.ok(flagged.body.items.some((i) => i.id === missing.body.incidentId));
});

test('public reporter identity: supervisor sees it, the assigned ranger does not', async () => {
  const tip = await ctx.as('yaa').post('/api/v1/incidents').send(report({ sectorId: 'sec_atewa_n' }));
  const sup = await ctx.as('sup').get(`/api/v1/incidents/${tip.body.incidentId}`);
  assert.equal(sup.body.source, 'PUBLIC');
  assert.equal(sup.body.reporter.id, 'usr_pub_yaa');

  await ctx.as('sup').post(`/api/v1/incidents/${tip.body.incidentId}/assignments`).send({ rangerId: 'usr_rng_ama', expectedVersion: 1 });
  const ranger = await ctx.as('ama').get(`/api/v1/incidents/${tip.body.incidentId}`);
  assert.equal(ranger.status, 200);
  assert.equal(ranger.body.reporter, null);
  assert.equal(ranger.body.history[0].actor, 'Member of the public');
  const sync = await ctx.as('ama').get('/api/v1/sync');
  assert.ok(!JSON.stringify(sync.body).includes('usr_pub_yaa'));

  // The public reporter sees progress only.
  const mine = await ctx.as('yaa').get('/api/v1/me/reports');
  const item = mine.body.items.find((i) => i.id === tip.body.incidentId);
  assert.equal(item.status, 'UNDER_INVESTIGATION');
  assert.equal(item.assignment, undefined);
});

test('duplicates: nearby open reports of the same threat are suggested, then flagged', async () => {
  const a = await ctx.as('kofi').post('/api/v1/incidents').send(report({ latitude: 6.300, longitude: -0.600, description: 'Pits near stream A' }));
  const b = await ctx.as('yaa').post('/api/v1/incidents').send(report({ latitude: 6.302, longitude: -0.601, sectorId: 'sec_atewa_s', description: 'Digging near a stream' }));
  const far = await ctx.as('kofi').post('/api/v1/incidents').send(report({ latitude: 6.500, longitude: -0.600, description: 'Pits far away' }));
  const other = await ctx.as('kofi').post('/api/v1/incidents').send(report({ latitude: 6.300, longitude: -0.600, threatType: 'FIRE', description: 'Smoke near stream A' }));

  const sugg = await ctx.as('sup').get(`/api/v1/incidents/${b.body.incidentId}/possible-duplicates`);
  const ids = sugg.body.items.map((i) => i.id);
  assert.ok(ids.includes(a.body.incidentId));
  assert.ok(!ids.includes(far.body.incidentId));
  assert.ok(!ids.includes(other.body.incidentId));
  assert.ok(sugg.body.items.find((i) => i.id === a.body.incidentId).distanceM < 300);

  const dup = await ctx.as('sup').patch(`/api/v1/incidents/${b.body.incidentId}`)
    .send({ status: 'DUPLICATE', duplicateOf: a.body.incidentId, expectedVersion: 1 });
  assert.equal(dup.status, 200);
  assert.equal(dup.body.status, 'DUPLICATE');
  const view = await ctx.as('sup').get(`/api/v1/incidents/${b.body.incidentId}`);
  assert.equal(view.body.duplicateOf, a.body.incidentId);
  const mine = await ctx.as('yaa').get('/api/v1/me/reports');
  assert.equal(mine.body.items.find((i) => i.id === b.body.incidentId).status, 'CLOSED');

  const self = await ctx.as('sup').patch(`/api/v1/incidents/${a.body.incidentId}`)
    .send({ status: 'DUPLICATE', duplicateOf: a.body.incidentId, expectedVersion: 1 });
  assert.equal(self.status, 400);
});

test('outcomes: a false tip is dismissed; an investigated case is closed as confirmed', async () => {
  const tip = await ctx.as('yaa').post('/api/v1/incidents').send(report({ sectorId: 'sec_atewa_n' }));
  const wrong = await ctx.as('sup').patch(`/api/v1/incidents/${tip.body.incidentId}`).send({ status: 'CLOSED', outcome: 'CONFIRMED', expectedVersion: 1 });
  assert.equal(wrong.status, 400);
  const dismissed = await ctx.as('sup').patch(`/api/v1/incidents/${tip.body.incidentId}`)
    .send({ status: 'CLOSED', outcome: 'DISMISSED', note: 'Site is a licensed quarry', expectedVersion: 1 });
  assert.equal(dismissed.body.status, 'CLOSED');

  const { body: inc } = await ctx.as('kofi').post('/api/v1/incidents').send(report());
  const asg = await ctx.as('sup').post(`/api/v1/incidents/${inc.incidentId}/assignments`).send({ rangerId: 'usr_rng_ama', expectedVersion: 1 });
  const early = await ctx.as('sup').patch(`/api/v1/incidents/${inc.incidentId}`).send({ status: 'CLOSED', outcome: 'CONFIRMED', expectedVersion: 2 });
  assert.equal(early.status, 409);
  await ctx.as('ama').patch(`/api/v1/assignments/${asg.body.assignmentId}`).send({ status: 'IN_PROGRESS', expectedVersion: 2 });
  await ctx.as('ama').patch(`/api/v1/assignments/${asg.body.assignmentId}`).send({ status: 'FINDINGS_SUBMITTED', expectedVersion: 3,
    findings: 'Three active pits and a pump', confirmedLatitude: 6.1945, confirmedLongitude: -0.5702 });
  const closed = await ctx.as('sup').patch(`/api/v1/incidents/${inc.incidentId}`).send({ status: 'CLOSED', outcome: 'CONFIRMED', expectedVersion: 4 });
  assert.equal(closed.status, 200);
  const view = await ctx.as('sup').get(`/api/v1/incidents/${inc.incidentId}`);
  assert.equal(view.body.outcome, 'CONFIRMED');
  assert.equal(view.body.confirmedLatitude, 6.1945);
  assert.deepEqual(view.body.history.map((h) => h.event), ['REPORTED', 'ASSIGN', 'START', 'SUBMIT_FINDINGS', 'CLOSE']);
});

function app() { return ctx.app; }

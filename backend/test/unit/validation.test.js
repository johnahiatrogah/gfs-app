const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateReport, locationFlag } = require('../../src/services/incidents/validation');

const base = { threatType: 'FIRE', description: 'Smoke over the ridge', observedAt: '2026-12-01T08:00:00Z' };

test('GPS with good accuracy is OK; poor accuracy or manual entry is WEAK; none is MISSING', () => {
  assert.equal(locationFlag(true, 'GPS', 15), 'OK');
  assert.equal(locationFlag(true, 'GPS', 250), 'WEAK');
  assert.equal(locationFlag(true, 'MANUAL', 5), 'WEAK');
  assert.equal(locationFlag(true, 'GPS', null), 'WEAK');
  assert.equal(locationFlag(false, null, null), 'MISSING');
});

test('a landmark is enough when there is no GPS', () => {
  const row = validateReport({ ...base, landmark: 'Behind Apapam junction' });
  assert.equal(row.location_flag, 'MISSING');
  assert.equal(row.landmark, 'Behind Apapam junction');
});

test('all problems are reported together', () => {
  assert.throws(() => validateReport({ threatType: 'FLOOD', description: 'x' }), (err) => {
    assert.match(err.message, /threatType/);
    assert.match(err.message, /description/);
    assert.match(err.message, /observedAt/);
    assert.match(err.message, /coordinates, a sectorId or a landmark/);
    return true;
  });
});

test('only one of latitude/longitude is rejected', () => {
  assert.throws(() => validateReport({ ...base, latitude: 6.2 }), /both latitude and longitude/);
});

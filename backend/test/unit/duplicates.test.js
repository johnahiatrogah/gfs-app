const { test } = require('node:test');
const assert = require('node:assert/strict');
const { rankDuplicates } = require('../../src/services/incidents/duplicates');

const at = (id, latitude, longitude, sector_id = null) => ({ id, latitude, longitude, sector_id });

test('keeps cases within 1 km, nearest first', () => {
  const me = at('me', 6.2000, -0.5700);
  const ranked = rankDuplicates(me, [at('far', 6.2200, -0.5700), at('near', 6.2005, -0.5700), at('mid', 6.2050, -0.5700)]);
  assert.deepEqual(ranked.map((d) => d.candidate.id), ['near', 'mid']);
  assert.ok(ranked[0].distanceM < 100);
});

test('without GPS, falls back to the same sector', () => {
  const me = at('me', null, null, 'sec_a');
  const ranked = rankDuplicates(me, [at('same', 6.2, -0.57, 'sec_a'), at('other', 6.2, -0.57, 'sec_b')]);
  assert.deepEqual(ranked.map((d) => d.candidate.id), ['same']);
  assert.equal(ranked[0].distanceM, null);
});

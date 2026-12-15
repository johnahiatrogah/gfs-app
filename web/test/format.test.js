import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  threatLabel, statusLabel, formatCoords, distanceLabel, locationFlagLabel, sourceLabel, mapUrl,
} from '../js/ui/format.js';

test('labels for threats and statuses, unknown values pass through', () => {
  assert.equal(threatLabel('MINING'), 'Suspected mining');
  assert.equal(statusLabel('FINDINGS_SUBMITTED'), 'Findings submitted');
  assert.equal(statusLabel('SOMETHING_NEW'), 'SOMETHING_NEW');
});

test('coordinates are shown to 4 decimals (about 10 m), or not at all', () => {
  assert.equal(formatCoords(6.205123, -0.571349), '6.2051, -0.5713');
  assert.equal(formatCoords(null, null), '');
  assert.equal(formatCoords(0, 0), '0.0000, 0.0000');
});

test('distances', () => {
  assert.equal(distanceLabel(349.6), '350 m away');
  assert.equal(distanceLabel(1240), '1.2 km away');
  assert.equal(distanceLabel(null), 'same sector');
});

test('location flags and sources', () => {
  assert.equal(locationFlagLabel('OK'), '');
  assert.equal(locationFlagLabel('WEAK'), 'Weak position');
  assert.equal(locationFlagLabel('MISSING'), 'No GPS');
  assert.equal(sourceLabel('PUBLIC'), 'Public tip');
  assert.equal(sourceLabel('RANGER'), 'Ranger report');
});

test('map links cannot be turned into javascript: links', () => {
  assert.match(mapUrl('javascript:alert(1)', 2), /^https:\/\/www\.openstreetmap\.org\/\?mlat=NaN/);
});

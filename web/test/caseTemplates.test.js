// The case page markup is built by pure functions, so it can be checked without a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { casePage, assignForm } from '../js/views/caseTemplates.js';
import { availableActions } from '../js/domain/caseRules.js';

const baseCase = {
  id: 'inc_1', threatType: 'MINING', status: 'REPORTED', version: 1, description: 'Pits <script>x</script>',
  latitude: 6.2, longitude: -0.57, locationAccuracyM: 12, locationSource: 'GPS', locationFlag: 'OK',
  sectorId: null, landmark: null, confirmedLatitude: null, confirmedLongitude: null,
  observedAt: '2026-12-10T09:00:00Z', createdAt: '2026-12-10T10:00:00Z', outcome: null, duplicateOf: null,
  source: 'PUBLIC', reporter: { id: 'u', name: 'Yaa', contact: null }, assignment: null, photos: [],
  history: [{ event: 'REPORTED', actor: 'Yaa', toStatus: 'REPORTED', at: '2026-12-10T10:00:00Z', note: null }],
};

const page = (c, extra = {}) => String(casePage({
  c, actions: availableActions(c), rangers: [{ id: 'r1', name: 'Ama' }], duplicates: [], sectorName: () => '', notice: null, ...extra,
}));

test('report text is escaped on the case page', () => {
  const out = page(baseCase);
  assert.ok(out.includes('Pits &lt;script&gt;'));
  assert.ok(!out.includes('<script>'));
});

test('a new report offers assign, duplicates and dismiss, but not outcome', () => {
  const out = page(baseCase);
  assert.ok(out.includes('data-action="assign"'));
  assert.ok(out.includes('Possible duplicates'));
  assert.ok(out.includes('data-outcome="DISMISSED"'));
  assert.ok(!out.includes('Close as confirmed'));
});

test('findings submitted offers only the outcome', () => {
  const out = page({ ...baseCase, status: 'FINDINGS_SUBMITTED' });
  assert.ok(out.includes('Close as confirmed'));
  assert.ok(!out.includes('data-action="assign"'));
});

test('a closed case has no review section', () => {
  assert.ok(!page({ ...baseCase, status: 'CLOSED', outcome: 'CONFIRMED' }).includes('Review actions'));
});

test('reassign does not offer the ranger who already has the case', () => {
  const out = String(assignForm({ assignment: { rangerId: 'r1' } }, [{ id: 'r1', name: 'Ama' }, { id: 'r2', name: 'Kofi' }]));
  assert.ok(out.includes('Reassign'));
  assert.ok(!out.includes('Ama'));
  assert.ok(out.includes('Kofi'));
});

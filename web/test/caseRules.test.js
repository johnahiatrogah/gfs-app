import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableActions, explainError } from '../js/domain/caseRules.js';

test('actions offered per status match the backend workflow', () => {
  const on = (status) => Object.entries(availableActions({ status })).filter(([, v]) => v).map(([k]) => k);
  assert.deepEqual(on('REPORTED'), ['assign', 'markDuplicate', 'dismiss']);
  assert.deepEqual(on('ASSIGNED'), ['assign']);
  assert.deepEqual(on('IN_PROGRESS'), []);
  assert.deepEqual(on('FINDINGS_SUBMITTED'), ['recordOutcome']);
  assert.deepEqual(on('CLOSED'), []);
  assert.deepEqual(on('DUPLICATE'), []);
});

test('version conflicts get a plain-language explanation', () => {
  assert.match(explainError({ code: 'VERSION_CONFLICT' }), /Someone else updated this case/);
  assert.equal(explainError({ code: 'X', message: 'Server said no' }), 'Server said no');
});

// The case workflow is a data table, so it can be checked exhaustively without a server.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { TRANSITIONS, canTransition } = require('../../src/modules/investigations/workflow');

const STATUSES = ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'FINDINGS_SUBMITTED', 'DUPLICATE', 'CLOSED'];

test('allowed moves match the documented state diagram', () => {
  const allowed = [];
  for (const action of Object.keys(TRANSITIONS)) {
    for (const from of STATUSES) if (canTransition(action, from)) allowed.push(`${from} -${action}-> ${TRANSITIONS[action].to}`);
  }
  assert.deepEqual(allowed.sort(), [
    'ASSIGNED -ASSIGN-> ASSIGNED',
    'ASSIGNED -START-> IN_PROGRESS',
    'FINDINGS_SUBMITTED -CLOSE-> CLOSED',
    'IN_PROGRESS -SUBMIT_FINDINGS-> FINDINGS_SUBMITTED',
    'REPORTED -ASSIGN-> ASSIGNED',
    'REPORTED -CLOSE-> CLOSED',
    'REPORTED -MARK_DUPLICATE-> DUPLICATE',
  ]);
});

test('closed and duplicate cases are final', () => {
  for (const action of Object.keys(TRANSITIONS)) {
    assert.equal(canTransition(action, 'CLOSED'), false);
    assert.equal(canTransition(action, 'DUPLICATE'), false);
  }
});

test('unknown actions are refused', () => {
  assert.equal(canTransition('DELETE', 'REPORTED'), false);
});

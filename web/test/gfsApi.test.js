// gfsApi depends only on { request, blob }, so a recording fake stands in for the real HTTP client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGfsApi } from '../js/api/gfsApi.js';

function recorder() {
  const calls = [];
  return { calls, request: async (path, opts) => { calls.push({ path, ...opts }); return {}; }, blob: async () => null };
}

test('list sends only the filters that are set', async () => {
  const http = recorder();
  await createGfsApi(http).listIncidents({ status: 'REPORTED', threatType: '', cursor: 'abc' });
  assert.equal(http.calls[0].path, '/incidents?limit=20&status=REPORTED&cursor=abc');
});

test('assign posts the ranger and the version that was loaded, idempotently', async () => {
  const http = recorder();
  await createGfsApi(http).assign('inc_1', 'usr_ama', 3);
  assert.deepEqual(http.calls[0], { path: '/incidents/inc_1/assignments', method: 'POST', body: { rangerId: 'usr_ama', expectedVersion: 3 }, idempotent: true });
});

test('close leaves out an empty note', async () => {
  const http = recorder();
  await createGfsApi(http).close('inc_1', 'CONFIRMED', '', 5);
  assert.deepEqual(http.calls[0].body, { status: 'CLOSED', outcome: 'CONFIRMED', note: undefined, expectedVersion: 5 });
});

test('ids are URL-encoded', async () => {
  const http = recorder();
  await createGfsApi(http).getIncident('a/b');
  assert.equal(http.calls[0].path, '/incidents/a%2Fb');
});

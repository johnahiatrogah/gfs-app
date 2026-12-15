// The HTTP client gets a fake fetch, so these tests need no server and no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHttpClient, ApiError } from '../js/api/httpClient.js';

function fakeFetch(status, body, contentType = 'application/json') {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (h) => (h.toLowerCase() === 'content-type' ? contentType : null) },
      json: async () => body,
      blob: async () => body,
    };
  };
  return { fn, calls };
}

test('adds the bearer token and JSON body', async () => {
  const f = fakeFetch(200, { ok: true });
  const http = createHttpClient({ baseUrl: '/api/v1', fetchFn: f.fn, getToken: () => 'abc' });
  await http.request('/incidents', { method: 'POST', body: { a: 1 } });
  assert.equal(f.calls[0].url, '/api/v1/incidents');
  assert.equal(f.calls[0].init.headers.Authorization, 'Bearer abc');
  assert.equal(f.calls[0].init.headers['Content-Type'], 'application/json');
  assert.equal(f.calls[0].init.body, '{"a":1}');
  assert.equal(f.calls[0].init.headers['Idempotency-Key'], undefined);
});

test('writes marked idempotent carry a fresh Idempotency-Key', async () => {
  const f = fakeFetch(201, {});
  const http = createHttpClient({ baseUrl: '', fetchFn: f.fn, newIdempotencyKey: () => 'key-1' });
  await http.request('/x', { method: 'POST', body: {}, idempotent: true });
  assert.equal(f.calls[0].init.headers['Idempotency-Key'], 'key-1');
});

test('API errors become ApiError with the server code', async () => {
  const f = fakeFetch(409, { code: 'VERSION_CONFLICT', message: 'Reload the case' });
  const http = createHttpClient({ baseUrl: '', fetchFn: f.fn });
  await assert.rejects(http.request('/x'), (err) => err instanceof ApiError && err.status === 409 && err.code === 'VERSION_CONFLICT');
});

test('a 401 with a token signs the user out; a failed login does not', async () => {
  let signedOut = 0;
  const f = fakeFetch(401, { code: 'UNAUTHENTICATED', message: 'expired' });
  const withToken = createHttpClient({ baseUrl: '', fetchFn: f.fn, getToken: () => 't', onUnauthorized: () => { signedOut += 1; } });
  const noToken = createHttpClient({ baseUrl: '', fetchFn: f.fn, getToken: () => null, onUnauthorized: () => { signedOut += 1; } });
  await assert.rejects(withToken.request('/incidents'));
  await assert.rejects(noToken.request('/auth/login', { method: 'POST', body: {} }));
  assert.equal(signedOut, 1);
});

test('no connection becomes NETWORK_ERROR', async () => {
  const http = createHttpClient({ baseUrl: '', fetchFn: async () => { throw new TypeError('Failed to fetch'); } });
  await assert.rejects(http.request('/x'), { code: 'NETWORK_ERROR', status: 0 });
});

test('answers served from the offline copy are reported with their saved time', async () => {
  const seen = [];
  const fn = async () => ({ ok: true, status: 200, headers: { get: (h) => (h === 'x-gfs-offline' ? '2026-12-15T10:00:00Z' : 'application/json') }, json: async () => ({}) });
  const http = createHttpClient({ baseUrl: '', fetchFn: fn, onSource: (s) => seen.push(s) });
  await http.request('/news');
  assert.deepEqual(seen, ['2026-12-15T10:00:00Z']);
});

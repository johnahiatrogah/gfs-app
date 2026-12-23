import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileRoute, parseHash, toHash, createRouter } from '../js/app/router.js';

test('route patterns extract parameters', () => {
  const match = compileRoute('/incidents/:id');
  assert.deepEqual(match('/incidents/inc_42'), { id: 'inc_42' });
  assert.equal(match('/incidents'), null);
  assert.equal(match('/incidents/1/extra'), null);
});

test('hash parsing and building round-trip, empty filters are dropped', () => {
  assert.deepEqual(parseHash('#/incidents?status=REPORTED'), { pathname: '/incidents', query: { status: 'REPORTED' } });
  assert.deepEqual(parseHash(''), { pathname: '/', query: {} });
  assert.equal(toHash('/incidents', { status: 'REPORTED', threatType: '' }), '#/incidents?status=REPORTED');
});

test('signed-out users are sent to sign in', () => {
  const seen = [];
  const view = (name) => ({ show: () => seen.push(name) });
  const win = { location: { hash: '#/incidents' }, history: { replaceState() {} }, addEventListener() {} };
  win.history.replaceState = (_s, _t, h) => { win.location.hash = h; };
  const router = createRouter({
    window: win, canEnter: () => false, loginPath: '/login', homePath: '/incidents',
    routes: [{ path: '/login', view: view('login'), public: true }, { path: '/incidents', view: view('list') }],
  });
  router.start();
  assert.equal(win.location.hash, '#/login');
  // Setting location.hash would fire hashchange in a browser; here we resolve by hand.
  router.reload();
  assert.deepEqual(seen, ['login']);
});

test('a route limited to admins sends a supervisor to their home page', () => {
  const seen = [];
  const win = { location: { hash: '#/admin/users' }, history: { replaceState() {} }, addEventListener() {} };
  const router = createRouter({
    window: win, canEnter: () => true, currentRole: () => 'SUPERVISOR', loginPath: '/login',
    homePath: (role) => (role === 'ADMIN' ? '/admin/users' : '/incidents'),
    routes: [
      { path: '/incidents', view: { show: () => seen.push('list') }, roles: ['SUPERVISOR'] },
      { path: '/admin/users', view: { show: () => seen.push('admin') }, roles: ['ADMIN'] },
    ],
  });
  router.start();
  assert.equal(win.location.hash, '#/incidents');
  assert.deepEqual(seen, []);
});

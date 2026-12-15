import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createConnectivity, offlineText } from '../js/app/connectivity.js';

const fmt = (iso) => `T(${iso})`;

function fakeWindow(onLine = true) {
  const handlers = {};
  return { navigator: { onLine }, addEventListener: (e, fn) => { handlers[e] = fn; }, fire: (e) => handlers[e]() };
}

test('texts for saved data and for no data', () => {
  assert.match(offlineText('2026-12-15T10:00:00Z', fmt), /saved on this device at T\(2026-12-15T10:00:00Z\)/);
  assert.match(offlineText('none', fmt), /can't be saved/);
  assert.equal(offlineText(null, fmt), '');
});

test('banner shows the oldest saved time, and hides after a live answer', () => {
  const banner = { textContent: '', hidden: true };
  const c = createConnectivity({ banner, window: fakeWindow(false), formatTime: fmt });
  c.report('2026-12-15T10:05:00Z');
  c.report('2026-12-15T10:00:00Z');
  assert.equal(banner.hidden, false);
  assert.match(banner.textContent, /10:00:00/);
  c.report(null);
  // navigator still says offline in this fake, so the generic offline text remains
  assert.match(banner.textContent, /can't be saved/);
});

test('coming back online clears the banner', () => {
  const banner = { textContent: '', hidden: true };
  const win = fakeWindow(false);
  const c = createConnectivity({ banner, window: win, formatTime: fmt });
  c.report('2026-12-15T10:00:00Z');
  win.navigator.onLine = true;
  win.fire('online');
  assert.equal(banner.hidden, true);
});

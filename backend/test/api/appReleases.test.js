// The update prompt in the Android app (ADR-0010): which version is newest, and downloading it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const { setup } = require('./helpers');

const folder = (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gfs-app-'));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  return dir;
};

test('the highest version code wins, without signing in, and other files are ignored', async () => {
  const appReleasesDir = folder({ 'gfs-app-9-0.9.0.apk': 'nine', 'gfs-app-10-0.10.0.apk': 'tenten', 'gfs-app-10-0.10.0.txt': 'Faster maps\n',
    'app-trial.apk': 'unnamed', 'README.md': 'x' });
  const { app } = await setup({ appReleasesDir });
  const res = await request(app).get('/api/v1/app/latest');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { versionCode: 10, versionName: '0.10.0', sizeBytes: 6, notes: 'Faster maps' });
  const file = await request(app).get('/api/v1/app/versions/10').buffer(true).parse((r, done) => {
    const parts = []; r.on('data', (p) => parts.push(p)); r.on('end', () => done(null, Buffer.concat(parts)));
  });
  assert.equal(file.headers['content-type'], 'application/vnd.android.package-archive');
  assert.equal(file.headers['content-length'], '6');
  assert.equal(file.body.toString(), 'tenten');
});

test('a version copied in while the server runs is offered at once', async () => {
  const appReleasesDir = folder({});
  const { app } = await setup({ appReleasesDir });
  assert.equal((await request(app).get('/api/v1/app/latest')).status, 404);
  fs.writeFileSync(path.join(appReleasesDir, 'gfs-app-6-0.3.1.apk'), 'six');
  assert.equal((await request(app).get('/api/v1/app/latest')).body.versionCode, 6);
});

test('only published versions can be downloaded, not other files on the server', async () => {
  const { app } = await setup({ appReleasesDir: folder({ 'gfs-app-6-0.3.1.apk': 'six' }) });
  for (const v of ['7', '..%2F..%2Fpackage.json', '06', 'README.md']) {
    assert.equal((await request(app).get(`/api/v1/app/versions/${v}`)).status, 404);
  }
});

test('a missing folder means no version, not an error', async () => {
  const { app } = await setup({ appReleasesDir: path.join(os.tmpdir(), 'gfs-none') });
  assert.equal((await request(app).get('/api/v1/app/latest')).status, 404);
});

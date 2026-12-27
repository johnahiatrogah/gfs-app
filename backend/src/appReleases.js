const fs = require('fs');
const path = require('path');
const express = require('express');
const { notFound } = require('./shared/errors');

const FILE = /^gfs-app-(\d+)-([\w.]+)\.apk$/; // gfs-app-<versionCode>-<versionName>.apk

/**
 * The newest Android app file in a folder, for the update prompt in the app (ADR-0010).
 * Read again on every request, so publishing a version is copying one file, with no restart.
 */
function appReleases(dir) {
  const all = () => (fs.existsSync(dir) ? fs.readdirSync(dir) : []).flatMap((file) => {
    const m = FILE.exec(file);
    return m ? [{ versionCode: Number(m[1]), versionName: m[2], path: path.join(dir, file) }] : [];
  });

  return {
    latest() {
      const newest = all().sort((a, b) => b.versionCode - a.versionCode)[0];
      if (!newest) throw notFound('No app version has been published.');
      const notesFile = newest.path.replace(/\.apk$/, '.txt');
      return {
        versionCode: newest.versionCode,
        versionName: newest.versionName,
        sizeBytes: fs.statSync(newest.path).size,
        notes: fs.existsSync(notesFile) ? fs.readFileSync(notesFile, 'utf8').trim().slice(0, 500) : null,
      };
    },
    fileOf(versionCode) {
      const release = all().find((r) => String(r.versionCode) === versionCode);
      if (!release) throw notFound('No such app version.');
      return release.path;
    },
  };
}

// Public, like a page in an app store: the file holds no secrets, and a phone may need the update before it can sign in.
function appReleaseRoutes(releases) {
  const r = express.Router();
  r.get('/app/latest', (_req, res) => res.set('Cache-Control', 'no-cache').json(releases.latest()));
  r.get('/app/versions/:versionCode', (req, res) =>
    res.type('application/vnd.android.package-archive').sendFile(path.resolve(releases.fileOf(req.params.versionCode))));
  return r;
}

module.exports = { appReleases, appReleaseRoutes };

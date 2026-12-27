# Backend: GFS modular monolith

One shared backend for the web app and the Android app: **one Node.js process, one database, five
modules** ([ADR-0008](../docs/adr/0008-module-boundaries-and-shared-database.md)). It uses Node.js, Express and Node's
built-in SQLite, so installing needs no build tools ([ADR-0002](../docs/adr/0002-backend-stack.md)). The
same process serves the `/api/v1` contract and the web app from `../web`.

```
src/
  server.js         npm start: opens data/gfs.db, adds demo data, listens on port 3000
  app.js            composition root: creates the modules in order, mounts their routes
  config.js         port, database file, secrets (environment variables)
  shared/           building blocks with no business rules: database adapter, errors, auth
                    (token check, role guards), idempotency keys, cursors, ids
  appReleases.js    newest Android app version, for the update prompt (ADR-0010)
  modules/          each module owns its tables in the shared database
    identity/       sign in, registration, account requests, posts, sectors       users, posts, sectors
    news/           public homepage news, written by admins                       news
    sync/           change feed for the Android app                              change_log
    incidents/      reports, case status and workflow, history, photos, access    incidents, case_history, photos
    investigations/ assignments, supervisor review, ranger progress              assignments
    (each one: index.js exports { api, routes }, routes.js, service.js, repository.js, schema.sql)
test/
  unit/             business rules with in-memory fakes (no database)
  api/              HTTP tests of the whole app, quality evidence (Q3, Q5, data budget), and
                    architecture.test.js (one database, module boundaries, one transaction per write)
  fakes/            in-memory stand-ins used by unit tests
scripts/
  demo-data.js      loads 22 synthetic cases through the API
  measure-q1.js     Q1 timing on throttled 3G (needs Playwright)
```

**Module rules** (see [architecture.md](../docs/architecture.md#rules-that-keep-the-monolith-modular)):
a module's SQL uses only its own tables, and it uses another module only through that module's `api`,
which `app.js` passes in. `test/api/architecture.test.js` fails if either rule is broken.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install dependencies (no native modules) |
| `npm test` | Run all tests; writes `evidence/*.json` |
| `npm start` | The backend; API on <http://localhost:3000/api/v1>, web app on <http://localhost:3000/>, status on <http://localhost:3000/health> |
| `npm run demo-data` | Add synthetic cases (server must be running) |
| `npm run measure-offline` | Offline evidence for the dashboard (needs Playwright) |
| `npm run measure-q1` | Q1 evidence (needs Playwright: `npm i -D playwright`, then `npx playwright install chromium`) |

## Settings

| Variable | Default | Notes |
|---|---|---|
| `PORT` | 3000 | The only port: API and web app |
| `DATA_DIR` | `data/` | Holds `gfs.db` and `uploads/`. Delete the folder for a fresh database |
| `DB_FILE` | `data/gfs.db` | The one shared database |
| `UPLOAD_DIR` | `data/uploads` | Private photo storage (incidents module) |
| `APP_RELEASES_DIR` | `app-releases/` | Android app versions offered to phones; see [its README](app-releases/README.md) |
| `JWT_SECRET` | dev value | **Required** when `NODE_ENV=production` |
| `TOKEN_TTL_SECONDS` | 3600 | |
| `SIGN_IN_LIMIT` | 10 | Sign-in attempts per 15 minutes, per address and email (429 after that) |
| `SIGN_UP_LIMIT` | 20 | Sign-ups and account requests per hour, per address |
| `SEED` | true | `false` skips the demo accounts and sample news |
| `NODE_ENV` | | `production` serves the bundled dashboard from `web/dist` |
| `WEB_DIR` | | Override the dashboard folder |

## Quality evidence (M1 targets)

| Req | Target | Latest result | Produced by |
|---|---|---|---|
| Q1 | 20 summaries < 10 s on 3G in ≥ 19/20 | 20/20, median 6.7 s, max 6.9 s, 20 KB (modular monolith, 2026-12-23) | `npm run measure-q1` against `NODE_ENV=production` |
| Data | 20 summaries ≤ 100 KB | ≈ 8 KB | `test/api/quality.test.js` |
| Q3 | 100 queued updates, no duplicates or loss | 100/100, every request sent twice | `test/api/quality.test.js` |
| Q5 | 20 unauthorised attempts blocked | 20/20 | `test/api/quality.test.js` |
| Web offline | Homepage and saved cases work with no network | 4 news cards, 20 reports, case page median 34 ms; case data cleared on sign-out (2026-12-15, re-measure before quoting) | `npm run measure-offline` against `NODE_ENV=production` |

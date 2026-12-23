# Backend: GFS REST API

Modular monolith ([ADR-0001](../docs/adr/0001-modular-monolith.md)) in Node.js, Express and Node's
built-in SQLite, so installing needs no build tools ([ADR-0002](../docs/adr/0002-backend-stack.md)). It also serves the supervisor dashboard from `../web`.

```
src/
  app.js            composition root: builds and connects everything (ADR-0004)
  server.js         entry point
  config.js         settings from environment variables
  db/               schema.sql, connection, demo accounts (seed.js)
  shared/           errors, auth, idempotency, transactions, cursors, security adapters
  modules/
    identity/       sign in, public registration, sectors, admin accounts
    incidents/      reports, validation, location flags, duplicates, photos, access policy
    investigations/ assignments, supervisor review, ranger progress, status workflow
    sync/           change feed for the Android app
    news/           public homepage news, written by admins
test/
  unit/             business rules with in-memory fakes (no database)
  api/              HTTP tests through the whole stack, plus quality evidence (Q3, Q5, data budget)
  fakes/            in-memory stand-ins used by unit tests
scripts/
  demo-data.js      loads 22 synthetic cases through the API
  measure-q1.js     Q1 timing on throttled 3G (needs Playwright)
```

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm test` | Run all tests; writes `evidence/*.json` |
| `npm start` | API on <http://localhost:3000/api/v1>, dashboard on <http://localhost:3000/> |
| `npm run demo-data` | Add synthetic cases (server must be running) |
| `npm run measure-offline` | Offline evidence for the dashboard (needs Playwright) |
| `npm run measure-q1` | Q1 evidence (needs Playwright: `npm i -D playwright`, then `npx playwright install chromium`) |

## Settings

| Variable | Default | Notes |
|---|---|---|
| `PORT` | 3000 | |
| `DB_FILE` | `data/gfs.db` | Delete the `data/` folder for a fresh database |
| `UPLOAD_DIR` | `data/uploads` | Private photo storage |
| `JWT_SECRET` | dev value | **Required** when `NODE_ENV=production` |
| `TOKEN_TTL_SECONDS` | 3600 | |
| `SEED` | true | `false` skips the demo accounts |
| `NODE_ENV` | | `production` serves the bundled dashboard from `web/dist` |
| `WEB_DIR` | | Override the dashboard folder |

## Quality evidence (M1 targets)

| Req | Target | Latest result | Produced by |
|---|---|---|---|
| Q1 | 20 summaries < 10 s on 3G in ≥ 19/20 | 20/20, median 6.4 s, 17 KB (bundled dashboard with homepage, 2026-12-15) | `npm run measure-q1` against `NODE_ENV=production` |
| Data | 20 summaries ≤ 100 KB | ≈ 8 KB | `test/api/quality.test.js` |
| Q3 | 100 queued updates, no duplicates or loss | 100/100, every request sent twice | `test/api/quality.test.js` |
| Q5 | 20 unauthorised attempts blocked | 20/20 | `test/api/quality.test.js` |
| Web offline | Homepage and saved cases work with no network | 4 news cards, 20 reports, case page median 33 ms; case data cleared on sign-out | `npm run measure-offline` against `NODE_ENV=production` |

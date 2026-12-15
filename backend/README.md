# Backend: GFS microservices

Five services and an API gateway ([ADR-0008](../docs/adr/0008-microservices-with-api-gateway.md)), in
Node.js, Express and Node's built-in SQLite, so installing needs no build tools
([ADR-0002](../docs/adr/0002-backend-stack.md)). Each service has its own database file. The gateway
keeps the `/api/v1` contract and serves the supervisor dashboard from `../web`.

```
src/
  start.js          npm start: runs every service and the gateway, one process each
  run-service.js    runs one of them: node src/run-service.js <name>
  system.js         builds a service; startSystem() runs all of them in one process (tests)
  config.js         ports, database files, secrets (environment variables)
  gateway/          routes.js (which service owns which endpoint), token check, proxy, health
  lib/              shared building blocks, no business rules: errors, database adapter,
                    idempotency, outbox, service skeleton, service-to-service client
  services/
    identity/       sign in, registration, account requests, posts, sectors       data/identity.db
    incidents/      reports, case status and workflow, history, photos, access    data/incidents.db
    investigations/ assignments, supervisor review, ranger progress              data/investigations.db
    sync/           change feed for the Android app                              data/sync.db
    news/           public homepage news, written by admins                       data/news.db
    (each one: index.js composition root, routes.js, internalRoutes.js, service.js,
     repository.js, schema.sql)
test/
  unit/             business rules with in-memory fakes (no database)
  api/              HTTP tests through the gateway and all services, quality evidence (Q3, Q5,
                    data budget), and microservices.test.js (isolation, outbox, failures)
  fakes/            in-memory stand-ins used by unit tests
scripts/
  demo-data.js      loads 22 synthetic cases through the API
  measure-q1.js     Q1 timing on throttled 3G (needs Playwright)
```

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install dependencies (no native modules) |
| `npm test` | Run all tests; writes `evidence/*.json` |
| `npm start` | All services; API on <http://localhost:3000/api/v1>, dashboard on <http://localhost:3000/>, status on <http://localhost:3000/health> |
| `npm run service -- <name>` | Run one service (or `gateway`) on its own |
| `npm run demo-data` | Add synthetic cases (server must be running) |
| `npm run measure-offline` | Offline evidence for the dashboard (needs Playwright) |
| `npm run measure-q1` | Q1 evidence (needs Playwright: `npm i -D playwright`, then `npx playwright install chromium`) |

## Settings

| Variable | Default | Notes |
|---|---|---|
| `PORT` | 3000 | The gateway, the only port clients use |
| `IDENTITY_PORT` ... `NEWS_PORT` | 3001 to 3005 | One per service |
| `IDENTITY_URL` ... `NEWS_URL` | `http://127.0.0.1:<port>` | Where the others find a service (for running them on different machines) |
| `SERVICE_HOST` | 127.0.0.1 | Services listen here only, so only the gateway can reach them |
| `DATA_DIR` | `data/` | One `<service>.db` file per service. Delete the folder for fresh databases |
| `UPLOAD_DIR` | `data/uploads` | Private photo storage (incidents service) |
| `JWT_SECRET` | dev value | **Required** when `NODE_ENV=production` |
| `INTERNAL_SECRET` | dev value | Proves a call came from the gateway or another service. **Required** in production |
| `TOKEN_TTL_SECONDS` | 3600 | |
| `SEED` | true | `false` skips the demo accounts and sample news |
| `NODE_ENV` | | `production` serves the bundled dashboard from `web/dist` |
| `WEB_DIR` | | Override the dashboard folder |

## Quality evidence (M1 targets)

| Req | Target | Latest result | Produced by |
|---|---|---|---|
| Q1 | 20 summaries < 10 s on 3G in ≥ 19/20 | 20/20, median 6.4 s, 17 KB (through the API gateway and services, 2026-12-15) | `npm run measure-q1` against `NODE_ENV=production` |
| Data | 20 summaries ≤ 100 KB | ≈ 8 KB | `test/api/quality.test.js` |
| Q3 | 100 queued updates, no duplicates or loss | 100/100, every request sent twice | `test/api/quality.test.js` |
| Q5 | 20 unauthorised attempts blocked | 20/20 | `test/api/quality.test.js` |
| Web offline | Homepage and saved cases work with no network | 4 news cards, 20 reports, case page median 34 ms; case data cleared on sign-out (through the gateway, 2026-12-15) | `npm run measure-offline` against `NODE_ENV=production` |

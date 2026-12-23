# ADR-0008: Microservices behind one API gateway

- **Status:** Superseded by [ADR-0009](0009-back-to-modular-monolith.md)
- **Date:** 2026-12-15
- **Deciders:** Group 17
- **Supersedes:** [ADR-0001](0001-modular-monolith.md) (shared modular monolith)

## Context
ADR-0001 chose a modular monolith (Option A in Milestone 2) over microservices with a Mobile BFF and a
Web BFF (Option B). The course now asks us to build GFS as microservices, so we must turn the
monolith into separately deployable services without breaking what already works:

- The Android app and the web dashboard already call `/api/v1` (docs/api/openapi.yaml). They must keep
  working with no change.
- Q3 (safe sync): 100 queued updates, zero duplicates or loss. Writes use `Idempotency-Key`, case
  changes use `expectedVersion` and answer `409 VERSION_CONFLICT`.
- Q5 (access control): all 20 defined unauthorised attempts blocked; rangers never see who sent a public tip.
- Q1 and the data budget: small, gzipped JSON pages on 3G.
- The team develops on Windows with Node 22. No native modules (node-gyp failed before), and one
  command must start everything.

The monolith already had clear modules (identity, incidents, investigations, sync, news), each with its
own routes, service and repository (ADR-0004). Those boundaries became the service boundaries.

## Options considered
1. **Stay a modular monolith (ADR-0001).** Simplest, but does not meet the new course requirement.
2. **Microservices with one API gateway.** Five services, each with its own database; one gateway that
   keeps the existing `/api/v1` contract for both clients.
3. **Microservices with two BFFs (Option B from M2).** As option 2, plus a separate gateway per client.
   Both clients use the same contract today, so two BFFs would be two copies of the same routing table.

## Decision
Option 2. The gateway's routing table is the only place that knows which service owns which endpoint,
so a Mobile BFF can be split from it later if the two clients' needs diverge (see "Review when").

### Services and the data each one owns (database per service)

| Service | Port | Owns (its own SQLite file) | Public endpoints |
|---|---|---|---|
| gateway | 3000 | nothing | routes `/api/v1`, checks tokens, serves the dashboard |
| identity | 3001 | users, posts, sectors | `/auth/*`, `/admin/users`, `/posts`, `/sectors` |
| incidents | 3002 | incidents, case history, photos | `/incidents`, `/incidents/{id}`, photos, duplicates, `/me/reports` |
| investigations | 3003 | assignments | `POST /incidents/{id}/assignments`, `PATCH /incidents/{id}`, `/assignments/{id}`, `/rangers` |
| sync | 3004 | per-ranger change feed | `/sync` |
| news | 3005 | news articles | `/news`, `/admin/news` |

No service opens another service's database. A service that needs another service's data asks over
HTTP (`/internal/...` endpoints, never routed by the gateway).

### How the services talk

- **Requests that need an answer now** use synchronous REST: the incidents service asks identity which
  post a sector belongs to; the investigations service asks identity whether a ranger is active and
  asks incidents to change a case's status; the sync service fetches current records in one batch call.
- **"Something changed" messages** to the sync service use a **transactional outbox**: the change and the
  message are saved in one local transaction; then the message is posted to sync. If sync is down, the
  message waits and is retried every 2 s. Supervisors and rangers keep working; phones catch up later.

### Keeping data correct across services

- **One owner per rule.** The incidents service owns the case record, so it alone applies status
  changes: it checks `expectedVersion` (409 VERSION_CONFLICT) and the workflow table
  (409 INVALID_TRANSITION) in one transaction. The investigations service decides *which* change to ask for.
- **Saga per write.** For example, assigning a ranger: (1) check the case and the ranger; (2) ask incidents
  to change the status (the step that can fail with 409; if it does, nothing was written anywhere);
  (3) save the assignment and the sync messages locally.
- **Idempotent receivers.** The status change carries an operation id built from the client's
  `Idempotency-Key`, so a retry after a crash between steps 2 and 3 gets the first answer back, and
  step 3 finishes. Sync messages carry ids, so a message delivered twice is stored once.
- **Copies instead of joins.** The case keeps a copy of its current assignment (written in the same
  transaction as the status change), and each history entry keeps the actor's name. Access checks and
  the case page then need no call to another service.
- **Idempotency keys per service.** Each service that accepts writes keeps its own key table. A key is
  reserved before the handler runs, so two copies of the same request cannot both run.

### Security (gateway offloading)
The gateway checks the access token once per request and asks identity whether the account is still
active (a deactivated account is locked out at once). It forwards the user to the service in a
header, after deleting any such header the client sent. Services listen on `127.0.0.1` only and refuse
any request without the internal secret, so nobody can go around the gateway.

## Consequences
- Good: a failure is contained. With the identity service down, the public homepage (news) still works;
  with sync down, reporting and assigning still work. Each service can be scaled, deployed and
  restarted alone, and has a small codebase a team member can own.
- Good: the `/api/v1` contract, `Idempotency-Key`, `expectedVersion`/409 and the sync cursor did not
  change. The same 57 tests pass through the gateway, plus 9 new ones for the split.
- Bad: more moving parts (six processes), more network hops (a case update is now 2 to 3 internal calls),
  and data that is only eventually consistent (the sync feed may lag while sync is down).
  How we limit it: one `npm start` runs everything; internal calls time out after 5 s and answer 503,
  so nothing hangs; the outbox makes the lag safe (nothing is lost).
- Bad: copied data (ranger name on a case, actor names in history) can go out of date if a name changes.
  Acceptable: history should show who acted at the time.
- Bad: a key reused for two *different* operations on two different services is no longer detected
  (each service checks its own keys). Clients generate a new UUID per write, so this does not happen in practice.

## Review when
- One gateway serves both clients until the Android app needs a different response shape or a
  different release pace from the dashboard; then split a Mobile BFF out of `gateway/routes.js`.
- Internal call latency pushes the Q1 median above 8 s on Slow 3G, or the outbox backlog exceeds one
  minute in normal operation.
- Moving to production: PostgreSQL per service, a message broker in place of HTTP outbox delivery, and
  asymmetric (RS256) tokens so the gateway does not hold the signing secret.

# ADR-0009: Back to a shared modular monolith, one database

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** Group 17
- **Supersedes:** [ADR-0008](0008-microservices-with-api-gateway.md) (microservices behind an API gateway)

## Context
The project's target architecture is a **shared modular monolith**: one backend that both clients use,
split into modules (Option A in Milestone 2, [ADR-0001](0001-modular-monolith.md)). ADR-0008 had split
the backend into five services, each with its own database, behind an API gateway. That design did not
match the target, and it cost us a lot for a four-person team:

- Six Node processes to start, debug and keep in step, plus an internal secret and a port for each.
- Every cross-module rule became a network call. A case assignment was a three-step saga with
  operation ids so it could be retried safely.
- The sync feed needed a transactional outbox and a retry timer so that no change was lost when the
  sync service was down.

The quality goals have not changed: Q1 (fast on 3G), Q3 (safe sync, no duplicates or loss), Q5 (access
control), and maintainability. The `/api/v1` contract (docs/api/openapi.yaml) must stay the same, so the
web dashboard and the Android app need no change.

## Options considered
1. **Keep the microservices (ADR-0008).** Already built, but does not match the target architecture,
   and keeps the cost above.
2. **Go back to the ADR-0001 code (commit `ada669c`).** Matches the target, but loses everything built
   since (roles on sign-in, the ranger and local-user pages, 9 new endpoints). Also its modules read
   each other's tables directly, which is how a monolith becomes a "big ball of mud".
3. **Modular monolith built from the current code.** One process, one shared database. Keep the five
   modules and their public APIs from ADR-0008, but make those APIs plain in-process function calls,
   and test the module boundaries automatically.

## Decision
Option 3.

- **One process:** `npm start` runs `backend/src/server.js`. One Express app serves `/api/v1` and the
  dashboard on port 3000.
- **One shared database:** `backend/data/gfs.db`. Every module's `schema.sql` is applied to it.
- **Five modules** in `backend/src/modules/`: identity, news, sync, incidents, investigations. Each has
  routes, service and repository layers (ADR-0004). Its `index.js` returns two things:
  - `api`: its public functions, for the other modules to call
  - `routes`: its part of `/api/v1`
- **The composition root** (`backend/src/app.js`) creates the modules in order and passes each one the
  ones it uses. It is the only place modules are wired together.
- **Boundary rules**, checked by `backend/test/api/architecture.test.js`:
  1. A module's SQL uses only the tables in its own `schema.sql`.
  2. A module never `require()`s files from another module's folder. It uses that module's `api`.
  3. No foreign key points into another module's tables. Ids from another module are plain text.
- **One transaction per write.** A write that touches several modules commits all at once, or not at
  all: the case status (incidents), the assignment row (investigations) and the rangers' sync feed
  entries (sync). This replaces the saga, the operation ids and the outbox. Retries from weak networks
  stay safe through the `Idempotency-Key` header.
- **Authentication:** one middleware (`shared/auth.js`) checks the token and asks the identity module
  whether the account is still active. This replaces the gateway's token check.

## Consequences
- Good: one process to run and debug, and no internal secret, ports or proxy. A multi-module change is
  atomic, so Q3 (zero loss, zero duplicates) is easier to show. The API contract did not change, so the
  clients did not change.
- Good: the module boundaries are still explicit (a public `api` per module) and are now checked by
  tests, so the monolith stays modular.
- Bad: one failure stops the whole backend. For example, news no longer keeps working while the rest
  is down. Modules cannot be scaled or deployed separately.
- Bad, and how we limit it: the shared database makes it easy to join another module's tables "just
  this once". The architecture test fails the build when that happens.

## Review when
Measured load shows one module needs to scale on its own (for example, sync during mass reconnects
after an outage), or a module needs a different release cycle. Because each module already has a
public `api` and its own tables, it can then be moved out into a service on its own.

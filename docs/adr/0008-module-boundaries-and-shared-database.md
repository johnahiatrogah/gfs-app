# ADR-0008: Module boundaries in the shared modular monolith

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** Group 17
- **Refines:** [ADR-0001](0001-modular-monolith.md) (shared modular monolith backend)

## Context
[ADR-0001](0001-modular-monolith.md) chose a shared modular monolith: one backend for both clients, split
into modules (identity, incidents, investigations, sync, news). It named the main risk: with one
codebase and one database, modules can slowly grow into a "big ball of mud", reading each other's
tables and calling each other's internals, until no module can change without breaking another.

The backend now has five modules, 37 endpoints and writes that touch several modules. For example,
assigning a ranger changes the case status (incidents), saves an assignment (investigations) and tells
the ranger's phone (sync). We need rules that keep the modules apart, and a way to check them, without
losing the main benefit of a monolith: a change across modules is saved all at once or not at all.

Quality goals: Q3 (safe sync, no duplicates or loss), Q5 (access control), and maintainability.

## Options considered
1. **Conventions only.** Write the rules in the docs and trust code review. Cheap, but rules that are
   not checked are broken under deadline pressure.
2. **Modules share repositories.** A module may import another module's repository and query its
   tables. Simple, but every table becomes everyone's, so any schema change can break any module.
3. **A public api per module, one owner per table, checked by tests.** Each module exposes a few
   plain functions; other modules use only those. A test fails the build when the rules are broken.

## Decision
Option 3.

- **One process, one shared database:** `npm start` runs `backend/src/server.js`. One Express app serves
  `/api/v1` and the web app on port 3000. Every module's `schema.sql` is applied to `backend/data/gfs.db`.
- **Each module's `index.js` returns `{ api, routes }`:**
  - `api`: its public functions, for the other modules to call (in the same process)
  - `routes`: its part of `/api/v1`
- **The composition root** (`backend/src/app.js`) creates the modules in order and passes each one the
  ones it uses. It is the only place modules are wired together.
- **Boundary rules**, checked by `backend/test/api/architecture.test.js`:
  1. A module's SQL uses only the tables in its own `schema.sql`.
  2. A module never `require()`s files from another module's folder. It uses that module's `api`.
  3. No foreign key points into another module's tables. Ids from another module are plain text.
- **One transaction per write:** a write that touches several modules runs in one database transaction,
  so it commits all at once or not at all. Retries from weak networks stay safe through the
  `Idempotency-Key` header.
- **Authentication:** one middleware (`shared/auth.js`) checks the token for every request and asks the
  identity module whether the account is still active.

## Consequences
- Good: one process to run and debug. A change across modules is atomic, which makes Q3 (zero loss,
  zero duplicates) easy to show. The module boundaries are explicit and checked by a test.
- Good: because each module has its own tables and a public api, a module can later be moved out into
  a separate service without rewriting the others.
- Bad: one failure stops the whole backend, and modules cannot be scaled or deployed separately.
- Bad, and how we limit it: the shared database makes it easy to join another module's tables "just
  this once". The architecture test fails the build when that happens.

## Review when
Measured load shows one module needs to scale on its own (for example, sync during mass reconnects
after an outage), or a module needs a different release cycle.

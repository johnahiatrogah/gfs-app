# ADR-0004: Routes, service, repository layers wired in one composition root

- **Status:** Accepted. Since [ADR-0008](0008-module-boundaries-and-shared-database.md) the composition root is `backend/src/app.js`, and each module's `backend/src/modules/<name>/index.js` builds that module.
- **Date:** 2026-12-15
- **Deciders:** Group 17

## Context
ADR-0001 warns that a modular monolith decays if module boundaries are not enforced. We also want
business rules to be testable without a web server or a database, and we want to be able to swap SQLite
for PostgreSQL later.

## Options considered
1. **Each route handler does everything** (reads the request, runs SQL, applies rules). Fewest files, but
   rules are duplicated and impossible to test alone.
2. **Three layers per module (routes → service → repository) with dependency injection.** Each service
   receives its repositories and helpers as parameters. One file, `backend/src/app.js`, creates all
   objects and connects them (the *composition root*).

## Decision
Option 2.

## Consequences
- Good: services are plain functions that can be tested with in-memory fakes; SQL lives in repositories
  only; replacing the database, the password hasher or the token format changes one place.
- Bad: more files, and a newcomer must learn where things are wired. [docs/design-principles.md](../design-principles.md)
  explains the layout with links.

## Review when
Never for the course scope. Revisit only if we split into separate services.

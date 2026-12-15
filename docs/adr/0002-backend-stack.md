# ADR-0002: Node.js, Express and SQLite for the backend

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Group 17

## Context
We need a backend that the whole team can read, run on any laptop without installing a database server,
and test quickly. It must support transactions (Q3: zero duplicates) and be portable to a production
database later.

## Options considered
1. **Node.js + Express + SQLite (better-sqlite3).** Same language as the web dashboard; no database
   server to install; real SQL and transactions; tests run in memory in under a second.
2. **Spring Boot (Kotlin) + PostgreSQL.** Same language as the Android app; heavier setup (JDK, Gradle,
   a running PostgreSQL) on every team laptop.
3. **Firebase.** Fast to start, but business rules (status workflow, version checks, idempotency) would
   be spread across security rules and client code, which weakens Q3 and Q5 and hides the architecture
   we are being assessed on.

## Decision
Option 1. Repositories are the only code that writes SQL, so moving to PostgreSQL changes one layer.

## Consequences
- Good: `npm install && npm test` is the whole setup; one language for web and backend.
- Bad: SQLite allows one writer process. That is fine for the course demo, but production needs
  PostgreSQL (see the known limits in [architecture.md](../architecture.md#8-known-limits)).

## Review when
We deploy more than one backend instance, or write load exceeds what one SQLite file handles.

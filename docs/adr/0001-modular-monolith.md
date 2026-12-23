# ADR-0001: Shared modular monolith backend with one REST API

- **Status:** Superseded by [ADR-0008](0008-microservices-with-api-gateway.md), which was in turn superseded by [ADR-0009](0009-back-to-modular-monolith.md): the modular monolith is the target again
- **Date:** 2026-12-13
- **Deciders:** Group 17

## Context
GFS needs an Android app for the public and rangers and a web dashboard for supervisors. Both need the
same incident records, users and investigation updates. The Android app must work offline and sync when
coverage returns. The team is four students with one semester. Quality goals: Q1 (fast on 3G), Q3 (safe
sync), Q5 (access control), plus maintainability.

## Options considered
1. **Option A: shared modular monolith.** One backend process, split into modules (identity, incidents,
   investigations, sync), one REST API for both clients.
2. **Option B: microservices with a Mobile BFF and a Web BFF.** Separate services per business area,
   plus a backend-for-frontend gateway per client.

The full scoring is in the Milestone 2 report.

## Decision
Option A. It is simpler to build, test and deploy; both clients reuse the same business rules; it needs
less infrastructure; and module boundaries still let us separate and test responsibilities.

## Consequences
- Good: one place enforces access control and status rules; one deployment; easy local development.
- Bad: a backend failure affects both clients; modules cannot be scaled separately; the code can turn
  into a "big ball of mud" if boundaries are not enforced.
- How we limit the bad: every module has routes, service and repository layers; modules call each other
  only through exported functions; the composition root (`backend/src/app.js`) is the only place that
  wires modules together (see [ADR-0004](0004-layers-and-dependency-injection.md)).

## Review when
Measured load shows one module needs to scale independently, or availability needs differ between
the web and mobile paths.

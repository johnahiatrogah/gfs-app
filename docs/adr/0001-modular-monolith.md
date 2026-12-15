# ADR-0001: Shared modular monolith backend with one REST API

- **Status:** Accepted (Milestone 2); confirmed 2026-12-15 (see "Revisited")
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

## Revisited (2026-12-15, Milestones 2 and 3)
The team built a microservices version (gateway plus five services, one database each) to compare it
with this decision, and chose to keep the modular monolith. Both versions passed the same quality
tests, so the monolith's lower complexity and cost decided it for a small team. The module boundaries
(ADR-0004) are kept strict, so a module can still become a service later if measured load or separate
deployments justify it. The remaining endpoints of every module were added to the monolith, giving the
37 operations listed in [docs/api/README.md](../api/README.md).


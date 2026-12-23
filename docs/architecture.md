# Architecture

This document describes the GFS system using the **C4 model** (Lecture 3): first the system in its
world (context), then the deployable parts (containers), then the inside of the backend (components).
Diagrams use Mermaid, which GitHub and VS Code (with the recommended extension) draw automatically.

## 1. Quality goals that drive the design

These come from our Milestone 1 proposal. Every design decision below should trace back to one of them.

| Id | Quality attribute | Measurable target (M1) | Main design response |
|---|---|---|---|
| Q1 | Performance on slow networks | 20 report summaries load in < 10 s on 3G, in 19 of 20 tries | Small JSON pages (cursor pagination), gzip, no frontend framework |
| Q2 | Offline continuity | 20 reports + 10 drafts survive airplane mode and restart | Android local database (later); the web dashboard keeps the app and last-seen cases offline (ADR-0007) |
| Q3 | Safe sync | 100 queued updates sync in < 60 s with zero duplicates or loss | `Idempotency-Key` on every write, change feed with cursor |
| Q4 | Device responsiveness | Cached case detail opens in < 2 s on a 2 GB Android 10 phone | Android cache (later); web: saved case page offline in ~33 ms |
| Q5 | Access control and privacy | All 20 defined unauthorised attempts are blocked | Role checks in routes, case-level access policy, reporter identity hidden from rangers |
| Data | Data budget | 20 summaries ≤ 100 KB, excluding images | Summaries carry 120-character excerpts; photos load only on request |

## 2. System context (C4 level 1)

```mermaid
flowchart LR
  public([Member of the public]) -- "reports a threat (tip)" --> gfs
  ranger([Ranger]) -- "reports, investigates, submits findings" --> gfs
  supervisor([Supervisor at a ranger post]) -- "reviews, flags duplicates, assigns, records outcome" --> gfs
  admin([Administrator]) -- "manages accounts" --> gfs
  gfs[["GFS system"]]
  gfs -- "map links" --> osm[(OpenStreetMap)]
```

## 3. Containers (C4 level 2)

```mermaid
flowchart TB
  supervisor([Supervisor]) --> web
  ranger([Ranger / Public]) --> android
  subgraph GFS system
    web["Supervisor web dashboard<br/>HTML, CSS, JavaScript modules<br/>(web/)"]
    android["Android app<br/>Kotlin, Room, WorkManager<br/>(later)"]
    api["Backend API: modular monolith<br/>Node.js, Express<br/>(backend/)"]
    db[("Database<br/>SQLite now, PostgreSQL in production")]
    files[("Photo storage<br/>local disk now, object storage later")]
  end
  web -- "JSON over HTTPS, /api/v1, bearer token" --> api
  android -- "JSON over HTTPS, /api/v1, bearer token" --> api
  api --> db
  api --> files
```

Both clients use **one shared REST API**. There is no separate backend per client (ADR-001 rejected
microservices with backends-for-frontends for a team of four in one semester).

## 4. Backend components (C4 level 3)

The backend is a **modular monolith**: one deployable process, split inside into modules that match
the business areas from Milestone 2.

```mermaid
flowchart LR
  subgraph backend [Backend process]
    direction LR
    identity["identity<br/>login, accounts, sectors"]
    incidents["incidents<br/>reports, location flags,<br/>duplicates, photos"]
    investigations["investigations<br/>assign, review, findings,<br/>status workflow"]
    sync["sync<br/>change feed for<br/>offline rangers"]
    news["news<br/>public homepage<br/>articles"]
    shared["shared<br/>errors, auth, idempotency,<br/>transactions"]
  end
  investigations --> incidents
  investigations --> identity
  sync --> incidents
  identity --> shared
  incidents --> shared
  investigations --> shared
  sync --> shared
  news --> shared
```

Rules between modules:

- A module talks to another module only through what that module exports (its repository or service),
  never by writing SQL against the other module's tables.
- Arrows point one way. `incidents` does not know `investigations` exists, so there are no cycles.
- `shared` holds technical building blocks only. It knows nothing about forests or incidents.

## 5. Layers inside each module

Every module has the same three layers. Dependencies point **inwards**, towards the business rules
(the dependency rule from Lecture 2).

```
  routes.js      HTTP adapter: reads the request, calls the service, writes the response.
      │          Knows Express. Knows nothing about SQL.
      ▼
  service.js     Business rules: validation, status workflow, access policy.
      │          Knows nothing about HTTP or SQL. Receives its repositories as parameters.
      ▼
  repository.js  Data access: the only place with SQL for this module's tables.
```

The wiring happens in one place, the **composition root** `backend/src/app.js`. It builds each
repository, passes it into the service that needs it, and passes each service into its routes. No
module creates its own dependencies, which is what makes them easy to test and replace.

## 6. What happens on one request

Example: a supervisor assigns a ranger to a case.

```mermaid
sequenceDiagram
  participant W as Web dashboard
  participant R as investigations/routes
  participant A as shared/auth
  participant I as shared/idempotency
  participant S as investigations/service
  participant Repo as repositories
  W->>R: POST /api/v1/incidents/{id}/assignments<br/>Authorization, Idempotency-Key, {rangerId, expectedVersion}
  R->>A: who is calling? role SUPERVISOR?
  R->>I: seen this key before? (replay if yes)
  R->>S: assign(supervisor, id, body)
  S->>Repo: load case, check post, version, workflow
  S->>Repo: update status (only if version unchanged), add history, create assignment
  S-->>R: {assignmentId, status, version}
  R-->>W: 201 Created
```

If another supervisor changed the case first, the version check fails and the API answers
`409 VERSION_CONFLICT`. The dashboard then reloads the case and tells the user.

## 7. Case workflow

All status rules live in one table, `backend/src/modules/investigations/workflow.js`, so the web and
Android clients cannot disagree about them.

```mermaid
stateDiagram-v2
  [*] --> REPORTED
  REPORTED --> ASSIGNED: assign (supervisor)
  ASSIGNED --> ASSIGNED: reassign (supervisor)
  ASSIGNED --> IN_PROGRESS: start (ranger)
  IN_PROGRESS --> FINDINGS_SUBMITTED: submit findings (ranger)
  FINDINGS_SUBMITTED --> CLOSED: close as CONFIRMED / NOT_CONFIRMED (supervisor)
  REPORTED --> CLOSED: dismiss after review (supervisor)
  REPORTED --> DUPLICATE: mark duplicate (supervisor)
```

## 8. Known limits

Say these honestly in the defence.

- SQLite and the in-process idempotency check assume one backend process. To run several instances,
  move to PostgreSQL with a unique constraint on `(user_id, key)`.
- No refresh tokens, and no rate limiting on sign-in or on account requests yet (ADR-0005).
- Photos are stored on local disk. Use S3-compatible object storage when deploying.

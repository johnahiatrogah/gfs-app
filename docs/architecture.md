# Architecture

This document describes the GFS system using the **C4 model** (Lecture 3): first the system in its
world (context), then the deployable parts (containers: the clients and one backend), then the modules
inside the backend (components). The backend is a **shared modular monolith**: one process, one
database, five modules with explicit boundaries ([ADR-0001](adr/0001-modular-monolith.md),
[ADR-0008](adr/0008-module-boundaries-and-shared-database.md)). Diagrams use Mermaid, which GitHub and VS Code (with the
recommended extension) draw automatically.

## 1. Quality goals that drive the design

These come from our Milestone 1 proposal. Every design decision below should trace back to one of them.

| Id | Quality attribute | Measurable target (M1) | Main design response |
|---|---|---|---|
| Q1 | Performance on slow networks | 20 report summaries load in < 10 s on 3G, in 19 of 20 tries | Small JSON pages (cursor pagination), gzip, no frontend framework |
| Q2 | Offline continuity | 20 reports + 10 drafts survive airplane mode and restart | Android app: Room database, drafts saved while typing (ADR-0009); the web dashboard keeps the app and last-seen cases offline (ADR-0007) |
| Q3 | Safe sync | 100 queued updates sync in < 60 s with zero duplicates or loss | `Idempotency-Key` on every write, Android outbox that stores the key with the write (ADR-0009), change feed with cursor, written in the same transaction as the change it describes |
| Q4 | Device responsiveness | Cached case detail opens in < 2 s on a 2 GB Android 10 phone | Android: cases read from the phone's database, not yet timed on a device; web: saved case page offline in ~33 ms |
| Q5 | Access control and privacy | All 20 defined unauthorised attempts are blocked | One token check for every request (`shared/auth.js`), role checks on each route, case-level access policy owned by the incidents module, reporter identity hidden from rangers |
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
  supervisor([Supervisor / Ranger / Local user / Admin]) --> web
  ranger([Ranger / Public]) --> android
  subgraph GFS system
    web["Web app<br/>HTML, CSS, JavaScript modules<br/>(web/)"]
    android["Android app<br/>Kotlin, Room, WorkManager<br/>(android/)"]
    backend["GFS backend :3000<br/>Node.js + Express, ONE process<br/>modular monolith (backend/src)"]
    db[("gfs.db<br/>one shared SQLite database")]
    files[("photo files")]
  end
  web -- "JSON over HTTPS, /api/v1, bearer token" --> backend
  android -- "JSON over HTTPS, /api/v1, bearer token" --> backend
  backend --> db
  backend --> files
```

Both clients use **one REST contract** (`/api/v1`, [openapi.yaml](api/openapi.yaml)) served by **one
shared backend**. The same process also serves the web app's files, so the browser needs no CORS.

Inside the Android app, screens read and write only the phone's database. A background job sends the queued
writes and fetches changes ([ADR-0009](adr/0009-offline-first-android-app.md), [code map](../android/README.md)).

## 4. Modules inside the backend (C4 level 3)

```mermaid
flowchart TB
  subgraph backend["GFS backend (one process)"]
    auth["shared/auth.js<br/>token check, role guards"]
    identity["identity<br/>sign-in, accounts, posts, sectors"]
    news["news<br/>homepage articles"]
    sync["sync<br/>change feed for offline rangers"]
    incidents["incidents<br/>reports, case status, history, photos"]
    investigations["investigations<br/>assign, review, ranger progress"]
  end
  db[("gfs.db")]
  auth -. "user(id)" .-> identity
  incidents -. "sector(id), user(id)" .-> identity
  investigations -. "user(id), rangersAtPost()" .-> identity
  investigations -. "record(), transition()" .-> incidents
  incidents -. "record()" .-> sync
  investigations -. "record()" .-> sync
  sync -. "lookup() when a ranger pulls" .-> incidents & investigations
  identity & news & sync & incidents & investigations --> db
```

Dotted arrows are calls to another module's **public api**: ordinary function calls in the same process.

### Who owns what

| Module | Tables it owns (in gfs.db) | Public api for other modules | Uses |
|---|---|---|---|
| identity | users, posts, sectors | `user(id)`, `sector(id)`, `rangersAtPost(postId)` | nothing |
| news | news | none | nothing |
| sync | change_log | `record(rangerIds, type, id, op)` | incidents, investigations: `lookup()` when a ranger pulls |
| incidents | incidents, case_history, photos | `record(id)`, `transition(id, change)`, `lookup(ids, viewer)` | identity, sync |
| investigations | assignments | `lookup(ids)` | identity, incidents, sync |
| (shared) | idempotency_keys | | |

### Rules that keep the monolith modular

A shared database makes it easy to reach into another module's tables. These rules stop that, and
[`test/api/architecture.test.js`](../backend/test/api/architecture.test.js) fails the build when the
first two are broken:

1. **A module's SQL uses only its own tables**, the ones in its own `schema.sql`.
2. **A module never `require()`s another module's files.** It gets the other module's `api` from the
   composition root ([`app.js`](../backend/src/app.js)), the only place that wires modules together.
3. **No foreign keys between modules.** Ids from another module (a reporter id, a sector id) are plain
   text, so a module can change its tables, or later be moved out into a service, without breaking the others.
4. **One owner per rule.** Only the incidents module changes a case's status, so the version check and the
   workflow table are applied in one place, whichever module asks.
5. `shared/` holds technical building blocks (database adapter, errors, auth, idempotency, cursors).
   It holds no business rules.

### Inside one module

Every module has the same shape (ADR-0004). Example: incidents.

```
  modules/incidents/
    index.js        builds the module: repository, service, routes; exports { api, routes }
    routes.js       HTTP adapter (/api/v1/...): roles, request -> service call
    service.js      business rules: reports, access, duplicates, status changes
    repository.js   the only file with SQL for this module's tables
    schema.sql      this module's tables
    access.js, validation.js, duplicates.js, views.js, workflow.js   pure rules, unit tested
```

Dependencies point **inwards** (Lecture 2): routes call the service; the service receives its repository
and the other modules' apis as parameters, so unit tests can pass fakes.

## 5. What happens on one request

Example: a supervisor assigns a ranger to a case.

```mermaid
sequenceDiagram
  participant W as Web app
  participant A as shared/auth.js
  participant ID as identity
  participant INV as investigations
  participant INC as incidents
  participant S as sync
  participant DB as gfs.db
  W->>A: POST /api/v1/incidents/{id}/assignments<br/>Authorization, Idempotency-Key, {rangerId, expectedVersion}
  A->>A: check token signature and expiry
  A->>ID: user(sub): still active?
  A->>INV: route: role SUPERVISOR? key seen before? (replay if yes)
  INV->>INC: record(id): case at my post?
  INV->>ID: user(rangerId): active ranger at this post?
  INV->>DB: BEGIN
  INV->>INC: transition(id, ASSIGN, expectedVersion)
  INC->>DB: version + workflow check, update case, add history
  INV->>DB: revoke previous assignment, insert new one
  INV->>S: record(rangers, ASSIGNMENT / INCIDENT)
  S->>DB: insert change_log rows
  INV->>DB: COMMIT
  INV-->>W: 201 {assignmentId, status, version}
```

Everything between `BEGIN` and `COMMIT` is one SQLite transaction across three modules. If another
supervisor changed the case first, `transition()` throws `409 VERSION_CONFLICT`, the transaction rolls
back, and nothing is written: no assignment, no feed entry. The web app reloads the case. If the
phone's connection drops and it retries, the `Idempotency-Key` returns the first answer instead of
assigning twice.

## 6. Case workflow

All status rules live in one table, [`modules/incidents/workflow.js`](../backend/src/modules/incidents/workflow.js),
in the module that owns the case, so the web and Android clients (and the other modules) cannot disagree about them.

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

## 7. Failure behaviour

| What fails | What the user sees |
|---|---|
| The backend process | Everything stops for both clients. The web app keeps working from its saved copy (ADR-0007) and the Android app from its local database; restart the process. |
| One request (a bug, a bad input) | That request gets an error with a `{ code, message }` body; the error handler keeps the process running. |
| The database is busy for more than 5 s | `503 TEMPORARILY_UNAVAILABLE`; the client retries with the same `Idempotency-Key`. |
| A write fails half way | Nothing is saved: every write is one transaction, across modules. |

## 8. Known limits

Say these honestly in the defence.

- One process: a crash stops both clients, and the modules cannot be scaled separately. When measured
  load says one module (most likely sync) needs to scale on its own, move it out behind its public api
  (ADR-0008, "Review when").
- SQLite and the in-process idempotency reservation assume one backend instance. To run several,
  move to PostgreSQL with a unique constraint on `(user_id, key)`.
- One HS256 secret signs tokens. In production use RS256 with the private key held only by the identity module's host.
- No refresh tokens. Sign-in and sign-up are rate limited in memory (`shared/rateLimit.js`); several backend instances would need a shared store such as Redis.
- Photos are stored on local disk. Use S3-compatible object storage when deploying.

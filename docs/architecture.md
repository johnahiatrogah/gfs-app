# Architecture

This document describes the GFS system using the **C4 model** (Lecture 3): first the system in its
world (context), then the deployable parts (containers: the clients, the API gateway and five services), then the inside of one service (components).
The decision to split the backend into microservices is [ADR-0008](adr/0008-microservices-with-api-gateway.md); it replaced the modular monolith of ADR-0001.
Diagrams use Mermaid, which GitHub and VS Code (with the recommended extension) draw automatically.

## 1. Quality goals that drive the design

These come from our Milestone 1 proposal. Every design decision below should trace back to one of them.

| Id | Quality attribute | Measurable target (M1) | Main design response |
|---|---|---|---|
| Q1 | Performance on slow networks | 20 report summaries load in < 10 s on 3G, in 19 of 20 tries | Small JSON pages (cursor pagination), gzip, no frontend framework |
| Q2 | Offline continuity | 20 reports + 10 drafts survive airplane mode and restart | Android local database (later); the web dashboard keeps the app and last-seen cases offline (ADR-0007) |
| Q3 | Safe sync | 100 queued updates sync in < 60 s with zero duplicates or loss | `Idempotency-Key` on every write, change feed with cursor, outbox to the sync service, idempotent receivers |
| Q4 | Device responsiveness | Cached case detail opens in < 2 s on a 2 GB Android 10 phone | Android cache (later); web: saved case page offline in ~33 ms |
| Q5 | Access control and privacy | All 20 defined unauthorised attempts are blocked | Token check once at the gateway, role checks in each service, case-level access policy owned by the incidents service, reporter identity hidden from rangers |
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
  supervisor([Supervisor / Admin]) --> web
  ranger([Ranger / Public]) --> android
  subgraph GFS system
    web["Web dashboard<br/>HTML, CSS, JavaScript modules<br/>(web/)"]
    android["Android app<br/>Kotlin<br/>(later)"]
    gateway["API gateway :3000<br/>routing, token check, dashboard files<br/>(backend/src/gateway)"]
    identity["identity :3001<br/>sign-in, accounts, posts, sectors"]
    incidents["incidents :3002<br/>reports, case status, history, photos"]
    investigations["investigations :3003<br/>assign, review, ranger progress"]
    sync["sync :3004<br/>change feed for offline rangers"]
    news["news :3005<br/>homepage articles"]
    idb[("identity.db")]
    incdb[("incidents.db<br/>+ photo files")]
    invdb[("investigations.db")]
    sdb[("sync.db")]
    ndb[("news.db")]
  end
  web -- "JSON over HTTPS, /api/v1, bearer token" --> gateway
  android -- "JSON over HTTPS, /api/v1, bearer token" --> gateway
  gateway --> identity & incidents & investigations & sync & news
  identity --> idb
  incidents --> incdb
  investigations --> invdb
  sync --> sdb
  news --> ndb
  incidents -. "sector, reporter" .-> identity
  investigations -. "ranger" .-> identity
  investigations -. "status change" .-> incidents
  sync -. "current records (batch)" .-> incidents & investigations
  incidents == "outbox messages" ==> sync
  investigations == "outbox messages" ==> sync
```

Solid arrows: requests from clients through the gateway. Dotted arrows: synchronous internal calls
(`/internal/...`). Thick arrows: "record changed for ranger X" messages, delivered from an outbox.

Both clients still use **one REST contract** (`/api/v1`, [openapi.yaml](api/openapi.yaml)). They talk
only to the gateway and do not know how many services are behind it. The routing table is
[`gateway/routes.js`](../backend/src/gateway/routes.js).

### Who owns what

| Service | Owns | Asks other services for |
|---|---|---|
| identity | users, posts, sectors, password hashes; issues tokens | nothing |
| incidents | incidents, case status and workflow, history, photos; the case access rule | identity: sector's post, reporter name and contact |
| investigations | assignments; supervisor review and ranger progress | identity: ranger details; incidents: the case, status changes |
| sync | per-ranger change feed | incidents and investigations: current records, once per page |
| news | news articles | nothing |

Rules between services:

- **Database per service.** No service opens another service's database file. Ids from other services
  (a reporter id, a sector id) are stored as plain text, not foreign keys.
- **One owner per rule.** Only the incidents service changes a case's status, so the version check and the
  workflow table are applied in one place, whichever service asks.
- **No awaits inside a transaction.** A service first asks the others what it needs, then writes its own
  data in one short local transaction, then sends its outbox messages.
- `lib/` holds technical building blocks shared as code (errors, idempotency, outbox, the service
  skeleton). It holds no business rules and no data.

## 4. Components inside one service (C4 level 3)

Every service has the same shape. Example: the incidents service.

```
  services/incidents/
    index.js           composition root: opens incidents.db, builds the clients, wires everything (ADR-0004)
    routes.js          public HTTP adapter (/api/v1/...), reached through the gateway
    internalRoutes.js  HTTP adapter for other services (/internal/...)
    service.js         business rules: reports, access, duplicates, status changes
    repository.js      the only file with SQL for this service's tables
    schema.sql         this service's tables
    access.js, validation.js, duplicates.js, views.js, workflow.js   pure rules, unit tested
```

Dependencies still point **inwards** (Lecture 2): routes call the service; the service receives its
repository and its clients for other services as parameters, so unit tests can pass fakes.

## 5. What happens on one request

Example: a supervisor assigns a ranger to a case.

```mermaid
sequenceDiagram
  participant W as Web dashboard
  participant G as Gateway
  participant ID as identity
  participant INV as investigations
  participant INC as incidents
  participant S as sync
  W->>G: POST /api/v1/incidents/{id}/assignments<br/>Authorization, Idempotency-Key, {rangerId, expectedVersion}
  G->>G: check token signature and expiry
  G->>ID: GET /internal/users/{sub} (still active?)
  G->>INV: forward, with the user in X-GFS-User
  INV->>INV: role SUPERVISOR? key seen before? (replay if yes)
  INV->>INC: GET /internal/incidents/{id} (post?)
  INV->>ID: GET /internal/users/{rangerId} (active ranger at this post?)
  INV->>INC: POST /internal/incidents/{id}/transitions<br/>ASSIGN, expectedVersion, operation id
  INC->>INC: version + workflow check, update case, history (one transaction)
  INC-->>INV: {status ASSIGNED, version 2}
  INV->>INV: save assignment + outbox messages (one transaction)
  INV->>S: POST /internal/changes (outbox)
  INV-->>G: 201 {assignmentId, status, version}
  G-->>W: 201 Created
```

If another supervisor changed the case first, the incidents service answers `409 VERSION_CONFLICT`,
the investigations service passes it on unchanged and writes nothing. The dashboard reloads the case.
If the sync service is down, the assignment still succeeds; the outbox delivers the messages when sync
is back, and the sync service ignores any message it already has.

## 6. Case workflow

All status rules live in one table, [`services/incidents/workflow.js`](../backend/src/services/incidents/workflow.js),
in the service that owns the case, so the web and Android clients (and the other services) cannot disagree about them.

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

| Service down | What still works | What the user sees |
|---|---|---|
| identity | public homepage news; nothing that needs sign-in | 503 "Try again shortly" on signed-in pages |
| incidents | sign-in, news, account admin | 503 on report list and case pages |
| investigations | reporting, case reading, sync | 503 when assigning, reviewing or updating progress |
| sync | everything except the Android feed | phones get 503 and retry; changes wait in the outboxes, nothing is lost |
| news | everything except the homepage articles | the homepage shows its saved copy (ADR-0007) |
| gateway | nothing from outside | restart it: it has no data |

Internal calls time out after 5 s, so a slow service makes requests fail fast instead of piling up.

## 8. Known limits

Say these honestly in the defence.

- All services run on one computer and share one secret for tokens and one for internal calls. In
  production: one container per service, RS256 tokens (only identity holds the private key), and mutual TLS
  or a private network between services.
- SQLite per service and the in-process idempotency reservation assume one instance of each service.
  To run several instances of one service, move it to PostgreSQL with a unique constraint on `(user_id, key)`.
- The outbox is delivered over plain HTTP by the service itself. A message broker (for example RabbitMQ)
  would be the next step if more services need the same events.
- No refresh tokens, and no rate limiting on sign-in or on account requests yet (ADR-0005).
- Photos are stored on local disk by the incidents service. Use S3-compatible object storage when deploying.

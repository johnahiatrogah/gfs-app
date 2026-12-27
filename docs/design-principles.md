# Design principles in this codebase

This page shows **where** each principle from the course is applied, with links to the code, so you can
point at real examples in the defence and follow the same patterns when adding features.

## The short version

| Principle | One-line meaning | Best example here |
|---|---|---|
| **S**ingle Responsibility | A module has one reason to change | Each backend module splits into `routes.js` / `service.js` / `repository.js` |
| **O**pen/Closed | Add behaviour by adding code, not editing working code | The workflow table and the review-action map |
| **L**iskov Substitution | Any implementation of an interface can stand in for another | In-memory fakes replace SQLite, bcrypt and JWT in unit tests |
| **I**nterface Segregation | Depend only on the methods you use | Routes get one service; `gfsApi` needs only `{ request, blob }` |
| **D**ependency Inversion | Business rules depend on abstractions; details are injected | `backend/src/app.js` and `web/js/main.js` composition roots |

## Backend

### S: Single Responsibility

Each module has three layers, and each layer has one job (see [architecture §4](architecture.md#inside-one-module)):

| File | Its one job | It must not |
|---|---|---|
| [`incidents/routes.js`](../backend/src/modules/incidents/routes.js) | Turn HTTP requests into service calls | contain rules or SQL |
| [`incidents/service.js`](../backend/src/modules/incidents/service.js) | Apply the business rules | know about Express or SQL |
| [`incidents/repository.js`](../backend/src/modules/incidents/repository.js) | Read and write the incident tables | make decisions |

Inside the incidents module, the rules are split further so each piece can change on its own:

- [`validation.js`](../backend/src/modules/incidents/validation.js): what a valid report is, and the location flag (OK / WEAK / MISSING).
- [`duplicates.js`](../backend/src/modules/incidents/duplicates.js): what counts as a possible duplicate (1 km, 7 days).
- [`access.js`](../backend/src/modules/incidents/access.js): who may see a case (Q5).
- [`views.js`](../backend/src/modules/incidents/views.js): the JSON shape clients receive.
- [`photoStore.js`](../backend/src/modules/incidents/photoStore.js): where photo bytes are kept.

If the lecturer asks "what changes if the duplicate radius becomes 500 m?", the answer is one constant in
one file.

### O: Open/Closed

- **Workflow as data.** [`incidents/workflow.js`](../backend/src/modules/incidents/workflow.js)
  is a table of allowed status moves. `applyTransition()` in the service reads the table and never
  mentions a specific status. A new step (for example `ESCALATE`) is a new row, not a new `if`.
- **Review actions as a map (Strategy pattern).** `REVIEW_ACTIONS` in
  [`investigations/service.js`](../backend/src/modules/investigations/service.js) has one function per
  supervisor decision (`DUPLICATE`, `CLOSED`). `review()` looks the action up and runs it; adding one
  does not change `review()`.
- **Sync record types.** `stateOf` in [`sync/service.js`](../backend/src/modules/sync/service.js) maps
  each record type to the function that builds its state.

### L: Liskov Substitution

Any object with the same methods and the same behaviour can replace another:

- [`test/fakes/inMemoryUsers.js`](../backend/test/fakes/inMemoryUsers.js) replaces the SQLite identity
  repository, bcrypt and JWT. The identity service runs unchanged on them in
  [`test/unit/identity.service.test.js`](../backend/test/unit/identity.service.test.js).
- `{ inTransaction: (fn) => fn }` can replace the SQLite transaction runner in unit tests.
- Another module's public api (for example `identity: { sector, user }` in
  [`incidents/index.js`](../backend/src/modules/incidents/index.js)) can be replaced by an object
  that returns fixed answers, so a module's service can be tested without the other modules.

The rule to keep: a fake must behave like the real thing (for example, `findByEmail` is
case-insensitive in both). A fake that behaves differently breaks substitution and gives false
confidence.

### I: Interface Segregation

- Each route file receives only what it uses: `syncRoutes({ sync })` cannot reach the identity module.
- Each module exposes a small public `api`, not its whole service: identity offers `user`, `sector` and
  `rangersAtPost`; the password and token functions stay inside the module.
- The token check needs one function to find a user, so [`app.js`](../backend/src/app.js) passes
  `identity.api` (whose `user(id)` is all it calls) to [`shared/auth.js`](../backend/src/shared/auth.js).
- Services list their dependencies at the top of the file in a comment, so you can see the "interface"
  they expect.

### D: Dependency Inversion

The business rules do not import infrastructure libraries. They receive small interfaces:

| Service needs | Interface | Real implementation | Where it is chosen |
|---|---|---|---|
| Check passwords | `{ hash, verify }` | bcrypt, [`identity/security.js`](../backend/src/modules/identity/security.js) | [`identity/index.js`](../backend/src/modules/identity/index.js) |
| Issue tokens | `{ issue, verify }` | JWT, [`identity/security.js`](../backend/src/modules/identity/security.js) | `identity/index.js` |
| Save photos | `{ save, pathOf }` | local disk, [`photoStore.js`](../backend/src/modules/incidents/photoStore.js) | `incidents/index.js` |
| All-or-nothing writes | `{ inTransaction }` | SQLite, [`shared/db.js`](../backend/src/shared/db.js) | [`app.js`](../backend/src/app.js) |
| Remember retried writes | `{ find, reserve, complete, release }` | SQLite, [`shared/idempotency.js`](../backend/src/shared/idempotency.js) | `app.js` |
| Use another module | its public `api` | that module's `index.js` | `app.js` passes `modules` to each module |

[`app.js`](../backend/src/app.js) is the **composition root**: the only file that creates the modules and
connects them, and each module's `index.js` picks the real implementations for that module. Moving to
PostgreSQL or object storage changes the adapter and where it is chosen, nothing else
([ADR-0004](adr/0004-layers-and-dependency-injection.md)).

### Other patterns used

| Pattern | Where | Why |
|---|---|---|
| Repository | every `repository.js` | Hide SQL behind domain-named functions |
| Factory functions | `incidentService({...})`, `createHttpClient({...})` | Build objects with their dependencies |
| Decorator | `res.json` wrapper in [`shared/idempotency.js`](../backend/src/shared/idempotency.js) | Save the response on its way out without changing handlers |
| Optimistic concurrency | `expectedVersion` + `updateStatus(... WHERE version = ?)` | Two supervisors cannot overwrite each other |
| Idempotency key | [`shared/idempotency.js`](../backend/src/shared/idempotency.js) | Q3: a retried request is applied once |
| Keyset pagination | `listForPost` in the incident repository | Q1: fast, stable pages |
| Modular monolith | [`app.js`](../backend/src/app.js), each `modules/<name>/index.js` | One process and one database, split into modules with a public `api` each (ADR-0008) |
| Facade | each module's `api` in its `index.js` | Other modules see a few functions, not the module's service, repository or tables |
| Table ownership | each `modules/<name>/schema.sql`, checked by [`architecture.test.js`](../backend/test/api/architecture.test.js) | A module can change its tables without breaking the others, even in one shared database |
| Unit of work | `commitAssignment`, `commitProgress`, `commitReview` in [`investigations/service.js`](../backend/src/modules/investigations/service.js) | Q3: a write across modules (status, assignment, sync feed) commits all at once or not at all |
| Middleware | [`shared/auth.js`](../backend/src/shared/auth.js) | Check tokens once for every request, then role guards per route (Q5) |

## Web dashboard

The dashboard follows the same ideas without a framework ([ADR-0003](adr/0003-web-dashboard-plain-js.md)).

```
web/
  sw.js                   service worker: offline copies, network first (ADR-0007)
web/js/
  main.js                 composition root: creates everything and connects it
  api/httpClient.js       transport: URLs, headers, tokens, idempotency keys, errors
  api/gfsApi.js           one function per endpoint the dashboard uses
  app/session.js          who is signed in (sessionStorage)
  app/router.js           which screen to show for the URL (#/incidents/inc_1)
  app/sectorDirectory.js  sector names, loaded once
  app/connectivity.js     offline banner ("showing information saved at …")
  domain/caseRules.js     which actions to offer for a case status
  ui/html.js              safe HTML templates (escapes everything)
  ui/format.js            labels, dates, coordinates (pure functions)
  ui/components.js        badges, messages, select options
  views/loginView.js      sign-in screen
  views/incidentListView.js   report list with filters
  views/caseTemplates.js  case page markup (pure)
  views/caseView.js       case page behaviour (loading, clicks, API calls)
  views/registerView.js   staff sign-up (account request)
  views/adminUsersView.js admin: approve requests, deactivate accounts
  views/homeView.js       public homepage with latest news
  views/newsTemplates.js  news card markup (pure), shared by homepage and admin
  views/adminNewsView.js  admin: publish, edit, delete news
```

| Principle | Where |
|---|---|
| S | Transport ([`httpClient.js`](../web/js/api/httpClient.js)) is separate from endpoints ([`gfsApi.js`](../web/js/api/gfsApi.js)). Case markup ([`caseTemplates.js`](../web/js/views/caseTemplates.js)) is separate from case behaviour ([`caseView.js`](../web/js/views/caseView.js)). |
| O | A new screen is a new entry in the `routes` list in [`main.js`](../web/js/main.js), including who may see it (`roles`); [`router.js`](../web/js/app/router.js) does not change. The sign-up, admin, homepage and news screens were added this way. |
| S | The service worker only decides *where an answer comes from*; views don't know whether they got live or saved data. The banner is its own module. |
| L | Tests replace `fetch`, `sessionStorage` and the HTTP client with fakes ([`web/test/`](../web/test/)). |
| I | `gfsApi` needs only `{ request, blob }`; views get only `api`, `sectors` and (for the list) `router.go`. |
| D | Views never call `fetch` or read `sessionStorage`; [`main.js`](../web/js/main.js) injects them. |

**Security by construction.** All markup goes through the `html` tag in
[`ui/html.js`](../web/js/ui/html.js), which escapes every inserted value, and `mount()` refuses plain
strings. Public tips are untrusted input, so this protects supervisors from script injection (Q5).

**The server stays the authority.** [`domain/caseRules.js`](../web/js/domain/caseRules.js) only decides
which buttons to show. The backend workflow still rejects anything invalid, so a stale page cannot break
the rules.

## Android app

| Principle | Where |
|---|---|
| S | [`SyncEngine`](../android/core/src/main/kotlin/gh/gfs/core/SyncEngine.kt) decides *what* to send; [`SyncScheduler`](../android/app/src/main/kotlin/gh/gfs/app/sync/SyncWorker.kt) decides *when*. |
| O | A new kind of queued write is a new `OutboxKind` with its own request; the retry, conflict and ordering rules stay the same. |
| L | [`InMemoryLocalStore`](../android/core/src/main/kotlin/gh/gfs/core/InMemoryLocalStore.kt) replaces Room and `FakeServer` replaces the backend in tests. |
| I | [`LocalStore`](../android/core/src/main/kotlin/gh/gfs/core/LocalStore.kt) is what the sync engine needs; `LocalQueries` is what the screens need. |
| D | `core` has no Android code. It defines the interfaces; `app` implements them, and [`AppContainer`](../android/app/src/main/kotlin/gh/gfs/app/AppContainer.kt) connects them. |

Pattern: **transactional outbox**. A report and the writes that will deliver it are saved in one transaction,
so there is never a report that the app forgot to send.

## Checklist for new code

1. Which module does it belong to? Put rules in its service, SQL in its repository, HTTP in its routes.
2. Does the service need something new (an email sender, a map service)? Define the small interface it
   needs, write the adapter in `shared/` or the module, and inject it from the module's `index.js`.
   If it needs data from another module, call that module's public `api` (add a function there if
   needed). Never query its tables or `require()` its files: `architecture.test.js` will fail.

3. Is it a new case status or supervisor action? Add a row to `workflow.js` and an entry to
   `REVIEW_ACTIONS`, and update the state diagram in `architecture.md`.
4. Is it a new dashboard screen? Write a view with `show({ params, query })` and register its route in `main.js`.
5. Write the unit test with fakes first, then one API test.

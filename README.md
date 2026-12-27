# GFS App: Ghana Forest Security

CPEN 421 (Mobile and Web Software Design and Architecture), Ghana Software Challenge, Group 17.

Illegal mining (galamsey), illegal logging and forest fires are often seen first by people who live near a
forest reserve or by rangers on patrol. GFS lets them **report a threat**, lets **supervisors** at a ranger
post review and assign it, and lets **rangers** investigate and record findings, even on slow or missing
mobile data. All data in this repository is synthetic.

| Client | Users | Status |
|---|---|---|
| **Web app** (`web/`) | Supervisors, rangers, local users and admins: one sign-in page, each role gets its own page | Building now |
| **Android app** (`android/`) | Members of the public and rangers: offline reports with photos, sync, cases | First version |
| Shared REST API (`backend/`) | Both clients | Building now |

## Architecture in one picture

```
 ┌──────────────────────┐        ┌──────────────────────┐
 │ Web app              │        │ Android app          │
 │ HTML + CSS + JS      │        │ Kotlin, offline-first│
 └──────────┬───────────┘        └──────────┬───────────┘
            │  HTTPS, JSON, /api/v1          │
            └───────────────┬────────────────┘
 ┌──────────────────────────▼──────────────────────────────┐
 │  GFS backend :3000   one Node.js process (Express)      │
 │  ┌──────────┐ ┌──────┐ ┌──────┐ ┌──────────┐ ┌───────┐  │
 │  │ identity │ │ news │ │ sync │ │incidents │ │investi│  │  modules, each with
 │  │          │ │      │ │      │ │          │ │gations│  │  routes / service /
 │  └──────────┘ └──────┘ └──────┘ └──────────┘ └───────┘  │  repository and a
 └──────────────────────────┬──────────────────────────────┘  public api
                     ┌──────▼──────┐
                     │   gfs.db    │  one shared SQLite database;
                     └─────────────┘  each module owns its own tables
```

Why this shape: [ADR-0001](docs/adr/0001-modular-monolith.md) (a shared modular monolith) and
[ADR-0008](docs/adr/0008-module-boundaries-and-shared-database.md) (module boundaries, one database, checked by tests). The full description, with C4 diagrams, is
in [docs/architecture.md](docs/architecture.md).

## Documentation

Start here, in this order:

1. [Getting started in VS Code](docs/getting-started.md): clone, install, run, test.
2. [Architecture](docs/architecture.md): context, containers, modules, layers, request flow.
3. [Design principles in this codebase](docs/design-principles.md): where each SOLID principle and
   pattern is applied, with file links. Read this before changing code.
4. [Architecture decisions (ADRs)](docs/adr/): why we chose what we chose.
5. [API contract](docs/api/openapi.yaml) (OpenAPI 3) and the [API guide](docs/api/README.md).
6. [Android app](android/README.md): run it on an emulator or phone, tests, code map.
7. [Contributing](CONTRIBUTING.md): branches, commits, pull requests, definition of done.

## Repository layout

```
backend/     Shared REST API: modular monolith (Node.js + Express + SQLite), one folder per module
web/         Supervisor dashboard (plain HTML/CSS/JS, ES modules, no build step)
android/     Offline-first Android app (Kotlin): core = rules and sync, app = screens and storage
docs/        Architecture, ADRs, API contract, guides
.github/     CI workflow and pull request template
.vscode/     Recommended extensions and launch settings
```

## Quick start

Needs Node.js 22 or newer. Full steps are in [docs/getting-started.md](docs/getting-started.md).

```bash
cd backend
npm install
npm test
npm start          # API at http://localhost:3000/api/v1, dashboard at http://localhost:3000/
```

## Team

Group 17. Lecturer: Gifty Osei.

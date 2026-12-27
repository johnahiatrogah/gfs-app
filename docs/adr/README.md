# Architecture Decision Records (ADRs)

An ADR records one important decision: the situation, what we chose, what we rejected and what it costs
us. We write one whenever a choice would be expensive to undo (Lecture 5). ADRs are never edited after
they are accepted. If we change our mind, we write a new ADR that **supersedes** the old one.

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-modular-monolith.md) | Shared modular monolith backend with one REST API | Accepted |
| [0002](0002-backend-stack.md) | Node.js, Express and SQLite for the backend | Accepted |
| [0003](0003-web-dashboard-plain-js.md) | Supervisor dashboard in plain JavaScript modules, no framework | Accepted |
| [0004](0004-layers-and-dependency-injection.md) | Routes, service, repository layers wired in one composition root | Accepted |
| [0005](0005-staff-sign-up-with-approval.md) | Staff sign up on the dashboard, an administrator approves | Accepted |
| [0006](0006-public-homepage-and-news.md) | Public homepage with news written by admins | Accepted |
| [0007](0007-offline-first-dashboard.md) | Offline-first dashboard: saved reads, no queued decisions | Accepted |
| [0008](0008-module-boundaries-and-shared-database.md) | Module boundaries: a public api per module, one shared database, checked by tests | Accepted |
| [0009](0009-offline-first-android-app.md) | Offline-first Android app: one local database and an outbox | Accepted |
| [0010](0010-update-prompt-in-the-android-app.md) | The Android app offers its own updates, from our backend | Accepted |

To add one, copy [template.md](template.md), give it the next number, and add it to this table in the
same pull request as the code it explains.

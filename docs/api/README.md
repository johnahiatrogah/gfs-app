# API guide

The full contract is [openapi.yaml](openapi.yaml) (OpenAPI 3). Open it in VS Code with the OpenAPI
extension for a browsable view. This page explains the conventions every endpoint follows.

Base URL: `http://localhost:3000/api/v1` during development.

## Conventions

| Convention | Rule | Why |
|---|---|---|
| Resources | Plural nouns: `/incidents`, `/incidents/{id}/assignments` | REST style (Lecture 4) |
| Auth | `Authorization: Bearer <token>` from `POST /auth/login` on every call | Stateless server |
| Errors | Always `{ "code": "VERSION_CONFLICT", "message": "..." }` | One error shape for both clients |
| Safe retries | Every write needs an `Idempotency-Key` header (a UUID). Sending the same key again replays the first answer | Q3: no duplicates on weak networks |
| Concurrency | Every case change sends `expectedVersion`. A stale version gets `409 VERSION_CONFLICT` | Two supervisors cannot overwrite each other |
| Pagination | `?limit=20&cursor=...`; the response has `nextCursor` (null on the last page) | Q1: small pages on 3G |
| Privacy | Out-of-scope cases answer `404`, not `403` | Nobody can probe which ids exist (Q5) |

## Status codes used

| Code | Meaning in GFS |
|---|---|
| 200 / 201 | Done / created |
| 400 | Validation failed (`VALIDATION_FAILED`, `IDEMPOTENCY_KEY_REQUIRED`, `MALFORMED_JSON`) |
| 401 | Not signed in or token expired (`UNAUTHENTICATED`) |
| 403 | Signed in, but your role cannot do this (`FORBIDDEN`), the account is waiting for approval (`ACCOUNT_PENDING`), the role picked at sign-in is not the account's (`ROLE_MISMATCH`), or the current password is wrong (`WRONG_PASSWORD`) |
| 404 | Not found, or not yours to see |
| 409 | `VERSION_CONFLICT`, `INVALID_TRANSITION`, `IDEMPOTENCY_KEY_REUSED`, `EMAIL_TAKEN`, `NOT_PENDING`, `LAST_SUPERVISOR` (a post must keep one active supervisor) |
| 413 | Photo larger than 5 MB |
| 429 | `RATE_LIMITED`: too many sign-in attempts (10 per 15 min per address and email) or sign-ups (20 per hour per address); wait for `Retry-After` seconds |
| 503 | The database was busy (`TEMPORARILY_UNAVAILABLE`); retry later |

## All endpoints, by module (ADR-0008)

Clients call every endpoint on the one backend (`/api/v1`). Each endpoint belongs to one module, which
defines it in its `routes.js` (`backend/src/modules/<name>/routes.js`). 40 operations in all; the list below and
[openapi.yaml](openapi.yaml) match the code exactly. "Key" marks writes that need an `Idempotency-Key`.

### Identity module (accounts, sign-in, posts, sectors)

| Method and path | Who | What |
|---|---|---|
| `POST /auth/login` | anyone | Sign in; optional `role` must match the account (`403 ROLE_MISMATCH`) |
| `POST /auth/register` | anyone | Local user creates an account and is signed in |
| `POST /auth/account-requests` | anyone | Supervisor or ranger asks for an account (locked until approved). Supervisors pick their post; rangers do not |
| `GET /posts` | anyone | Ranger posts, for the sign-up form |
| `GET /sectors` | signed in | Forest sectors and their posts |
| `GET /me` | signed in | My profile |
| `PATCH /me` | signed in | Change my name (and contact, local users only) |
| `PUT /me/password` | signed in | Change my password (safe to retry) |
| `GET /admin/users` | admin | All accounts, pending requests first |
| `POST /admin/users` | admin | Create an account |
| `GET /admin/users/{id}` | admin | One account |
| `PATCH /admin/users/{id}` | admin | Approve, activate or deactivate `{ active }`; approving a ranger with no post needs `postId` |
| `DELETE /admin/users/{id}` | admin | Reject a pending request |
| `GET /ranger-requests` | supervisor | Ranger sign-up requests with no post yet |
| `POST /ranger-requests/{id}/approve` | supervisor | Approve a ranger into my post |
| `DELETE /ranger-requests/{id}` | supervisor | Reject a ranger request |

### Incidents module (reports, cases, photos)

| Method and path | Who | What |
|---|---|---|
| `POST /incidents` | ranger, local user | New report or tip (Key) |
| `GET /incidents` | supervisor | Cases at my post, filters `status`, `threatType`, `locationFlag`, paged |
| `GET /incidents/stats` | supervisor | Counts for my post by status, threat, position quality |
| `GET /incidents/{id}` | supervisor, involved ranger | Case detail with history, photos, assignment |
| `GET /incidents/{id}/history` | supervisor, involved ranger | History only |
| `GET /incidents/{id}/possible-duplicates` | supervisor | Nearby open cases of the same threat |
| `GET /incidents/{id}/photos` | supervisor, involved ranger | Photo list (no bytes) |
| `POST /incidents/{id}/photos` | the reporter | Attach a photo, multipart, max 5 MB (Key) |
| `GET /incidents/{id}/photos/{photoId}` | supervisor, involved ranger | Photo bytes |
| `GET /me/reports` | ranger, local user | My reports, paged |
| `GET /me/reports/{id}` | the reporter | One of my reports (local users see progress words only) |

### Investigations module (assignments, review, progress)

| Method and path | Who | What |
|---|---|---|
| `GET /rangers` | supervisor | Active rangers at my post |
| `POST /incidents/{id}/assignments` | supervisor | Assign or reassign `{ rangerId, expectedVersion }` (Key) |
| `GET /incidents/{id}/assignments` | supervisor | Every assignment the case has had |
| `PATCH /incidents/{id}` | supervisor | Mark duplicate, dismiss or close with outcome `{ status, expectedVersion, ... }` (Key) |
| `GET /me/assignments` | ranger | My current assignments with a case summary |
| `GET /assignments/{id}` | assigned ranger, supervisor | One assignment |
| `PATCH /assignments/{id}` | assigned ranger | Start, or submit findings `{ status, expectedVersion, findings? }` (Key) |

### Sync module (offline rangers)

| Method and path | Who | What |
|---|---|---|
| `GET /sync?cursor=` | ranger | Changes since my last cursor: `{ changes, nextCursor, hasMore }` |

### News module (homepage)

| Method and path | Who | What |
|---|---|---|
| `GET /news` | anyone | Latest articles, paged |
| `GET /news/{id}` | anyone | One article |
| `POST /admin/news` | admin | Publish |
| `PUT /admin/news/{id}` | admin | Edit |
| `DELETE /admin/news/{id}` | admin | Delete |

Not part of the public API: `GET /health` (is the backend up and its database usable?). Modules call
each other through in-process functions, not HTTP (see [architecture.md](../architecture.md)).

Try them by hand with [requests.http](requests.http).

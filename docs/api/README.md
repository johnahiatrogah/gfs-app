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
| 403 | Signed in, but your role cannot do this (`FORBIDDEN`), or the account is waiting for approval (`ACCOUNT_PENDING`) |
| 404 | Not found, or not yours to see |
| 409 | `VERSION_CONFLICT`, `INVALID_TRANSITION`, `IDEMPOTENCY_KEY_REUSED`, `EMAIL_TAKEN`, `NOT_PENDING` |
| 413 | Photo larger than 5 MB |

## Endpoints the dashboard uses

| Feature | Request |
|---|---|
| Sign in | `POST /auth/login` (pending accounts get `403 ACCOUNT_PENDING`) |
| Request an account (no sign-in) | `GET /posts`, then `POST /auth/account-requests` `{ name, email, password, role, postId }` |
| Homepage news (no sign-in) | `GET /news?limit=6&cursor=` |
| Admin: publish, edit, delete news | `POST /admin/news`, `PUT /admin/news/{id}`, `DELETE /admin/news/{id}` |
| Admin: list, approve, deactivate, reject | `GET /admin/users`, `PATCH /admin/users/{id}` `{ active }`, `DELETE /admin/users/{id}` |
| Sector names | `GET /sectors` |
| Report list with filters | `GET /incidents?status=&threatType=&locationFlag=&cursor=` |
| Case detail | `GET /incidents/{id}` |
| Photos (on demand) | `GET /incidents/{id}/photos/{photoId}` |
| Possible duplicates | `GET /incidents/{id}/possible-duplicates` |
| Rangers to assign | `GET /rangers` |
| Assign / reassign | `POST /incidents/{id}/assignments` `{ rangerId, expectedVersion }` |
| Mark duplicate | `PATCH /incidents/{id}` `{ status: "DUPLICATE", duplicateOf, expectedVersion }` |
| Dismiss / record outcome | `PATCH /incidents/{id}` `{ status: "CLOSED", outcome, note?, expectedVersion }` |

Try them by hand with [requests.http](requests.http).

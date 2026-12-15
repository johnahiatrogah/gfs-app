# Web: GFS web app (supervisors, rangers, local users, admins)

Plain HTML, CSS and JavaScript modules, no framework and no build step
([ADR-0003](../docs/adr/0003-web-dashboard-plain-js.md)). The backend serves this folder, so run it with
`cd ../backend && npm start` and open <http://localhost:3000/>.

## Features

| Feature | Screen | API |
|---|---|---|
| Public homepage: what GFS does, Sign in / Sign up at the top right, latest news | `#/` | `GET /news` |
| Sign in as Supervisor, Ranger, Local user or Admin. The server checks the choice (403 ROLE_MISMATCH), then each role opens its own page: `#/incidents`, `#/ranger`, `#/my-tips`, `#/admin/users` | `#/login` | `POST /auth/login` with `role` |
| Sign up: local users start at once; supervisor or ranger requests stay locked until approved | `#/register` | `POST /auth/register`, `GET /posts`, `POST /auth/account-requests` |
| Ranger: cases assigned to me (start, submit findings), report a threat, my reports | `#/ranger` | `GET /me/assignments`, `PATCH /assignments/{id}`, `POST /incidents`, `GET /me/reports` |
| Local user: send a tip (area required, GPS optional), follow its progress | `#/my-tips` | `GET /sectors`, `POST /incidents`, `GET /me/reports` |
| Admin: approve or reject requests, deactivate accounts | `#/admin/users` | `GET/PATCH/DELETE /admin/users` |
| Admin: publish, edit and delete homepage news | `#/admin/news` | `POST/PUT/DELETE /admin/news` |
| Report list for your post, filter by status, threat and position quality, load more | `#/incidents` | `GET /incidents` |
| Case details, map link, reporter (public tips), history | `#/incidents/{id}` | `GET /incidents/{id}` |
| Photos, loaded only when asked (saves data) | case page | `GET /incidents/{id}/photos/{photoId}` |
| Possible duplicates and "mark as duplicate" | case page (Reported) | `GET .../possible-duplicates`, `PATCH /incidents/{id}` |
| Assign or reassign a ranger | case page (Reported, Assigned) | `GET /rangers`, `POST /incidents/{id}/assignments` |
| Dismiss a false tip with a reason | case page (Reported) | `PATCH /incidents/{id}` |
| Record the outcome after findings | case page (Findings submitted) | `PATCH /incidents/{id}` |

### Offline (ADR-0007)

After one visit, the homepage, the report list and any case you opened keep working with no connection.
A yellow banner says when the information was saved. Decisions (assign, duplicate, close) need a
connection: offline they say "nothing was saved". Signing out deletes saved case data from the computer.

![Homepage offline](../docs/images/offline-homepage.png)

If another supervisor changes a case while you are looking at it, your action is refused with
`409 VERSION_CONFLICT`; the page reloads the case and tells you.

How the code is organised and why: [docs/design-principles.md](../docs/design-principles.md#web-dashboard).

## Commands

| Command | What it does |
|---|---|
| `npm install` | Installs esbuild (used only by the build) |
| `npm test` | Unit tests with Node's built-in runner and fakes, no browser needed |
| `npm run build` | Bundles the modules into `dist/` for production (Q1: one script file instead of 20), and copies `sw.js` |

![Homepage](../docs/images/homepage.png)
![Sign in](../docs/images/sign-in.png)
![Report list](../docs/images/dashboard-list.png)
![Case page](../docs/images/dashboard-case.png)
![Request an account](../docs/images/register.png)
![Admin accounts screen](../docs/images/admin-accounts.png)
![Admin news screen](../docs/images/admin-news.png)

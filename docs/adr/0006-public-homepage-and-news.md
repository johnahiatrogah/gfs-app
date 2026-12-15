# ADR-0006: Public homepage with news written by admins

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Group 17

## Context
The team wants a public homepage in front of the dashboard: what GFS is, Sign in and Sign up at the top
right, and the latest news on lands and natural resources, galamsey and issues in mining areas. The page
must stay light on 3G (Q1, data budget) and must not let untrusted text run in the browser.

## Options considered
1. **News written in GFS by admins.** A `news` module (repository, service, routes) and an admin screen.
   Sample articles are seeded and clearly labelled.
2. **Live feed pulled from outside news sites (RSS).** Always current, but the server depends on other
   sites being up, we must respect their copyright and terms, and we cannot check what appears on a page
   that represents a forestry service.
3. **Hard-coded news in the HTML.** Simplest, but every update needs a developer and a redeploy.

## Decision
Option 1. Admins post a headline, summary, full text, category (Galamsey and mining, Lands and natural
resources, Forests, Communities) and an optional source name and link, so real reporting is credited and
linked rather than copied. Option 2 can be added later as a second source behind the same `news`
service without changing the homepage.

- `GET /news` is public, newest first, 6 per page with a cursor. It is sent with `Cache-Control:
  public, no-cache` and an ETag, so repeat visits cost a small 304 when nothing changed.
- `POST /admin/news`, `PUT /admin/news/{id}`, `DELETE /admin/news/{id}` are for admins only.
- Source links must be `http` or `https` (checked on the server and again in the template), so a
  `javascript:` link cannot be stored or rendered.
- The homepage is route `#/`; `#/login` and `#/register` are unchanged. Signed-in users see
  "Open the dashboard" instead of Sign in / Sign up.

## Consequences
- Good: one more module that follows the same layers; news can be managed without code changes.
- Good: Q1 still met with the larger bundle: 20/20 under 10 s, median 6.4 s, 17 KB (2026-12-15).
- Bad: someone has to keep the news current. Sample articles must be replaced before any public demo.

## Review when
The team wants automatic news; then add an RSS source with an allow-list of feeds and admin review.

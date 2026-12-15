# ADR-0007: Offline-first dashboard: saved reads, no queued decisions

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Group 17

## Context
Ranger posts lose connectivity, and the team wants the web app to keep working offline: the homepage
should still show, and a supervisor should still be able to read the reports and cases they had open.
Shared computers at posts mean saved case data must not be left for the next person. Q1 (fast on 3G)
must still hold.

## Options considered
1. **Service worker, network first, saved copy as backup; writes need a connection.** Online behaviour
   is unchanged. Offline, the last saved answer is shown with a banner giving the time it was saved.
2. **Same, plus a queue of supervisor decisions** (assign, mark duplicate, close) sent when the
   connection returns.
3. **Cache first** (show saved data even when online, refresh in the background). Fastest repeat
   loads, but supervisors could act on stale cases while online.

## Decision
Option 1.

- `web/sw.js` keeps three caches: the app itself (`gfs-shell`), public answers (`gfs-public`: homepage
  news, ranger posts) and signed-in answers (`gfs-data`: report list, case pages, sectors, rangers,
  duplicate suggestions). Sign-in, admin screens and photos are never saved.
- Every saved answer is stamped with the time it was saved. The HTTP client reports it, and
  `web/js/app/connectivity.js` shows "You're offline. Showing information saved on this device at …".
- On sign-out, and on every sign-in, the page tells the service worker to delete `gfs-data`, so the
  next person at a shared computer cannot read cases (Q5, Act 843). Public news is kept, so the homepage
  still works offline.

**Why decisions are not queued (option 2).** A supervisor's decision depends on the case as it is now.
Offline, another supervisor may already have assigned or closed it. The server would reject the queued
write with `409 VERSION_CONFLICT` hours later, after the supervisor has moved on believing it was
done; or worse, a reassignment could pull a ranger off a case they are already walking to. Supervisors
work at a post with intermittent rather than absent connectivity, so a clear "nothing was saved, try
again" is safer than a silent queue. Offline *writes* belong in the Android app, where rangers create
reports and findings in the forest: those are new records, which the Idempotency-Key makes safe to
retry (Q2, Q3).

## Consequences
- Good: homepage, report list and opened cases work with no connection; offline case pages open in
  about 33 ms (median of 20, `backend/scripts/measure-offline.js`).
- Good: Q1 unchanged, 20/20 under 10 s, median 6.4 s (the service worker registers after the page loads).
- Bad: only what was opened while online is available offline. A case never opened shows "not saved on
  this device yet".
- Bad: service workers need HTTPS in production (localhost is allowed for development).

## Review when
Supervisors report that they regularly need to make decisions during long outages; then add a queue
with an explicit "pending, will send when online" list and conflict review on reconnect.

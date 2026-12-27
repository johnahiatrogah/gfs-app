# ADR-0009: Offline-first Android app with one local database and an outbox

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Group 17

## Context
Rangers and members of the public report threats from places with weak or no signal. The app must keep
20 cases and 10 drafts through airplane mode and a restart (Q2), send 100 queued updates with no loss or
duplicates (Q3), open a saved case in under 2 s on a 2 GB Android 10 phone (Q4), and keep case data
private (Q5). Mobile data is paid for by the person reporting.

## Options considered
1. **Online first, retry on failure.** Least code. A report written without a signal is lost when Android closes the app.
2. **The web app installed on the phone (PWA).** One codebase. Background sync is not reliable on every
   browser, and ADR-0007 already decided that the web app does not queue writes.
3. **Native Kotlin app, local database first.** Screens read and write only the phone's database; a
   background job exchanges changes with the server. More code, and the phone and server can disagree for a while.

## Decision
We chose option 3.

- **Kotlin, Jetpack Compose, Room, WorkManager.** WorkManager waits for a connection and survives restarts.
- **Automatic sync, by asking.** An open app fetches changes when it opens, when the connection returns and every
  10 seconds; a closed app about every 15 minutes, the shortest Android allows. An empty sync is under 1 KB. Push
  messages would be faster but need Google Play services.
- **Outbox.** Sending a report saves it and queues its writes in one transaction. Each write gets its
  `Idempotency-Key` when it is queued, so a retry after a lost reply is recognised by the server.
- **Photos are separate writes** after the report, up to 3, shrunk to 1280 px on the phone. A photo that
  fails never holds back the report.
- **Two Gradle modules.** `core` is plain Kotlin (rules, outbox, sync engine, HTTP) with no Android code,
  so Q3 is tested in seconds on any computer. `app` holds Android details and plugs into core's interfaces.
- **One database file per account.** On a shared phone, one person never sees or sends another's reports.
  Signing out removes saved cases and keeps that person's own drafts.
- **No Google Play services.** Position comes from the phone's own GPS, which works without mobile data.

## Consequences
- Good: every screen works offline; core rules are tested without a phone.
- Bad: an update can conflict (`409 VERSION_CONFLICT`). The app keeps the ranger's text, fetches the
  latest case and asks them to send again; it never overwrites silently.
- Bad: the access token lasts one hour and there is no refresh token. After that the app still works
  offline, but nothing is sent until the person signs in again.
- Bad: the local database is protected by Android's app sandbox and phone encryption, not by a key of its own.

## Review when
Rangers in a trial lose more than 1 in 100 updates to conflicts, or sign-in expiry delays reports by more
than a day: then add refresh tokens to the identity module.

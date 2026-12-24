# ADR-0005: Staff sign up on the dashboard, an administrator approves

- **Status:** Accepted. Amended 2026-12-23: rangers no longer choose a post when they sign up; a supervisor approves them into their own post, or an admin chooses the post when approving. Supervisors still pick their post.
- **Date:** 2026-12-15
- **Deciders:** Group 17

## Context
Until now only seeded demo accounts could use the dashboard. The team wants new supervisors and rangers
to be able to register. A supervisor can assign rangers and sees who sent each public tip, so an account
is a key to private data. Q5 requires every defined unauthorised attempt to be blocked.

## Options considered
1. **Sign up, admin approves.** Anyone can request a supervisor or ranger account for a ranger post. The
   account is created locked and cannot sign in until an administrator approves it.
2. **Admin creates every account.** No sign-up page. Secure, but new staff must contact an admin outside
   the system.
3. **Open sign-up.** Instant access as a supervisor. Strangers could read reporter identities, so it
   fails Q5.

## Decision
Option 1 (chosen by the team on 2026-12-15).

- `POST /auth/account-requests` creates a user with `pending = 1, active = 0`. Only `RANGER` and
  `SUPERVISOR` can be requested; admins are never self-service. No token is returned.
- Signing in to a pending account returns `403 ACCOUNT_PENDING`, but only after the password is checked,
  so the endpoint does not reveal which emails have requested accounts.
- `GET /posts` lists ranger posts for the form without signing in (post names are not sensitive).
- Admins approve with `PATCH /admin/users/{id} {active: true}` and reject with `DELETE /admin/users/{id}`
  (only pending requests can be deleted; real accounts are deactivated so case history keeps names).
- The dashboard has a sign-up page (`#/register`) and an admin screen (`#/admin/users`). Admins land on
  the admin screen and cannot open case pages, matching the backend rule that admins manage accounts,
  not case content.

## Consequences
- Good: self-service registration without weakening access control; a visible admin workflow for the demo.
- Bad: the request endpoint is open to anyone, so it could be spammed. The next step is a rate limit per
  IP address and an email check before the request reaches the admin.
- A small migration in `backend/src/db/connection.js` adds the `pending` column to existing databases.

## Review when
The number of posts grows enough that one administrator cannot keep up; then let a post's supervisor
approve rangers for their own post.

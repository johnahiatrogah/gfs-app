# ADR-0010: The Android app offers its own updates, from our backend

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Group 17

## Context
The app is installed from an APK file, not from a store. Nobody tells people about a new version, so they stay on old
ones and miss fixes. Phones may be offline for days, and mobile data costs money.

## Options considered
1. **Google Play in-app updates.** Google shows the prompt and installs. Only works for apps installed from Play.
2. **GitHub releases.** Free hosting. Phones then depend on a second server.
3. **Our own backend offers the newest APK.** One server the phone already knows. We host an 8 MB file.

## Decision
We chose option 3.

- **Publishing is copying one file** into `backend/app-releases/`. The version is in the file name, so there is no second
  file to keep in step. `GET /api/v1/app/latest` says what is newest; `GET /api/v1/app/versions/{code}` sends it.
- **The app asks when it comes on screen with a connection.** It never waits for the answer. The prompt only appears on
  the home and sign-in screens, says how large the download is, and "Later" hides it for a day.
- **Android installs it, not we.** The app checks that the file is complete, is this app and is newer, then opens Android's
  installer. Android refuses a file that is not signed with the same key as the installed app, so a fake server
  cannot replace the app.

## Consequences
- Good: a fix reaches phones the next time the app is opened. Drafts and unsent reports are kept by an update.
- Bad: the person confirms in Android's installer, and the first time must allow GFS to install apps.
- Bad: losing the signing key means everyone has to uninstall and lose unsent reports. Keep a backup of it.

## Review when
The app goes on Google Play. Play forbids apps that update themselves: remove this and use option 1.

# GFS Android app

One app for **members of the public** (send tips, follow them) and **rangers** (report, investigate assigned
cases, submit findings). It works without a signal: everything is saved on the phone first and sent when
there is a connection. Why it is built this way: [ADR-0009](../docs/adr/0009-offline-first-android-app.md).

![Sign in, my reports, writing a report, cases and one case](../docs/images/android-app.png)

## What works now

- Sign in as a ranger or local user, or create a local-user account.
- Write a report offline: threat, description, up to 3 photos, position, sector, landmark. Drafts save themselves.
- **Photos:** take one with the camera or upload ones already on the phone. They are shrunk before sending.
- **Automatic sync:** new cases and status changes arrive when the app opens, when the connection returns and every
  10 seconds while it is on screen; about every 15 minutes when it is closed. Tapping the sync label is only a backup.
- Reports go out by themselves when the connection returns, each exactly once, and show their status.
- Rangers read assigned cases offline, start an investigation and submit findings.
- The look (colours, shapes, icons, the forest drawing) lives in `ui/Theme.kt`, `ui/Icons.kt` and `ui/Components.kt`; the
  screens only use those parts. The font is Plus Jakarta Sans, free under the Open Font License.

Not built yet: photos of a case on the ranger's phone, a map of cases, status notifications, ranger account requests
(use the website), changing the observed time.

## Run it on Windows

You need [Android Studio](https://developer.android.com/studio). It brings Java and the Android SDK.

1. Start the backend in VS Code's terminal:

   ```powershell
   cd backend
   npm install
   npm start
   ```

2. In Android Studio choose **Open** and pick the `android` folder (not the whole repository). Wait for the first
   sync; it downloads the libraries.
3. Pick an emulator (**Device Manager**, then **Add**; Android 10 with 2 GB of memory matches our M1 phone) and press **Run**.
4. Sign in with `kofi@gfs.test` / `Passw0rd!` (ranger) or `yaa@gfs.test` / `Passw0rd!` (local user).

### On a real phone

Connect the phone by USB with USB debugging on, then either:

- run `adb reverse tcp:3000 tcp:3000` and set **Server address** on the sign-in screen to `http://localhost:3000`, or
- put the phone and computer on the same Wi-Fi and use the computer's address, for example `http://192.168.1.20:3000`
  (`ipconfig` shows it; allow Node.js through the Windows firewall when asked).

The server address box and plain HTTP exist only in the debug build. A release build talks HTTPS only, to
the address in `gfsApiUrl` in [`gradle.properties`](gradle.properties).

No Android Studio? Every pull request builds the app: open the pull request's **Checks**, then **CI**, and download
`gfs-app-debug-apk`.

### Fast build for a phone

Android runs a debug build slowly on purpose. To judge speed on a real phone, use the `trial` build: full speed, the same server
address box, and it installs over a debug build made on the same computer.

```powershell
.\gradlew.bat :app:assembleTrial
```

The file is `app/build/outputs/apk/trial/app-trial.apk`.

### Send an update to phones

When the app comes on screen, it asks the backend for a newer version and shows **Update available**. To publish one, raise
`versionCode`, build `trial` and copy the file into [`backend/app-releases/`](../backend/app-releases/README.md)
([ADR-0010](../docs/adr/0010-update-prompt-in-the-android-app.md)). To see the prompt again after **Later**, tap your initials.

### What automatic sync costs

An empty check is 624 bytes (measured against the backend, without network overhead): about 0.25 MB for an hour with
the app on screen, and about 60 KB a day in the background.

### Try it offline

1. Sign in, then turn on airplane mode.
2. Write a report with a photo and press **Send report**. It says "Waiting to send".
3. Close the app fully and open it again: the report is still there.
4. Turn airplane mode off. The report goes out and shows "Reported", and a supervisor sees it on the dashboard.

## Tests

From the `android` folder in PowerShell (use `./gradlew` on Mac and Linux):

```powershell
.\gradlew.bat :core:test
.\gradlew.bat :app:testDebugUnitTest
```

No phone or emulator is needed. To include the end-to-end tests, start the backend and set
`$env:GFS_API_URL = "http://localhost:3000"` first.

| Test | Shows |
|---|---|
| `core` `SyncEngineTest` | Q3: 100 queued reports on a network that loses 30% of requests and 30% of replies: none lost, none doubled |
| `core` `HttpGfsApiIntegrationTest` | The same against the real backend, with every report sent twice |
| `app` `RoomLocalStoreTest` | Q2: 20 cases, 10 drafts and the queue survive closing and opening the database |
| `app` `PhotoFilesTest` | Photos are shrunk; the person's own file is not touched |
| `app` `LiveSyncTest` | Automatic sync starts with the connection, repeats, never runs twice at once and survives a failure |
| `app` `AppUpdatesTest` | Finding, postponing and downloading a newer version; a broken or wrong file is never installed |
| `app` `AppFlowTest` | The whole app on a simulated Android 10 phone: sign in, report offline, reconnect, investigate |

Q4 (a saved case opens in under 2 s on a 2 GB phone) must still be timed on a real phone or emulator.

## Where things are

```
core/                 plain Kotlin, no Android
  Model, Validation     what a report is, and when it can be sent
  ReportService         what the screens can do: save a draft, send, start work, submit findings
  LocalStore            what the phone must remember (interface)
  SyncEngine            send the outbox in order, then fetch changes
  Api, HttpGfsApi       the REST contract (interface) and its OkHttp implementation
app/                  Android
  AppContainer          composition root: creates and connects everything
  data/                 Room database (implements LocalStore), signed-in session
  device/               photos and GPS
  sync/                 background job: when to sync
  update/               finds, downloads and hands over a newer version of the app
  ui/                   one file per screen (Compose)
```

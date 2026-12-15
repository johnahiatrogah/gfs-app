# Getting started in VS Code

This guide takes you from nothing to a running dashboard. It takes about 10 minutes.

## 1. Install the tools (once)

| Tool | Why | Check it works |
|---|---|---|
| [Git](https://git-scm.com/downloads) | Version control | `git --version` |
| [Node.js 22 or newer (LTS)](https://nodejs.org/) | Runs the backend and the tests | `node --version` |
| [VS Code](https://code.visualstudio.com/) | Editor | |

No C++ build tools are needed: the database is Node's built-in SQLite (`node:sqlite`), so
`npm install` downloads plain JavaScript only. Any Node.js 22 or 24 works; the latest LTS is best.

Every command in this guide works the same in PowerShell (Windows), Terminal (Mac) and bash (Linux).
Type them one line at a time.

## 2. Clone the repository into VS Code

1. Open VS Code. Press `Ctrl+Shift+P` (`Cmd+Shift+P` on Mac) and run **Git: Clone**.
2. Choose **Clone from GitHub**, sign in to GitHub when asked, and pick `gfs-app`.
3. Pick a folder, then click **Open** when VS Code asks.
4. VS Code shows a pop-up "This workspace has extension recommendations". Click **Install**. The list is
   in [`.vscode/extensions.json`](../.vscode/extensions.json) (ESLint, Mermaid diagrams, OpenAPI viewer,
   REST Client).

Command-line alternative:

```bash
git clone https://github.com/<your-username>/gfs-app.git
cd gfs-app
code .
```

## 3. Install and test

Open the terminal in VS Code (`` Ctrl+` ``). It opens in the `gfs-app` folder. Run:

```bash
cd backend
npm install
npm test
```

All tests should pass. Then the web dashboard's own tests:

```bash
cd ../web
npm install
npm test
```

## 4. Run the app

```bash
cd backend
npm start
```

This one command starts all six parts of the backend (ADR-0008), each in its own Node process: the API
gateway on port 3000 and the identity, incidents, investigations, sync and news services on ports 3001
to 3005. Every line in the terminal starts with the name of the part that printed it, for example
`[incidents] listening on ...`. Press `Ctrl+C` once to stop them all.

Open <http://localhost:3000/>. You see the public homepage with the latest news. Click **Sign in** at the
top right and use one of these accounts:

| Role | Email | Password | Ranger post |
|---|---|---|---|
| Supervisor | `supervisor.atewa@gfs.test` | `Passw0rd!` | Atewa |
| Supervisor | `supervisor.bia@gfs.test` | `Passw0rd!` | Bia |
| Ranger | `kofi@gfs.test`, `ama@gfs.test` | `Passw0rd!` | Atewa |
| Public | `yaa@gfs.test` | `Passw0rd!` | none |
| Admin | `admin@gfs.test` | `Passw0rd!` | none (approves account requests) |

To register a new supervisor or ranger, click **Request an account** on the sign-in page. The account
stays locked until you sign in as the admin and click **Approve** (ADR-0005).

The list is empty at first. To fill it with synthetic reports, leave the server running and in a second
terminal run:

```bash
cd backend
npm run demo-data
```

You can also press `F5` in VS Code and pick **Run backend**: this starts all services with the debugger
attached to each process, so breakpoints in `backend/src` work.

To restart only one service (for example after editing the news service), stop `npm start` and run the
others by hand, or in a second terminal run `npm run service -- news` while that port is free. To see
what happens when a service is down, run all services except one and use the app: see
`docs/architecture.md`, section 7.

### Production mode (what Q1 is measured on)

First bundle the dashboard into `web/dist`:

```bash
cd web
npm install
npm run build
cd ../backend
```

Then start the server with two settings. In PowerShell:

```powershell
$env:NODE_ENV = "production"
$env:JWT_SECRET = "change-me"
$env:INTERNAL_SECRET = "change-me-too"
npm start
```

On Mac or Linux: `NODE_ENV=production JWT_SECRET=change-me INTERNAL_SECRET=change-me-too npm start`. Close the terminal (or run
`Remove-Item Env:NODE_ENV` in PowerShell) to go back to development mode.

## 5. Try the API by hand

Open [`docs/api/requests.http`](api/requests.http) and click **Send Request** above each request (needs
the REST Client extension). It walks through sign in, list, assign and close.

## 6. Daily workflow

```bash
git checkout main                       # start from the latest main
git pull
git checkout -b feat/short-description  # one branch per change
# ...edit, then run npm test in backend/ and web/
git add -A
git commit -m "feat(web): short description"
git push -u origin feat/short-description
```

Then open a pull request on GitHub. The rules are in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Troubleshooting

| Problem | Fix |
|---|---|
| `npm install` shows `gyp ERR!` | You are on an old branch that still used `better-sqlite3`. Run `git pull`, delete the `backend/node_modules` folder, and run `npm install` again. |
| `No such built-in module: node:sqlite` | Your Node.js is older than 22.5. Install the current LTS from nodejs.org. |
| `npm start` fails in PowerShell with "running scripts is disabled" | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, then try again. |
| `EADDRINUSE: address already in use` | Another copy of the backend is running (ports 3000 to 3005). Stop it (`Ctrl+C` in its terminal). To move the gateway, in PowerShell `$env:PORT = "8080"` then `npm start`; services use `IDENTITY_PORT`, `INCIDENTS_PORT` and so on. |
| `503 TEMPORARILY_UNAVAILABLE` "not responding" | One service stopped. Look in the terminal for the line `[name] stopped`; `npm start` stops the others too, so start it again. |
| Signed in but list says "Your session expired" | The token lasts 1 hour. Sign in again. |
| The page still looks old after switching branches | Stop the server (`Ctrl+C`), run `git branch --show-current` to check the branch, start it again, then press `Ctrl+F5` in the browser. |
| The page shows old data or the yellow offline banner when you are online | The browser saved a copy for offline use (ADR-0007). Press `Ctrl+F5`. To reset fully: `F12` → **Application** → **Storage** → **Clear site data**. |
| Want a clean database | Stop the server and delete the `backend/data` folder. Each service recreates its own file (`identity.db`, `incidents.db`, ...) on the next start. An old `gfs.db` from before the split is no longer used; run `npm run demo-data` again. |

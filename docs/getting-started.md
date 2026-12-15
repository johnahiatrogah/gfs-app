# Getting started in VS Code

This guide takes you from nothing to a running dashboard. It takes about 10 minutes.

## 1. Install the tools (once)

| Tool | Why | Check it works |
|---|---|---|
| [Git](https://git-scm.com/downloads) | Version control | `git --version` |
| [Node.js 22 or newer (LTS)](https://nodejs.org/) | Runs the backend and the tests | `node --version` |
| [VS Code](https://code.visualstudio.com/) | Editor | |

Windows users: when the Node.js installer asks about "Tools for Native Modules", tick it. The database
library compiles a small native part if no prebuilt one matches your machine.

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

Open the terminal in VS Code (`` Ctrl+` ``) and run:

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

Open <http://localhost:3000/> and sign in as a supervisor:

| Role | Email | Password | Ranger post |
|---|---|---|---|
| Supervisor | `supervisor.atewa@gfs.test` | `Passw0rd!` | Atewa |
| Supervisor | `supervisor.bia@gfs.test` | `Passw0rd!` | Bia |
| Ranger | `kofi@gfs.test`, `ama@gfs.test` | `Passw0rd!` | Atewa |
| Public | `yaa@gfs.test` | `Passw0rd!` | none |

The list is empty at first. To fill it with synthetic reports, leave the server running and in a second
terminal run:

```bash
cd backend
npm run demo-data
```

You can also press `F5` in VS Code and pick **Run backend**: this starts the server with the debugger
attached, so breakpoints in `backend/src` work.

### Production mode (what Q1 is measured on)

```bash
cd web && npm install && npm run build      # bundles the dashboard into web/dist
cd ../backend
NODE_ENV=production JWT_SECRET=change-me npm start
```

PowerShell: `$env:NODE_ENV="production"; $env:JWT_SECRET="change-me"; npm start`.

## 5. Try the API by hand

Open [`docs/api/requests.http`](api/requests.http) and click **Send Request** above each request (needs
the REST Client extension). It walks through sign in, list, assign and close.

## 6. Daily workflow

```bash
git checkout main && git pull           # get the latest
git checkout -b feat/short-description  # one branch per change
# ...edit, then:
npm test                                # in backend/ and web/
git add -A && git commit -m "feat(web): short description"
git push -u origin feat/short-description
```

Then open a pull request on GitHub. The rules are in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Troubleshooting

| Problem | Fix |
|---|---|
| `npm install` fails on `better-sqlite3` | Install Node.js 22 or 24 (LTS). The database library needs 22 or newer. On Windows rerun the installer with "Tools for Native Modules" ticked. |
| `EADDRINUSE: address already in use :::3000` | Another server is running. Stop it, or run `PORT=3001 npm start` (PowerShell: `$env:PORT=3001; npm start`). |
| Signed in but list says "Your session expired" | The token lasts 1 hour. Sign in again. |
| Want a clean database | Stop the server and delete `backend/data/`. It is recreated on the next start. |

# ADR-0003: Supervisor dashboard in plain JavaScript modules, no framework

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Group 17

## Context
Supervisors at ranger posts may be on 3G. Q1 requires 20 report summaries in under 10 seconds on 3G and
the data budget is 100 KB for 20 summaries. The dashboard has five screens' worth of features (sign in,
list, case detail, duplicates, assign and close).

## Options considered
1. **Plain HTML, CSS and JavaScript ES modules**, served by the backend. About 30 KB of source.
2. **React (or Vue) single-page app** with a bundler. Richer ecosystem, but 40 to 150 KB of framework
   JavaScript before our own code, plus a build toolchain to learn and maintain.

## Decision
Option 1. We still apply the same structure a framework would push us towards: an API client layer,
a session store, one module per view, and pure formatting functions that we unit test.

### Update after measuring (2026-12-15)
Serving the 14 source modules separately took **10.3 s** on Chrome's "Slow 3G" profile and failed Q1:
with 2 s per round trip and 6 connections per host, the browser needed three waves of requests just
for the scripts. We kept the source modules for development and added one production step,
`npm run build` in `web/` (esbuild, a single dev dependency). It bundles the modules into one 17 KB file.
The backend serves `web/dist` when `NODE_ENV=production`. Result: **20/20 opens under 10 s, median 6.3 s,
12 KB transferred** (`backend/scripts/measure-q1.js`).

## Consequences
- Good: tiny download, fast first load on 3G, nothing to compile while developing, easy to read for the whole team.
- Cost: production needs `npm run build` before starting the server. Forgetting it means the old (or no) bundle is served.
- Bad: we write our own small rendering helpers and must escape every value we put in HTML ourselves
  (`web/js/ui/html.js` does this in one place).

## Review when
The dashboard grows past roughly ten screens, or we need offline support in the browser.

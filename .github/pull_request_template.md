## What this changes

<!-- One or two sentences. Link the issue or milestone requirement (Q1 to Q5, M1/M2 section). -->

## How it was tested

- [ ] `npm test` passes in `backend/`
- [ ] `npm test` passes in `web/`
- [ ] Tried it in the browser (say what you clicked)

## Design check

- [ ] No SQL outside a `repository.js`; no Express `req`/`res` inside a service
- [ ] New dependencies are passed in from the service's `index.js`, not created inside the module
- [ ] No service reads another service's database; new endpoints are added to `backend/src/gateway/routes.js`
- [ ] Docs updated: API contract / ADR / design-principles (say which, or "none needed")

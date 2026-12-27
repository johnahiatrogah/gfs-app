# Contributing

## Branches

- `main` always works: tests pass and the app runs. Nobody pushes to `main` directly.
- One branch per change, named `type/short-description`, for example `feat/assign-ranger`,
  `fix/list-pagination`, `docs/adr-0005`.

## Commits

We use [Conventional Commits](https://www.conventionalcommits.org/) so the history reads like a changelog:

```
feat(web): show possible duplicates on the case page
fix(incidents): reject observedAt in the future
docs(adr): add ADR-0005 for photo storage
test(investigations): cover reassignment conflict
refactor(identity): inject password hasher
```

Type is one of `feat`, `fix`, `docs`, `test`, `refactor`, `chore`. The scope is the module or folder.

## Pull requests

Keep each pull request small: one feature or fix, ideally under 400 changed lines. Fill in the template.
At least one teammate reviews before merging.

## Definition of done

A change is done when:

1. Tests cover the new behaviour and `npm test` passes in `backend/` and `web/` and, for the app, `./gradlew :core:test :app:testDebugUnitTest` in `android/` (CI checks all three).
2. The docs that describe it are updated in the same pull request: the API contract
   (`docs/api/openapi.yaml`) for any endpoint change, an ADR for any hard-to-undo decision, and
   `docs/design-principles.md` when you introduce a new pattern.
3. It follows the rules in [docs/architecture.md](docs/architecture.md#rules-that-keep-the-monolith-modular):
   no SQL outside repositories, no Express objects inside services, modules wired together only in
   `backend/src/app.js`, and no module touching another module's tables or files (call its public
   `api` instead, ADR-0008). `test/api/architecture.test.js` checks the last rule.
4. Every value shown in the dashboard goes through the escaping helpers in `web/js/ui/html.js`.

## Code style

- 2-space indentation, single quotes, semicolons (see `.editorconfig`).
- Name things after the forest domain (`incident`, `ranger`, `assignment`), not after technology.
- A comment explains **why**, not what. Point to the requirement (Q1 to Q5, M1 slide) when a rule
  comes from one.

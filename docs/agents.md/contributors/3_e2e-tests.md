## E2E Tests (Cypress)

### Writing E2E Tests
- E2E tests use the Cypress framework, Mocha for structure and Chai based assertions
- E2E tests should be written in TypeScript
- E2E files can be found in the `./cypress` directory
- Always prefer calling `PagePo`'s' `navTo` method rather than `goTo` when navigating from one page to another. The former simulates a user experience better as they click through the UI, whilst the later is a fresh reload which the user should never have to do.
- When improving an E2E test do not replace `PagePo` `navTo` with a `goTo`, investigate other ways to resolve the issue like waiting for pre or post navigation page element state. If no way can be found it might represent a genuine bug that should be raised.
- Keep selectors, DOM lookups and waits out of specs: put them in the page object (`cypress/e2e/po/`), and use the page objects that already exist (`ResourceTablePo`, dialogs such as `GenericDialog`, `PromptRemove` and `ModalWithCardPo`, action menus, the namespace picker)
  - Select by `data-testid`, not by CSS class, text or position (`first()`, `last()`, `eq()`)
  - Scope lookups with `within()` rather than walking the DOM with `closest()` / `find()`
  - A generic page object (e.g. the sortable table) holds no feature-specific methods: those go in that feature's page object
  - Bad - `cy.get('.dropdown-menu-collection')` in a spec
  - Good - a page object method that returns the action menu, used by the spec
- Each test sets up its own preconditions through the API (e.g. `cy.createRancherResource`), not by driving the UI. Only the test for that UI drives it
- Clean up what a test creates or changes in an `after` hook. After deleting a resource, poll until it returns 404 before the next test
- Never use a fixed `cy.wait(<ms>)`. Wait for a request alias or an element state, and use the timeout constants in `cypress/support/utils/timeouts.ts`, not literal numbers
- Keep `testIsolation` on. Fix shared state at its source rather than turning isolation off
- Tag `describe` blocks by where the test can run: `@jenkins` when it needs Jenkins-only credentials, `@prime` only when the feature is Prime-only (the tag removes it from community runs). Keep the tags when restructuring specs

#### Running E2E Tests

- Interactive mode: `yarn cy:e2e`
- Headless mode: `yarn cy:run`
- Run a specific spec file: `yarn cy:run --spec cypress/e2e/tests/<path-to-spec>.spec.ts`

##### Required Environment Variables

- `TEST_PASSWORD` - Password for login (or CATTLE_BOOTSTRAP_PASSWORD for setup tests)
- `TEST_BASE_URL` - Dashboard URL (defaults to https://localhost:8005)
- `TEST_USERNAME` - Username (defaults to admin)

##### Optional Environment Variables

- `TEST_SKIP` - Comma-separated test directories to skip (e.g., setup,extensions)
- `TEST_ONLY` - Comma-separated test directories to run exclusively
- `GREP_TAGS` - Filter tests by tags
- `CYPRESS_ALLOW_FILTERED_CATALOG_SKIP` - When `true`, chart tests may skip if a chart is hidden in the UI filtered catalog but present in the unfiltered index. When unset or not `true`, those tests fail.

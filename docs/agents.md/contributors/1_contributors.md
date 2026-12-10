## Getting Started

Please see the [Rancher UI Internal Documentation](https://extensions.rancher.io/internal/docs).

To get started, follow the `Getting Started` section.

## Project Information

- **Tech Stack:**
  - `Vue.js`: Framework
  - `Linting`: ESLint
  - `CSS`: SCSS should be used
  - `TypeScript`: Primary language for logic.
- **Code Style and Standards:**
  - `Language`: TypeScript is preferred for new code.
  - `Vue.js`:
    - Composition API components are preferred over Options API.
    - Large pages with lots of code and styles should be avoided by breaking the page up into smaller Vue components.
    - Place source tag above template above style.
    - style tag should contain `lang='scss' scoped`.
    - Only state that changes and drives the template goes in `data()` / `ref()`
      - A value derived from props or store state is a `computed`, not a `data` field set once
      - Static values (options lists, constants, a feature flag value read once, observers, throttled functions) are plain constants or instance fields, not reactive state
      - In the Composition API, pass a prop to a composable with `toRef`, not a `computed`
    - Shared or generic components (`shell/components/`, `pkg/rancher-components`, generic e2e page objects) must not hold a specific feature's or resource's types, logic, names or workarounds
      - Pass the specific part in from the caller (a prop, a slot, or type-map / product config), or fix the problem at its source (the resource, or the third-party package upstream)
      - Bad - a shared menu's `actionArgs` prop typed with the export feature's `TableActionContext`
      - Bad - a workaround for one resource type's data inside a generic display component
      - Good - a generic, e.g. `actionArgs?<T>(action: T, resources: unknown[])`
      - Good - the feature has its own props type that extends the shared one
  - `Linting`: Follow the ESLint configuration in the root.
  - `CSS`:
    - SCSS variables are in `shell/assets/styles/`.
  - `Accessibility`:
    - When code removes or replaces the element that has keyboard focus (deleting a tab, closing a row, a live update taking an item away), move focus to the element that takes its place. Never leave it on `<body>` (WCAG 2.4.3).
    - When the UI changes what the user is looking at without them acting (e.g. a live update removes the open view), announce it through an `aria-live` region so screen reader users know why it changed (WCAG 4.1.3).
- **File Structure:**
  - `creators/`: Tools for scaffolding new extensions.
    - Some generated files are also shown in full in `docusaurus/docs/extensions/` (e.g. `jest.config.js`, `svgTransform.js` and the `unit-tests.yml` workflow in `unit-testing.md`). When changing a file under `creators/extension/app/files/` or `creators/extension/pkg/files/`, update its copy in the docs too
  - `cypress/`: Cypress E2E test specifications.
  - `docs/`: Internal documentation source.
  - `docusaurus/`: Public documentation source.
    - Code examples in extension docs use the Composition API and TypeScript
    - Examples show only the code needed for the point being made: no calls to files or helpers the page doesn't show
  - `pkg/`: Internal Rancher UI extensions.
  - `scripts/`: Bash scripts used in build, test and github workflows
  - `shell/`: Core application logic, components, and pages.
  - `storybook/`: Component documentation source

When either created, editing, viewing or listing a kubernetes resource the following core components are used
- Listing resources
  - Root component
    - shell/pages/c/_cluster/_product/_resource/index.vue
  - shell/components/ResourceList/index.vue
    - This contains a generic component for the list's header
    - Then either a ResourceTable or a custom page for that specific resource type
      - custom components are either supplied via components in `shell/list` or externally via a UI Extension
- Create / Edit a resource, or Viewing a Resource
  - Root component
    - Create / Edit - shell/pages/c/_cluster/_product/_resource/create.vue
    - Viewing - shell/pages/c/_cluster/_product/_resource/_id.vue
  - shell/components/ResourceDetail/index.vue
    - Contains either
      - a totally custom page for that resource type and mode,
      - or a generic component for header, handling YAML or a custom component to show a form
    - custom components are either supplied via components in `shell/edit` (create/edit), `shell/detail` (detail) or externally via a UI Extension

## Fetching Resources

- Prefer the store's `findX` actions (`find`, `findAll`, `findPage`, etc) over dispatching `<store>/request`.
  - `findPage` can be used for any request that needs to use pagination args (page size, filters, sort). It's not just for requests to support lists.
  - By default `findX` actions cache the result and watch for changes (cache automatically updates).
    - A resource type only has one cache. Most calls replace its content.
      - This can cause concurrency issues: for example a list of pods gets its rows from `findPage`. If another component then calls `findAll` for pods, the pod cache containing a page is replaced with every pod and the list stops showing its page.
      - To avoid the cache
        - for `find` or `findPage` provide `transient: true`.
        - for other requests fall back to `<store>/request`.
        - in all cases the results aren't watched and won't update automatically.
    - A watch will ensure the cache is kept up to date with server-side changes (new, updated or deleted resources).
      - Sometimes this isn't needed, so provide `watch: false`.
- If a `<store>/request` action is used to fetch a kubernetes resource
  - the url can be calculated via the `<store>/urlFor` getter.
  - results are JSON and not instances of the Resource model. They can be manually converted via the `<store>/create` action (or `<store>/createMany` for an array).
- Avoid fetching all of a resource type that can scale to large numbers, especially clusters (`MANAGEMENT.CLUSTER`). Instead
  - for a dropdown, use `ResourceLabeledSelect` (`shell/components/form/ResourceLabeledSelect.vue`). With pagination enabled it requests one page at a time and doesn't persist results to the store. See `shell/components/form/SecretSelector.vue`, which filters secrets server-side by name, namespace and type via `paginatePageOptions`
  - if only the spread of possible options for a property in a resource is needed use the steve store's `fetchResourceSummary` action (e.g. `summaryField: 'metadata.name'`)
- A resource that's already loaded (settings, the current cluster, a known id) is read with the `byId` / `all` getters, not fetched again or found by filtering every resource of its type
  - Good - `getters['management/byId'](MANAGEMENT.SETTING, SETTING.SERVER_URL)`
  - Bad - `findAll` for settings, then `.find()` by id
- Getters are side-effect free: never commit a mutation from a getter
- In the Options API read store getters with `mapGetters`, not `this.$store.getters[...]`

## Translations, Internationalization and Localization

- Every user-facing string (labels, tab titles, buttons, placeholders, tooltips, `aria-label`s, errors) goes through the dashboard's translation process. No hard-coded English, including fallbacks such as `|| 'None'`
  - Add new keys to `en-us.yaml` only, not other locales
  - Strings with a count use `{count, plural, one {# item} other {# items}}`. `other` is required, otherwise `t()` throws and the string never renders. Add `=0 {No items}` when zero needs its own text
- Shell translations live in `shell/assets/translations/`. `en-us.yaml` is the source of truth.
- Built-in packages in `pkg/` (e.g. `aks`, `eks`, `gke`) have their own `l10n/` translation files. Strings used only by a package go in that package's files.
- A link in another locale must use the same URL, anchor and attributes (e.g. `target="_blank" rel="noopener nofollow"`) as `en-us.yaml`.
- When adding or changing a docs link, check that the page and its `#anchor` exist on the current docs site. The Rancher docs are built with Antora, so section anchors look like `#_section_title`, not `#section-title`.
- If a docs link changes, update any e2e test that asserts the URL (search `cypress/` for the old anchor).

## Code
- JS/Typescript
  - Avoid top-level `functions` in files that support inline methods
    - Good - JS/Typescript classes can have `private` methods
    - Good - Vue Options API components can use `methods`
  - Avoid small (< 5 lines) `functions` that are only called once
    - Good - include the logic inline in the calling function
    - Bad - a single use 3 line `function` called from a simple calling function
    - Exception - extracting is fine if it needs its own unit test, a name makes complex logic clearer, or the calling function is already complex
  - Avoid `any` and Typescript `as` notation if there is a suitable alternative
    - Bad - `const a = { .. } as MyInterface`
    - Good - `const a: MyInterface = { .. }`
    - Type a value from what already exists: a shared type in `shell/types`, or `ReturnType<typeof fn>`
    - For a union type, write a type guard rather than casting at each use
  - Avoid creating new Typescript Interfaces and Types if they exist already in `shell/types`
  - Keep a function in the file that needs it
    - If more than one file in a similar file structure needs it, put it in a util file close to them
    - Only truly global functions, called from many different places, go in a global utils file (e.g. `shell/utils/`)
    - Bad - starting a feature by adding its functions to a new `shell/utils/<feature>.ts`, or a package-wide `utils/` file, when each function has one or two callers
  - When a value is one of a fixed set of primitives (e.g. a Vue component prop), define the values as consts and derive the type from them
    - Good - `export const STATUSES = ['active', 'inactive', 'pending'] as const; export type Status = typeof STATUSES[number];`
    - Bad - the prop typed `'active' | 'inactive' | 'pending'`, with string literals in each caller
  - Use the existing constant instead of a string literal for resource types (`@shell/config/types`), stores (`STORE.CLUSTER`, `STORE.MANAGEMENT`), query params and modes (`_EDIT`, `@shell/config/query-params`), labels and annotations (`@shell/config/labels-annotations`), feature flags and product names
    - A string repeated in several files becomes a constant in the matching config file
  - Don't swallow errors (an empty `catch`, returning an empty list on failure): log the original error and rethrow it, or show it to the user
    - Keep the original error as `cause` so its stack isn't lost
    - An unknown or unsupported input (a rule name, a resource type) throws outside production rather than being skipped silently
    - Don't wrap a call in a `try` / `catch` that only rethrows
  - New names, types and docs say "extension", not "plugin" (the old name)
    - Good - `IExtension`, a variable named `extension`
    - Bad - `IPlugin` in new code
- Reuse
  - Before writing a helper, validator, constant, component or Cypress command, search for an existing one and use it. Ones often re-written by hand:
    - `isRancherPrime()` (rather than reading version data), `setLabel` / `setAnnotation`, `get` from `shell/utils`, `sha256` from `shell/utils/crypto`, the constants in `shell/utils/duration.ts`, the validators in `shell/utils/validators/formRules`, the `FormValidation` mixin
    - type map: `isAdminUser`
    - a resource's type display name: the model's `typeDisplay` getter
    - waiting on a resource: the model's `waitForState` / `waitForCondition` / `waitForTestFn` rather than a hand-written polling loop
    - pagination: `stevePaginationUtils`, the store's `paginationEnabled` getter
    - components: `RcButton` (`@components/RcButton`) rather than `<button type="button">`, `LabeledSelect`, `RichTranslation` for in-app links, existing slots such as `additional-sub-row`
    - Cypress: `getRancherResource`, `createRancherResource`, `deleteRancherResource`, `createE2EResourceName`, `waitForRancherResource`, `waitForResourceState`
    - Bad - a local `getByPath` function, or a raw `cy.request` for a Rancher resource
- Built-in extensions (`pkg/`)
  - Build a new built-in extension on the shell and extension APIs (`docusaurus/docs/extensions/api/`)
  - Keep its components, translations, routes and other extension-specific changes in the extension's own folder
    - A shell change is only for a generic extension point or API that any extension could use, never logic for one extension
- Lists
  - List columns should use a path in the resource itself, not a getter on its model
    - Lists use server-side pagination, so the server does the sorting and filtering. A model getter only exists in the browser
    - To sort or filter on a column the path must also be indexed server-side (see `docusaurus/docs/extensions/performance/scaling/lists.md` → Choosing fields to display, sort and filter on). For a custom resource add the field to the CRD's `additionalPrinterColumns` and reference it as `metadata.fields.<index>`
    - Bad - a `priority` model getter that returns `this.spec.priority ?? 0`, used as a column
    - Good - `priority` given a default in the CRD (`default: 0`), added to `additionalPrinterColumns` and the column references `metadata.fields.<index>`

## Node Dependencies

Dependencies are managed via `package.json` and `yarn` (Yarn Berry, pinned through the `packageManager` field and activated with Corepack)

- To install dependencies use `yarn install`. Every `.yarnrc.yml` sets `enableImmutableInstalls: true`, so this fails if the dependencies and versions listed in `package.json` are out of step with the `yarn.lock` file, rather than silently rewriting the lockfile. Never work around this by passing `--no-immutable`. The one exception is resolving merge conflicts in `yarn.lock` after a merge or rebase: an immutable install refuses a conflicted lockfile, so run `yarn install --no-immutable` to let Yarn resolve the conflict, then review the resulting `yarn.lock` diff before committing
- To add a dependency use `yarn add -E ...`
- To upgrade a dependency use `yarn up -E ...`
- Always pass `--exact` (`-E`). Without it `yarn add`/`yarn up` write a caret range, which breaks the rule that all dependencies are pinned to a specific patch version
- `yarn add` and `yarn up` are unaffected by `enableImmutableInstalls` and update `yarn.lock` as normal. Commit the resulting `yarn.lock` changes and review them carefully
- `npmMinimalAgeGate: 7d` means `yarn add`/`yarn up` will not resolve to a version published within the last 7 days, matching the Dependabot cooldown
- Declare a dependency in the package whose code imports it, not in the extension creator's template. Never import a package that's only a transitive dependency
  - Shell code: add it to both the root and `shell/package.json` at the same version, and update both `yarn.lock` files
- Add a dependency in the same change as the code that uses it
- Pin exact versions (no `^` or `~`) for dependencies, dev dependencies and `resolutions`. Pin GitHub actions and reusable workflows to a commit SHA
  - Peer dependencies are the exception: use a range whose floor is the lowest version the code works with, so consumers aren't forced onto one exact version
- Each `resolutions` entry needs a note of why it's there and when it can be removed
- Yarn runs `package.json` scripts through its own portable shell, which aborts with `Unbound variable "FOO"` when a script references an unset `$FOO`. Write `${FOO:-}` instead, unquoted, so an unset variable expands to no argument at all the way `sh` did. Quoting it as `"${FOO:-}"` passes an empty argument instead, which breaks scripts that branch on `[ $# -eq 1 ]`. Only scripts Yarn evaluates are affected; files under `./scripts/` still run under `bash`
- CI installs through the `install:ci` script (`corepack enable && yarn install --immutable`), which every workflow invokes as `npm run install:ci`. It is bootstrapped with `npm` rather than `yarn` because Yarn Berry refuses to run any script before `node_modules` exists. Change the install behaviour there, not in the workflows. The exceptions are the reusable workflows that extension repositories call (`build-extension-charts.yml`, `build-extension-catalog.yml`, `build-extensions-test.yml`, `create-pr-build-extension-charts.yml`) and the GitLab extension template, which install the calling extension's repository. It has no `install:ci` script and may still use Yarn Classic

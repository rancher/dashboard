## Node Dependencies

Dependencies are managed via `package.json` and `yarn` (Yarn Berry, pinned through the `packageManager` field and activated with Corepack)

- To install dependencies use `yarn install`. CI uses `yarn install --immutable`, which fails if the dependencies and versions listed in `package.json` are out of step with the `yarn.lock` file
- To add a dependency use `yarn add ...`
- To upgrade a dependency use `yarn up ...`
- Declare a dependency in the package whose code imports it, not in the extension creator's template. Never import a package that's only a transitive dependency
  - Shell code: add it to both the root and `shell/package.json` at the same version, and update both `yarn.lock` files
- Add a dependency in the same change as the code that uses it
- Pin exact versions (no `^` or `~`) for dependencies, dev dependencies and `resolutions`. Pin GitHub actions and reusable workflows to a commit SHA
  - Peer dependencies are the exception: use a range whose floor is the lowest version the code works with, so consumers aren't forced onto one exact version
- Each `resolutions` entry needs a note of why it's there and when it can be removed

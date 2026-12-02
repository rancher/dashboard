## Node Dependencies

Dependencies are managed via `package.json` and `yarn`

- To install dependencies use `yarn install`. This will fail if dependencies and versions listed in `package.json` are out of step with the `yarn.lock` file
- To add a dependency use `yarn run add:no-lock ...` instead of `yarn add`
- To upgrade a dependency use `yarn run upgrade:no-lock ...` instead of `yarn upgrade`
- Declare a dependency in the package whose code imports it (`shell/package.json` for shell code), not at the root and not in the extension creator's template. Never import a package that's only a transitive dependency
- Add a dependency in the same change as the code that uses it
- Pin exact versions (no `^` or `~`) for dependencies, dev dependencies, peer dependencies and `resolutions`. Pin GitHub actions and reusable workflows to a commit SHA
- Each `resolutions` entry needs a note of why it's there and when it can be removed
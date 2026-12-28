# Migrating to release-line Shell (Rancher 2.17)

From Rancher 2.17, `@rancher/shell` is versioned by Rancher line (`217.x.y` is Rancher 2.17), and Rancher checks a new chart annotation, `catalog.cattle.io/ui-shell-version`, to decide whether an extension can load. The background is in [Versioning and compatibility](./versioning.mdx). This page is what you need to do.

**The deadline is Rancher 2.20.** Extensions built against Shell 3.x keep loading on Rancher 2.17, 2.18 and 2.19 with no change. From 2.20 they don't.

## Check your extension

Look at `rancher.annotations` in each `pkg/<extension>/package.json` (or in the published chart's annotations):

| Your extension carries | Rancher 2.10 – 2.16 | Rancher 2.17 – 2.19 | Rancher 2.20 onwards |
| --- | --- | --- | --- |
| `ui-extensions-version: ">= 3.0.0 < 4.0.0"` only | Loads | Loads (treated as `>= 217.0.0 < 220.0.0`) | **Refused** |
| `ui-extensions-version` with a range that never included 3.x (e.g. `< 3.0.0`) | Per that range | **Refused**, needs rebuilding | **Refused** |
| Neither annotation | Refused | **Refused** | **Refused** |
| `ui-shell-version: ">= 217.0.0 < 220.0.0"` and `ui-extensions-version: ">= 217.0.0 < 220.0.0"` (what the 2.17 creators writes) | Refused, as it was built for a newer Shell | Loads | Refused, as the range ends before `220.0.0`. Move it on with [`--update <line>`](#moving-to-a-new-rancher-line) |

If your extension is in the first row and only has to run on Rancher 2.19 or earlier, you don't need to do anything yet. Otherwise, rebuild it for a release line.

## Moving onto Rancher 2.17

Run the 2.17 creators package with `--update 2.17` from the root of your development app, on a clean git tree:

```sh
npm init @rancher/extension@rancher-2.17 -- --update 2.17
```

This works once Rancher 2.17 is released, when the `release-2.17` branch and the `rancher-2.17` npm tag exist. Before that it stops with an error and changes nothing.

This:

- rewrites `catalog.cattle.io/rancher-version`, `catalog.cattle.io/ui-shell-version` and `catalog.cattle.io/ui-extensions-version` on every extension under `pkg/` to the 2.17 ranges. Other annotations are left alone
- repins the reusable `rancher/dashboard` workflows in `.github/workflows/` to the head of `release-2.17`
- pins `@rancher/shell` to the version published under `rancher-2.17`, and runs `yarn install`
- moves an extension still built with Vue CLI (webpack) onto Vite, see [Building with Vite](#building-with-vite)

Apart from removing build config the creators generated, it doesn't overwrite any file you own. Review the result with `git diff`, go through [Building with Vite](#building-with-vite), then build, test and release your extension as usual.

:::warning
Use `--update 2.17`, not a plain `--update`. Without a line, `--update` repins `@rancher/shell` and moves the build to Vite, but leaves your annotations as they are. An extension built against Shell 217 but still declaring `ui-extensions-version: ">= 3.0.0 < 4.0.0"` would be accepted by Rancher 2.16 and then fail in the browser.
:::

The extension then only loads on Rancher 2.17 to 2.19. If you still need to support 2.16 or earlier, keep releasing a version built against Shell 3.x for those (it keeps loading on 2.17 to 2.19 through the grace period), alongside the 2.17 build.

## Building with Vite

Shell 217 builds extensions with [Vite](https://vite.dev/) instead of Vue CLI and webpack. Every `--update` from the 2.17 creators package onwards moves an extension that still builds with Vue CLI, and does nothing to one that has already moved.

In the development app's root folder, it:

- changes the `vue-cli-service serve` and `vue-cli-service build` scripts in `package.json` to `vite` and `vite build`
- replaces a `vue.config.js` the creators generated with a `vite.config.mjs`, keeping its `excludes` list

In each package under `pkg/`, it:

- removes the Vue CLI dev dependencies (`@vue/cli-plugin-babel`, `@vue/cli-service`, `@vue/cli-plugin-typescript`) from `package.json`
- removes the `webpack-env` types from `tsconfig.json` and adds the Vite client types, editing the file in place
- removes the `vue.config.js` and `babel.config.js` the creators generated

A package's `vue.config.js` or `babel.config.js`, or the root `vue.config.js`, that you've customized is left where it is, and `--update` prints a warning naming it. Nothing reads them any more. Next to a customized root `vue.config.js`, the app still gets a default `vite.config.mjs` (with an empty `excludes` list) if it has none, so any `excludes` the old file set stop applying until you copy them across. Then check these yourself:

- **Customized build config.** Move anything a customized `vue.config.js` set into a `vite.config.mjs`, in the app's root folder or in the package. A package with a customized `vue.config.js` and no `vite.config.mjs` fails to build. See [Build Configuration](./configuration.md#build-configuration).
- **Unit tests.** `--update` doesn't change `jest.config.js`. Tests that use shell code need the shell's Jest transformer and a `jest.setup.js`, as shown in [Unit Testing](./unit-testing.md).
- **Node core modules** such as `path` are no longer polyfilled in the browser. Code that imports one needs a browser package instead.
- **`require()` under `yarn dev`.** A build still loads a required module when the call runs, as webpack did. The dev server loads it when the file that requires it loads, so a `require()` inside a `try`, a condition or a function that throws stops the whole dashboard. The dev server warns about each one, with its file and line: change it to `import`, or to `import()` to load the module on demand. The [changelog](./changelog.md) has the details.

The app's root `babel.config.js` stays: `@vue/vue3-jest` reads it. Dependencies that only the webpack build used, such as `@types/webpack-env`, `babel-plugin-transform-require-context`, `core-js` and `css-loader` in the app's `package.json`, aren't removed. They do no harm, and you can remove them yourself.

## Moving to a new Rancher line

When a new line is cut, move to it with the creators package of the line you're on:

```sh
npm init @rancher/extension@rancher-2.17 -- --update 2.18
```

- The line must be written exactly as `2.18`. `v2.18`, `2.18.0` and `release-2.18` are refused.
- It needs a clean git tree. Pass `-f` to skip that check.
- If the move can't finish (most likely because `release-2.18` doesn't exist yet, or no Shell has been published under `rancher-2.18`), nothing is written, including the `@rancher/shell` pin.

Running `--update` with no line repins `@rancher/shell` to the Shell of the line the creators package you ran belongs to, and makes the [Vite move](#building-with-vite) if it hasn't been made yet, but leaves the annotations alone. Use your own line's tag (for example `npm init @rancher/extension@rancher-2.17 -- --update`), not `latest`, or the Shell and the annotations end up on different lines.

## npm dependencies

If anything depends on `@rancher/shell` with a range such as `>= 3.0.0 < 4.0.0` or `^3.0.0`, it won't resolve any 2NN Shell. Pin the Shell of your line instead. Releases are tagged `rancher-2.17`, `rancher-2.18` and so on; `latest` follows the newest supported line. See [npm dist-tags](./versioning.mdx#npm-dist-tags).

## Removed commands

- `npm init @rancher/extension -- --migrate` (the Vue 2 to Vue 3 migration) has been removed.
- The `yarn migrate` script (`shell/scripts/vue-migrate.js`), which shipped in every `@rancher/shell` package, has been removed too.

An extension still on Vue 2 can migrate with the 3.x creators package, which still has the command:

```sh
npm init @rancher/extension@3 -- --migrate
```

The [Vue 3 migration guide](/extensions/v2/migration) in the v2 docs covers what it changes and what's left to do by hand. Once the extension builds against Shell 3.x, move it onto a release line as described above.

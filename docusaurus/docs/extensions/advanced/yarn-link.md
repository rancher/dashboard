# Using yarn link

You may want to develop your extension with the very latest dashboard code rather than the code published in the `@rancher/shell` npm module.

Suppose we are creating a new UI - it will include the Rancher Shell code via its npm package, so if we needed to make changes to the shell, we'd have to make those changes, publish them as a new version of the package and update our UI to use it.

We can `yarn link` to improve this workflow.

This guide uses Yarn 4, which new extensions are created with. For an extension that still uses Yarn Classic (Yarn 1), see [Yarn Classic extensions](#yarn-classic-extensions).

The published `@rancher/shell` package includes generated type definitions that a checkout of the Dashboard repository does not. Generate them first, from the root of the Dashboard repository:

```sh
./shell/scripts/typegen.sh
```

Then, in our other app's folder, link to the `shell` folder of the Dashboard repository:

```sh
yarn link <path-to-dashboard>/shell
```

This links the package so the app's `@rancher/shell` resolves to the Dashboard checkout instead of the published package.

:::warning

Running `yarn dev` in a linked app currently fails to compile with both Yarn 4 and Yarn Classic; this is a known issue. In the shell's `vue.config.js`, the linked shell loads webpack from the Dashboard checkout alongside the app's own copy, and `ts-loader` rejects `pkg/rancher-components` files as outside the app's `rootDir`. Until this is fixed, use the published `@rancher/shell` package instead.

:::

`yarn link` records the link as a `portal:` entry in the `resolutions` field of the app's `package.json` and updates `yarn.lock`. Do not commit these changes. To remove the link, run:

```sh
yarn unlink <path-to-dashboard>/shell
```

This allows us to develop a new UI Application and be able to make changes to the Shell - in this use case, we're working against two git repositories, so we need to ensure we commit changes accordingly.

## Yarn Classic extensions

Yarn Classic does not accept a path in `yarn link <path>` and fails with `No registered package found`. Its older two-step flow (`yarn link` inside `shell`, then `yarn link @rancher/shell` in the app) no longer works either, because the Dashboard repository now runs Yarn 4.

Instead, after generating the type definitions as above, point the app's `@rancher/shell` dependency in `package.json` at the `shell` folder with the `link:` protocol:

```json
"@rancher/shell": "link:<path-to-dashboard>/shell"
```

Then run `yarn install`. Yarn Classic symlinks the folder into `node_modules`, so the app's `@rancher/shell` resolves to the Dashboard checkout instead of the published package. See the warning above about compiling with `yarn dev`. Do not commit this change, or any resulting `yarn.lock` change. To remove the link, restore the original version of `@rancher/shell` and run `yarn install` again.

Use `link:` rather than `file:`, which copies the folder once and does not pick up later changes. Yarn Classic does not support `portal:`.

> Note: This feature is most useful for dashboard developers - generally we encourage the use of the published shell module

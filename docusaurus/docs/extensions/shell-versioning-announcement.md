# Announcement: Shell versioning from Rancher 2.17

From Rancher 2.17, the package every UI extension is built on, `@rancher/shell`, is versioned and published per Rancher release. Shell `217.x.y` is for Rancher 2.17, `218.x.y` will be for Rancher 2.18, and so on. Extensions say which Shell they were built for with a new chart annotation, `catalog.cattle.io/ui-shell-version`.

:::info
**Extensions that declare a 3.x `catalog.cattle.io/ui-extensions-version`, which every extension built for Rancher 2.10 onwards does, keep working on Rancher 2.17, 2.18 and 2.19 with no change. They need rebuilding before Rancher 2.20.** An extension with an older range, or with no annotation at all, is refused from 2.17: see [Check your extension](./migrating-to-release-lines.md#check-your-extension).
:::

## Why it's changing

Until now there was a single Shell, built from the development branch, that had to work with every Rancher version anyone still ran. Nothing could ever be removed from it, so it only grew, and every extension carried a copy of all of it. The parts that didn't match the Rancher an extension landed on failed at runtime, in the browser.

Now each Rancher line has its own Shell, built from that line's release branch. Older lines are frozen on their branch rather than changed, which is what lets newer lines leave old code behind. Removals and other breaking changes between lines are listed in the [changelog](./changelog.md).

## What changes for extension developers

- **A new, mandatory annotation.** From Rancher 2.17, Rancher only compares `catalog.cattle.io/ui-shell-version` (e.g. `>= 217.0.0 < 220.0.0`). Rancher 2.16 and earlier keep comparing `catalog.cattle.io/ui-extensions-version`. One build can't load on both: a build against Shell 217 is refused by 2.16, while a build against Shell 3.x already loads on 2.17 to 2.19. To support 2.16 and earlier as well as 2.17 onwards, either stay on a 3.x build until 2.20, or publish a 3.x release for 2.16 and earlier alongside a 217 release for 2.17 onwards.
- **A grace period, with an end date.** An extension carrying only the old annotation with a 3.x range is treated as supporting `>= 217.0.0 < 220.0.0`, so it loads on 2.17 to 2.19. **From Rancher 2.20 it doesn't.** The same end date applies to an extension rebuilt for 2.17: each line's creators package writes a range covering three Rancher lines, so it has to be moved on to a later line with `--update <line>` to keep loading.
- **New npm tags.** Releases are published under `rancher-2.17`, `rancher-2.18` and so on. `latest` follows the newest supported Rancher line. A dependency pinned to `>= 3.0.0 < 4.0.0` won't pick up the new Shell.
- **Built with Vite.** Shell 217 builds extensions with [Vite](https://vite.dev/) instead of Vue CLI and webpack.
- **Moving between lines is one command.** Once Rancher 2.17 is released, `npm init @rancher/extension@rancher-2.17 -- --update 2.17` moves an extension onto 2.17: its annotations, its Shell version, the GitHub workflows the creators generated, and its build, from Vue CLI to Vite. Before 2.17 is released it stops with an error and changes nothing. `--update 2.18` does the same for the next line.
- **Removed:** the `--migrate` creators command and the `yarn migrate` script (the Vue 2 to Vue 3 migration). An extension still on Vue 2 can migrate with the 3.x creators first, then move to a release line: see [Removed commands](./migrating-to-release-lines.md#removed-commands).

The details, including every Rancher line and its Shell, are in [Versioning and compatibility](./versioning.mdx). The step-by-step guide is [Migrating to release-line Shell](./migrating-to-release-lines.md).

## What to do

1. Check your extension's annotations against the table in [Check your extension](./migrating-to-release-lines.md#check-your-extension).
2. If it declares a 3.x `ui-extensions-version` and only has to run on Rancher 2.19 or earlier, there's nothing to do yet.
3. Otherwise, once Rancher 2.17 is released, run `npm init @rancher/extension@rancher-2.17 -- --update 2.17`, check the build changes listed in [Building with Vite](./migrating-to-release-lines.md#building-with-vite), then rebuild and publish. Keep publishing a 3.x release too if you still support Rancher 2.16 and earlier.
4. Repin anything that depends on `@rancher/shell` with `^3.0.0` or `>= 3.0.0 < 4.0.0`.

## What changes for Rancher users

The Extensions page checks each extension's Shell compatibility. An extension built for a different Shell, or one that doesn't declare its Shell compatibility at all, is greyed out in the catalog with an explanation, and isn't loaded if it's already installed. Extensions already published with a 3.x `ui-extensions-version`, which covers the official, partner and community repositories today, keep working until Rancher 2.20.

If you rely on an extension that hasn't been updated, let its author know that Rancher 2.20 is the deadline.

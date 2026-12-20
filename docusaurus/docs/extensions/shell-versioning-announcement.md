# Announcement: Shell versioning from Rancher 2.17

From Rancher 2.17, the package every UI extension is built on, `@rancher/shell`, is versioned and published per Rancher release. Shell `217.x.y` is for Rancher 2.17, `218.x.y` will be for Rancher 2.18, and so on. Extensions say which Shell they were built for with a new chart annotation, `catalog.cattle.io/ui-shell-version`.

:::info
**Extensions published today keep working on Rancher 2.17, 2.18 and 2.19 with no change. They need rebuilding before Rancher 2.20.**
:::

## Why it's changing

Until now there was a single Shell, built from the development branch, that had to work with every Rancher version anyone still ran. Nothing could ever be removed from it, so it only grew, and every extension carried a copy of all of it. The parts that didn't match the Rancher an extension landed on failed at runtime, in the browser.

Now each Rancher line has its own Shell, built from that line's release branch. Older lines are frozen on their branch rather than changed, which is what lets newer lines leave old code behind.

## What changes for extension developers

- **A new, mandatory annotation.** From Rancher 2.17, Rancher only compares `catalog.cattle.io/ui-shell-version` (e.g. `>= 217.0.0 < 220.0.0`). Rancher 2.16 and earlier keep comparing `catalog.cattle.io/ui-extensions-version`, so an extension that has to load on both carries both.
- **A grace period, with an end date.** An extension carrying only the old annotation with a 3.x range is treated as supporting `>= 217.0.0 < 220.0.0`, so it loads on 2.17 to 2.19. **From Rancher 2.20 it doesn't.**
- **New npm tags.** Releases are published under `rancher-2.17`, `rancher-2.18` and so on. `latest` follows the newest supported Rancher line. A dependency pinned to `>= 3.0.0 < 4.0.0` won't pick up the new Shell.
- **Moving between lines is one command.** `npm init @rancher/extension@rancher-2.17 -- --update 2.17` moves an extension onto 2.17: the annotations, the Shell version and the reusable workflow pins. `--update 2.18` does the same for the next line.
- **Removed:** the `--migrate` creators command and the `yarn migrate` script (the Vue 2 to Vue 3 migration).

The details, including every Rancher line and its Shell, are in [Versioning and compatibility](./versioning.mdx). The step-by-step guide is [Migrating to release-line Shell](./migrating-to-release-lines.md).

## What changes for Rancher users

The Extensions page checks each extension's Shell compatibility. An extension built for a different Shell, or one that doesn't declare its Shell compatibility at all, is greyed out in the catalog with an explanation, and isn't loaded if it's already installed. Extensions already published with a 3.x `ui-extensions-version`, which covers the official, partner and community repositories today, keep working until Rancher 2.20.

If you rely on an extension that hasn't been updated, let its author know that Rancher 2.20 is the deadline.

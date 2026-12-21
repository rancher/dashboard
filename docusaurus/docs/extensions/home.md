# Rancher Extensions

Rancher Extensions provides a mechanism to add new functionality to the Rancher Dashboard UI at runtime.

Extensions can be created independently of Rancher and their code can live in separate GitHub repositories. They are compiled as Vue libraries and packaged up with a simple Helm chart to allow easy installation into Rancher.

You can find some example extensions here: https://github.com/rancher/ui-plugin-examples

## These docs cover Shell 217 (Rancher 2.17)

From Rancher 2.17, `@rancher/shell` is versioned by Rancher release line: Shell `217.x.y` is for Rancher 2.17, `218.x.y` for Rancher 2.18, and so on. Each line is built from its own release branch, extensions declare which Shell they were built for with the new `catalog.cattle.io/ui-shell-version` annotation, and each line is published under its own npm tag.

:::info
Extensions published before Rancher 2.17 keep working on Rancher 2.17, 2.18 and 2.19 with no change. They need rebuilding before Rancher 2.20.
:::

- [Announcement: Shell versioning from Rancher 2.17](./shell-versioning-announcement.md) — what changed and why
- [Versioning and compatibility](./versioning.mdx) — the release lines, which annotation each Rancher version checks, and the npm tags
- [Migrating to release-line Shell](./migrating-to-release-lines.md) — moving an existing extension onto 2.17

For Rancher 2.16 and earlier, which use the Shell 3.x line, see the [v3 documentation](/extensions/v3/home).
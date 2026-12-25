# Support matrixes

import ReleaseLines from '../../plugins/release-lines/ReleaseLines.tsx'

## Shell support matrix

The Shell package enables Extensions to integrate with Rancher. From Rancher 2.17 it's versioned by Rancher release line: Shell `217.x.y` is for Rancher 2.17, `218.x.y` for Rancher 2.18, and so on, so the Shell an extension needs follows from the Rancher it has to run on.

<ReleaseLines from="2.17" />

This table is generated from [`branches-metadata.json`](https://github.com/rancher/dashboard/blob/master/branches-metadata.json) every time this site is published. A line that has only just been cut gets its npm tags with the first stable Shell published from its branch. For which annotation each Rancher version checks, the grace period for extensions built against Shell 3.x, and the npm dist-tags, see **[Versioning and compatibility](./versioning.mdx)**.

Rancher 2.16 and earlier use the Shell 3.x line and aren't listed here — that matrix is in the [v3 documentation](/extensions/v3/support-matrix).

## Extension API support matrix

Here's the support matrix for every Extension API hook available in Rancher:

| API | Rancher Version support (Minimum version)|
| --- | --- |
| [Metadata](./api/metadata) | v2.7.0 |
| [Products](./api/nav/products) | v2.7.0 |
| [Routes](./api/nav/routing) | v2.7.0 |
| [Actions](./api/actions) | v2.7.2 |
| [Cards](./api/cards) | v2.7.2 |
| [Panels](./api/panels) | v2.7.2 |
| [Tabs](./api/tabs) | v2.7.2 |
| [Table Columns](./api/table-columns) | v2.7.2 |
| [Table](./api/table) | v2.14.0 |
| [Components](./api/components) | v2.7.0 |
| [Shell API](./shell-api) | v2.14.0 |
| [Resource API (experimental)](./resources-api) | v2.15.0 |
| [Prod. Registration API (experimental)](./api/nav/product-registration) | v2.15.0 |


## LocationConfig support matrix

The `LocationConfig` object is one of the keystones to define in which place in the UI a given Extension API hook should be applied to. For more information about it's usage and support matrix check the documentation **[here](./api/common#locationconfig)**.
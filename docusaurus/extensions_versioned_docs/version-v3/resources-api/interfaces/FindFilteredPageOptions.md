# FindFilteredPageOptions

Options for `findFiltered` when using server-side pagination (pagination mode).

Requires `pagination` settings for server-side filtering, sorting, and pagination
via the Steve API's pagination cache.

## Example

```ts
import { useResources, K8S } from '@shell/apis';

const resources = useResources();

const pods = await resources.cluster.findFiltered(K8S.POD, {
  pagination: {
    page: 1,
    pageSize: 10,
    projectsOrNamespaces: [],
    filters: [],
    sort: []
  }
});
```

See ActionFindPageArgs for complete pagination options.

## Extends

- `ActionFindPageArgs`

## Properties

### force?

```ts
optional force?: boolean;
```

Force the request to go to the server instead of checking for a cached value first

#### Inherited from

```ts
ActionFindPageArgs.force
```

***

### includeAssociatedData?

```ts
optional includeAssociatedData?: boolean;
```

When making a supporting HTTP request include associated resource data

#### Inherited from

```ts
ActionFindPageArgs.includeAssociatedData
```

***

### namespaced?

```ts
optional namespaced?: string;
```

The single namespace to filter by (used in url path, not part of pagination params)

#### Inherited from

```ts
ActionFindPageArgs.namespaced
```

***

### pagination

```ts
pagination: PaginationArgs;
```

Set of pagination settings that creates the url.

This is stored and can be used to compare in new request to determine if we already have this page

#### Inherited from

```ts
ActionFindPageArgs.pagination
```

***

### revision?

```ts
optional revision?: string;
```

The target minimum revision for the resource.

If this is higher than the latest revision known to rancher then an error will be returned

#### Inherited from

```ts
ActionFindPageArgs.revision
```

***

### transient?

```ts
optional transient?: boolean;
```

If true don't persist the http response to the store, just pass it back

#### Inherited from

```ts
ActionFindPageArgs.transient
```

***

### url?

```ts
optional url?: string;
```

Use this to override URL instead of looking up the URL for the type/id

#### Inherited from

```ts
ActionFindPageArgs.url
```

***

### watch?

```ts
optional watch?: boolean;
```

Watch for changes

false = no, all other values = yes

#### Inherited from

```ts
ActionFindPageArgs.watch
```

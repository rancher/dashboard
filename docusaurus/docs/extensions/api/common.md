# Common Types - LocationConfig

## Where

The `where` defines which area of the UI the extension method will apply to and they depend on which method they are applied to. This means that each method will only accept a given subset of the the following list (documented per each method).

The admissable string values for the `where` are:

| Key | Type | Rancher Version | Description |
|---|---|---|---|
|`ActionLocation.HEADER`| String | 2.7.2 | Location for an action on the Header of Rancher Dashboard. Check [screenshot](./actions/#actionlocationheader-options) for location. |
|`ActionLocation.HEADER_MENU`| String | 2.17 | Location for an entry in the three dot menu of the Header of Rancher Dashboard. Check [actions](./actions/#actionlocationheader_menu-options) for the options. |
|`ActionLocation.TABLE`| String | 2.7.2 | Location for an action on a List View Table of Rancher Dashboard. Check [screenshot](./actions/#actionlocationtable-options) for location. |
|`TabLocation.RESOURCE_SHOW_CONFIGURATION`| String | 2.12.6, 2.13.2, 2.14.0 | Location for a Tab on the "Show configuration" slide-in panel in Resource Detail page. Check [screenshot](./tabs/#tablocationresource_show_configuration-options) for location. |
|`TabLocation.RESOURCE_CREATE_PAGE`| String | 2.12.6, 2.13.2, 2.14.0 | Location for a Tab on a Resource Create page. Check [screenshot](./tabs/#tablocationresource_create_page-options) for location. |
|`TabLocation.RESOURCE_EDIT_PAGE`| String | 2.12.6, 2.13.2, 2.14.0 | Location for a Tab on a Resource Edit page. Check [screenshot](./tabs/#tablocationresource_edit_page-options) for location. |
|`TabLocation.RESOURCE_DETAIL_PAGE`| String | 2.12.6, 2.13.2, 2.14.0 | Location for a Tab on a Resource Detail page. Check [screenshot](./tabs/#tablocationresource_detail_page-options) for location. |
|`TabLocation.CLUSTER_CREATE_RKE2`| String | 2.13.0 | Location for a Tab on the Cluster Configuration area in Cluster Provisioning |
|`TabLocation.OTHER`| String | 2.12.6, 2.13.2, 2.14.0 | Other Tab locations different than the ones specified above in order to cover different scenarios. Can be further specified with the appropriate `LocationConfig` params. |
|`TabLocation.RESOURCE_DETAIL`| String | 2.7.2 (deprecated from 2.14.0) | Location for a Tab on a Resource Detail page. Check [screenshot](./tabs/#tablocationresource_detail-options) for location. |
|`PanelLocation.DETAILS_MASTHEAD`| String | 2.7.2 | Location for a panel on the Details Masthead area of a Resource Detail page. Check [screenshot](./panels/#panellocationdetails_masthead-options) for location. |
|`PanelLocation.DETAIL_TOP`| String | 2.7.2 | Location for a panel on the Detail Top area of a Resource Detail page. Check [screenshot](./panels/#panellocationdetail_top-options) for location. |
|`PanelLocation.RESOURCE_LIST`| String | 2.7.2 | Location for a panel on a Resource List View page (above the table area). Check [screenshot](./panels#panellocationresource_list-options) for location. |
|`PanelLocation.ABOUT_TOP`| String | 2.13.0 | Location for a panel on the About page. Check [screenshot](./panels#panellocationabout_top-options) for location. |
|`CardLocation.CLUSTER_DASHBOARD_CARD`| String | 2.7.2 | Location for a card on the Cluster Dashboard page. Check [screenshot](./cards/#cardlocationcluster_dashboard_card-options) for location. |
|`TableColumnLocation.RESOURCE`| String | 2.7.2 | Location for a table column on a Resource List View page. Check [screenshot](./table-columns/#tablecolumnlocationresource-options) for location. |


## LocationConfig

The `LocationConfig` object defines **when** (product, resource, cluster...) these UI enhancement methods are applied on the UI. The **when** is based on the current routing system employed on Rancher Dashboard. Let's take on a simple example to try and understand the routing structure.

Example URL:
```
<INSTANCE-BASE-URL>/dashboard/c/local/explorer/apps.deployment/cattle-system/rancher-webhook
```

How to recognize the URL structure on the example above:

```
<INSTANCE-BASE-URL>/dashboard/c/<CLUSTER-ID>/<PRODUCT-ID>/<RESOURCE-ID>/<NAMESPACE-ID>/<ID>
```

**Note:** There are Kubernetes resources that aren't namespaced, such as `catalog.cattle.io.clusterrepo`, and in those cases the following structure applies:

```
<INSTANCE-BASE-URL>/dashboard/c/<CLUSTER-ID>/<PRODUCT-ID>/<RESOURCE-ID>/<ID>
```

There is another different routing pattern for "extensions as products" which follows a slightly different convention of the core Rancher Dashboard routes. An example of this would be:

```
<INSTANCE-BASE-URL>/dashboard/elemental/c/local/elemental.cattle.io.machineinventory/nvxml-6mtga
```

which translates to:

```
<INSTANCE-BASE-URL>/dashboard/<PRODUCT-ID>/c/<CLUSTER-ID>/<RESOURCE-ID>/<ID>
```

With this it's then possible to easily identify the parameters needed to populate the `LocationConfig` and add the UI enhancements to the areas that you like. YES, it's also possible to enhance other extensions!


The admissible parameters for the `LocationConfig` object are:

| Key | Rancher Version | Type | Description |
|---|---|---|---|
|`product`| `v2.7.2` | Array | Array of the product identifier. Ex: `fleet`, `manager` (Cluster Management), `harvesterManager` (Virtualization Management), `explorer` (Cluster Explorer) or `home` (Homepage) |
|`resource`| `v2.7.2` + `v2.8.0` | Array | Array of the identifier of the kubernetes resource to be bound to. Ex: `apps.deployment`, `storage.k8s.io.storageclass` or `secret` (v2.7.2). You can also define a wildcard, ex: `['*']`, which will match any resource page (v2.8.0)  |
|`namespace`| `v2.7.2` | Array | Array of the namespace identifier. Ex: `kube-system`, `cattle-global-data` or `cattle-system` |
|`path`| `v2.7.7` | Array | Array of objects that does matching for the `path` part of the url. Admissable properties for the object are: `urlPath` (string), `exact` (boolean, default or omission: `true`, which defines the type of match it does) and `endsWith` (boolean, defaults to false) .Ex: \{ `urlPath`: '/c/local/explorer/projectsnamespaces',  `exact`: true \} or \{ `urlPath`: 'explorer/projectsnamespaces',  `endsWith`: true \} |
|`cluster`| `v2.7.2` | Array | Array of the cluster identifier. Ex: `local` |
|`id`| `v2.7.2` | Array | Array of the identifier for a given resource. Ex: `deployment-unt6xmz` |
|`mode`| `v2.7.2` + `v2.7.7` | Array | Array of modes which relates to the type of view on which the given enhancement should be applied. Admissible values are: `edit` (v2.7.2), `config` (v2.7.2), `detail` (v2.7.2), `list` (v2.7.2) and `create` (v2.7.7) |
|`context`| `v2.7.2` | Object | Requirements set by the context itself. This is a key value object matched against the object provided where the feature is used. For instance if a ResourceTab should only include a tab given specific information where the ResourceTab is used. Ex `{ provider: "digitalocean" }`. In 2.16 onwards, matching is a **subset** match, applied recursively: only the keys you name have to match, and the context may carry others. See [Context matching](#context-matching) |
| `queryParam`| `v2.7.2` | Object | This is a key value object that must match the url's query param key values |
|`hash`| `v2.8.0` | Array | Array of strings for url hash identifiers, commonly used in Tabs Ex: On a details view of a `provisioning.cattle.io.cluster`, you have several tabs identified in the hash portion of the url such as `node-pools`, `conditions` and `related`  |

### Context matching

In 2.16 onwards `context` is matched as a **subset**, recursively: every key you name must be present with a
matching value, and any other keys the host component provides are ignored. Arrays and primitives
are compared exactly.

This means you only have to name the part of the context you care about. Given a context of:

```ts
{
  provider:    'k3k',
  annotations: {
    'ui.rancher/provider':       'k3k',
    'ui.rancher/parent-cluster': 'c-m-abc123',
    'ui.rancher/k3k-mode':       'hcp'
  }
}
```

all of these match:

```ts
{ context: { provider: 'k3k' } }
{ context: { annotations: { 'ui.rancher/k3k-mode': 'hcp' } } }
{ context: { provider: 'k3k', annotations: { 'ui.rancher/k3k-mode': 'hcp' } } }
```

while these do not:

```ts
{ context: { provider: 'eks' } }                                  // wrong value
{ context: { annotations: { 'ui.rancher/k3k-mode': 'shared' } } } // wrong value
{ context: { somethingElse: true } }                              // key not in the context
```

#### Contexts provided by Rancher

| Location | Context |
|---|---|
| `provisioning.cattle.io.cluster` detail page | `annotations` (the cluster's annotations), plus `provider` (the machine provider or provisioner) when a `provisioner` extension or model extension is registered for that cluster |
| `service` edit page | `showHarvesterAddOnConfig` (a stringified boolean) |

> NOTE: prior to the subset behaviour, `context` required an exact match on the whole object. Any
> `context` that matched before still matches, so this is a backwards-compatible relaxation - but a
> `context` that names fewer keys now matches more broadly than it used to.

### LocationConfig Examples

Example 1:
```ts
{}
```

Passing an empty object as a `LocationConfig` will apply a given extension enhancement to all locations where it can be applied.

Example 2:
```ts
{ product: ['home'] }
```

Extension enhancement will be applied on the homepage of rancher dashboard (if applicable).

Example 3:
```ts
{ resource: ['pod'], id: ['pod-nxr5vm'] }
```

Extension enhancement will be applied on the resource `pod` with id `pod-nxr5vm` (if applicable).

Example 4:
```ts
{ 
  cluster:  ['local'], 
  resource: ['catalog.cattle.io.clusterrepo'], 
  mode:     ['edit'] 
}
```

Extension enhancement will be applied on the `edit` view/mode of the resource `catalog.cattle.io.clusterrepo` inside the `local` cluster (if applicable).















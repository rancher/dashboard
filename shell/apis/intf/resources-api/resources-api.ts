import { ActionFindPageTransientResponse } from '@shell/types/store/dashboard-store.types';
import {
  ResourceType, CreateResourceData, FindMethodOptions, FindAllMethodOptions, FindFilteredPageOptions, FindFilteredLabelSelectorOptions,
  FindFilteredLabelSelectorResponse, SteveResource,
  FindFilteredPageOptionsTransient,
} from './resource-base';
import { ResourceInstance } from './resource-instance';

/**
 * Base interface for all resource API operations.
 *
 * Provides type-safe methods for interacting with Kubernetes and Rancher resources.
 * Used by both cluster-scoped and management-scoped APIs, and can be extended
 * by custom store implementations (e.g. Harvester, Epinio).
 *
 * The examples below all use `resources.cluster`. Every method works the same way on the other
 * APIs, so substitute the one you need - `resources.mgmt` for management resources, for example.
 *
 * @example
 * ```ts
 * import { useResources, K8S } from '@shell/apis';
 *
 * const resources = useResources();
 *
 * // Substitute `resources.cluster` for the API you want, e.g. `resources.mgmt` for management resources
 * const api = resources.cluster;
 *
 * const deployment = await api.find(K8S.DEPLOYMENT, 'default/my-app');
 * ```
 */
export interface ResourcesApi {
  /**
   * Finds a specific resource by its type and ID.
   *
   * @template T - Your specific resource type. Rancher will supplement the response with additional properties and methods
   * @template I - An override for the response type. By default this uses T and supplements the response, or by supplying a value ignores T
   * @param resourceType - The type of the resource to find (examples in **{@link K8S}**). See also {@link ResourceType}.
   * @param resourceId - The unique identifier of the resource to find. If the resource is namespaced, this should be in the format `namespace/name`.
   * @param options - Optional find arguments
   * @returns The found resource item or null if not found.
   *
   * @example
   * ```ts
   * import { useResources, K8S } from '@shell/apis';
   *
   * const resources = useResources();
   *
   * // Substitute `resources.cluster` for the API you want, e.g. `resources.mgmt` for management resources
   * const api = resources.cluster;
   *
   * // Namespaced resource - ID must be in "namespace/name" format
   * const pod = await api.find(K8S.POD, 'default/my-pod-123');
   *
   * // Cluster-scoped resource - ID is just the name
   * const node = await api.find(K8S.NODE, 'worker-1');
   * ```
   */
  find<T = Record<string, any>, I = ResourceInstance<T>>(
    resourceType: ResourceType,
    resourceId: string,
    options?: FindMethodOptions
  ): Promise<I | null>;

  /**
   * Finds resources using pagination mode with server-side filtering, sorting, and pagination.
   *
   * The response is not cached
   *
   * @template T - Your specific resource type. Rancher will supplement the response with additional properties and methods
   * @template I - An override for the response type. By default this uses T and supplements the response, or by supplying a value ignores T
   * @param resourceType - The type of the resources to find (examples in **{@link K8S}**). See also {@link ResourceType}.
   * @param options - Pagination options with server-side filtering and sorting via the Steve API's pagination cache. See {@link FindFilteredPageOptions}.
   * @returns Response containing resource items
   *
   * @example
   * ```ts
   * import { useResources, K8S } from '@shell/apis';
   *
   * const resources = useResources();
   *
   * // Substitute `resources.cluster` for the API you want, e.g. `resources.mgmt` for management resources
   * const api = resources.cluster;
   *
   * const pods = await api.findFiltered(K8S.POD, {
   *   transient: true,
   *   pagination: {
   *     page: 1,
   *     pageSize: 10,
   *     filters: [],
   *     sort: []
   *   }
   * });
   * ```
   */
  findFiltered<T = Record<string, any>, I = ActionFindPageTransientResponse<ResourceInstance<T>>>(
    resourceType: ResourceType,
    options: FindFilteredPageOptionsTransient
  ): Promise<I>;

  /**
   * Finds resources using pagination mode with server-side filtering, sorting, and pagination.
   *
   * The response is cached.
   *
   * @template T - Your specific resource type. Rancher will supplement the response with additional properties and methods
   * @template I - An override for the response type. By default this uses T and supplements the response, or by supplying a value ignores T
   * @param resourceType - The type of the resources to find (examples in **{@link K8S}**). See also {@link ResourceType}.
   * @param options - Pagination options with server-side filtering and sorting via the Steve API's pagination cache. See {@link FindFilteredPageOptions}.
   * @returns Response containing resource items
   *
   * @example
   * ```ts
   * import { useResources, K8S } from '@shell/apis';
   *
   * const resources = useResources();
   *
   * // Substitute `resources.cluster` for the API you want, e.g. `resources.mgmt` for management resources
   * const api = resources.cluster;
   *
   * const pods = await api.findFiltered(K8S.POD, {
   *   pagination: {
   *     page: 1,
   *     pageSize: 10,
   *     filters: [],
   *     sort: []
   *   }
   * });
   * ```
   */
  findFiltered<T = Record<string, any>, I = ResourceInstance<T>>(
    resourceType: ResourceType,
    options: FindFilteredPageOptions
  ): Promise<I[]>;

  /**
   * Finds resources using label selector matching.
   *
   * @template T - Your specific resource type. Rancher will supplement the response with additional properties and methods
   * @template I - An override for the response type. By default this uses T and supplements the response, or by supplying a value ignores T
   * @param resourceType - The type of the resources to find (examples in **{@link K8S}**). See also {@link ResourceType}.
   * @param options - Label selector options for filtering. See {@link FindFilteredLabelSelectorOptions}.
   * @returns Response containing resource items (may be transient if requested, otherwise cached array).
   *
   * @example
   * ```ts
   * import { useResources, K8S } from '@shell/apis';
   *
   * const resources = useResources();
   *
   * // Substitute `resources.cluster` for the API you want, e.g. `resources.mgmt` for management resources
   * const api = resources.cluster;
   *
   * const pods = await api.findFiltered(K8S.POD, {
   *   labelSelector: { matchLabels: { type: 'my-type' } }
   * });
   * ```
   */
  findFiltered<T = Record<string, any>, I = FindFilteredLabelSelectorResponse<ResourceInstance<T>>>(
    resourceType: ResourceType,
    options: FindFilteredLabelSelectorOptions
  ): Promise<I>;

  /**
   * @internal Implementation - use one of the overloads above
   */
  findFiltered<T = Record<string, any>, I = ResourceInstance<T>>(
    resourceType: ResourceType,
    options: FindFilteredPageOptions | FindFilteredPageOptionsTransient | FindFilteredLabelSelectorOptions
  ): Promise<I[] | ResourceInstance<T>[] | ActionFindPageTransientResponse<ResourceInstance<T>>>;

  /**
   * Can `findFiltered` include or leave out resources in system namespaces, or in namespaces Rancher creates for itself? Rancher
   * APIs from v2.16.2 can.
   *
   * - System namespaces hold the resources Kubernetes and Rancher run on, rather than user workloads, for example `kube-system`
   *   and `cattle-system`. See {@link PaginationParamSystemNamespaces}.
   * - Obscure namespaces are the system namespaces Rancher creates to manage clusters, projects and users, for example `p-x7k2m`.
   *   See {@link PaginationParamObscureNamespaces}.
   *
   * When true those params can be added to the pagination `projectsOrNamespaces`. When false (Rancher APIs before v2.16.2) Rancher
   * ignores them and returns resources from every namespace.
   *
   * Rancher is checked once and the answer is reused
   *
   * @returns true if Rancher supports filtering by system and obscure namespaces
   *
   * @example
   * ```ts
   * import {
   *   useResources, K8S, PaginationParamSystemNamespaces, NAMESPACE_CLASSIFICATION_FILTER
   * } from '@shell/apis';
   *
   * const resources = useResources();
   *
   * // Substitute `resources.cluster` for the API you want, e.g. `resources.mgmt` for management resources
   * const api = resources.cluster;
   *
   * if (await api.supportsNamespaceClassification()) {
   *   const pods = await api.findFiltered(K8S.POD, {
   *     pagination: {
   *       page:                 1,
   *       pageSize:             10,
   *       projectsOrNamespaces: [new PaginationParamSystemNamespaces(NAMESPACE_CLASSIFICATION_FILTER.EXCLUDE)],
   *       filters:              [],
   *       sort:                 []
   *     }
   *   });
   * }
   * ```
   */
  supportsNamespaceClassification(): Promise<boolean>;

  /**
   * Fetches all resources of a specific type with advanced options.
   * This method provides additional capabilities like incremental loading and namespace filtering.
   *
   * @template T - Your specific resource type. Rancher will supplement the response with additional properties and methods
   * @template I - An override for the response type. By default this uses T and supplements the response, or by supplying a value ignores T
   * @param resourceType - The type of the resources to find (examples in **{@link K8S}**). See also {@link ResourceType}.
   * @param options - Optional advanced fetch options (incremental loading, namespace filtering, etc.)
   * @returns An array of resource items or an empty array if none are found.
   *
   * @example
   * ```ts
   * import { useResources, K8S } from '@shell/apis';
   *
   * const resources = useResources();
   *
   * // Substitute `resources.cluster` for the API you want, e.g. `resources.mgmt` for management resources
   * const api = resources.cluster;
   *
   * const allPods = await api.findAll(K8S.POD, {
   *   namespaced: ['default', 'kube-system']
   * });
   * ```
   */
  findAll<T = Record<string, any>, I = ResourceInstance<T>>(
    resourceType: ResourceType,
    options?: FindAllMethodOptions
  ): Promise<I[]>;

  /**
   * Creates a new resource.
   *
   * The `data` object must include a `type` property identifying the resource type.
   * This is a raw HTTP operation — it does not check permissions or update the store cache.
   *
   * @template T - Your specific resource type. Rancher will supplement the response with additional properties and methods
   * @template I - An override for the response type. By default this uses T and supplements the response, or by supplying a value ignores T
   * @param data - The resource data to create. Must include a `type` property (examples in **{@link K8S}**). See also {@link CreateResourceData}.
   * @returns The created resource instance.
   *
   * @example
   * ```ts
   * import { useResources, K8S } from '@shell/apis';
   *
   * const resources = useResources();
   *
   * // Substitute `resources.cluster` for the API you want, e.g. `resources.mgmt` for management resources
   * const api = resources.cluster;
   *
   * const configMap = await api.create({
   *   type:     K8S.CONFIG_MAP,
   *   metadata: { name: 'my-config', namespace: 'default' },
   *   data:     { key: 'value' }
   * });
   * ```
   */
  create<T = Record<string, any>, I = SteveResource<T>>(
    data: CreateResourceData
  ): Promise<I>;

  /**
   * Applies a partial update to a resource using HTTP PATCH.
   *
   * Only the fields provided in `data` are sent to the server.
   * This is a raw HTTP operation — it does not check permissions or update the store cache.
   *
   * Strategic merge patch is attempted first, which merges list fields by key. Resources that
   * reject it (CRDs, which is most of Rancher) are retried with merge patch, which replaces list
   * fields instead.
   *
   * @template T - Your specific resource type. Rancher will supplement the response with additional properties and methods
   * @template I - An override for the response type. By default this uses T and supplements the response, or by supplying a value ignores T
   * @param resourceType - The type of the resource (examples in **{@link K8S}**). See also {@link ResourceType}.
   * @param resourceId - The unique identifier. If namespaced, use `namespace/name` format.
   * @param data - An object containing only the fields to update.
   * @returns The server response.
   *
   * @example
   * ```ts
   * import { useResources, K8S } from '@shell/apis';
   *
   * const resources = useResources();
   *
   * // Substitute `resources.cluster` for the API you want, e.g. `resources.mgmt` for management resources
   * const api = resources.cluster;
   *
   * const result = await api.update(K8S.CONFIG_MAP, 'default/my-config', {
   *   someField: { newKey: 'newValue' }
   * });
   * ```
   */
  update<T = Record<string, any>, I = SteveResource<T>>(
    resourceType: ResourceType,
    resourceId: string,
    data: Record<string, any>
  ): Promise<I>;

  /**
   * Performs a full replacement update of a resource using HTTP PUT.
   *
   * Runs `cleanForSave` on the data before sending.
   * This is a raw HTTP operation — it does not check permissions or update the store cache.
   *
   * @template T - Your specific resource type. Rancher will supplement the response with additional properties and methods
   * @template I - An override for the response type. By default this uses T and supplements the response, or by supplying a value ignores T
   * @param resourceType - The type of the resource (examples in **{@link K8S}**). See also {@link ResourceType}.
   * @param resourceId - The unique identifier. If namespaced, use `namespace/name` format.
   * @param data - The complete resource data to send as the replacement.
   * @returns The server response.
   *
   * @example
   * ```ts
   * import { useResources, K8S } from '@shell/apis';
   *
   * const resources = useResources();
   *
   * // Substitute `resources.cluster` for the API you want, e.g. `resources.mgmt` for management resources
   * const api = resources.cluster;
   *
   * const configMapData = await api.find(K8S.CONFIG_MAP, 'default/my-config');
   * configMapData.someField = { newKey: 'newValue' };
   *
   * const result = await api.replace(K8S.CONFIG_MAP, 'default/my-config', configMapData);
   * ```
   */
  replace<T = Record<string, any>, I = SteveResource<T>>(
    resourceType: ResourceType,
    resourceId: string,
    data: Record<string, any>
  ): Promise<I>;

  /**
   * Deletes a resource by type and ID using HTTP DELETE.
   *
   * This is a raw HTTP operation — it does not check permissions or update the store cache.
   *
   * @param resourceType - The type of the resource (examples in **{@link K8S}**). See also {@link ResourceType}.
   * @param resourceId - The unique identifier. If namespaced, use `namespace/name` format.
   *
   * @example
   * ```ts
   * import { useResources, K8S } from '@shell/apis';
   *
   * const resources = useResources();
   *
   * // Substitute `resources.cluster` for the API you want, e.g. `resources.mgmt` for management resources
   * const api = resources.cluster;
   *
   * await api.delete(K8S.CONFIG_MAP, 'default/my-config');
   * ```
   */
  delete(
    resourceType: ResourceType,
    resourceId: string
  ): Promise<void>;
}

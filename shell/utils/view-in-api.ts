import { VIEW_IN_API } from '@shell/store/prefs';
import { BLANK_CLUSTER } from '@shell/store/store-types';

/**
 * Whether the user can see the API page (`pkg/internal-api-ui`) and the links to it. Every entry point uses this.
 *
 * Today it's the `view-in-api` user preference
 *
 * @param getters the root store's getters
 */
export function canViewInApi(getters: any): boolean {
  // `prefs/get` throws for a preference that isn't defined (e.g. under Harvester)
  try {
    return !!getters['prefs/get'](VIEW_IN_API);
  } catch {
    return false;
  }
}

// The API page (`pkg/internal-api-ui/routing`): the api url it shows is its `api` query param
const API_PAGE = `/c/${ BLANK_CLUSTER }/internal-api-global`;

/**
 * The API page showing an API url (a resource's `links.self`), as a route location: the router encodes the url as the
 * `api` param, query and all
 *
 * @param url the API url
 * @param isClusterStore whether the resource is from a cluster store. Steve gives a cluster's resources `/v1` urls, which
 * are that cluster's `/k8s/clusters/<id>/v1` ones
 * @param clusterId the cluster a cluster store resource is in
 */
export function apiPagePath(url: string, isClusterStore: boolean, clusterId?: string): { path: string, query: { api: string } } {
  const { pathname, search } = new URL(url, window.location.origin);
  const path = isClusterStore && clusterId && pathname.startsWith('/v1') ? `/k8s/clusters/${ clusterId }${ pathname }` : pathname;

  return { path: API_PAGE, query: { api: `${ path }${ search }` } };
}

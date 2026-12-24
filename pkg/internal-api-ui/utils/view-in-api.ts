import { VIEW_IN_API } from '@shell/store/prefs';
import { GLOBAL_PATH } from '../routing';

/**
 * Whether the user can see the API page and the entries that lead to it: the `view-in-api` user preference
 *
 * @param getters the root store's getters
 * @returns false when the preference is off, or isn't defined (`prefs/get` throws for an undefined preference, e.g.
 * under Harvester): an expected state, not an error
 */
export function canViewInApi(getters: any): boolean {
  try {
    return !!getters['prefs/get'](VIEW_IN_API);
  } catch {
    return false;
  }
}

/**
 * The API page showing an API url (a resource's `links.self`), as a route location: the router encodes the url as the
 * `api` param, query and all
 *
 * @param url the API url
 * @param isClusterStore whether the resource is from a cluster store. Steve gives a cluster's resources `/v1` urls, which
 * are that cluster's `/k8s/clusters/<id>/v1` ones
 * @param clusterId the cluster a cluster store resource is in
 * @returns the page's route location
 */
export function apiPagePath(url: string, isClusterStore: boolean, clusterId?: string): { path: string, query: { api: string } } {
  const { pathname, search } = new URL(url, window.location.origin);
  const path = isClusterStore && clusterId && pathname.startsWith('/v1') ? `/k8s/clusters/${ clusterId }${ pathname }` : pathname;

  return { path: GLOBAL_PATH, query: { api: `${ path }${ search }` } };
}

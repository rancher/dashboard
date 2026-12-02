import { VIEW_IN_API } from '@shell/store/prefs';
import { BLANK_CLUSTER } from '@shell/store/store-types';

/**
 * Whether the user can see the API pages (`pkg/internal-api-ui`) and the links to them. Every entry point uses this.
 *
 * Today it's the `view-in-api` user preference. The Explorer side nav entry is gated on the same preference through
 * its `enable.ifPref`, so a change here (e.g. to a feature flag) changes that gate too
 *
 * @param getters the root store's getters
 */
export function canViewInApi(getters: any): boolean {
  return !!getters['prefs/get'](VIEW_IN_API);
}

// The API pages' roots (`pkg/internal-api-ui/routing`): the API path is appended to them
const GLOBAL_API_PAGE = `/c/${ BLANK_CLUSTER }/internal-api-global`;
const clusterApiPage = (clusterId: string) => `/c/${ clusterId }/explorer/internal-api`;

const STEVE_CLUSTER_PATH = /^\/k8s\/clusters\/([^/]+)\/v1(\/|$)/;

/**
 * The API page for a resource's API url (its `links.self`): a cluster's steve url goes to that cluster's page,
 * everything else (norman `/v3`, management `/v1`) to the global page
 *
 * @param url the API url
 * @param isClusterStore whether the resource is from a cluster store. Steve gives the local cluster's resources `/v1`
 * urls, which belong on the local cluster's page
 * @param clusterId the cluster a cluster store resource is in
 */
export function apiPagePath(url: string, isClusterStore: boolean, clusterId?: string): string {
  const { pathname, search } = new URL(url, window.location.origin);
  const path = isClusterStore && clusterId && pathname.startsWith('/v1') ? `/k8s/clusters/${ clusterId }${ pathname }` : pathname;
  const cluster = path.match(STEVE_CLUSTER_PATH)?.[1];

  return `${ cluster ? clusterApiPage(cluster) : GLOBAL_API_PAGE }${ path }${ search }`;
}

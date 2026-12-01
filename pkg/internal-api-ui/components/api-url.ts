import { BLANK_CLUSTER } from '@shell/store/store-types';
import { CLUSTER_PATH_SEGMENT, GLOBAL_PATH_SEGMENT } from '../routing';
import { API_UI_CONTEXT, ApiUiContext } from './contexts';

const API_ROOT = /^(\/v1|\/v3|\/k8s\/clusters\/[^/]+\/v1)(\/|$)/;
const STEVE_CLUSTER_PATH = /^\/k8s\/clusters\/([^/]+)\/v1(\/|$)/;
// The websocket isn't a resource the page can show. The raw kube api passthrough (`/apis`) never matches API_ROOT
const SUBSCRIBE = /\/subscribe$/;

/**
 * The API root of a path, e.g. `/v3`, `/v1` or `/k8s/clusters/c-123/v1`
 */
export function apiRootOf(apiPath: string): string | undefined {
  return apiPath.match(API_ROOT)?.[1];
}

/**
 * Steve returns `/v1/...` links for the local cluster, even under /k8s/clusters/local/v1. On the local cluster page they
 * become /k8s/clusters/local/v1 paths, so links and requests stay in the form the page uses
 */
function clusterPath(path: string, context: ApiUiContext, clusterId: string): string {
  return context === API_UI_CONTEXT.CLUSTER && clusterId === 'local' && path.startsWith('/v1') ? `/k8s/clusters/local${ path }` : path;
}

/**
 * The path and query an API link is requested by from this page (the request goes through the dashboard, whatever host
 * the API put in its links)
 */
export function apiPathOf(url: string, context: ApiUiContext, clusterId: string): string {
  const { pathname, search } = new URL(url, window.location.origin);

  return `${ clusterPath(pathname, context, clusterId) }${ search }`;
}

/**
 * The dashboard page for an API url, or undefined when the page can't show it.
 *
 * `origins` are the hosts the API answers on besides the page's own: the API builds its links from the host it was
 * asked on, which isn't the page's behind a proxy (e.g. the dev server)
 */
export function pageForApiUrl(url: string, context: ApiUiContext, clusterId: string, origins: string[] = []): string | undefined {
  let parsed: URL;

  try {
    parsed = new URL(url, window.location.origin);
  } catch (e) {
    return undefined;
  }

  if (parsed.origin !== window.location.origin && !origins.includes(parsed.origin)) {
    return undefined;
  }

  if (!API_ROOT.test(parsed.pathname) || SUBSCRIBE.test(parsed.pathname)) {
    return undefined;
  }

  const path = clusterPath(parsed.pathname, context, clusterId);
  const steveCluster = path.match(STEVE_CLUSTER_PATH)?.[1];

  if (steveCluster) {
    return `/c/${ steveCluster }/${ CLUSTER_PATH_SEGMENT }${ path }${ parsed.search }`;
  }

  return `/c/${ BLANK_CLUSTER }/${ GLOBAL_PATH_SEGMENT }${ path }${ parsed.search }`;
}

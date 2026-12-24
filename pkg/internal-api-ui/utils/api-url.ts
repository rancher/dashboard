import { LOCAL_CLUSTER } from '@shell/config/types';
import type { ApiBody } from '../types/api-request';

const API_ROOT = /^(\/v1|\/v3|\/k8s\/clusters\/[^/]+\/v1)(\/|$)/;
// The websocket isn't a resource the page can show. The raw kube api passthrough (`/apis`) never matches API_ROOT
const SUBSCRIBE = /\/subscribe$/;

/**
 * The API root of a path, e.g. `/v3`, `/v1` or `/k8s/clusters/c-123/v1`
 *
 * @param apiPath an API path, e.g. `/v1/configmaps`
 * @returns the root, or undefined for a path under none
 */
export function apiRootOf(apiPath: string): string | undefined {
  return apiPath.match(API_ROOT)?.[1];
}

/**
 * The cluster a steve API root is on
 *
 * @param root an API root, e.g. `/v1` or `/k8s/clusters/c-123/v1`
 * @returns `local` for `/v1`, the id for `/k8s/clusters/<id>/v1`, else undefined (norman's `/v3`, no root)
 */
export function clusterOfRoot(root?: string): string | undefined {
  return root === '/v1' ? LOCAL_CLUSTER : root?.match(/^\/k8s\/clusters\/([^/]+)\/v1$/)?.[1];
}

/**
 * The path and query an API link is requested by from this page (the request goes through the dashboard, whatever host
 * the API put in its links)
 *
 * @param url an absolute or relative API url
 * @returns its path and query
 */
export function apiPathOf(url: string): string {
  const { pathname, search } = new URL(url, window.location.origin);

  return `${ pathname }${ search }`;
}

/**
 * The api url (path and query) the page shows for a link or a typed url, or undefined when the page can't show it.
 *
 * `origins` are the hosts the API answers on besides the page's own: the API builds its links from the host it was
 * asked on, which isn't the page's behind a proxy (e.g. the dev server)
 *
 * @param url a link from a response, or a url the user typed
 * @param origins other hosts whose urls are the API's
 * @returns the path and query, or undefined when the page can't show it (another host, outside the API roots, a
 * subscribe socket, not a url)
 */
export function apiUrlOf(url: string, origins: string[] = []): string | undefined {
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

  return `${ parsed.pathname }${ parsed.search }`;
}

/**
 * The hosts a response's links are on, for `apiUrlOf`: its own self link's
 *
 * @param body a response body
 * @returns the self link's origin, or none when it has no self link that's a url
 */
export function originsOf(body: ApiBody): string[] {
  try {
    return [new URL(body?.links?.self).origin];
  } catch (e) {
    return [];
  }
}

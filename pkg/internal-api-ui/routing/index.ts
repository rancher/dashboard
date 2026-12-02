import { PluginRouteRecordRaw } from '@shell/core/types';
import { NAME as EXPLORER } from '@shell/config/product/explorer';
import { BLANK_CLUSTER } from '@shell/store/store-types';

export const GLOBAL_ROUTE_NAME = 'internal-api-ui-global';

// The cluster page's root is the Explorer side nav entry's own route, which `extendProduct` registers from the page's
// name: `c-cluster-explorer-<name>` at `/c/:cluster/explorer/<name>`
export const CLUSTER_PAGE_NAME = 'internal-api';
// Every cluster page below the root. A side nav page can't take the API path as a param, so it needs a route of its own
export const CLUSTER_API_PATH_ROUTE_NAME = `c-cluster-${ EXPLORER }-${ CLUSTER_PAGE_NAME }-path`;

export const GLOBAL_PATH_SEGMENT = 'internal-api-global';
export const CLUSTER_PATH_SEGMENT = `${ EXPLORER }/${ CLUSTER_PAGE_NAME }`;

const routes: PluginRouteRecordRaw[] = [
  {
    // No product, like the shell's own /prefs: the page has no entry in the top level menu
    parent: 'plain',
    route:  {
      name:      GLOBAL_ROUTE_NAME,
      path:      `/c/:cluster/${ GLOBAL_PATH_SEGMENT }/:apiPath(.*)*`,
      component: () => import('../pages/Global.vue'),
      meta:      { cluster: BLANK_CLUSTER },
    },
  },
  {
    parent: 'default',
    route:  {
      name:      CLUSTER_API_PATH_ROUTE_NAME,
      path:      `/c/:cluster/${ CLUSTER_PATH_SEGMENT }/:apiPath(.*)+`,
      component: () => import('../pages/Cluster.vue'),
      meta:      { product: EXPLORER },
    },
  },
];

export default routes;

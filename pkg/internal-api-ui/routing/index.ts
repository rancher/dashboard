import { PluginRouteRecordRaw } from '@shell/core/types';
import { NAME as EXPLORER } from '@shell/config/product/explorer';
import { BLANK_CLUSTER } from '@shell/store/store-types';

export const GLOBAL_ROUTE_NAME = 'internal-api-ui-global';
// Named as a page of the Explorer product, so the shell takes Explorer as the product from the route name
export const CLUSTER_ROUTE_NAME = `c-cluster-${ EXPLORER }-internal-api`;

export const GLOBAL_PATH_SEGMENT = 'internal-api-global';
export const CLUSTER_PATH_SEGMENT = 'internal-api-cluster';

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
      name:      CLUSTER_ROUTE_NAME,
      path:      `/c/:cluster/${ CLUSTER_PATH_SEGMENT }/:apiPath(.*)*`,
      component: () => import('../pages/Cluster.vue'),
      meta:      { product: EXPLORER },
    },
  },
];

export default routes;

import { PluginRouteRecordRaw } from '@shell/core/types';
import { BLANK_CLUSTER } from '@shell/store/store-types';

export const GLOBAL_ROUTE_NAME = 'internal-api-ui-global';

// The api url a view shows is the page's `api` query param, not part of its path
export const GLOBAL_PATH = `/c/${ BLANK_CLUSTER }/internal-api-global`;

const routes: PluginRouteRecordRaw[] = [
  {
    // No product, like the shell's own /prefs: the page has no entry in the top level menu
    parent: 'plain',
    route:  {
      name:      GLOBAL_ROUTE_NAME,
      path:      '/c/:cluster/internal-api-global',
      component: () => import('../pages/Global.vue'),
      meta:      { cluster: BLANK_CLUSTER },
    },
  },
];

export default routes;

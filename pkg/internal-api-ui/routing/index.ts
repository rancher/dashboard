import { PluginRouteRecordRaw } from '@shell/core/types';
import { BLANK_CLUSTER } from '@shell/store/store-types';

export const GLOBAL_ROUTE_NAME = 'internal-api-ui-global';

// The api url a view shows, with its cluster, is the page's `api` query param, not part of its path
export const GLOBAL_PATH = '/internal-api-global';

const routes: PluginRouteRecordRaw[] = [
  {
    // No product, like the shell's own /prefs: the page has no entry in the top level menu
    parent: 'plain',
    route:  {
      name:      GLOBAL_ROUTE_NAME,
      path:      GLOBAL_PATH,
      component: () => import('../pages/Global.vue'),
      // No cluster's context: the page's cluster switcher picks the one in the api url
      meta:      { cluster: BLANK_CLUSTER },
    },
  },
];

export default routes;

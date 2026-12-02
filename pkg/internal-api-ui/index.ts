import { importTypes } from '@rancher/auto-import';
import { IPlugin } from '@shell/core/types';
import { NAME as EXPLORER } from '@shell/config/product/explorer';
import { ProductChildCustomPage } from '@shell/core/plugin-products-external';
import { VIEW_IN_API } from '@shell/store/prefs';
import routes, { CLUSTER_PAGE_NAME } from './routing';
import { addHeaderMenu } from './header-menu';

// The cluster page's root, and its Cluster Explorer side nav entry
const clusterPage: ProductChildCustomPage = {
  name:      CLUSTER_PAGE_NAME,
  labelKey:  'internalApiUi.nav.cluster',
  component: () => import('./pages/Cluster.vue'),
  // Explorer's own group weights are 99 (cluster) down to 94 (policy): below them
  sideMenu:  { weight: 1 },
  // The same preference as `canViewInApi` (`@shell/utils/view-in-api`)
  enable:    { ifPref: VIEW_IN_API },
};

// Init the package
export default function(plugin: IPlugin): void {
  // Auto-import model, detail, edit from the folders
  importTypes(plugin);

  // Provide plugin metadata from package.json
  plugin.metadata = require('./package.json');

  plugin.addRoutes(routes);
  plugin.extendProduct(EXPLORER, [clusterPage]);
  addHeaderMenu(plugin);
}

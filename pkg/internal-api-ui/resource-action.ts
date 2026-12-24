import { ActionLocation, IExtension, TableRowAction, TABLE_ROW_ACTION_ID } from '@shell/core/types';
import { STORE } from '@shell/store/store-types';
import { apiPagePath } from './utils/view-in-api';
import ApiSlideIn from './components/ApiSlideIn.vue';

/**
 * Every resource's action menu entry: View in API, a slide-in panel showing the resource. A resource's `viewInApi()` runs
 * it too (e.g. the members page's role links), by its id
 *
 * @param extension the extension to add it to
 * @param store the root store, whose shell api opens the panel
 */
export function addResourceAction(extension: IExtension, store: any): void {
  const viewInApi: TableRowAction = {
    id:       TABLE_ROW_ACTION_ID.VIEW_IN_API,
    labelKey: 'internalApiUi.resourceAction',
    icon:     'icon-code',
    // The resource's own check: a self link and the preference
    enabled:  (resource: any) => !!resource.canViewInApi,
    invoke(_opts, [resource]) {
      // `isClusterStore` is only set on an extension's own stores, not the core `cluster` store
      const isClusterStore = resource.$getters['storeName'] === STORE.CLUSTER || !!resource.$getters['isClusterStore'];
      const { query } = apiPagePath(resource.links.self, isClusterStore, resource.$rootGetters['clusterId']);

      store.$shell.slideIn.open(ApiSlideIn, {
        width:  'wide',
        height: 'full',
        props:  { url: query.api },
      });
    },
  };

  extension.addAction(ActionLocation.TABLE, {}, viewInApi);
}

import { ActionLocation, IExtension, TableRowAction } from '@shell/core/types';
import { STORE } from '@shell/store/store-types';
import { apiPagePath, canViewInApi } from './utils/view-in-api';

const viewInInternalApi: TableRowAction = {
  labelKey: 'internalApiUi.resourceAction',
  icon:     'icon-code',
  enabled:  (resource: any) => resource.hasLink?.('self') && canViewInApi(resource.$rootGetters),
  invoke(_opts, [resource]) {
    // `isClusterStore` is only set on an extension's own stores, not the core `cluster` store
    const isClusterStore = resource.$getters['storeName'] === STORE.CLUSTER || !!resource.$getters['isClusterStore'];

    resource.currentRouter().push(apiPagePath(resource.links.self, isClusterStore, resource.$rootGetters['clusterId']));
  },
};

/**
 * Every resource's action menu entry: View in Internal API, the API page showing the resource
 *
 * @param extension the extension to add it to
 */
export function addResourceAction(extension: IExtension): void {
  extension.addAction(ActionLocation.TABLE, {}, viewInInternalApi);
}

import { DSL, IF_HAVE } from '@shell/store/type-map';

export const NAME = 'uiplugins';

export function init(store) {
  const { product } = DSL(store, NAME);

  // Add a product for UI Plugins - will appear in the top-level menu
  product({
    ifHave:              IF_HAVE.ADMIN_OR_PRIME, // rancher/ux#589: admins, and everyone on Prime (read-only Prime extensions)
    inStore:             'management',
    icon:                'extension',
    removable:           false,
    showClusterSwitcher: false,
    category:            'configuration',
    weight:              50,
    extendable:          false,
  });
}

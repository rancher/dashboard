import { ActionLocation, HeaderMenuAction, IExtension } from '@shell/core/types';
import { canViewInApi } from './utils/view-in-api';
import { GLOBAL_PATH } from './routing';

const viewInternalApi: HeaderMenuAction = {
  labelKey: 'internalApiUi.headerMenu.global',
  icon:     'icon-code',
  weight:   -10,
  enabled:  (ctx: any) => canViewInApi(ctx.$store.getters),
  invoke(this: any) {
    this.$router.push(GLOBAL_PATH);
  },
};

/**
 * The header three dot menu's entry: View Internal API, the API page with no context, on every page
 *
 * @param extension the extension to add it to
 */
export function addHeaderMenu(extension: IExtension): void {
  extension.addAction(ActionLocation.HEADER_MENU, {}, viewInternalApi);
}

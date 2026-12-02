import { ActionLocation, HeaderMenuAction, IPlugin } from '@shell/core/types';
import stevePaginationUtils from '@shell/plugins/steve/steve-pagination-utils';
import { canViewInApi } from '@shell/utils/view-in-api';
import { BLANK_CLUSTER, STORE } from '@shell/store/store-types';
import { apiPathOf, pageForApiUrl } from './components/api-url';
import { API_UI_CONTEXT } from './components/contexts';
import { GLOBAL_PATH_SEGMENT } from './routing';

/**
 * The API page for the dashboard page the user is on: a list, or a resource (detail, edit). A create page has no
 * resource yet, so it gets the list. Undefined when the type's schema has no collection link
 *
 * @param ctx the header, as header menu actions get it (`$store`, `$route`)
 */
export function apiPageForRoute(ctx: any): string | undefined {
  const {
    resource, namespace, id, cluster
  } = ctx.$route.params;
  const getters = ctx.$store.getters;
  const store = getters['currentStore'](resource);
  const schema = getters[`${ store }/schemaFor`](resource);
  const collection = schema?.links?.collection;

  if (!collection) {
    return undefined;
  }

  // Only the cluster store's urls are a cluster's (steve on `local` gives `/v1` links for it); management and rancher
  // are the global page's
  const context = store === STORE.CLUSTER ? API_UI_CONTEXT.CLUSTER : API_UI_CONTEXT.GLOBAL;
  let path = apiPathOf(collection, context, cluster);

  if (id) {
    path = `${ path }/${ namespace ? `${ namespace }/` : '' }${ id }`;
  } else if (store !== STORE.RANCHER && getters[`${ store }/paginationEnabled`]?.({ id: resource })) {
    // A server paginated list: the API page asks for the same page, sort and filters the list shows
    const pagination = getters[`${ store }/havePage`]?.(resource)?.request?.pagination;
    const params = pagination ? stevePaginationUtils.createParamsForPagination({ schema, opt: { pagination } }) : undefined;

    if (params) {
      path = `${ path }?${ params }`;
    }
  }

  return pageForApiUrl(path, context, cluster);
}

const globalInternalApi: HeaderMenuAction = {
  labelKey: 'internalApiUi.headerMenu.global',
  icon:     'icon-code',
  weight:   -10,
  enabled:  (ctx: any) => canViewInApi(ctx.$store.getters),
  invoke(this: any) {
    this.$router.push(`/c/${ BLANK_CLUSTER }/${ GLOBAL_PATH_SEGMENT }`);
  },
};

const resourceInternalApi: HeaderMenuAction = {
  labelKey: 'internalApiUi.headerMenu.resource',
  icon:     'icon-code',
  weight:   -20,
  enabled:  (ctx: any) => canViewInApi(ctx.$store.getters) && !!apiPageForRoute(ctx),
  invoke(this: any) {
    const page = apiPageForRoute(this);

    if (page) {
      this.$router.push(page);
    }
  },
};

/**
 * The header three dot menu's entries: Global Internal API (the global page's root) on every page, and Resource Internal
 * API (this list or resource on its API page) on a resource's pages
 */
export function addHeaderMenu(plugin: IPlugin): void {
  plugin.addAction(ActionLocation.HEADER_MENU, {}, globalInternalApi);
  plugin.addAction(ActionLocation.HEADER_MENU, { resource: ['*'] }, resourceInternalApi);
}

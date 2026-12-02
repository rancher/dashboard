import { VIEW_IN_API } from '@shell/store/prefs';

/**
 * Whether the user can see the API pages (`pkg/internal-api-ui`) and the links to them. Every entry point uses this.
 *
 * Today it's the `view-in-api` user preference. The Explorer side nav entry is gated on the same preference through
 * its `enable.ifPref`, so a change here (e.g. to a feature flag) changes that gate too
 *
 * @param getters the root store's getters
 */
export function canViewInApi(getters: any): boolean {
  return !!getters['prefs/get'](VIEW_IN_API);
}

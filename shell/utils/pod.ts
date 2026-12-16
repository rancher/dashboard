import { POD } from '@shell/config/types';
import { TableColumn } from '@shell/types/store/type-map';
import { VuexStoreGetters } from '@shell/types/store/vuex';
import { POD_LAST_RESTART_FIELD, POD_RESTART_FIELD } from '@shell/types/resources/pod';

/**
 * Vai can sort on parts of a pod's restarts field, but these paths can't be read in the browser
 */
const VAI_ONLY_SORT_FIELDS: { [field: string]: string } = {
  [POD_RESTART_FIELD]:      'restartsCountSort',
  [POD_LAST_RESTART_FIELD]: 'restartsLastSort',
};

/**
 * Headers for a table of pods that's sorted in the browser rather than server-side paginated
 *
 * When server-side pagination is enabled for pods use the paginated Pods list's headers, so the table sorts pods in the same order as that list
 */
export function podTableHeaders(getters: VuexStoreGetters, podSchema: any): TableColumn[] {
  if (!getters['cluster/paginationEnabled']?.({ id: POD })) {
    return getters['type-map/headersFor'](podSchema);
  }

  return getters['type-map/headersFor'](podSchema, true).map((h: TableColumn) => {
    if (!Array.isArray(h.sort) || !h.sort.some((s) => VAI_ONLY_SORT_FIELDS[s])) {
      return h;
    }

    return { ...h, sort: h.sort.map((s) => VAI_ONLY_SORT_FIELDS[s] || s) };
  });
}

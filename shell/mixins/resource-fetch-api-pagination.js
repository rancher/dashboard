import { NAMESPACE_FILTER_ALL } from '@shell/utils/namespace-filter';
import { MANAGEMENT, NAMESPACE } from '@shell/config/types';
import { ALL_NAMESPACES } from '@shell/store/prefs';
import { mapGetters } from 'vuex';
import { ResourceListComponentName } from '../components/ResourceList/resource-list.config';
import paginationUtils from '@shell/utils/pagination-utils';
import debounce from 'lodash/debounce';
import { PaginationParamFilter, PaginationFilterField, PaginationFilterEquality, PaginationArgs } from '@shell/types/store/pagination.types';
import stevePaginationUtils from '@shell/plugins/steve/steve-pagination-utils';
import { STEVE_WATCH_MODE } from '@shell/types/store/subscribe.types';
import { isConfigurableTablesEnabled } from '@shell/utils/table-views/feature';
import { NAME_FILTER_QUERY, STATE_FILTER_QUERY } from '@shell/config/query-params';

export function parseStateFilter(stateFilter) {
  if (!stateFilter) {
    return null;
  }

  const states = stateFilter.split(',').filter(Boolean);

  if (!states.length) {
    return null;
  }

  return [new PaginationFilterField({
    field:    'metadata.state.name',
    value:    states.join(','),
    equality: PaginationFilterEquality.IN,
  })];
}

export function parseNameFilter(nameFilter) {
  if (!nameFilter) {
    return null;
  }

  return [new PaginationFilterField({
    field: 'metadata.name',
    value: nameFilter,
    exact: false,
  })];
}

/**
 * Companion mixin used with `resource-fetch` for `ResourceList` to determine if the user needs to filter the list by a single namespace
 */
export default {

  props: {
    namespaced: {
      type:    Boolean,
      default: null, // Automatic from schema
    },

    /**
     * Where in the ui this mixin is used. For instance the home page cluster list would be `home`
     */
    context: {
      type:    String,
      default: null,
    },
  },

  data() {
    return {
      forceUpdateLiveAndDelayed: 0,
      /**
       * This of type `OptPagination`
       */
      pPagination:               null,
      // Avoid scenarios where namespace is updated just before other pagination changes come in
      debouncedSetPagination:    debounce(this.setPagination, 50),

      /**
       * Apply these additional filters given the ns / project header selection
       */
      requestFilters: {
        filters:                 [],
        projectsOrNamespaces:    [],
        namespaceClassification: undefined,
        /**
         * The filters are being worked out, so a request now would include resources they'll remove
         */
        pending:                 false,
      },

      paginationFromList: null,

      isPaginationManualRefreshEnabled: paginationUtils.isListManualRefreshEnabled({ rootGetters: this.$store.getters }),
    };
  },

  methods: {
    /**
     * @param {PaginationArgs} pagination
     */
    setPagination(pagination) {
      if (pagination) {
        this.pPagination = pagination;
      }
    },

    linkedFilterChanged() {
      if (!isConfigurableTablesEnabled(this.$store)) {
        this.paginationChanged(this.paginationFromList);
      }
    },

    /**
     * Primary point that handles changes from either a table or the namespace filter
     */
    paginationChanged(event) {
      if (!event) {
        return;
      }

      this.paginationFromList = event;

      if (this.requestFilters.pending) {
        // Made once the ns filters are ready
        return;
      }

      const {
        page, perPage, filter, sort, descending, viewFilters
      } = event;
      // With table views the states and name are terms in the table's query instead
      const tableViews = isConfigurableTablesEnabled(this.$store);
      const stateFilters = tableViews ? [] : parseStateFilter(this.$route?.query?.[STATE_FILTER_QUERY]) || [];
      const nameFilters = tableViews ? [] : parseNameFilter(this.$route?.query?.[NAME_FILTER_QUERY]) || [];
      const searchFilters = filter.searchQuery ? filter.searchFields.map((field) => new PaginationFilterField({
        field,
        value: filter.searchQuery,
        exact: false,
      })) : [];

      const pagination = new PaginationArgs({
        page,
        pageSize: perPage,
        sort:     sort?.map((field) => ({
          field,
          asc: !descending
        })),
        projectsOrNamespaces:    this.requestFilters.projectsOrNamespaces,
        namespaceClassification: this.requestFilters.namespaceClassification,
        filters:                 [
          new PaginationParamFilter({ fields: searchFilters }),
          new PaginationParamFilter({ fields: stateFilters }),
          new PaginationParamFilter({ fields: nameFilters }),
          ...this.requestFilters.filters, // Apply the additional filters. these aren't from the user but from ns filtering
          ...(viewFilters || []), // Table views toolbar filters (AND'd with everything else)
        ]
      });

      this.debouncedSetPagination(pagination);
    },

    /**
     * @param {PaginationArgs} neu
     * @param {PaginationArgs} old
     */
    paginationEqual(neu, old) {
      if (!neu.page) {
        // Not valid, count as not equal
        return false;
      }

      if (paginationUtils.paginationEqual(neu, old)) {
        return true;
      }

      return false;
    },

    calcCanPaginate() {
      if (!this.resource) {
        return false;
      }

      const args = {
        id:      this.resource.id || this.resource,
        context: this.context,
      };

      return this.$store.getters[`${ this.overrideInStore || this.inStore }/paginationEnabled`]?.(args);
    }
  },

  computed: {
    ...mapGetters(['currentProduct', 'isAllNamespaces']),

    /**
     * Why is this a specific getter and not not in mapGetters?
     *
     * Adding it to mapGetters means the kubewarden unit tests fail as they don't mock it....
     */
    namespaceFilters() {
      return this.$store.getters['namespaceFilters'];
    },

    /**
     * Does the user need to update the filter to supply valid options?
     */
    paginationNsFilterRequired() {
      return this.canPaginate && !this.__validPaginationNsFilter;
    },

    /**
     * Check if the Project/Namespace filter from the header contains a valid ns / project filter
     */
    __validPaginationNsFilter() {
      return paginationUtils.validateNsProjectFilters(this.namespaceFilters);
    },

    /**
     * ResourceList imports resource-fetch --> this mixin
     * When there is no custom list this is fine (ResourceList with mixins --> ResourceTable)
     * When there is a custom list there are two instances of this mixin (ResourceList with mixins --> CustomList with mixins --> ResourceTable)
     * - In this scenario, reduce churn by exiting earlier if mixin is from parent ResourceList and leave work for CustomList mixins
     */
    isResourceList() {
      return !!this.hasListComponent;
    },

    /**
     * Is Pagination supported and has the table supplied pagination settings from the table?
     */
    pagination() {
      if (this.isResourceList) {
        return;
      }

      return this.canPaginate ? this.pPagination : '';
    },

    /**
     * The list's scope without the query. Not `pagination` minus the view's filters: that is
     * debounced, so it lags the query being typed
     *
     * @returns {{page: number, sort: object[], filters: PaginationParamFilter[], projectsOrNamespaces: string[], namespaceClassification?: PaginationNamespaceClassification}}
     */
    paginationScope() {
      // A copy, because `apiFilter` appends to it; shaped like a full request for the same reason
      const scope = {
        page:                    1,
        sort:                    [],
        filters:                 [...this.requestFilters.filters],
        projectsOrNamespaces:    this.requestFilters.projectsOrNamespaces,
        namespaceClassification: this.requestFilters.namespaceClassification,
      };

      // Eg the cluster list's, which keeps harvester clusters out
      return this.apiFilter ? this.apiFilter(scope) : scope;
    },

    /**
     * Should this list be paginated via API?
     */
    canPaginate() {
      if (this.isResourceList) {
        return;
      }

      return this.calcCanPaginate();
    },

    paginationResult() {
      if (this.isResourceList || !this.canPaginate) {
        return;
      }

      return this.havePaginated?.result;
    },

    havePaginated() {
      if (this.isResourceList) {
        return;
      }

      return this.$store.getters[`${ this.overrideInStore || this.inStore }/havePage`](this.resource);
    },

    /**
      * Links to ns.isSystem and covers things like ns with system annotation, hardcoded list, etc
      */
    productHidesSystemNamespaces() {
      return this.currentProduct?.hideSystemResources;
    },

    /**
      * Links to ns.isObscure and covers things like `c-`, `user-`, etc (see OBSCURE_NAMESPACE_PREFIX)
      */
    showDynamicRancherNamespaces() {
      return this.$store.getters['prefs/get'](ALL_NAMESPACES);
    },

    isNamespaced() {
      if (this.namespaced !== null) { // null is the default value
        // This is an override, but only if it's set
        return !!this.namespaced;
      }

      return this.schema?.attributes?.namespaced;
    }
  },

  watch: {
    /**
     * Monitor the rows to ensure deleting the last entry in a server-side paginated page doesn't
     * result in an empty page
     */
    rows(neu) {
      if (!this.canPaginate || !this.pagination || this.isResourceList) {
        return;
      }

      if (this.pagination.page > 1 && neu.length === 0) {
        this.setPagination({
          ...this.pagination,
          page: this.pagination.page - 1
        });
      }
    },

    namespaceFilters: {
      immediate: true,
      async handler(neu, old) {
        if (!this.canPaginate || !this.isNamespaced || !this.currentProduct?.showNamespaceFilter) {
          return;
        }

        if (this.isResourceList) {
          return;
        }

        // Transitioning from no ns filters to no ns filters should be avoided
        const neuEmpty = !neu || neu.length === 0 || neu[0] === NAMESPACE_FILTER_ALL;
        const oldEmpty = !old || old.length === 0 || old[0] === NAMESPACE_FILTER_ALL;

        if (neuEmpty && oldEmpty) {
          const allButHidingSystemResources = this.isAllNamespaces && (!this.showDynamicRancherNamespaces || this.productHidesSystemNamespaces);

          // If we're showing all... and not hiding system or obscure ns then don't go through filter process
          if (!allButHidingSystemResources) {
            return;
          }
        }

        this.requestFilters.pending = true;
        const supportsNamespaceClassification = await paginationUtils.isNamespaceClassificationSupported({ dispatch: this.$store.dispatch });

        const {
          projectsOrNamespaces,
          filters,
          namespaceClassification
        } = stevePaginationUtils.createParamsFromNsFilter({
          allNamespaces:                 this.$store.getters[`${ this.currentProduct?.inStore }/all`](NAMESPACE),
          selection:                     neu,
          isAllNamespaces:               this.isAllNamespaces,
          isLocalCluster:                this.$store.getters['currentCluster']?.isLocal,
          showReservedRancherNamespaces: this.showDynamicRancherNamespaces,
          productHidesSystemNamespaces:  this.productHidesSystemNamespaces,
          supportsNamespaceClassification,
        });

        this.requestFilters.filters = filters;
        this.requestFilters.projectsOrNamespaces = projectsOrNamespaces;
        this.requestFilters.namespaceClassification = namespaceClassification;
        // The requestFilters watchers make the request
        this.requestFilters.pending = false;
      }
    },

    'requestFilters.filters'() {
      this.paginationChanged(this.paginationFromList);
    },

    'requestFilters.projectsOrNamespaces'() {
      this.paginationChanged(this.paginationFromList);
    },

    'requestFilters.namespaceClassification'() {
      this.paginationChanged(this.paginationFromList);
    },

    // Clear filter, or Back, changes the states or name without opening the list again
    [`$route.query.${ STATE_FILTER_QUERY }`]() {
      this.linkedFilterChanged();
    },

    [`$route.query.${ NAME_FILTER_QUERY }`]() {
      this.linkedFilterChanged();
    },

    /**
     * When a pagination is required and the user changes page / sort / filter, kick off a new set of API requests
     *
     * @param {StorePaginationResult} neu
     * @param {StorePaginationResult} old
     */
    async pagination(neu, old) {
      if (!this.canPaginate) {
        return;
      }

      // ResourceList has two modes
      // 1) ResourceList component handles API request to fetch resources
      // 2) Custom list component handles API request to fetch resources
      //
      // This covers case 2, so ignore case 1
      if (this.isResourceList) {
        return;
      }

      if (neu && this.$options.name !== ResourceListComponentName && !!this.$fetch && !this.paginationEqual(neu, old)) {
        await this.$fetch(false);
        // Ensure any live/delayed columns get updated
        this.forceUpdateLiveAndDelayed = new Date().getTime();
      }
    },

    /**
     * If the pagination result has changed fetch secondary resources
     *
     * Lists should implement fetchPageSecondaryResources to fetch them
     *
     * @param {StorePaginationResult} neu
     * @param {StorePaginationResult} old
     */
    async paginationResult(neu, old) {
      if (!this.fetchPageSecondaryResources || !neu ) { // || neu.timestamp === old?.timestamp
        return;
      }

      if (neu.timestamp === old?.timestamp) {
        // This occurs when the user returns to the page... and pagination hasn't actually changed
        return;
      }

      await this.fetchPageSecondaryResources({
        canPaginate: this.canPaginate, force: false, page: this.rows, pagResult: this.paginationResult
      });
    }
  },

  async beforeUnmount() {
    if (this.havePaginated || this.canPaginate) {
      const store = this.overrideInStore || this.inStore;
      // of type @STEVE_WATCH_PARAMS
      const watchArgs = {
        type: this.resource,
        mode: STEVE_WATCH_MODE.RESOURCE_CHANGES,
      };

      // Ensure that a resource remains in the store... and it's the same reference as before
      // We'll do this for the mgmt cluster if there's a currentCluster set, otherwise we become unstuck
      // (on nav we ensure currentCluster exists, but beforeUnmount fires afterwards, removing the cluster from pages that are using it)
      const retainResource = this.resource === MANAGEMENT.CLUSTER && this.currentCluster ? this.currentCluster : null;

      // Forget (unwatch, clear from store) the list's resource
      await this.$store.dispatch(`${ store }/forgetType`, {
        type:           this.resource,
        compareWatches: (watchParams) => {
          return watchParams.type === watchArgs.type && watchParams.mode === watchArgs.mode;
        },
        unwatch: true,
        forget:  !retainResource
      });

      if (!!retainResource) {
        // The end state should be just like we've dispatched `${store}/find`

        try {
          // Clone to ensure we can load each property of A into B without worrying about them being the same reference
          const clone = await this.$store.dispatch(`${ store }/clone`, { resource: retainResource });

          // Load the resource. It's already in the store but this makes sure any legacy state (like havePage) is reset
          await this.$store.dispatch(`${ store }/load`, {
            data:                clone,
            existing:            retainResource,
            invalidatePageCache: true,
          });

          // Watch the resource.
          await this.$store.dispatch(`${ store }/watch`, {
            type: this.resource,
            id:   retainResource.id,
          });
        } catch (error) {
          console.error('Error occurred whilst trying to retain the management cluster in cache and correctly watched', error); // eslint-disable-line no-console
        }
      }
    }
  }
};

import { shallowMount } from '@vue/test-utils';
import CollectionControls from '../CollectionControls.vue';
import { COLLECTION_MODE, CollectionMode } from '../../utils/collection-query';

// LabeledSelect's mixins, used by the children, use the rest of vuex
jest.mock('vuex', () => ({ ...jest.requireActual('vuex'), useStore: () => ({}) }));
jest.mock('@shell/composables/useI18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

describe('component: CollectionControls', () => {
  const collectionFilters = { name: { modifiers: ['eq', 'prefix'] } };
  const pageSizeOptions = [10, 50, 100];

  // What each stubbed child's changes() gives, for Apply
  let filterChanges: Record<string, any> = {};
  let sortChanges: Record<string, any> = {};

  // The stubs keep the children's props and give Apply a changes() to call
  const stubs = {
    CollectionPaging: {
      name:     'CollectionPaging',
      props:    ['mode', 'response', 'apiUrl', 'pageSizeOptions'],
      emits:    ['navigate'],
      template: '<div data-testid="paging" />',
    },
    CollectionFilter: {
      name:     'CollectionFilter',
      props:    ['mode', 'apiUrl', 'collectionFilters'],
      template: '<div data-testid="filter" />',
      methods:  { changes: () => filterChanges },
    },
    CollectionSort: {
      name:     'CollectionSort',
      props:    ['mode', 'apiUrl', 'response'],
      emits:    ['navigate'],
      template: '<div data-testid="sort" />',
      methods:  { changes: () => sortChanges },
    },
  };

  const mountComponent = (mode: CollectionMode, apiUrl: string, response?: any) => shallowMount(CollectionControls, {
    props: {
      mode, apiUrl, response, pageSizeOptions, collectionFilters
    },
    global: {
      stubs,
      mocks: { t: (key: string) => key },
    },
  });

  beforeEach(() => {
    filterChanges = {};
    sortChanges = {};
  });

  describe('steve without vai', () => {
    it('should show the info banner and nothing else', () => {
      const wrapper = mountComponent(COLLECTION_MODE.STEVE_NO_VAI, '/v1/pods', { count: 3 });

      expect(wrapper.find('[data-testid="api-ui-collection-unavailable"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="api-ui-collection-controls"]').exists()).toBe(false);
      expect(wrapper.findComponent(stubs.CollectionPaging).exists()).toBe(false);
      expect(wrapper.findComponent(stubs.CollectionFilter).exists()).toBe(false);
      expect(wrapper.findComponent(stubs.CollectionSort).exists()).toBe(false);
      expect(wrapper.find('[data-testid="api-ui-collection-apply"]').exists()).toBe(false);
    });
  });

  describe.each([
    ['norman', COLLECTION_MODE.NORMAN, '/v3/clusters', { pagination: { total: 1 }, sort: { name: 'name', links: {} } }],
    ['steve-vai', COLLECTION_MODE.STEVE_VAI, '/v1/pods', { count: 1 }],
  ])('%s', (_name, mode, apiUrl, response) => {
    it('should show no banner, and the paging, filter and sort, then Apply, in that order', () => {
      const wrapper = mountComponent(mode, apiUrl, response);
      const controls = wrapper.find('[data-testid="api-ui-collection-controls"]');

      expect(wrapper.find('[data-testid="api-ui-collection-unavailable"]').exists()).toBe(false);
      expect(Array.from(controls.element.children).map((child) => child.getAttribute('data-testid'))).toStrictEqual([
        'paging', 'filter', 'sort', 'api-ui-collection-apply',
      ]);
    });

    it('should give the paging the mode, response, url and page sizes', () => {
      const wrapper = mountComponent(mode, apiUrl, response);

      expect(wrapper.findComponent(stubs.CollectionPaging).props()).toStrictEqual({
        mode, response, apiUrl, pageSizeOptions
      });
    });

    it('should give the filter the mode, url and collectionFilters', () => {
      const wrapper = mountComponent(mode, apiUrl, response);

      expect(wrapper.findComponent(stubs.CollectionFilter).props()).toStrictEqual({
        mode, apiUrl, collectionFilters
      });
    });

    it('should give the sort the mode, url and response', () => {
      const wrapper = mountComponent(mode, apiUrl, response);

      expect(wrapper.findComponent(stubs.CollectionSort).props()).toStrictEqual({
        mode, apiUrl, response
      });
    });

    it('should re-emit the paging\'s navigate', () => {
      const wrapper = mountComponent(mode, apiUrl, response);

      wrapper.findComponent(stubs.CollectionPaging).vm.$emit('navigate', `${ apiUrl }?page=2`);

      expect(wrapper.emitted('navigate')).toStrictEqual([[`${ apiUrl }?page=2`]]);
    });

    it('should re-emit the sort\'s navigate', () => {
      const wrapper = mountComponent(mode, apiUrl, response);

      wrapper.findComponent(stubs.CollectionSort).vm.$emit('navigate', `${ apiUrl }?sort=name`);

      expect(wrapper.emitted('navigate')).toStrictEqual([[`${ apiUrl }?sort=name`]]);
    });
  });

  describe('without a response', () => {
    it.each([
      ['norman', COLLECTION_MODE.NORMAN],
      ['steve-vai', COLLECTION_MODE.STEVE_VAI],
    ])('should show no paging but the filter for %s', (_name, mode) => {
      const wrapper = mountComponent(mode, '/v1/pods');

      expect(wrapper.findComponent(stubs.CollectionPaging).exists()).toBe(false);
      expect(wrapper.findComponent(stubs.CollectionFilter).exists()).toBe(true);
    });

    it('should still show the sort for steve-vai', () => {
      const wrapper = mountComponent(COLLECTION_MODE.STEVE_VAI, '/v1/pods?sort=metadata.name');

      expect(wrapper.findComponent(stubs.CollectionSort).exists()).toBe(true);
    });

    it('should show no sort for norman', () => {
      const wrapper = mountComponent(COLLECTION_MODE.NORMAN, '/v3/clusters');

      expect(wrapper.findComponent(stubs.CollectionSort).exists()).toBe(false);
    });
  });

  describe('sort', () => {
    it('should show norman\'s only with response.sort', () => {
      const without = mountComponent(COLLECTION_MODE.NORMAN, '/v3/clusters', { pagination: {} });
      const withSort = mountComponent(COLLECTION_MODE.NORMAN, '/v3/clusters', { pagination: {}, sort: { name: 'name' } });

      expect(without.findComponent(stubs.CollectionSort).exists()).toBe(false);
      expect(withSort.findComponent(stubs.CollectionSort).exists()).toBe(true);
    });

    it('should show vai\'s also without response.sort', () => {
      const wrapper = mountComponent(COLLECTION_MODE.STEVE_VAI, '/v1/pods', { count: 3 });

      expect(wrapper.findComponent(stubs.CollectionSort).exists()).toBe(true);
    });
  });

  describe('apply', () => {
    it('should emit one navigate with the vai filter and sort set, page dropped and other params kept', async() => {
      filterChanges = { filter: ['metadata.name=x'], page: undefined };
      sortChanges = { sort: '-metadata.name', page: undefined };

      const wrapper = mountComponent(COLLECTION_MODE.STEVE_VAI, '/v1/pods?exclude=metadata.managedFields&filter=old&sort=old&page=3&pagesize=10', { count: 30 });

      await wrapper.find('[data-testid="api-ui-collection-apply"]').trigger('click');

      expect(wrapper.emitted('navigate')).toStrictEqual([[
        '/v1/pods?exclude=metadata.managedFields&pagesize=10&filter=metadata.name=x&sort=-metadata.name'
      ]]);
    });

    it('should drop the filter and sort when there are none', async() => {
      filterChanges = { filter: [], page: undefined };
      sortChanges = { sort: undefined, page: undefined };

      const wrapper = mountComponent(COLLECTION_MODE.STEVE_VAI, '/v1/pods?filter=old&sort=old&page=3&pagesize=10', { count: 30 });

      await wrapper.find('[data-testid="api-ui-collection-apply"]').trigger('click');

      expect(wrapper.emitted('navigate')).toStrictEqual([['/v1/pods?pagesize=10']]);
    });

    it('should emit one navigate with norman\'s filter params set, marker dropped and other params kept', async() => {
      filterChanges = {
        name: ['a'], state_ne: ['active'], marker: undefined
      };
      sortChanges = {};

      const wrapper = mountComponent(COLLECTION_MODE.NORMAN, '/v3/clusters?name=old&limit=10&marker=m&exclude=x', { pagination: {}, sort: { name: 'name' } });

      await wrapper.find('[data-testid="api-ui-collection-apply"]').trigger('click');

      expect(wrapper.emitted('navigate')).toStrictEqual([['/v3/clusters?limit=10&exclude=x&name=a&state_ne=active']]);
    });

    it('should apply the filter alone when there is no sort', async() => {
      filterChanges = { name: ['a'], marker: undefined };

      const wrapper = mountComponent(COLLECTION_MODE.NORMAN, '/v3/clusters?marker=m', { pagination: {} });

      await wrapper.find('[data-testid="api-ui-collection-apply"]').trigger('click');

      expect(wrapper.emitted('navigate')).toStrictEqual([['/v3/clusters?name=a']]);
    });
  });
});

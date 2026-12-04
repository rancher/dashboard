import { shallowMount } from '@vue/test-utils';
import { LabeledInput } from '@components/Form/LabeledInput';
import { RcButton } from '@components/RcButton';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import CollectionSort from '../CollectionSort.vue';
import { COLLECTION_MODE, CollectionMode } from '../../utils/collection-query';

// LabeledSelect's mixins use the rest of vuex
jest.mock('vuex', () => ({ ...jest.requireActual('vuex'), useStore: () => ({}) }));
jest.mock('@shell/composables/useI18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

describe('component: CollectionSort', () => {
  const normanSort = {
    name:  'name',
    order: 'asc',
    links: {
      state: '/v3/clusters?sort=state', name: '/v3/clusters?sort=name', created: '/v3/clusters?sort=created'
    },
    reverse: '/v3/clusters?order=desc&sort=name',
  };

  const mountComponent = (props: { mode: CollectionMode, apiUrl: string, response?: any }) => shallowMount(CollectionSort, {
    props,
    global: { mocks: { t: (key: string) => key } },
  });

  const mountNorman = (sort: Record<string, any> | undefined = normanSort) => mountComponent({
    mode: COLLECTION_MODE.NORMAN, apiUrl: '/v3/clusters', response: sort ? { sort } : {}
  });

  const mountVai = (apiUrl: string) => mountComponent({ mode: COLLECTION_MODE.STEVE_VAI, apiUrl });

  // The stubbed RcButtons' left icons, for the buttons with this test id
  const iconsOf = (wrapper: ReturnType<typeof mountComponent>, testId: string) => wrapper.findAllComponents(RcButton)
    .filter((button) => button.attributes('data-testid') === testId)
    .map((button) => button.props('leftIcon'));

  describe('norman', () => {
    it('should offer the sort.links keys, sorted, as the field options', () => {
      const wrapper = mountNorman();

      expect(wrapper.findComponent(LabeledSelect).props('options')).toStrictEqual(['created', 'name', 'state']);
    });

    it('should select sort.name', () => {
      const wrapper = mountNorman();

      expect(wrapper.findComponent(LabeledSelect).props('value')).toBe('name');
    });

    it('should emit navigate with the link of the chosen field', () => {
      const wrapper = mountNorman();

      wrapper.findComponent(LabeledSelect).vm.$emit('update:value', 'state');

      expect(wrapper.emitted('navigate')).toStrictEqual([['/v3/clusters?sort=state']]);
    });

    it('should emit nothing for a field without a link', () => {
      const wrapper = mountNorman();

      wrapper.findComponent(LabeledSelect).vm.$emit('update:value', 'unknown');

      expect(wrapper.emitted('navigate')).toBeUndefined();
    });

    it.each([
      ['asc', 'sort-up', 'internalApiUi.collection.sort.ascending'],
      [undefined, 'sort-up', 'internalApiUi.collection.sort.ascending'],
      ['desc', 'sort-down', 'internalApiUi.collection.sort.descending'],
    ])('should show the order button for order %p as %s, labelled and titled %s', (order, icon, label) => {
      const wrapper = mountNorman({ ...normanSort, order });
      const button = wrapper.find('[data-testid="api-ui-sort-order"]');

      expect(iconsOf(wrapper, 'api-ui-sort-order')).toStrictEqual([icon]);
      expect(button.attributes('aria-label')).toBe(label);
      expect(button.attributes('title')).toBe(label);
    });

    it('should emit navigate with sort.reverse from the order button', async() => {
      const wrapper = mountNorman();

      await wrapper.find('[data-testid="api-ui-sort-order"]').trigger('click');

      expect(wrapper.emitted('navigate')).toStrictEqual([['/v3/clusters?order=desc&sort=name']]);
    });

    it('should show no order button without sort.reverse', () => {
      const wrapper = mountNorman({ ...normanSort, reverse: undefined });

      expect(wrapper.find('[data-testid="api-ui-sort-order"]').exists()).toBe(false);
    });

    it('should show no vai rows and no tooltip', () => {
      const wrapper = mountNorman();

      expect(wrapper.find('[data-testid="api-ui-sort-row"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="api-ui-sort-add"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="api-ui-sort-tooltip"]').exists()).toBe(false);
    });

    it('should have no changes', () => {
      const wrapper = mountNorman();

      expect(wrapper.vm.changes()).toStrictEqual({});
    });
  });

  describe('vai', () => {
    it('should show a row for each field of the url\'s sort param', () => {
      const wrapper = mountVai('/v1/pods?sort=metadata.name,-metadata.namespace&pagesize=10');
      const rows = wrapper.findAll('[data-testid="api-ui-sort-row"]');

      expect(rows).toHaveLength(2);
      expect(wrapper.findAllComponents(LabeledInput).map((input) => input.props('value'))).toStrictEqual(['metadata.name', 'metadata.namespace']);
      expect(iconsOf(wrapper, 'api-ui-sort-direction')).toStrictEqual(['sort-up', 'sort-down']);
    });

    it('should rebuild the rows when the url changes', async() => {
      const wrapper = mountVai('/v1/pods?sort=metadata.name');

      await wrapper.setProps({ apiUrl: '/v1/pods?sort=a,b,-c' });

      expect(wrapper.findAll('[data-testid="api-ui-sort-row"]')).toHaveLength(3);
      expect(wrapper.vm.changes()).toStrictEqual({ sort: 'a,b,-c', page: undefined });
    });

    it('should add an empty ascending row with Add', async() => {
      const wrapper = mountVai('/v1/pods');

      await wrapper.find('[data-testid="api-ui-sort-add"]').trigger('click');

      expect(wrapper.findAll('[data-testid="api-ui-sort-row"]')).toHaveLength(1);
      expect(iconsOf(wrapper, 'api-ui-sort-direction')).toStrictEqual(['sort-up']);
    });

    it('should drop a row with Remove', async() => {
      const wrapper = mountVai('/v1/pods?sort=a,b');

      await wrapper.findAll('[data-testid="api-ui-sort-remove"]')[0].trigger('click');

      expect(wrapper.findAll('[data-testid="api-ui-sort-row"]')).toHaveLength(1);
      expect(wrapper.vm.changes()).toStrictEqual({ sort: 'b', page: undefined });
    });

    it('should flip a row\'s direction with the direction toggle', async() => {
      const wrapper = mountVai('/v1/pods?sort=a,-b');

      await wrapper.findAll('[data-testid="api-ui-sort-direction"]')[0].trigger('click');
      await wrapper.findAll('[data-testid="api-ui-sort-direction"]')[1].trigger('click');

      expect(wrapper.vm.changes()).toStrictEqual({ sort: '-a,b', page: undefined });
      expect(iconsOf(wrapper, 'api-ui-sort-direction')).toStrictEqual(['sort-down', 'sort-up']);
    });

    it('should set sort and drop page in changes()', () => {
      const wrapper = mountVai('/v1/pods?sort=metadata.name&page=3');

      expect(wrapper.vm.changes()).toStrictEqual({ sort: 'metadata.name', page: undefined });
      expect(Object.keys(wrapper.vm.changes())).toStrictEqual(['sort', 'page']);
    });

    it('should include a typed field in changes()', async() => {
      const wrapper = mountVai('/v1/pods');

      await wrapper.find('[data-testid="api-ui-sort-add"]').trigger('click');
      wrapper.findComponent(LabeledInput).vm.$emit('update:value', 'metadata.creationTimestamp');

      expect(wrapper.vm.changes()).toStrictEqual({ sort: 'metadata.creationTimestamp', page: undefined });
    });

    it('should set sort to undefined without rows', () => {
      const wrapper = mountVai('/v1/pods?pagesize=10');

      expect(wrapper.vm.changes()).toStrictEqual({ sort: undefined, page: undefined });
    });

    it('should show the tooltip about steve sorting a subset of properties', () => {
      const wrapper = mountVai('/v1/pods');
      const tooltip = wrapper.find('[data-testid="api-ui-sort-tooltip"]');

      expect(tooltip.exists()).toBe(true);
      expect(tooltip.attributes('content')).toBe('internalApiUi.collection.sort.vaiFields');
    });

    it('should show no norman field select', () => {
      const wrapper = mountVai('/v1/pods');

      expect(wrapper.findComponent(LabeledSelect).exists()).toBe(false);
    });
  });
});

import { shallowMount } from '@vue/test-utils';
import ResourceLabeledSelect from '@shell/components/form/ResourceLabeledSelect.vue';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import { RESOURCE_LABEL_SELECT_MODE } from '@shell/types/components/resourceLabeledSelect';
import { labelSelectPaginationFunction } from '@shell/components/form/labeled-select-utils/labeled-select.utils';

jest.mock('@shell/components/form/labeled-select-utils/labeled-select.utils', () => ({ labelSelectPaginationFunction: jest.fn().mockResolvedValue({ page: [], total: 0 }) }));

const mockStore = {
  getters: {
    currentStore:                jest.fn().mockReturnValue('cluster'),
    'cluster/schema':            jest.fn().mockReturnValue(undefined),
    'cluster/paginationEnabled': jest.fn().mockReturnValue(true),
    'cluster/all':               jest.fn().mockReturnValue([{ id: 'foo', name: 'Foo' }]),
  },
  dispatch: jest.fn().mockResolvedValue(undefined),
};

const requiredSetup = () => {
  return {
    global: {
      components: { LabeledSelect },
      mocks:      { $store: mockStore, $fetchState: {} }
    }
  };
};

describe('component: ResourceLabeledSelect.vue', () => {
  it('should render LabeledSelect', async() => {
    const wrapper = shallowMount(ResourceLabeledSelect, {
      ...requiredSetup(),
      props: { resourceType: 'testResource' }
    });

    expect(wrapper.findComponent(LabeledSelect).exists()).toBe(true);
  });

  it('should call paginateType with overrideRequest if provided', async() => {
    const overrideRequest = jest.fn().mockResolvedValue({ page: [{ id: 'bar', name: 'Bar' }], total: 1 });
    const wrapper = shallowMount(ResourceLabeledSelect, {
      ...requiredSetup(),
      props: {
        resourceType:              'testResource',
        paginateMode:              RESOURCE_LABEL_SELECT_MODE.DYNAMIC,
        paginatedResourceSettings: { overrideRequest }
      }
    });

    const result = await wrapper.vm.paginateType({
      filter:      'bar',
      page:        1,
      pageSize:    10,
      pageContent: [],
      resetPage:   false
    });

    expect(overrideRequest).toHaveBeenCalledWith({
      filter:      'bar',
      page:        1,
      pageSize:    10,
      pageContent: [],
      resetPage:   false
    });
    expect(result.page[0].name).toBe('Bar');
  });

  it('should emit update:value when LabeledSelect emits update:value', async() => {
    const wrapper = shallowMount(ResourceLabeledSelect, {
      ...requiredSetup(),
      props: { resourceType: 'testResource' }
    });

    wrapper.findComponent(LabeledSelect).vm.$emit('update:value', 'baz');

    expect(wrapper.emitted('update:value')).toBeTruthy();
    expect(wrapper.emitted('update:value')?.[0]).toStrictEqual(['baz']);
  });

  it('should only offer the paginate fn to LabeledSelect while actually paginating', async() => {
    // LabeledSelect's `canPaginate` re-enables server-side pagination whenever it is handed a
    // paginate fn for an SSP-registered type, so the wrapper must withhold it once it has decided
    // not to paginate (e.g. paginateMode ALL_RESOURCES) - otherwise the mapped `allOfType` options
    // are ignored in favour of raw pages.
    const wrapper = shallowMount(ResourceLabeledSelect, {
      ...requiredSetup(),
      props: { resourceType: 'testResource' }
    });

    await wrapper.setData({ paginate: false });
    // A withheld fn falls through to LabeledSelect's `paginate` prop default (null), which is what
    // switches its `canPaginate` off.
    expect(wrapper.findComponent(LabeledSelect).props('paginate')).toBeNull();

    await wrapper.setData({ paginate: true });
    expect(typeof wrapper.findComponent(LabeledSelect).props('paginate')).toBe('function');
  });

  describe('paginateType sort', () => {
    const paginate = async(namespaced: boolean) => {
      mockStore.getters['cluster/schema'].mockReturnValue({ attributes: { namespaced } });
      const wrapper = shallowMount(ResourceLabeledSelect, {
        ...requiredSetup(),
        props: { resourceType: 'testResource' }
      });

      await wrapper.vm.paginateType({
        filter: '', page: 1, pageSize: 10, pageContent: [], resetPage: false
      });
    };

    beforeEach(() => {
      (labelSelectPaginationFunction as jest.Mock).mockClear();
    });

    it('should sort a namespaced type by namespace then name', async() => {
      await paginate(true);

      expect(labelSelectPaginationFunction).toHaveBeenCalledWith(expect.objectContaining({ sort: [{ asc: true, field: 'metadata.namespace' }, { asc: true, field: 'metadata.name' }] }));
    });

    it('should sort a non-namespaced type by name only', async() => {
      await paginate(false);

      expect(labelSelectPaginationFunction).toHaveBeenCalledWith(expect.objectContaining({ sort: [{ asc: true, field: 'metadata.name' }] }));
    });
  });

  describe('pagination enabled check', () => {
    afterEach(() => {
      mockStore.getters['cluster/paginationEnabled'].mockReset().mockReturnValue(true);
    });

    it.each([
      ['a context', 'someContext', 'someContext'],
      ['no context', undefined, null],
    ])('should ask the store with the resource type and %s', async(_, context, expected) => {
      const wrapper = shallowMount(ResourceLabeledSelect, {
        ...requiredSetup(),
        props: { resourceType: 'testResource', ...(context ? { context } : {}) }
      });

      await (wrapper.vm.$options as any).fetch.call(wrapper.vm);

      expect(mockStore.getters['cluster/paginationEnabled']).toHaveBeenCalledWith({ id: 'testResource', context: expected });
    });

    it.each([true, false])('should set paginate to the answer (%p)', async(answer) => {
      mockStore.getters['cluster/paginationEnabled'].mockReturnValue(answer);
      const wrapper = shallowMount(ResourceLabeledSelect, {
        ...requiredSetup(),
        props: { resourceType: 'testResource' }
      });

      await (wrapper.vm.$options as any).fetch.call(wrapper.vm);

      expect((wrapper.vm as any).paginate).toStrictEqual(answer);
    });
  });

  it('should pass correct props and attrs to LabeledSelect', async() => {
    const wrapper = shallowMount(ResourceLabeledSelect, {
      ...requiredSetup(),
      props: {
        resourceType:         'testResource',
        allResourcesSettings: { labelSelectOptions: { placeholder: 'Select a resource' } }
      },
      attrs: { multiple: true }
    });

    const labeledSelect = wrapper.findComponent(LabeledSelect);

    expect(labeledSelect.attributes('placeholder')).toBe('Select a resource');
    expect(labeledSelect.attributes('multiple')).toBe('true');
  });
});

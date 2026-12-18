import { flushPromises, shallowMount } from '@vue/test-utils';
import { defineComponent, nextTick } from 'vue';
import { createStore } from 'vuex';
import NamespaceSelect from '../NamespaceSelect.vue';
import LabeledSelectWithCreate from '@shell/components/form/LabeledSelectWithCreate.vue';
import { _CREATE, _EDIT } from '@shell/config/query-params';

const mockSetCreateNamespace = jest.fn();

const requiredSetup = (customGetters = {}) => {
  const store = createStore({
    getters: {
      'i18n/t':            () => (text: string) => text,
      t:                   () => (text: string) => text,
      namespaces:          () => () => ({ 'ns-1': { id: 'ns-1' }, 'ns-2': { id: 'ns-2' } }),
      productNamespaces:   () => () => ({ 'ns-1': { id: 'ns-1' }, 'ns-2': { id: 'ns-2' } }),
      currentCluster:      () => ({ canUpdate: true }),
      currentStore:        () => () => 'cluster',
      'cluster/schemaFor': () => () => ({ collectionMethods: ['POST'] }),
      defaultNamespace:    () => 'default',
      ...customGetters,
    },
    actions: { 'cru-resource/setCreateNamespace': mockSetCreateNamespace }
  });

  return {
    global: {
      provide:    { store },
      components: { LabeledSelectWithCreate },
    }
  };
};

describe('namespaceSelect', () => {
  beforeEach(() => {
    mockSetCreateNamespace.mockClear();
  });

  it('mounts properly with default props', () => {
    const wrapper = shallowMount(NamespaceSelect, { ...requiredSetup() });

    expect(wrapper.exists()).toStrictEqual(true);
    expect(wrapper.findComponent(LabeledSelectWithCreate).exists()).toStrictEqual(true);
  });

  it('renders LabeledSelectWithCreate disabled, showing the forced namespace, when forceNamespace is provided', () => {
    const wrapper = shallowMount(NamespaceSelect, {
      ...requiredSetup(),
      props: { forceNamespace: 'forced-ns' },
    });

    const labeledSelect = wrapper.findComponent(LabeledSelectWithCreate);

    expect(labeledSelect.exists()).toStrictEqual(true);
    expect(labeledSelect.props('disabled')).toStrictEqual(true);
    expect(labeledSelect.props('value')).toStrictEqual('forced-ns');
  });

  it.each<{ desc: string, props: { mode?: string, disabled?: boolean, forceNamespace?: string }, expected: boolean }>([
    {
      desc:     'is in edit mode',
      props:    { mode: _EDIT },
      expected: true,
    },
    {
      desc:     'disabled prop is passed as true',
      props:    { disabled: true },
      expected: true,
    },
    {
      desc:     'forceNamespace is provided',
      props:    { forceNamespace: 'test-ns' },
      expected: true,
    },
    {
      desc:     'is in create mode and not disabled',
      props:    { mode: _CREATE, disabled: false },
      expected: false,
    },
  ])('calculates isReallyDisabled correctly when $desc', ({ props, expected }) => {
    const wrapper = shallowMount(NamespaceSelect, {
      ...requiredSetup(),
      props,
    });

    // We check the vm to access the computed property directly or through component binding
    const isReallyDisabled = (wrapper.vm as any).isReallyDisabled;

    expect(isReallyDisabled).toStrictEqual(expected);
  });

  it('uses overridden options if override prop is provided', () => {
    const wrapper = shallowMount(NamespaceSelect, {
      ...requiredSetup(),
      props: { override: ['override-ns-1', 'override-ns-2'] },
    });

    const selectOptions = (wrapper.vm as any).realNamespaceOptions;

    expect(selectOptions).toHaveLength(2);
    expect(selectOptions[0].value).toStrictEqual('override-ns-1');
  });

  it('uses options prop if provided instead of store', () => {
    const wrapper = shallowMount(NamespaceSelect, {
      ...requiredSetup(),
      props: { options: ['prop-ns-1', 'prop-ns-2'] },
    });

    const selectOptions = (wrapper.vm as any).realNamespaceOptions;

    expect(selectOptions).toHaveLength(2);
    expect(selectOptions[0].value).toStrictEqual('prop-ns-1');
  });

  it('pads namespaceSelectOptions with the current value when creating a namespace that does not exist yet', () => {
    const wrapper = shallowMount(NamespaceSelect, {
      ...requiredSetup(),
      props: { override: ['override-ns-1'], value: 'brand-new-ns' },
    });

    const selectOptions = (wrapper.vm as any).namespaceSelectOptions;

    expect(selectOptions).toContainEqual({ label: 'brand-new-ns', value: 'brand-new-ns' });
  });

  it('updates selected namespace externally when value prop changes', async() => {
    const wrapper = shallowMount(NamespaceSelect, {
      ...requiredSetup(),
      props: { value: 'initial-ns' },
    });

    expect((wrapper.vm as any).namespace).toStrictEqual('initial-ns');

    await wrapper.setProps({ value: 'updated-ns' });

    expect((wrapper.vm as any).namespace).toStrictEqual('updated-ns');
  });

  describe('labeledSelectWithCreate event delegations', () => {
    it('dispatches creation state correctly and emits on update', () => {
      const wrapper = shallowMount(NamespaceSelect, { ...requiredSetup() });

      const labeledSelect = wrapper.findComponent(LabeledSelectWithCreate);

      labeledSelect.vm.$emit('update:value', 'existing-ns');

      expect(mockSetCreateNamespace).toHaveBeenCalledWith(expect.anything(), false);
      expect(wrapper.emitted('update:value')).toBeTruthy();
      const emittedUpdate = wrapper.emitted('update:value') || [];

      expect(emittedUpdate[emittedUpdate.length - 1]).toStrictEqual(['existing-ns']);
    });

    it('dispatches creation true and emits isNamespaceNew on creating', () => {
      const wrapper = shallowMount(NamespaceSelect, { ...requiredSetup() });

      const labeledSelect = wrapper.findComponent(LabeledSelectWithCreate);

      labeledSelect.vm.$emit('creating');

      expect(mockSetCreateNamespace).toHaveBeenCalledWith(expect.anything(), true);
      expect(wrapper.emitted('isNamespaceNew')).toBeTruthy();
      const emittedNew = wrapper.emitted('isNamespaceNew') || [];

      expect(emittedNew[emittedNew.length - 1]).toStrictEqual([true]);
    });

    it('keeps the create-namespace flag true through live typing, with no separate confirm step', () => {
      const wrapper = shallowMount(NamespaceSelect, { ...requiredSetup() });

      const labeledSelect = wrapper.findComponent(LabeledSelectWithCreate);

      labeledSelect.vm.$emit('creating');
      mockSetCreateNamespace.mockClear();

      labeledSelect.vm.$emit('update:value', 'n');
      labeledSelect.vm.$emit('update:value', 'ne');
      labeledSelect.vm.$emit('update:value', 'new-ns');

      expect(mockSetCreateNamespace).not.toHaveBeenCalledWith(expect.anything(), false);
      expect(wrapper.emitted('update:value')).toStrictEqual([['n'], ['ne'], ['new-ns']]);
    });

    it('dispatches creation false again once cancelled and an existing namespace is subsequently picked', () => {
      const wrapper = shallowMount(NamespaceSelect, { ...requiredSetup() });

      const labeledSelect = wrapper.findComponent(LabeledSelectWithCreate);

      labeledSelect.vm.$emit('creating');
      labeledSelect.vm.$emit('update:value', 'partial-typed-name');
      labeledSelect.vm.$emit('cancel');
      mockSetCreateNamespace.mockClear();

      labeledSelect.vm.$emit('update:value', 'ns-1');

      expect(mockSetCreateNamespace).toHaveBeenCalledWith(expect.anything(), false);
    });

    it('resets to default namespace and dispatches creation false on cancel', () => {
      const wrapper = shallowMount(NamespaceSelect, { ...requiredSetup() });

      const labeledSelect = wrapper.findComponent(LabeledSelectWithCreate);

      labeledSelect.vm.$emit('cancel');

      expect(mockSetCreateNamespace).toHaveBeenCalledWith(expect.anything(), false);
      expect(wrapper.emitted('update:value')).toBeTruthy();
      const emittedUpdate = wrapper.emitted('update:value') || [];

      expect(emittedUpdate[emittedUpdate.length - 1]).toStrictEqual(['default']);
    });
  });

  describe('namespaces offered when creating a resource', () => {
    const NS_COLLECTION = '/v1/namespaces';

    const schemas: Record<string, object> = {
      namespace:          { links: { collection: NS_COLLECTION }, collectionMethods: ['POST'] },
      secret:             { attributes: { namespaced: true } },
      chartInstallAction: { attributes: {} },
    };

    const EXISTING = ['can-create', 'also-can-create', 'read-only'];

    const permissionsSetup = (request: jest.Mock, schemaOverrides: Record<string, object> = {}) => {
      const store = createStore({
        getters: {
          'i18n/t':            () => (text: string) => text,
          t:                   () => (text: string) => text,
          namespaces:          () => () => Object.fromEntries(EXISTING.map((id) => [id, { id }])),
          productNamespaces:   () => () => Object.fromEntries(EXISTING.map((id) => [id, { id }])),
          allowedNamespaces:   () => () => ({}),
          currentCluster:      () => ({ canUpdate: true }),
          currentStore:        () => () => 'cluster',
          'cluster/schemaFor': () => (type: string) => ({ ...schemas, ...schemaOverrides })[type],
          'cluster/byId':      () => (_: string, id: string) => (EXISTING.includes(id) ? { id } : undefined),
          defaultNamespace:    () => 'default',
        },
        actions: {
          'cru-resource/setCreateNamespace': mockSetCreateNamespace,
          'cluster/request':                 (_: unknown, opt: unknown) => request(opt),
        }
      });

      return { global: { provide: { store }, components: { LabeledSelectWithCreate } } };
    };

    const mountCreate = (request: jest.Mock, props: object = { resourceType: 'secret' }, schemaOverrides = {}) => shallowMount(NamespaceSelect, {
      ...permissionsSetup(request, schemaOverrides),
      props: {
        mode: _CREATE, noDefaultNamespace: true, ...props
      },
    });

    const optionValues = (wrapper: any) => wrapper.findComponent(LabeledSelectWithCreate).props('options').map((o: any) => o.value);

    const requestAllowingCreateIn = (...allowed: string[]) => jest.fn().mockResolvedValue({ data: EXISTING.map((id) => ({ id, resourcePermissions: { secret: allowed.includes(id) ? { create: 'url' } : {} } })) });
    const failingRequest = () => jest.fn().mockRejectedValue(new Error('boom'));
    const requestIgnoringCheckPermissions = () => jest.fn().mockResolvedValue({ data: EXISTING.map((id) => ({ id })) });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('lists the namespaces the user may create the resource in, even though it cannot update any of them', async() => {
      const request = jest.fn().mockResolvedValue({
        data: [
          { id: 'can-create', resourcePermissions: { secret: { create: 'url' } } },
          { id: 'also-can-create', resourcePermissions: { secret: { create: 'url', get: 'url' } } },
          { id: 'read-only', resourcePermissions: { secret: { get: 'url' } } },
        ]
      });

      const wrapper = mountCreate(request);

      await flushPromises();

      expect(optionValues(wrapper)).toStrictEqual(['also-can-create', 'can-create']);
      expect(request).toHaveBeenCalledWith({ url: `${ NS_COLLECTION }?checkPermissions=secret&include=metadata.name` });
    });

    it('shows the select as loading until the permissions are known', async() => {
      let resolveRequest: (value: unknown) => void = () => {};
      const request = jest.fn().mockReturnValue(new Promise((resolve) => {
        resolveRequest = resolve;
      }));

      const select = mountCreate(request).findComponent(LabeledSelectWithCreate);

      expect(select.props('loading')).toStrictEqual(true);

      resolveRequest({ data: [] });
      await flushPromises();

      expect(select.props('loading')).toStrictEqual(false);
    });

    it.each([
      ['the request fails', failingRequest],
      ['the API does not support checkPermissions', requestIgnoringCheckPermissions],
    ])('lists every namespace when %s', async(_, createRequest) => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});

      const wrapper = mountCreate(createRequest());

      await flushPromises();

      expect(optionValues(wrapper)).toStrictEqual(['also-can-create', 'can-create', 'read-only']);
      expect(wrapper.findComponent(LabeledSelectWithCreate).props('loading')).toStrictEqual(false);
    });

    it.each<{ desc: string, props: object }>([
      { desc: 'editing', props: { mode: _EDIT, resourceType: 'secret' } },
      { desc: 'no resource type is given', props: {} },
      { desc: 'the type is not a namespaced resource', props: { resourceType: 'chartInstallAction' } },
      { desc: 'the type has no schema', props: { resourceType: 'unknown' } },
    ])('does not check permissions and lists every namespace when $desc', async({ props }) => {
      const request = jest.fn();

      const wrapper = mountCreate(request, props);

      await flushPromises();

      expect(request).not.toHaveBeenCalled();
      expect(optionValues(wrapper)).toStrictEqual(['also-can-create', 'can-create', 'read-only']);
    });

    it('does not check permissions and lists every namespace when the namespace schema has no collection link', async() => {
      const request = jest.fn();

      const wrapper = mountCreate(request, { resourceType: 'secret' }, { namespace: { links: {} } });

      await flushPromises();

      expect(request).not.toHaveBeenCalled();
      expect(optionValues(wrapper)).toStrictEqual(['also-can-create', 'can-create', 'read-only']);
    });

    it('moves a pre-selected namespace the user may not create in to the first one it may', async() => {
      const wrapper = mountCreate(requestAllowingCreateIn('can-create', 'also-can-create'), { resourceType: 'secret', value: 'read-only' });

      await flushPromises();

      expect(wrapper.emitted('update:value')).toStrictEqual([['also-can-create']]);
      expect(wrapper.findComponent(LabeledSelectWithCreate).props('value')).toStrictEqual('also-can-create');
    });

    const requestAllowingCreateOnlyOutsideTheList = () => jest.fn().mockResolvedValue({
      data: [
        ...EXISTING.map((id) => ({ id, resourcePermissions: { secret: {} } })),
        { id: 'not-in-the-namespace-filter', resourcePermissions: { secret: { create: 'url' } } },
      ]
    });

    it.each([
      ['the user may create in it', 'can-create', () => requestAllowingCreateIn('can-create')],
      ['it does not exist yet', 'brand-new-ns', () => requestAllowingCreateIn('can-create')],
      ['the permissions cannot be checked', 'read-only', failingRequest],
      ['the user may not create in any namespace', 'read-only', () => requestAllowingCreateIn()],
      ['the user may only create in namespaces that are not listed', 'read-only', requestAllowingCreateOnlyOutsideTheList],
    ])('keeps the pre-selected namespace when %s', async(_, value, createRequest) => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});

      const wrapper = mountCreate(createRequest(), { resourceType: 'secret', value });

      await flushPromises();

      expect(wrapper.emitted('update:value')).toBeUndefined();
      expect(wrapper.findComponent(LabeledSelectWithCreate).props('value')).toStrictEqual(value);
    });

    it.each<{ desc: string, props: object }>([
      { desc: 'override', props: { override: ['given-ns'] } },
      { desc: 'options', props: { options: ['given-ns'] } },
      { desc: 'forceNamespace', props: { forceNamespace: 'given-ns' } },
    ])('does not check permissions when the namespaces come from $desc', async({ props }) => {
      const request = jest.fn();

      mountCreate(request, { resourceType: 'secret', ...props });

      await flushPromises();

      expect(request).not.toHaveBeenCalled();
    });
  });

  describe('create option', () => {
    it.each<{ desc: string, props: { createAllowed?: boolean, createNamespaceOverride?: boolean }, getters: object, expected: boolean }>([
      {
        desc: 'the user can create namespaces', props: {}, getters: {}, expected: true
      },
      {
        desc: 'createAllowed is false', props: { createAllowed: false }, getters: {}, expected: false
      },
      {
        desc: 'createAllowed is false despite createNamespaceOverride', props: { createAllowed: false, createNamespaceOverride: true }, getters: {}, expected: false
      },
      {
        desc: 'the user cannot create namespaces', props: {}, getters: { currentCluster: () => ({ canUpdate: false }) }, expected: false
      },
    ])('is offered ($expected) when $desc', ({ props, getters, expected }) => {
      const wrapper = shallowMount(NamespaceSelect, {
        ...requiredSetup(getters),
        props,
      });

      expect(wrapper.findComponent(LabeledSelectWithCreate).props('createAllowed')).toStrictEqual(expected);
    });

    it.each([
      ['the user can create namespaces', {}, {}, true],
      ['createAllowed is false', { createAllowed: false }, {}, false],
      ['the user cannot create namespaces', {}, { currentCluster: () => ({ canUpdate: false }) }, false],
    ])('can be cleared only when a namespace can be created: %s', (_, props, getters, expected) => {
      const wrapper = shallowMount(NamespaceSelect, {
        ...requiredSetup(getters),
        props,
      });

      expect(wrapper.findComponent(LabeledSelectWithCreate).props('clearable')).toStrictEqual(expected);
    });
  });

  describe('namespaces outside the namespace filter', () => {
    const SHOW_OTHER = '__show_other__';
    const exposed = {
      forceOpen:       jest.fn(),
      focusSearch:     jest.fn(),
      highlightOption: jest.fn(),
    };

    const SelectStub = defineComponent({
      props: {
        options: { type: Array, default: () => [] },
        value:   { type: String, default: null },
      },
      emits: ['update:value', 'search', 'open', 'creating', 'cancel'],
      setup(_, { expose }) {
        expose(exposed);

        return () => null;
      }
    });

    const FILTERED = ['ns-1', 'ns-2'];
    const OTHERS = ['other-a', 'other-b'];

    const toMap = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, { id }]));

    const otherSetup = (productIds: string[] = [...FILTERED, ...OTHERS], request: jest.Mock = jest.fn(), filterIds: string[] = FILTERED) => {
      const store = createStore({
        getters: {
          'i18n/t':            () => (text: string) => text,
          namespaces:          () => () => toMap(filterIds),
          productNamespaces:   () => () => toMap(productIds),
          currentCluster:      () => ({ canUpdate: true }),
          currentStore:        () => () => 'cluster',
          'cluster/schemaFor': () => (type: string) => (type === 'secret' ? { attributes: { namespaced: true } } : { links: { collection: '/v1/namespaces' }, collectionMethods: ['POST'] }),
          'cluster/byId':      () => (_: string, id: string) => ({ id }),
          defaultNamespace:    () => 'default',
        },
        actions: {
          'cru-resource/setCreateNamespace': mockSetCreateNamespace,
          'cluster/request':                 (_: unknown, opt: unknown) => request(opt),
        }
      });

      return { global: { provide: { store }, stubs: { LabeledSelectWithCreate: SelectStub } } };
    };

    const mountOther = (props: object = {}, productIds?: string[], request?: jest.Mock, filterIds?: string[]) => shallowMount(NamespaceSelect, {
      ...otherSetup(productIds, request, filterIds),
      props: { noDefaultNamespace: true, ...props },
    });

    const optionsOf = (wrapper: any) => wrapper.findComponent(SelectStub).props('options');
    const opt = (id: string) => ({ label: id, value: id });
    const GROUP_IN_FILTER = {
      label: 'namespace.select.inFilter', kind: 'group', disabled: true
    };
    const GROUP_OTHER = {
      label: 'namespace.select.other', kind: 'group', disabled: true
    };
    const DIVIDER = {
      label: 'namespace-select-other-divider', kind: 'divider', disabled: true
    };
    const HIDE_OTHER = '__hide_other__';
    const hideRow = {
      label: 'namespace.select.hideOther', value: HIDE_OTHER, kind: 'highlighted'
    };
    const showRow = (count: number) => ({
      label: `namespace.select.showOther-{"count":${ count }}`, value: SHOW_OTHER, kind: 'highlighted'
    });

    beforeEach(() => {
      exposed.forceOpen.mockClear();
      exposed.focusSearch.mockClear();
      exposed.highlightOption.mockClear();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('lists the options flat, with no headings or show row, when every product namespace is in the filter', () => {
      const wrapper = mountOther({}, FILTERED);

      expect(optionsOf(wrapper)).toStrictEqual([opt('ns-1'), opt('ns-2')]);
    });

    it('lists the filter group, a divider and the show row when there are namespaces outside the filter', () => {
      const wrapper = mountOther();

      expect(optionsOf(wrapper)).toStrictEqual([GROUP_IN_FILTER, opt('ns-1'), opt('ns-2'), DIVIDER, showRow(2)]);
    });

    it('keeps the value and does not emit update:value when the show row is picked', async() => {
      const wrapper = mountOther({ value: 'ns-1' });

      wrapper.findComponent(SelectStub).vm.$emit('update:value', SHOW_OTHER);
      await nextTick();

      expect(wrapper.emitted('update:value')).toBeUndefined();
    });

    it('keeps the value when the show row is picked', async() => {
      const wrapper = mountOther({ value: 'ns-1' });

      wrapper.findComponent(SelectStub).vm.$emit('update:value', SHOW_OTHER);
      await nextTick();

      expect(wrapper.findComponent(SelectStub).props('value')).toStrictEqual('ns-1');
    });

    it('replaces the show row with the other namespaces group when the show row is picked', async() => {
      const wrapper = mountOther({ value: 'ns-1' });

      wrapper.findComponent(SelectStub).vm.$emit('update:value', SHOW_OTHER);
      await nextTick();

      expect(optionsOf(wrapper)).toStrictEqual([GROUP_IN_FILTER, opt('ns-1'), opt('ns-2'), DIVIDER, hideRow, GROUP_OTHER, opt('other-a'), opt('other-b')]);
    });

    it('announces how many other namespaces are shown when the show row is picked', async() => {
      const wrapper = mountOther();

      wrapper.findComponent(SelectStub).vm.$emit('update:value', SHOW_OTHER);
      await nextTick();

      expect(wrapper.find('[role="status"]').text()).toStrictEqual('namespace.select.otherShown-{"count":2}');
    });

    describe('reopening the select after the show row is picked', () => {
      const pickShowRow = async() => {
        jest.useFakeTimers();
        const wrapper = mountOther();

        wrapper.findComponent(SelectStub).vm.$emit('update:value', SHOW_OTHER);
        await nextTick();

        return wrapper;
      };

      it('does not reopen before the timer fires', async() => {
        await pickShowRow();

        expect(exposed.forceOpen.mock.calls).toStrictEqual([]);
      });

      it('forces the select open once the timer fires', async() => {
        await pickShowRow();
        jest.runAllTimers();

        expect(exposed.forceOpen).toHaveBeenCalledWith();
      });

      it('focuses the search once the timer fires', async() => {
        await pickShowRow();
        jest.runAllTimers();

        expect(exposed.focusSearch).toHaveBeenCalledWith();
      });

      it('highlights the first other namespace once the timer fires', async() => {
        await pickShowRow();
        jest.runAllTimers();

        expect(exposed.highlightOption).toHaveBeenCalledWith('other-a');
      });
    });

    it('emits update:value with a namespace picked from the other group', async() => {
      const wrapper = mountOther();
      const select = wrapper.findComponent(SelectStub);

      select.vm.$emit('update:value', SHOW_OTHER);
      await nextTick();
      select.vm.$emit('update:value', 'other-b');

      expect(wrapper.emitted('update:value')).toStrictEqual([['other-b']]);
    });

    it('emits isNamespaceNew false for a namespace picked from the other group', async() => {
      const wrapper = mountOther();
      const select = wrapper.findComponent(SelectStub);

      select.vm.$emit('update:value', 'other-b');

      expect(wrapper.emitted('isNamespaceNew')).toStrictEqual([[false]]);
    });

    it('only offers other namespaces the user may create the resource in', async() => {
      const request = jest.fn().mockResolvedValue({
        data: [
          ...[...FILTERED, ...OTHERS].map((id) => ({ id, resourcePermissions: { secret: id === 'other-a' || id === 'ns-1' ? { create: 'url' } : {} } })),
        ]
      });
      const wrapper = mountOther({ resourceType: 'secret' }, undefined, request);

      await flushPromises();
      wrapper.findComponent(SelectStub).vm.$emit('search', 'other');
      await nextTick();

      expect(optionsOf(wrapper)).toStrictEqual([GROUP_IN_FILTER, opt('ns-1'), DIVIDER, GROUP_OTHER, opt('other-a')]);
    });

    it.each<{ desc: string, props: object, expected: object[] }>([
      {
        desc: 'override', props: { override: ['given-ns'] }, expected: [opt('given-ns')]
      },
      {
        desc: 'options', props: { options: ['given-ns'] }, expected: [opt('given-ns')]
      },
      {
        desc: 'forceNamespace', props: { forceNamespace: 'given-ns' }, expected: [opt('given-ns'), opt('ns-1'), opt('ns-2')]
      },
    ])('has no other group or show row when $desc is set', ({ props, expected }) => {
      const wrapper = mountOther(props);

      expect(optionsOf(wrapper)).toStrictEqual(expected);
    });

    it('adds the other group and its namespaces when the user searches, and drops the show row', async() => {
      const wrapper = mountOther();

      wrapper.findComponent(SelectStub).vm.$emit('search', 'oth');
      await nextTick();

      expect(optionsOf(wrapper)).toStrictEqual([GROUP_IN_FILTER, opt('ns-1'), opt('ns-2'), DIVIDER, GROUP_OTHER, opt('other-a'), opt('other-b')]);
    });

    it('goes back to the collapsed list when the search is cleared', async() => {
      const wrapper = mountOther();
      const select = wrapper.findComponent(SelectStub);

      select.vm.$emit('search', 'oth');
      await nextTick();
      select.vm.$emit('search', '');
      await nextTick();

      expect(optionsOf(wrapper)).toStrictEqual([GROUP_IN_FILTER, opt('ns-1'), opt('ns-2'), DIVIDER, showRow(2)]);
    });

    it('shows the other group, not the show row, when the value is an other namespace', () => {
      const wrapper = mountOther({ value: 'other-b' });

      expect(optionsOf(wrapper)).toStrictEqual([GROUP_IN_FILTER, opt('ns-1'), opt('ns-2'), DIVIDER, GROUP_OTHER, opt('other-a'), opt('other-b')]);
    });

    it('does not add a value that is an other namespace again at the top of the list', () => {
      const wrapper = mountOther({ value: 'other-b' });

      expect(optionsOf(wrapper).filter((o: any) => o.value === 'other-b')).toStrictEqual([opt('other-b')]);
    });

    it('highlights the value when the select opens and the value is an other namespace', () => {
      const wrapper = mountOther({ value: 'other-b' });

      wrapper.findComponent(SelectStub).vm.$emit('open');

      expect(exposed.highlightOption).toHaveBeenCalledWith('other-b');
    });

    it('does not highlight anything when the select opens and the value is in the filter', () => {
      const wrapper = mountOther({ value: 'ns-1' });

      wrapper.findComponent(SelectStub).vm.$emit('open');

      expect(exposed.highlightOption.mock.calls).toStrictEqual([]);
    });

    describe.each<{ desc: string, expand: boolean }>([
      { desc: 'collapsed', expand: false },
      { desc: 'expanded', expand: true },
    ])('option labels when $desc', ({ expand }) => {
      const mountWithState = async() => {
        const wrapper = mountOther({ value: 'ns-1' });

        if (expand) {
          wrapper.findComponent(SelectStub).vm.$emit('update:value', SHOW_OTHER);
          await nextTick();
        }

        return optionsOf(wrapper).map(({ label }: { label: string }) => label);
      };

      it('does not share a label between two options', async() => {
        const labels = await mountWithState();

        expect(new Set(labels).size).toStrictEqual(labels.length);
      });

      it('does not use the label LabeledSelectWithCreate adds for its own divider', async() => {
        const labels = await mountWithState();

        expect(labels).not.toContain('divider');
      });
    });

    describe('hiding the other namespaces again', () => {
      const pickShowRowThenHide = async() => {
        jest.useFakeTimers();
        const wrapper = mountOther({ value: 'ns-1' });
        const select = wrapper.findComponent(SelectStub);

        select.vm.$emit('update:value', SHOW_OTHER);
        await nextTick();
        jest.runAllTimers();
        exposed.forceOpen.mockClear();
        exposed.focusSearch.mockClear();
        exposed.highlightOption.mockClear();
        select.vm.$emit('update:value', HIDE_OTHER);
        await nextTick();

        return wrapper;
      };

      it('goes back to the collapsed list when the hide row is picked', async() => {
        const wrapper = await pickShowRowThenHide();

        expect(optionsOf(wrapper)).toStrictEqual([GROUP_IN_FILTER, opt('ns-1'), opt('ns-2'), DIVIDER, showRow(2)]);
      });

      it('keeps the value when the hide row is picked', async() => {
        const wrapper = await pickShowRowThenHide();

        expect(wrapper.findComponent(SelectStub).props('value')).toStrictEqual('ns-1');
      });

      it('does not emit update:value when the hide row is picked', async() => {
        const wrapper = await pickShowRowThenHide();

        expect(wrapper.emitted('update:value')).toBeUndefined();
      });

      it('clears the announcement when the hide row is picked', async() => {
        const wrapper = await pickShowRowThenHide();

        expect(wrapper.find('[role="status"]').text()).toStrictEqual('');
      });

      it.each(['forceOpen', 'focusSearch'] as const)('calls %s once the timer fires after the hide row is picked', async(method) => {
        await pickShowRowThenHide();
        jest.runAllTimers();

        expect(exposed[method]).toHaveBeenCalledWith();
      });

      it('highlights the show row once the timer fires after the hide row is picked', async() => {
        await pickShowRowThenHide();
        jest.runAllTimers();

        expect(exposed.highlightOption).toHaveBeenCalledWith(SHOW_OTHER);
      });
    });

    it('has no hide row when the other namespaces are expanded and the user then searches', async() => {
      const wrapper = mountOther();
      const select = wrapper.findComponent(SelectStub);

      select.vm.$emit('update:value', SHOW_OTHER);
      await nextTick();
      select.vm.$emit('search', 'oth');
      await nextTick();

      expect(optionsOf(wrapper)).toStrictEqual([GROUP_IN_FILTER, opt('ns-1'), opt('ns-2'), DIVIDER, GROUP_OTHER, opt('other-a'), opt('other-b')]);
    });

    it('has no hide row when the other namespaces are expanded and the value is an other namespace', async() => {
      const wrapper = mountOther();

      wrapper.findComponent(SelectStub).vm.$emit('update:value', SHOW_OTHER);
      await nextTick();
      await wrapper.setProps({ value: 'other-b' });

      expect(optionsOf(wrapper)).toStrictEqual([GROUP_IN_FILTER, opt('ns-1'), opt('ns-2'), DIVIDER, GROUP_OTHER, opt('other-a'), opt('other-b')]);
    });

    it('goes back to the collapsed list when a search is followed by creating a namespace and cancelling', async() => {
      const wrapper = mountOther({ value: 'ns-1' });
      const select = wrapper.findComponent(SelectStub);

      select.vm.$emit('search', 'oth');
      await nextTick();
      select.vm.$emit('creating');
      select.vm.$emit('cancel');
      await nextTick();

      expect(optionsOf(wrapper)).toStrictEqual([GROUP_IN_FILTER, opt('default'), opt('ns-1'), opt('ns-2'), DIVIDER, showRow(2)]);
    });

    describe('with no namespace in the filter', () => {
      it('lists only the other group and its namespaces', () => {
        const wrapper = mountOther({}, OTHERS, undefined, []);

        expect(optionsOf(wrapper)).toStrictEqual([GROUP_OTHER, opt('other-a'), opt('other-b')]);
      });

      it('lists a value that is not a known namespace, then the other group', () => {
        const wrapper = mountOther({ value: 'brand-new-ns' }, OTHERS, undefined, []);

        expect(optionsOf(wrapper)).toStrictEqual([opt('brand-new-ns'), GROUP_OTHER, opt('other-a'), opt('other-b')]);
      });

      it('lists only the other group when the create-permission check allows none of the filtered namespaces', async() => {
        const request = jest.fn().mockResolvedValue({ data: [...FILTERED, ...OTHERS].map((id) => ({ id, resourcePermissions: { secret: OTHERS.includes(id) ? { create: 'url' } : {} } })) });
        const wrapper = mountOther({ resourceType: 'secret' }, undefined, request);

        await flushPromises();

        expect(optionsOf(wrapper)).toStrictEqual([GROUP_OTHER, opt('other-a'), opt('other-b')]);
      });
    });
  });
});

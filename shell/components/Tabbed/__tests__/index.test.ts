import { mount, VueWrapper } from '@vue/test-utils';
import { defineComponent } from 'vue';
import Tabbed from '@shell/components/Tabbed/index.vue';
import Tab from '@shell/components/Tabbed/Tab.vue';
import { ExtensionPoint, TabLocation } from '@shell/core/types';
import { getApplicableExtensionEnhancements } from '@shell/core/plugin-helpers';
import { useResourceDetailPageProvider } from '@shell/composables/resourceDetail';
import { useResourceDetailDrawerProvider } from '@shell/components/Drawer/ResourceDetailDrawer/composables';
import { useResourceCreatePageProvider, useResourceEditPageProvider } from '@shell/composables/cruResource';

jest.mock('@shell/components/form/ResourceTabs/composable', () => ({ useTabCountWatcher: () => ({}) }));
jest.mock('@shell/core/plugin-helpers', () => ({ getApplicableExtensionEnhancements: jest.fn(() => []) }));

const mockGetApplicableExtensionEnhancements = getApplicableExtensionEnhancements as jest.Mock;

const mockT = (key: string) => key;

const defaultGlobalMountOptions = {
  components: { Tab },
  mocks:      {
    $router: {
      replace:      jest.fn(),
      currentRoute: { _value: { hash: '' } }
    },
    $route: { hash: '' },
    t:      mockT,
    store:  { getters: { 'i18n/t': mockT } }
  }
};

const OneTab = defineComponent({
  components: { Tab },
  template:   '<Tab name="tab1" label="Tab 1" />',
});

const TwoTabs = defineComponent({
  components: { Tab },
  template:   `
    <Tab name="tab1" label="Tab 1" />
    <Tab name="tab2" label="Tab 2" />
  `,
});

const ThreeTabs = defineComponent({
  components: { Tab },
  template:   `
    <Tab name="tab1" label="Tab 1" />
    <Tab name="tab2" label="Tab 2" />
    <Tab name="tab3" label="Tab 3" />
  `,
});

describe('component: Tabbed', () => {
  const findTabNav = (wrapper: VueWrapper<any>) => wrapper.find('[data-testid="tabbed-block"]');

  it('should display tab navigation for a single tab when hideSingleTab is false (default)', async() => {
    const wrapper = mount(Tabbed, {
      slots:  { default: OneTab },
      global: { ...defaultGlobalMountOptions },
    });

    await wrapper.vm.$nextTick();

    expect(findTabNav(wrapper).exists()).toBe(true);
  });

  it('should display tab navigation for multiple tabs when hideSingleTab is false (default)', async() => {
    const wrapper = mount(Tabbed, {
      slots:  { default: TwoTabs },
      global: { ...defaultGlobalMountOptions },
    });

    await wrapper.vm.$nextTick();

    expect(findTabNav(wrapper).exists()).toBe(true);
  });

  it('should NOT display tab navigation for a single tab when hideSingleTab is true', async() => {
    const wrapper = mount(Tabbed, {
      props:  { hideSingleTab: true },
      slots:  { default: OneTab },
      global: { ...defaultGlobalMountOptions },
    });

    await wrapper.vm.$nextTick();

    expect(findTabNav(wrapper).exists()).toBe(false);
  });

  it('should display tab navigation for multiple tabs when hideSingleTab is true', async() => {
    const wrapper = mount(Tabbed, {
      props:  { hideSingleTab: true },
      slots:  { default: TwoTabs },
      global: { ...defaultGlobalMountOptions },
    });

    await wrapper.vm.$nextTick();

    expect(findTabNav(wrapper).exists()).toBe(true);
  });

  describe('tablist structure', () => {
    const twoTabs = {
      components: { Tab },
      template:   `
        <Tab name="tab1" label="Tab 1" />
        <Tab name="tab2" label="Tab 2" />
      `,
    };

    it('should render the tab wrappers as presentational children of the tablist', async() => {
      const wrapper = mount(Tabbed, {
        slots:  { default: twoTabs },
        global: { ...defaultGlobalMountOptions },
      });

      await wrapper.vm.$nextTick();

      const children = Array.from(findTabNav(wrapper).element.children)
        .map((el) => `${ el.tagName.toLowerCase() }[role=${ el.getAttribute('role') }]`);

      expect(children).toStrictEqual(['li[role=presentation]', 'li[role=presentation]']);
    });

    it('should render every tab as a role="tab" inside the tablist', async() => {
      const wrapper = mount(Tabbed, {
        slots:  { default: twoTabs },
        global: { ...defaultGlobalMountOptions },
      });

      await wrapper.vm.$nextTick();

      expect(findTabNav(wrapper).findAll('[role="tab"]')).toHaveLength(2);
    });

    it('should render the add/remove footer outside of the tablist', async() => {
      const wrapper = mount(Tabbed, {
        props:  { sideTabs: true, showTabsAddRemove: true },
        slots:  { default: twoTabs },
        global: { ...defaultGlobalMountOptions },
      });

      await wrapper.vm.$nextTick();

      expect(wrapper.find('[data-testid="tab-list-add"]').exists()).toBe(true);
      expect(findTabNav(wrapper).find('[data-testid="tab-list-add"]').exists()).toBe(false);
    });

    it('should render the tab-row-extras slot outside of the tablist', async() => {
      const wrapper = mount(Tabbed, {
        slots: {
          default:          twoTabs,
          'tab-row-extras': '<div class="tablist-controls"><button type="button">Add container</button></div>',
        },
        global: { ...defaultGlobalMountOptions },
      });

      await wrapper.vm.$nextTick();

      expect(wrapper.find('.tablist-controls').exists()).toBe(true);
      expect(findTabNav(wrapper).find('.tablist-controls').exists()).toBe(false);
    });

    it('should render the empty side tabs placeholder outside of the tablist', async() => {
      const wrapper = mount(Tabbed, {
        props:  { sideTabs: true },
        global: { ...defaultGlobalMountOptions },
      });

      await wrapper.vm.$nextTick();

      expect(wrapper.find('.tab.disabled').exists()).toBe(true);
      expect(findTabNav(wrapper).element.children).toHaveLength(0);
    });
  });
});

const mountTabs = async(props: Record<string, unknown> = {}, attachTo?: HTMLElement): Promise<VueWrapper<any>> => {
  const wrapper = mount(Tabbed, {
    props,
    slots:  { default: ThreeTabs },
    global: { ...defaultGlobalMountOptions },
    attachTo,
  });

  // one tick for the tabs to register themselves, one for the resulting default selection
  await wrapper.vm.$nextTick();
  await wrapper.vm.$nextTick();

  return wrapper;
};

const tabsOf = (wrapper: VueWrapper<any>) => wrapper.findAll('[role="tab"]');

const selectedIndex = (wrapper: VueWrapper<any>) => tabsOf(wrapper).findIndex((tab) => tab.attributes('aria-selected') === 'true');

describe('component: Tabbed, ARIA structure', () => {
  it('should keep the tablist out of the tab sequence and declare its orientation', async() => {
    const wrapper = await mountTabs();
    const tablist = wrapper.find('[role="tablist"]');

    expect(tablist.attributes('tabindex')).toBeUndefined();
    expect(tablist.attributes('aria-orientation')).toBe('horizontal');
  });

  it('should declare a side tablist as vertical', async() => {
    const wrapper = await mountTabs({ sideTabs: true });

    expect(wrapper.find('[role="tablist"]').attributes('aria-orientation')).toBe('vertical');
  });

  it('should not render duplicate ids', async() => {
    const wrapper = await mountTabs();
    const ids = wrapper.findAll('[id]').map((el) => el.attributes('id'));

    expect(ids).toStrictEqual([...new Set(ids)]);
  });

  it('should point each tab at its own tab panel, and at nothing else', async() => {
    const wrapper = await mountTabs();
    const tabs = tabsOf(wrapper);

    expect(tabs).toHaveLength(3);

    tabs.forEach((tab) => {
      const panels = wrapper.findAll(`#${ tab.attributes('aria-controls') }`);

      expect(panels).toHaveLength(1);
      expect(panels[0].attributes('role')).toBe('tabpanel');
      expect(panels[0].attributes('aria-labelledby')).toBe(tab.attributes('id'));
    });
  });

  it('should point every tab at an external panel when one is supplied', async() => {
    const wrapper = await mountTabs({ externalPanelId: 'some-external-panel' });

    expect(tabsOf(wrapper).map((tab) => tab.attributes('aria-controls'))).toStrictEqual([
      'some-external-panel',
      'some-external-panel',
      'some-external-panel',
    ]);
  });

  it('should strip the list semantics from the tab items so the tablist only owns tabs', async() => {
    const wrapper = await mountTabs();
    const items = wrapper.findAll('[data-testid="tabbed-block"] > li');

    expect(items).toHaveLength(3);

    items.forEach((item) => {
      expect(item.attributes('role')).toBe('presentation');
    });
  });

  it('should apply a roving tabindex so only the active tab is reachable with Tab', async() => {
    const wrapper = await mountTabs();

    expect(tabsOf(wrapper).map((tab) => tab.attributes('tabindex'))).toStrictEqual(['0', '-1', '-1']);
    expect(tabsOf(wrapper).map((tab) => tab.attributes('aria-selected'))).toStrictEqual(['true', 'false', 'false']);
  });

  it('should move the roving tabindex with the selection', async() => {
    const wrapper = await mountTabs();

    wrapper.vm.select('tab3');
    await wrapper.vm.$nextTick();

    expect(tabsOf(wrapper).map((tab) => tab.attributes('tabindex'))).toStrictEqual(['-1', '-1', '0']);
    expect(tabsOf(wrapper).map((tab) => tab.attributes('aria-selected'))).toStrictEqual(['false', 'false', 'true']);
  });

  it('should make every tab panel focusable and free of aria-hidden', async() => {
    const wrapper = await mountTabs();
    const panels = wrapper.findAll('[role="tabpanel"]');

    expect(panels).toHaveLength(3);

    panels.forEach((panel) => {
      expect(panel.attributes('tabindex')).toBe('0');
      expect(panel.attributes('aria-hidden')).toBeUndefined();
    });
  });

  it('should not produce duplicate ids when two Tabbed instances share the same tab names', async() => {
    // Both instances must live in the same Vue app — useId() guarantees uniqueness within an app,
    // matching how Tabbed instances coexist in the real single-page application.
    const DoubleTabbedFixture = defineComponent({
      components: { Tabbed, Tab },
      template:   `
        <div>
          <Tabbed>
            <Tab name="tab1" label="Tab 1" />
            <Tab name="tab2" label="Tab 2" />
          </Tabbed>
          <Tabbed>
            <Tab name="tab1" label="Tab 1" />
            <Tab name="tab2" label="Tab 2" />
          </Tabbed>
        </div>
      `,
    });

    const wrapper = mount(DoubleTabbedFixture, {
      global: {
        ...defaultGlobalMountOptions,
        components: { ...defaultGlobalMountOptions.components, Tabbed },
      },
    });

    await wrapper.vm.$nextTick();
    await wrapper.vm.$nextTick();

    const ids = wrapper.findAll('[id]').map((el) => el.attributes('id') as string);

    expect(ids.length).toBeGreaterThan(0);
    expect(ids).toStrictEqual([...new Set(ids)]);
  });
});

describe('component: Tabbed, keyboard navigation', () => {
  it.each([
    ['ArrowRight', 0, 1],
    ['ArrowRight', 2, 0],
    ['ArrowLeft', 1, 0],
    ['ArrowLeft', 0, 2],
    ['ArrowDown', 0, 1],
    ['ArrowUp', 0, 2],
    ['Home', 2, 0],
    ['End', 0, 2],
  ])('should move the selection with %s from index %i to index %i', async(key, from, to) => {
    const wrapper = await mountTabs();

    wrapper.vm.select(`tab${ (from as number) + 1 }`);
    await wrapper.vm.$nextTick();

    await tabsOf(wrapper)[from as number].trigger('keydown', { key });

    expect(selectedIndex(wrapper)).toBe(to);
  });

  it.each([['Enter'], [' ']])('should activate the focused tab on %s', async(key) => {
    const wrapper = await mountTabs();

    await tabsOf(wrapper)[1].trigger('keydown', { key });

    expect(selectedIndex(wrapper)).toBe(1);
  });

  it('should move DOM focus along with the selection, so focus is never stranded on an unreachable tab', async() => {
    const container = document.createElement('div');

    document.body.appendChild(container);

    const wrapper = await mountTabs({}, container);

    await tabsOf(wrapper)[0].trigger('keydown', { key: 'ArrowRight' });
    await wrapper.vm.$nextTick();

    const expectedId = wrapper.vm.tabButtonId('tab2');

    expect(document.activeElement?.id).toBe(expectedId);

    wrapper.unmount();
    container.remove();
  });
});

describe('component: Tabbed, side tab add/remove controls', () => {
  const mountWithControls = () => mountTabs({ sideTabs: true, showTabsAddRemove: true });

  it('should render the add/remove controls outside the tablist, not nested inside it', async() => {
    const wrapper = await mountWithControls();
    const footer = wrapper.find('.tab-list-footer');

    expect(footer.element.tagName).toBe('DIV');
    expect(footer.attributes('role')).toBe('presentation');
    expect(wrapper.find('[data-testid="tabbed-block"]').find('.tab-list-footer').exists()).toBe(false);
  });

  it('should emit addTab and removeTab with the index of the active tab', async() => {
    const wrapper = await mountWithControls();

    wrapper.vm.select('tab2');
    await wrapper.vm.$nextTick();

    await wrapper.find('[data-testid="tab-list-add"]').trigger('click');
    await wrapper.find('[data-testid="tab-list-remove"]').trigger('click');

    expect(wrapper.emitted('addTab')).toStrictEqual([[1]]);
    expect(wrapper.emitted('removeTab')).toStrictEqual([[1]]);
  });
});

describe('component: Tabbed, tab order', () => {
  type TabDef = { name: string, label?: string, weight?: number };

  const mountWithTabs = async(tabs: TabDef[]) => {
    const TabsComponent = defineComponent({
      components: { Tab },
      data:       () => ({ tabs }),
      template:   `<Tab v-for="tab in tabs" :key="tab.name" :name="tab.name" :label="tab.label" :weight="tab.weight" />`,
    });

    const wrapper = mount(Tabbed, {
      slots:  { default: TabsComponent },
      global: { ...defaultGlobalMountOptions },
    });

    await wrapper.vm.$nextTick();

    return wrapper;
  };

  const tabLabels = (wrapper: VueWrapper<any>) => wrapper.findAll('[role="tab"]').map((tab) => tab.text());

  it('should sort 15 labels with a numeric suffix in natural order', async() => {
    const labels = Array.from({ length: 15 }, (_, i) => `Rule Group ${ i + 1 }`);
    const wrapper = await mountWithTabs([...labels].reverse().map((label) => ({ name: label, label })));

    expect(tabLabels(wrapper)).toStrictEqual(labels);
  });

  it.each([
    ['a numeric suffix', ['Tab 10', 'Tab 2', 'Tab 1'], ['Tab 1', 'Tab 2', 'Tab 10']],
    ['numbers mid-string', ['pool10-worker', 'pool2-worker', 'pool1-worker'], ['pool1-worker', 'pool2-worker', 'pool10-worker']],
    ['multiple numbers', ['v1.10', 'v1.2', 'v10.1'], ['v1.2', 'v1.10', 'v10.1']],
    ['very large numbers', ['Tab 99999999999', 'Tab 2'], ['Tab 2', 'Tab 99999999999']],
    ['no numbers', ['Charlie', 'Alpha', 'Bravo'], ['Alpha', 'Bravo', 'Charlie']],
  ])('should sort labels with %s in natural order', async(_, labels, expected) => {
    const wrapper = await mountWithTabs(labels.map((label) => ({ name: label, label })));

    expect(tabLabels(wrapper)).toStrictEqual(expected);
  });

  it('should sort by name in natural order when a tab has no label', async() => {
    const wrapper = await mountWithTabs([{ name: 'tab10' }, { name: 'tab2' }]);

    expect(tabLabels(wrapper)).toStrictEqual(['tab2', 'tab10']);
  });

  it('should fall back to name when labels are identical', async() => {
    const wrapper = await mountWithTabs([
      { name: 'b', label: 'Same' },
      { name: 'a', label: 'Same' },
    ]);
    const names = wrapper.findAll('[role="presentation"][data-testid]').map((item) => item.attributes('data-testid'));

    expect(names).toStrictEqual(['a', 'b']);
  });

  it.each([
    ['count', { count: 1 }, { count: 2 }],
    ['label', { label: 'Resources' }, { label: 'Resources Renamed' }],
  ])('should not re-emit changed when a tab %s changes and weights decide the order', async(_, initial, updated) => {
    const TabsComponent = defineComponent({
      components: { Tab },
      data:       () => ({ resources: { label: 'Resources', ...initial } }),
      template:   `
        <Tab name="values-yaml" label="Values YAML" :weight="2" />
        <Tab name="resources" :label="resources.label" :weight="1" :count="resources.count" />
      `,
    });

    const wrapper = mount(Tabbed, {
      props:  { useHash: true },
      slots:  { default: TabsComponent },
      global: {
        ...defaultGlobalMountOptions,
        mocks: {
          ...defaultGlobalMountOptions.mocks,
          $router: { replace: jest.fn(), currentRoute: { _value: { hash: '#values-yaml' } } },
          $route:  { hash: '#values-yaml' },
        },
      },
    });

    await wrapper.vm.$nextTick();
    const emittedBefore = wrapper.emitted('changed')?.length;

    Object.assign(wrapper.findComponent(TabsComponent).vm.resources, updated);
    await wrapper.vm.$nextTick();
    await wrapper.vm.$nextTick();

    expect(wrapper.emitted('changed')?.length).toStrictEqual(emittedBefore);
  });

  it('should order by weight before label', async() => {
    const wrapper = await mountWithTabs([
      {
        name: 'a', label: 'Tab 1', weight: 1
      },
      {
        name: 'b', label: 'Tab 10', weight: 3
      },
      {
        name: 'c', label: 'Tab 2', weight: 2
      },
    ]);

    expect(tabLabels(wrapper)).toStrictEqual(['Tab 10', 'Tab 2', 'Tab 1']);
  });
});

describe('component: Tabbed, extension tabs', () => {
  const DetailPageComponent = defineComponent({ template: '<div data-testid="ext-detail-page-content">Detail Page Content</div>' });
  const LegacyComponent = defineComponent({ template: '<div data-testid="ext-legacy-content">Legacy Content</div>' });
  const DrawerComponent = defineComponent({ template: '<div data-testid="ext-drawer-content">Drawer Content</div>' });
  const OtherComponent = defineComponent({ template: '<div data-testid="ext-other-content">Other Content</div>' });

  const mountWithProvider = async(provider?: () => void, props: Record<string, unknown> = {}) => {
    const Host = defineComponent({
      components: { Tabbed, Tab },
      setup() {
        provider?.();

        return { tabbedProps: props };
      },
      template: `
        <Tabbed v-bind="tabbedProps">
          <Tab name="tab1" label="Tab 1" />
        </Tabbed>
      `,
    });

    const wrapper = mount(Host, {
      global: {
        ...defaultGlobalMountOptions,
        components: { ...defaultGlobalMountOptions.components, Tabbed },
      },
    });

    await wrapper.vm.$nextTick();
    await wrapper.vm.$nextTick();

    return wrapper;
  };

  afterEach(() => {
    mockGetApplicableExtensionEnhancements.mockReset().mockReturnValue([]);
  });

  it('should render both RESOURCE_DETAIL_PAGE and legacy RESOURCE_DETAIL extension tabs together', async() => {
    const extensionParams = { custom: 'value' };

    mockGetApplicableExtensionEnhancements.mockImplementation((_ctx, _type, location) => {
      if (location === TabLocation.RESOURCE_DETAIL_PAGE) {
        return [{
          name:      'ext-a-tab',
          label:     'Extension A',
          component: DetailPageComponent,
        }];
      }

      if (location === TabLocation.RESOURCE_DETAIL) {
        return [{
          name:      'ext-b-tab',
          label:     'Extension B',
          component: LegacyComponent,
        }];
      }

      return [];
    });

    const wrapper = await mountWithProvider(useResourceDetailPageProvider, { extensionParams });

    expect(mockGetApplicableExtensionEnhancements).toHaveBeenCalledWith(
      expect.anything(),
      ExtensionPoint.TAB,
      TabLocation.RESOURCE_DETAIL_PAGE,
      defaultGlobalMountOptions.mocks.$route,
      expect.anything(),
      extensionParams
    );
    expect(mockGetApplicableExtensionEnhancements).toHaveBeenCalledWith(
      expect.anything(),
      ExtensionPoint.TAB,
      TabLocation.RESOURCE_DETAIL,
      defaultGlobalMountOptions.mocks.$route,
      expect.anything(),
      extensionParams
    );

    expect(wrapper.find('[data-testid="btn-ext-a-tab"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="btn-ext-b-tab"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="tab-panel-ext-a-tab"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="tab-panel-ext-b-tab"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-detail-page-content"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-legacy-content"]').exists()).toBe(true);
  });

  it('should deduplicate extension tabs with the same name and extension and prefer RESOURCE_DETAIL_PAGE', async() => {
    mockGetApplicableExtensionEnhancements.mockImplementation((_ctx, _type, location) => {
      if (location === TabLocation.RESOURCE_DETAIL_PAGE) {
        return [{
          name:      'shared-tab',
          label:     'Detail Page Label',
          extension: 'security-ui-exts',
          component: DetailPageComponent,
        }];
      }

      if (location === TabLocation.RESOURCE_DETAIL) {
        return [{
          name:      'shared-tab',
          label:     'Legacy Label',
          extension: 'security-ui-exts',
          component: LegacyComponent,
        }];
      }

      return [];
    });

    const wrapper = await mountWithProvider(useResourceDetailPageProvider);

    const sharedTabButtons = wrapper.findAll('[data-testid="btn-shared-tab"]');
    const sharedTabPanels = wrapper.findAll('[data-testid="tab-panel-shared-tab"]');

    expect(sharedTabButtons).toHaveLength(1);
    expect(sharedTabButtons[0].text()).toBe('Detail Page Label');
    expect(sharedTabPanels).toHaveLength(1);
    expect(wrapper.find('[data-testid="ext-detail-page-content"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-legacy-content"]').exists()).toBe(false);
  });

  it('should keep both tabs when different extensions share a name across current and legacy locations, preferring current location for the base name', async() => {
    mockGetApplicableExtensionEnhancements.mockImplementation((_ctx, _type, location) => {
      if (location === TabLocation.RESOURCE_DETAIL_PAGE) {
        return [{
          name:      'vulnerabilities',
          label:     'Vulnerabilities',
          extension: 'vulnerability-scanner',
          component: DetailPageComponent,
        }];
      }

      if (location === TabLocation.RESOURCE_DETAIL) {
        return [
          {
            name:      'vulnerabilities',
            label:     'Vulnerabilities',
            extension: 'vulnerability-scanner',
            component: DetailPageComponent,
          },
          {
            name:      'vulnerabilities',
            label:     'Vulnerabilities',
            extension: 'neuvector',
            component: LegacyComponent,
          },
        ];
      }

      return [];
    });

    const wrapper = await mountWithProvider(useResourceDetailPageProvider);

    expect(wrapper.find('[data-testid="btn-vulnerabilities"]').text()).toBe('Vulnerabilities');
    expect(wrapper.find('[data-testid="btn-neuvector-vulnerabilities"]').text()).toBe('Vulnerabilities');
    expect(wrapper.find('[data-testid="tab-panel-vulnerabilities"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="tab-panel-neuvector-vulnerabilities"]').exists()).toBe(true);
    expect(wrapper.findAll('[data-testid="ext-detail-page-content"]')).toHaveLength(1);
    expect(wrapper.findAll('[data-testid="ext-legacy-content"]')).toHaveLength(1);

    await wrapper.find('[data-testid="btn-neuvector-vulnerabilities"]').trigger('click');
    await wrapper.vm.$nextTick();

    expect(wrapper.find('[data-testid="btn-neuvector-vulnerabilities"]').attributes('aria-selected')).toBe('true');
    expect(wrapper.find('[data-testid="btn-vulnerabilities"]').attributes('aria-selected')).toBe('false');
  });

  it.each([
    ['A before Z', ['ext-a', 'ext-z']],
    ['Z before A', ['ext-z', 'ext-a']],
  ])('should deterministically disambiguate clashing tab names in the same location regardless of load order (%s)', async(_, order) => {
    const compByExt: Record<string, ReturnType<typeof defineComponent>> = {
      'ext-a': DetailPageComponent,
      'ext-z': LegacyComponent,
    };

    mockGetApplicableExtensionEnhancements.mockImplementation((_ctx, _type, location) => {
      if (location === TabLocation.RESOURCE_DETAIL_PAGE) {
        return order.map((ext) => ({
          name:      'security',
          label:     'Security',
          extension: ext,
          component: compByExt[ext],
        }));
      }

      return [];
    });

    const wrapper = await mountWithProvider(useResourceDetailPageProvider);
    const tabbed = wrapper.findComponent(Tabbed);
    const tabByExt = Object.fromEntries(tabbed.vm.extensionTabs.map((t: any) => [t.extension, t.name]));

    expect(tabByExt).toStrictEqual({
      'ext-a': 'security',
      'ext-z': 'ext-z-security',
    });
    expect(wrapper.find('[data-testid="btn-security"]').text()).toBe('Security');
    expect(wrapper.find('[data-testid="btn-ext-z-security"]').text()).toBe('Security');
  });

  it.each([
    ['RESOURCE_CREATE_PAGE', useResourceCreatePageProvider, TabLocation.RESOURCE_CREATE_PAGE],
    ['RESOURCE_EDIT_PAGE', useResourceEditPageProvider, TabLocation.RESOURCE_EDIT_PAGE],
  ])('should not merge legacy RESOURCE_DETAIL tabs into %s when current-location tabs exist', async(_, provider, expectedLocation) => {
    mockGetApplicableExtensionEnhancements.mockImplementation((_ctx, _type, location) => {
      if (location === expectedLocation) {
        return [
          {
            name:      'form-tab',
            label:     'Form Tab Z',
            extension: 'ext-z',
            component: DetailPageComponent,
          },
          {
            name:      'form-tab',
            label:     'Form Tab A',
            extension: 'ext-a',
            component: OtherComponent,
          },
        ];
      }

      if (location === TabLocation.RESOURCE_DETAIL) {
        return [{
          name:      'legacy-detail-tab',
          label:     'Legacy Detail Tab',
          extension: 'legacy-ext',
          component: LegacyComponent,
        }];
      }

      return [];
    });

    const wrapper = await mountWithProvider(provider);

    expect(mockGetApplicableExtensionEnhancements).toHaveBeenCalledTimes(1);
    expect(mockGetApplicableExtensionEnhancements).toHaveBeenCalledWith(
      expect.anything(),
      ExtensionPoint.TAB,
      expectedLocation,
      defaultGlobalMountOptions.mocks.$route,
      expect.anything(),
      null
    );
    expect(wrapper.find('[data-testid="btn-form-tab"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="btn-ext-z-form-tab"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="btn-legacy-detail-tab"]').exists()).toBe(false);
  });

  it.each([
    ['RESOURCE_CREATE_PAGE', useResourceCreatePageProvider, TabLocation.RESOURCE_CREATE_PAGE],
    ['RESOURCE_EDIT_PAGE', useResourceEditPageProvider, TabLocation.RESOURCE_EDIT_PAGE],
  ])('should fall back to legacy RESOURCE_DETAIL tabs on %s when no current-location tabs exist', async(_, provider) => {
    mockGetApplicableExtensionEnhancements.mockImplementation((_ctx, _type, location) => {
      if (location === TabLocation.RESOURCE_DETAIL) {
        return [{
          name:      'legacy-form-tab',
          label:     'Legacy Form Tab',
          extension: 'legacy-ext',
          component: LegacyComponent,
        }];
      }

      return [];
    });

    const wrapper = await mountWithProvider(provider);

    expect(wrapper.find('[data-testid="btn-legacy-form-tab"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-legacy-content"]').exists()).toBe(true);
  });

  it('should not collapse extension tabs that have an empty name', async() => {
    mockGetApplicableExtensionEnhancements.mockImplementation((_ctx, _type, location) => {
      if (location === TabLocation.RESOURCE_DETAIL_PAGE) {
        return [{
          name:      '',
          label:     'Unnamed Detail Page',
          component: DetailPageComponent,
        }];
      }

      if (location === TabLocation.RESOURCE_DETAIL) {
        return [{
          name:      '',
          label:     'Unnamed Legacy',
          component: LegacyComponent,
        }];
      }

      return [];
    });

    const wrapper = await mountWithProvider(useResourceDetailPageProvider);
    const tabbed = wrapper.findComponent(Tabbed);

    expect(tabbed.vm.extensionTabs).toHaveLength(2);
    expect(wrapper.findAll('[role="tabpanel"]')).toHaveLength(3);
    expect(wrapper.findAll('[role="tab"]')).toHaveLength(3);
    expect(wrapper.find('[data-testid="ext-detail-page-content"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-legacy-content"]').exists()).toBe(true);
  });

  it('should skip legacy RESOURCE_DETAIL tabs in the Show Configuration drawer', async() => {
    mockGetApplicableExtensionEnhancements.mockImplementation((_ctx, _type, location) => {
      if (location === TabLocation.RESOURCE_SHOW_CONFIGURATION) {
        return [{
          name:      'drawer-tab',
          label:     'Drawer Tab',
          component: DrawerComponent,
        }];
      }

      if (location === TabLocation.RESOURCE_DETAIL) {
        return [{
          name:      'legacy-detail-tab',
          label:     'Legacy Detail Tab',
          component: LegacyComponent,
        }];
      }

      return [];
    });

    const wrapper = await mountWithProvider(useResourceDetailDrawerProvider);

    expect(mockGetApplicableExtensionEnhancements).toHaveBeenCalledTimes(1);
    expect(mockGetApplicableExtensionEnhancements).toHaveBeenCalledWith(
      expect.anything(),
      ExtensionPoint.TAB,
      TabLocation.RESOURCE_SHOW_CONFIGURATION,
      defaultGlobalMountOptions.mocks.$route,
      expect.anything(),
      null
    );
    expect(wrapper.find('[data-testid="btn-drawer-tab"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-drawer-content"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="btn-legacy-detail-tab"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="ext-legacy-content"]').exists()).toBe(false);
  });

  it('should merge non-detail locations such as OTHER with legacy RESOURCE_DETAIL tabs', async() => {
    mockGetApplicableExtensionEnhancements.mockImplementation((_ctx, _type, location) => {
      if (location === TabLocation.OTHER) {
        return [{
          name:      'other-tab',
          label:     'Other Tab',
          component: OtherComponent,
        }];
      }

      if (location === TabLocation.RESOURCE_DETAIL) {
        return [{
          name:      'legacy-tab',
          label:     'Legacy Tab',
          component: LegacyComponent,
        }];
      }

      return [];
    });

    const wrapper = await mountWithProvider();

    expect(mockGetApplicableExtensionEnhancements).toHaveBeenCalledWith(
      expect.anything(),
      ExtensionPoint.TAB,
      TabLocation.OTHER,
      defaultGlobalMountOptions.mocks.$route,
      expect.anything(),
      null
    );
    expect(mockGetApplicableExtensionEnhancements).toHaveBeenCalledWith(
      expect.anything(),
      ExtensionPoint.TAB,
      TabLocation.RESOURCE_DETAIL,
      defaultGlobalMountOptions.mocks.$route,
      expect.anything(),
      null
    );
    expect(wrapper.find('[data-testid="btn-other-tab"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="btn-legacy-tab"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-other-content"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-legacy-content"]').exists()).toBe(true);
  });

  it('should render legacy RESOURCE_DETAIL tabs when no RESOURCE_DETAIL_PAGE tabs exist', async() => {
    mockGetApplicableExtensionEnhancements.mockImplementation((_ctx, _type, location) => {
      if (location === TabLocation.RESOURCE_DETAIL) {
        return [{
          name:      'legacy-only',
          label:     'Legacy Only',
          component: LegacyComponent,
        }];
      }

      return [];
    });

    const wrapper = await mountWithProvider(useResourceDetailPageProvider);

    expect(wrapper.find('[data-testid="btn-legacy-only"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="tab-panel-legacy-only"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-legacy-content"]').exists()).toBe(true);
  });

  it('should render RESOURCE_DETAIL_PAGE tabs when no legacy RESOURCE_DETAIL tabs exist', async() => {
    mockGetApplicableExtensionEnhancements.mockImplementation((_ctx, _type, location) => {
      if (location === TabLocation.RESOURCE_DETAIL_PAGE) {
        return [{
          name:      'detail-only',
          label:     'Detail Only',
          component: DetailPageComponent,
        }];
      }

      return [];
    });

    const wrapper = await mountWithProvider(useResourceDetailPageProvider);

    expect(wrapper.find('[data-testid="btn-detail-only"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="tab-panel-detail-only"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-detail-page-content"]').exists()).toBe(true);
  });

  it('should suppress extension tabs from both locations when showExtensionTabs is false', async() => {
    mockGetApplicableExtensionEnhancements.mockImplementation((_ctx, _type, location) => {
      if (location === TabLocation.RESOURCE_DETAIL_PAGE) {
        return [{
          name:      'ext-a-tab',
          label:     'Extension A',
          component: DetailPageComponent,
        }];
      }

      if (location === TabLocation.RESOURCE_DETAIL) {
        return [{
          name:      'ext-b-tab',
          label:     'Extension B',
          component: LegacyComponent,
        }];
      }

      return [];
    });

    const wrapper = await mountWithProvider(useResourceDetailPageProvider, { showExtensionTabs: false });
    const tabbed = wrapper.findComponent(Tabbed);

    expect(mockGetApplicableExtensionEnhancements).toHaveBeenCalledTimes(0);
    expect(wrapper.find('[data-testid="btn-ext-a-tab"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="btn-ext-b-tab"]').exists()).toBe(false);
    expect(tabbed.vm.extensionTabs).toStrictEqual([]);
  });

  it('should keep the base name on an entry without extension metadata when it clashes with a named extension', async() => {
    mockGetApplicableExtensionEnhancements.mockImplementation((_ctx, _type, location) => {
      if (location === TabLocation.RESOURCE_DETAIL_PAGE) {
        return [
          {
            name:      'shared',
            label:     'No Ext',
            component: DetailPageComponent,
          },
          {
            name:      'shared',
            label:     'Named Ext',
            extension: 'ext-a',
            component: LegacyComponent,
          },
        ];
      }

      return [];
    });

    const wrapper = await mountWithProvider(useResourceDetailPageProvider);

    expect(wrapper.find('[data-testid="btn-shared"]').text()).toBe('No Ext');
    expect(wrapper.find('[data-testid="btn-ext-a-shared"]').text()).toBe('Named Ext');
  });

  it('should handle undefined return values from getApplicableExtensionEnhancements', async() => {
    mockGetApplicableExtensionEnhancements.mockReturnValue(undefined);

    const wrapper = await mountWithProvider(useResourceDetailPageProvider);
    const tabbed = wrapper.findComponent(Tabbed);

    expect(tabbed.vm.extensionTabs).toStrictEqual([]);
    expect(wrapper.findAll('[role="tab"]')).toHaveLength(1);
  });
});

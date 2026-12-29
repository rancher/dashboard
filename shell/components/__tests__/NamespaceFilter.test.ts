import { mount, shallowMount } from '@vue/test-utils';
import { nextTick, reactive } from 'vue';
import NamespaceFilter from '@shell/components/nav/NamespaceFilter.vue';
import { NAMESPACE_FILTERS } from '@shell/store/prefs';
import {
  NAMESPACE_FILTER_KINDS,
  NAMESPACE_FILTER_ALL,
  NAMESPACE_FILTER_ALL_SYSTEM,
  NAMESPACE_FILTER_ALL_USER,
} from '@shell/utils/namespace-filter';

const mountWithRealOptions = ({
  dispatch = jest.fn(), preferences = {}, product = {}, customOptions = [], state = reactive({ clusterId: 'local' })
}: { dispatch?: jest.Mock, preferences?: Record<string, string[]>, product?: Record<string, any>, customOptions?: any[], state?: { clusterId: string } } = {}) => shallowMount(NamespaceFilter, {
  global: {
    mocks: {
      $store: {
        getters: {
          'i18n/t': (key: string) => key,
          get clusterId() {
            return state.clusterId;
          },
          currentProduct: {
            inStore: 'cluster', showNamespaceFilter: true, ...product
          },
          currentStore:                     () => '',
          'type-map/optionsFor':            () => ({}),
          'prefs/get':                      (pref: any) => (pref === NAMESPACE_FILTERS ? preferences : undefined),
          'cluster/paginationEnabled':      () => false,
          'cluster/namespaceFilterOptions': () => customOptions,
        },
        dispatch,
        commit: jest.fn(),
      },
      $route:      { params: {} },
      $fetchState: { pending: false },
    },
    directives: {
      'clean-tooltip': () => {},
      shortkey:        () => {},
    },
  }
});

describe('component: NamespaceFilter', () => {
  describe('given namespace select input', () => {
    it('should be visible', () => {
      const wrapper = mount(NamespaceFilter, {
        computed: {
          filtered: () => [],
          options:  () => [],
          value:    () => [],
        },
        global: { mocks: { $fetchState: { pending: false } } }
      });
      const filter = wrapper.find(`[data-testid="namespaces-filter"]`);

      expect(filter).toBeDefined();
    });

    it('should display no namespace selection', () => {
      const wrapper = mount(NamespaceFilter, {
        computed: {
          filtered: () => [],
          options:  () => [],
          value:    () => [],
        },
        global: {
          mocks: {
            $store:      { getters: { namespaceFilterMode: () => undefined } },
            $fetchState: { pending: false }
          },
        }
      });
      const element = wrapper.find(`[data-testid="namespaces-values-none"]`).element.textContent;

      expect(element).toContain('nav.ns.all');
    });

    it('should display the default namespace', () => {
      const text = 'special namespace';
      const wrapper = mount(NamespaceFilter, {
        computed: {
          filtered: () => [],
          options:  () => [],
          value:    () => ([{
            label: text,
            kind:  'special',
          }]),
          isSingleSpecial: () => true
        },
        global: { mocks: { $fetchState: { pending: false } } }
      });

      const element = wrapper.find(`[data-testid="namespaces-values-label"]`).element.textContent;

      expect(element).toContain(text);
    });

    it('should display the selected namespace', () => {
      const text = 'current namespace';
      const wrapper = mount(NamespaceFilter, {
        computed: {
          filtered: () => [],
          options:  () => [],
          value:    () => [{ label: text }],
        },
        global: {
          mocks: {
            $store:      { getters: { 'i18n/t': () => text, namespaceFilterMode: () => undefined } },
            $fetchState: { pending: false }
          },
        },
      });

      const element = wrapper.find(`[data-testid="namespaces-value-0"]`).element.textContent;

      expect(element).toContain(text);
    });

    it('should display the selected namespace from user preferences if options are available', () => {
      const text = 'my preference';
      const key = 'local';
      const preferences = {
        [key]: [
          `ns://${ text }`
        ]
      };

      jest.spyOn(NamespaceFilter.computed!.value, 'set');
      const wrapper = mount(NamespaceFilter, {
        computed: {
          filtered: () => [],
          options:  () => [{
            id:    `ns://${ text }`,
            kind:  'namespace',
            label: text
          }],
          currentProduct: () => undefined,
          key:            () => key,
          value:          () => [{ label: text }]
        },
        global: {
          mocks: {
            $store: {
              getters: {
                'i18n/t':            () => text,
                'prefs/get':         () => preferences,
                namespaceFilterMode: () => undefined,
              },
            },
            $fetchState: { pending: false }
          },
        }
      });

      const element = wrapper.find(`[data-testid="namespaces-value-0"]`).element.textContent;

      expect(element).toContain(text);
    });
  });

  describe('given namespace menu options', () => {
    it('should be opened and displayed on click', async() => {
      const wrapper = mount(NamespaceFilter, {
        computed: {
          filtered: () => [],
          options:  () => [],
          value:    () => [],
        },
        global: {
          mocks: {
            $store:      { getters: { 'i18n/t': () => '', namespaceFilterMode: () => undefined } },
            $fetchState: { pending: false }
          },
        }
      });
      const dropdown = wrapper.find(`[data-testid="namespaces-dropdown"]`);

      await dropdown.trigger('click');
      const menu = wrapper.find(`[data-testid="namespaces-menu"]`);

      expect(menu).toBeDefined();
    });

    it('should contain no options', async() => {
      const text = '%namespaceFilter.noMatchingOptions%';
      const wrapper = mount(NamespaceFilter, {
        computed: {
          filtered: () => [],
          options:  () => [],
          value:    () => [],
        },
        global: {
          mocks: {
            $store:      { getters: { 'i18n/t': () => text, namespaceFilterMode: () => undefined } },
            $fetchState: { pending: false }
          },
        }
      });
      const dropdown = wrapper.find(`[data-testid="namespaces-dropdown"]`);

      await dropdown.trigger('click');
      const option = wrapper.find(`[data-testid="namespaces-option-none"]`).element.textContent;

      expect(option).toContain(text);
    });

    it('should contain an option', async() => {
      const text = 'my option';
      const wrapper = mount(NamespaceFilter, {
        computed: {
          options: () => [],
          value:   () => [],
        },
        global: {
          mocks: {
            $store:      { getters: { 'i18n/t': () => text, namespaceFilterMode: () => undefined } },
            $fetchState: { pending: false }
          },
        }
      });

      (wrapper.vm as any).cachedFiltered = [
        {
          kind:  'namespace',
          label: `default-${ text }`,
        },
      ];

      const dropdown = wrapper.find(`[data-testid="namespaces-dropdown"]`);

      await dropdown.trigger('click');
      const option = wrapper.find(`[data-testid="namespaces-option-0"]`).element.textContent;

      expect(option).toContain(text);
    });

    it('should set the option as user preference', async() => {
      const text = 'my option';
      const key = 'my key';
      const value = {
        ids: [text],
        key
      };
      const actionName = 'switchNamespaces';
      const action = jest.fn();

      jest.spyOn(NamespaceFilter.computed!.value, 'get').mockReturnValue([]);

      const wrapper = mount(NamespaceFilter, {
        computed: {
          ...NamespaceFilter.computed,
          options:        () => [],
          currentProduct: () => undefined,
          key:            () => key,
        },
        global: {
          mocks: {
            $store: {
              getters:  { 'i18n/t': () => text, namespaceFilterMode: () => undefined },
              dispatch: action
            },
            $fetchState: { pending: false }
          },
        }
      });

      (wrapper.vm as any).cachedFiltered = [
        {
          label:     text,
          key,
          elementId: text,
          id:        text,
          kind:      'namespace',
          enabled:   true,
        },
      ];

      await wrapper.find(`[data-testid="namespaces-dropdown"]`).trigger('click');
      await wrapper.find(`[data-testid="namespaces-option-0"]`).trigger('click');

      expect(action).toHaveBeenCalledWith(actionName, value);
    });

    it.todo('should generate the options based on the Rancher resources');

    it('should offer namespace scoping options only', () => {
      const wrapper = mountWithRealOptions();

      const ids = (wrapper.vm as any).options.map((o: any) => o.id).filter((id: string) => !!id);

      expect(ids).toStrictEqual([NAMESPACE_FILTER_ALL, NAMESPACE_FILTER_ALL_USER, NAMESPACE_FILTER_ALL_SYSTEM]);
      wrapper.unmount();
    });

    it.each([
      ['namespaced://true'],
      ['namespaced://false'],
    ])('should fall back to the default filter when the stored preference %s is no longer an option', async(stored) => {
      const dispatch = jest.fn().mockResolvedValue(undefined);
      const wrapper = mountWithRealOptions({ dispatch, preferences: { local: [stored] } });

      expect((wrapper.vm as any).value).toStrictEqual([]);

      await nextTick();

      expect(dispatch).toHaveBeenCalledWith('switchNamespaces', { ids: [NAMESPACE_FILTER_ALL_USER], key: 'local' });
      wrapper.unmount();
    });

    it('should land on the default when a stale selection is met while another is already held', async() => {
      const dispatch = jest.fn().mockResolvedValue(undefined);
      const state = reactive({ clusterId: 'clusterA' });
      const preferences = { clusterA: [NAMESPACE_FILTER_ALL_USER], clusterB: ['namespaced://true'] };
      const wrapper = mountWithRealOptions({
        dispatch, preferences, state
      });

      expect((wrapper.vm as any).value).toStrictEqual([expect.objectContaining({ id: NAMESPACE_FILTER_ALL_USER })]);

      state.clusterId = 'clusterB';
      await nextTick();

      expect((wrapper.vm as any).value).toStrictEqual([]);

      await nextTick();

      expect(dispatch).toHaveBeenCalledWith('switchNamespaces', { ids: [NAMESPACE_FILTER_ALL_USER], key: 'clusterB' });
      wrapper.unmount();
    });

    it('should not offer the removed options for a product that hides system resources', () => {
      const wrapper = mountWithRealOptions({ product: { hideSystemResources: true } });

      const ids = (wrapper.vm as any).options.map((o: any) => o.id);

      expect(ids).not.toContain('namespaced://true');
      expect(ids).not.toContain('namespaced://false');
      wrapper.unmount();
    });

    it('should leave a product with its own namespace filter options untouched', () => {
      const ownOptions = [{
        id: 'ns://only-mine', kind: NAMESPACE_FILTER_KINDS.NAMESPACE, label: 'only-mine'
      }];
      const wrapper = mountWithRealOptions({ product: { customNamespaceFilter: true }, customOptions: ownOptions });

      expect((wrapper.vm as any).options).toStrictEqual(ownOptions);
      wrapper.unmount();
    });
  });

  describe('given options of its own', () => {
    const ownOptions = [
      {
        id: NAMESPACE_FILTER_ALL, kind: NAMESPACE_FILTER_KINDS.SPECIAL, label: 'All Things'
      },
      {
        kind: NAMESPACE_FILTER_KINDS.DIVIDER, label: 'Divider', disabled: true
      },
      {
        id: 'ns://a', kind: NAMESPACE_FILTER_KINDS.NAMESPACE, label: 'a'
      },
      {
        id: 'ns://b', kind: NAMESPACE_FILTER_KINDS.NAMESPACE, label: 'b'
      },
    ];
    const labelKeys = {
      menu: 'my.menu', all: 'my.all', input: 'my.input', clear: 'my.clear', clearFilter: 'my.clearFilter'
    };

    const mountOwn = (props: Record<string, unknown> = {}, $fetchState = { pending: false }) => {
      const dispatch = jest.fn();
      const shortkey = jest.fn();
      const prefsGet = jest.fn();
      const wrapper = mount(NamespaceFilter, {
        props: {
          filterOptions: ownOptions, labelKeys, ...props
        },
        global: {
          mocks: {
            t:      (key: string) => `%${ key }%`,
            $store: {
              getters: {
                'i18n/t':                            (key: string) => `%${ key }%`,
                clusterId:                           'local',
                currentProduct:                      { inStore: 'management' },
                'prefs/get':                         prefsGet,
                'management/paginationEnabled':      () => true,
                'management/namespaceFilterOptions': () => [],
              },
              dispatch,
              commit: jest.fn(),
            },
            $route: { params: {} },
            $fetchState,
          },
          directives: {
            'clean-tooltip': () => {},
            shortkey:        { mounted: (_: unknown, binding: { value: unknown }) => shortkey(binding.value) },
          },
          stubs: { RcButton: { template: '<button v-bind="$attrs"><slot /></button>' } },
        }
      });

      return {
        wrapper, dispatch, shortkey, prefsGet
      };
    };

    const open = async(wrapper: any) => {
      await wrapper.find('[data-testid="namespaces-dropdown"]').trigger('click');
    };

    const optionLabels = (wrapper: any) => wrapper.findAll('[data-testid^="namespaces-option-"]').map((option: any) => option.text());

    it('should offer them without fetching or restricting anything', async() => {
      const { wrapper, dispatch } = mountOwn();

      await (NamespaceFilter as any).fetch.call(wrapper.vm);
      await open(wrapper);

      expect((wrapper.vm as any).options).toStrictEqual(ownOptions);
      expect((wrapper.vm as any).paginatedListFilterMode).toBeNull();
      expect(optionLabels(wrapper)).toStrictEqual(['All Things', 'a', 'b']);
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('should still fetch the settings that decide its mode when it offers the namespaces itself', async() => {
      const dispatch = jest.fn();
      const ctx = {
        filterOptions: null, $store: { dispatch }, calcNamespaceFilterMode: () => 'mode', namespaceFilterMode: undefined
      };

      await (NamespaceFilter as any).fetch.call(ctx);

      expect(dispatch).toHaveBeenCalledWith('management/find', expect.objectContaining({ type: 'management.cattle.io.setting' }));
      expect(ctx.namespaceFilterMode).toBe('mode');
    });

    it('should show the selected options, leaving out ids that are not options', () => {
      const { wrapper, prefsGet } = mountOwn({ selected: ['ns://b', 'ns://gone'] });

      expect(wrapper.find('[data-testid="namespaces-values"]').text()).toContain('b');
      expect((wrapper.vm as any).value.map((option: any) => option.id)).toStrictEqual(['ns://b']);
      expect(prefsGet).not.toHaveBeenCalled();
    });

    it('should say everything is selected when nothing is', () => {
      const { wrapper } = mountOwn();

      expect(wrapper.find('[data-testid="namespaces-values-none"]').text()).toBe('%my.all%');
    });

    it.each([
      ['add an option to the selection', ['ns://a'], 'namespaces-option-3', ['ns://a', 'ns://b']],
      ['take an option out of the selection', ['ns://a', 'ns://b'], 'namespaces-option-2', ['ns://b']],
      ['select everything when the last option is taken out', ['ns://a'], 'namespaces-option-2', []],
      ['select everything with the all option', ['ns://a'], 'namespaces-option-0', []],
    ])('should emit the ids to %s, without saving a namespace filter', async(_, selected, testId, expected) => {
      const { wrapper, dispatch } = mountOwn({ selected });

      await open(wrapper);
      await wrapper.find(`[data-testid="${ testId }"]`).trigger('click');
      await nextTick();

      expect(wrapper.emitted('update:selected')).toStrictEqual([[expected]]);
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('should emit an empty selection when cleared', async() => {
      const { wrapper } = mountOwn({ selected: ['ns://a', 'ns://b'] });

      (wrapper.vm as any).clear();
      await nextTick();

      expect(wrapper.emitted('update:selected')).toStrictEqual([[[]]]);
    });

    it('should describe itself with the label keys it is given', async() => {
      const { wrapper } = mountOwn({ selected: ['ns://a'] });

      await open(wrapper);
      await wrapper.find('.ns-filter-input').setValue('a');

      expect(wrapper.find('[data-testid="namespaces-filter"]').attributes('aria-label')).toBe('%my.menu%');
      expect(wrapper.find('.ns-filter-input').attributes('aria-label')).toBe('%my.input%');
      expect(wrapper.find('.ns-filter-clear').attributes('aria-label')).toBe('%my.clearFilter%');
      expect(wrapper.find('.ns-clear').attributes('aria-label')).toBe('%my.clear%');
    });

    it('should describe itself as the namespace filter when it is given no label keys', async() => {
      const { wrapper } = mountOwn({ labelKeys: undefined });

      expect(wrapper.find('[data-testid="namespaces-values-none"]').text()).toBe('%nav.ns.all%');

      await open(wrapper);
      await wrapper.find('.ns-filter-input').setValue('a');

      expect(wrapper.find('[data-testid="namespaces-filter"]').attributes('aria-label')).toBe('%generic.namespaceFilter%');
      expect(wrapper.find('.ns-filter-input').attributes('aria-label')).toBe('%namespaceFilter.input%');
      expect(wrapper.find('.ns-filter-clear').attributes('aria-label')).toBe('%namespaceFilter.button.clearFilter%');
      expect(wrapper.find('.ns-clear').attributes('aria-label')).toBe('%namespaceFilter.button.clear%');
    });

    it.each([
      ['the given key', { shortcut: 'w' }, ['w']],
      ['n by default', {}, ['n']],
    ])('should open with %s', (_, props, expected) => {
      const { shortkey } = mountOwn(props);

      expect(shortkey).toHaveBeenCalledWith(expected);
    });

    it('should lay the selection out again once it is first shown', async() => {
      const layout = jest.spyOn((NamespaceFilter as any).methods, 'layout');
      const fetchState = reactive({ pending: true });

      mountOwn({ selected: ['ns://a'] }, fetchState);
      layout.mockClear();
      await nextTick();

      expect(layout).not.toHaveBeenCalled();

      fetchState.pending = false;
      await nextTick();

      expect(layout).toHaveBeenCalledTimes(1);
      layout.mockRestore();
    });

    describe('when disabled', () => {
      it('should not open or be focusable', async() => {
        const { wrapper } = mountOwn({ disabled: true });
        const root = wrapper.find('[data-testid="namespaces-filter"]');

        await open(wrapper);

        expect(wrapper.find('[data-testid="namespaces-menu"]').exists()).toBe(false);
        expect(root.attributes('tabindex')).toBe('-1');
        expect(root.attributes('aria-disabled')).toBe('true');
        expect(root.classes()).toContain('ns-filter-disabled');
      });

      it('should not let a selected option be removed', () => {
        const { wrapper } = mountOwn({ disabled: true, selected: ['ns://a'] });

        expect(wrapper.find('[data-testid="namespaces-values"] button').exists()).toBe(false);
      });
    });

    it('should be focusable, and let a selected option be removed, when enabled', () => {
      const { wrapper } = mountOwn({ selected: ['ns://a'] });
      const root = wrapper.find('[data-testid="namespaces-filter"]');

      expect(root.attributes('tabindex')).toBe('0');
      expect(root.attributes('aria-disabled')).toBe('false');
      expect(wrapper.find('[data-testid="namespaces-values"] button').exists()).toBe(true);
    });
  });

  describe('given filter input text selection', () => {
    it('should allow text selection by stopping mousedown propagation', async() => {
      const wrapper = mount(NamespaceFilter, {
        computed: {
          filtered: () => [],
          options:  () => [],
          value:    () => [],
        },
        global: {
          mocks: {
            t:           (key: string) => key,
            $store:      { getters: { 'i18n/t': () => '', namespaceFilterMode: () => undefined } },
            $fetchState: { pending: false }
          },
          directives: {
            'clean-tooltip': () => {},
            shortkey:        () => {},
          },
          stubs: { RcButton: { template: '<button><slot /></button>' } },
        }
      });

      // Open the dropdown to reveal the filter input
      const dropdown = wrapper.find('[data-testid="namespaces-dropdown"]');

      await dropdown.trigger('click');

      // Find the filter input
      const filterInput = wrapper.find('.ns-filter-input');

      expect(filterInput.exists()).toBe(true);

      // Trigger mousedown on the filter input and capture the event
      const mousedownEvent = new MouseEvent('mousedown', {
        bubbles:    true,
        cancelable: true
      });
      const stopPropagationSpy = jest.spyOn(mousedownEvent, 'stopPropagation');

      filterInput.element.dispatchEvent(mousedownEvent);

      // Verify stopPropagation was called (which allows text selection)
      expect(stopPropagationSpy).toHaveBeenCalledWith();

      // Verify the default was NOT prevented (text selection should work)
      expect(mousedownEvent.defaultPrevented).toBe(false);
    });
  });

  describe('given menu focus and Escape handling', () => {
    const mountAttachedMenu = (options: any[] = []) => {
      const dispatch = jest.fn();
      const wrapper = mount(NamespaceFilter, {
        attachTo: document.body,
        computed: {
          ...NamespaceFilter.computed,
          filtered: () => options,
          options:  () => options,
          value:    {
            get: () => [],
            set: dispatch,
          },
        },
        global: {
          mocks: {
            t:           (key: string) => key,
            $store:      { getters: { 'i18n/t': (key: string) => key } },
            $fetchState: { pending: false },
          },
          directives: {
            'clean-tooltip': () => {},
            shortkey:        () => {},
          },
        },
      });

      (wrapper.vm as any).cachedFiltered = options;

      return { wrapper, dispatch };
    };

    const menuOptions = [
      {
        id:        'ns://default',
        elementId: 'ns_default',
        kind:      NAMESPACE_FILTER_KINDS.NAMESPACE,
        label:     'default',
        enabled:   true,
      },
      {
        id:        'ns://kube-system',
        elementId: 'ns_kube-system',
        kind:      NAMESPACE_FILTER_KINDS.NAMESPACE,
        label:     'kube-system',
        enabled:   true,
      },
    ];

    const singleOption = [menuOptions[0]];

    const pressEscapeOnActiveElement = async() => {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', {
        key:     'Escape',
        keyCode: 27,
        bubbles: true,
      }));
      await nextTick();
    };

    it('should keep focus in the menu and close on Escape after clicking an option', async() => {
      const { wrapper, dispatch } = mountAttachedMenu(singleOption);

      try {
        await wrapper.get('[data-testid="namespaces-dropdown"]').trigger('click');
        const filterInput = wrapper.get('[data-testid="namespaces-filter-input"]').element;

        expect(document.activeElement).toBe(filterInput);

        await wrapper.get('[data-testid="namespaces-option-0"]').trigger('click');

        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(dispatch).toHaveBeenCalledWith([singleOption[0]]);
        expect(wrapper.find('[data-testid="namespaces-menu"]').exists()).toBe(true);
        expect(document.activeElement).toBe(filterInput);

        await pressEscapeOnActiveElement();

        expect(wrapper.find('[data-testid="namespaces-menu"]').exists()).toBe(false);
        expect(document.activeElement).toBe(wrapper.get('[data-testid="namespaces-filter"]').element);
      } finally {
        wrapper.unmount();
      }
    });

    it('should return focus to the filter input when clicking an option after keyboard navigation', async() => {
      const { wrapper, dispatch } = mountAttachedMenu(menuOptions);

      try {
        await wrapper.get('[data-testid="namespaces-dropdown"]').trigger('click');
        const filterInput = wrapper.get('[data-testid="namespaces-filter-input"]').element;
        const firstOption = wrapper.get('[data-testid="namespaces-option-0"]').element as HTMLElement;

        firstOption.focus();
        expect(document.activeElement).toBe(firstOption);

        await wrapper.get('[data-testid="namespaces-option-1"]').trigger('click');

        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(dispatch).toHaveBeenCalledWith([menuOptions[1]]);
        expect(document.activeElement).toBe(filterInput);

        await pressEscapeOnActiveElement();

        expect(wrapper.find('[data-testid="namespaces-menu"]').exists()).toBe(false);
        expect(document.activeElement).toBe(wrapper.get('[data-testid="namespaces-filter"]').element);
      } finally {
        wrapper.unmount();
      }
    });

    it('should ignore clicks on disabled options', async() => {
      const disabledOption = [{ ...singleOption[0], enabled: false }];
      const { wrapper, dispatch } = mountAttachedMenu(disabledOption);

      try {
        await wrapper.get('[data-testid="namespaces-dropdown"]').trigger('click');
        await wrapper.get('[data-testid="namespaces-option-0"]').trigger('click');

        expect(dispatch).not.toHaveBeenCalled();
      } finally {
        wrapper.unmount();
      }
    });

    it('should keep focus in the filter input and close on Escape after selecting a single match with Enter', async() => {
      const { wrapper, dispatch } = mountAttachedMenu(singleOption);

      try {
        await wrapper.get('[data-testid="namespaces-dropdown"]').trigger('click');
        const filterInput = wrapper.get('[data-testid="namespaces-filter-input"]');

        await filterInput.setValue('def');
        await filterInput.trigger('keydown', { key: 'Enter', keyCode: 13 });

        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(dispatch).toHaveBeenCalledWith([singleOption[0]]);
        expect((filterInput.element as HTMLInputElement).value).toBe('');
        expect(wrapper.find('[data-testid="namespaces-menu"]').exists()).toBe(true);
        expect(document.activeElement).toBe(filterInput.element);

        await pressEscapeOnActiveElement();

        expect(wrapper.find('[data-testid="namespaces-menu"]').exists()).toBe(false);
        expect(document.activeElement).toBe(wrapper.get('[data-testid="namespaces-filter"]').element);
      } finally {
        wrapper.unmount();
      }
    });

    it('should keep focus on the option and close on Escape after selecting an option with Space', async() => {
      const { wrapper, dispatch } = mountAttachedMenu(singleOption);

      try {
        await wrapper.get('[data-testid="namespaces-dropdown"]').trigger('click');
        const option = wrapper.get('[data-testid="namespaces-option-0"]');

        (option.element as HTMLElement).focus();
        expect(document.activeElement).toBe(option.element);

        await option.trigger('keydown', { key: ' ', keyCode: 32 });

        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(dispatch).toHaveBeenCalledWith([singleOption[0]]);
        expect(wrapper.find('[data-testid="namespaces-menu"]').exists()).toBe(true);
        expect(document.activeElement).toBe(option.element);

        await pressEscapeOnActiveElement();

        expect(wrapper.find('[data-testid="namespaces-menu"]').exists()).toBe(false);
        expect(document.activeElement).toBe(wrapper.get('[data-testid="namespaces-filter"]').element);
      } finally {
        wrapper.unmount();
      }
    });

    it('should close on Escape and stop propagation when focus is on a menu button', async() => {
      const { wrapper } = mountAttachedMenu(singleOption);
      const parentKeydown = jest.fn();

      document.body.addEventListener('keydown', parentKeydown);

      try {
        await wrapper.get('[data-testid="namespaces-dropdown"]').trigger('click');
        const clearButton = wrapper.get('[data-testid="namespaces-clear"]').element as HTMLElement;

        clearButton.focus();
        expect(document.activeElement).toBe(clearButton);

        await pressEscapeOnActiveElement();

        expect(wrapper.find('[data-testid="namespaces-menu"]').exists()).toBe(false);
        expect(document.activeElement).toBe(wrapper.get('[data-testid="namespaces-filter"]').element);
        expect(parentKeydown).not.toHaveBeenCalled();
      } finally {
        document.body.removeEventListener('keydown', parentKeydown);
        wrapper.unmount();
      }
    });
  });
});

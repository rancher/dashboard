import { mount } from '@vue/test-utils';
import { _VIEW, _EDIT, _CREATE } from '@shell/config/query-params';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import { defineComponent } from 'vue';

describe('component: LabeledSelect', () => {
  describe('should display correct label', () => {
    it('given an existing value and option', () => {
      const label = 'Foo';
      const value = 'foo';
      const wrapper = mount(LabeledSelect, {
        props: {
          value,
          options: [
            { label, value },
          ],
        }
      });

      // Component is from a library and class is not going to be changed
      expect(wrapper.find('.vs__selected').text()).toBe(label);
    });

    it('using value as label if no options', () => {
      const value = 'foo';
      const wrapper = mount(LabeledSelect, {
        props: {
          value,
          options: [],
        }
      });

      // Component is from a library and class is not going to be changed
      expect(wrapper.find('.vs__selected').text()).toBe(value);
    });

    it('using custom key as label for option object', () => {
      const value = 'foo';
      const label = 'Foo';
      const customLabelKey = 'bananas';
      const wrapper = mount(LabeledSelect, {
        props: {
          value,
          optionLabel: customLabelKey,
          options:     [{
            [customLabelKey]: label,
            value
          }],
        }
      });

      // Component is from a library and class is not going to be changed
      expect(wrapper.find('.vs__selected').text()).toBe(label);
    });

    it('translating localized cases', () => {
      const value = 'foo';
      const translation = 'bananas';
      const wrapper = mount(LabeledSelect, {
        props: {
          localizedLabel: true,
          value,
          options:        [{ label: 'whatever', value }],
        },
        global: { mocks: { $store: { getters: { 'i18n/t': () => translation } } } }
      });

      // Component is from a library and class is not going to be changed
      expect(wrapper.find('.vs__selected').text()).toBe(translation);
    });

    describe('updating the value on options change', () => {
      it('using new label', async() => {
        const value = 'foo';
        const oldLabel = 'Foo';
        const newLabel = 'Baz';
        const wrapper = mount(LabeledSelect, {
          props: {
            value,
            options: [
              { label: oldLabel, value },
            ],
          }
        });

        await wrapper.setProps({
          options: [
            { label: newLabel, value },
          ]
        });

        // Component is from a library and class is not going to be changed
        expect(wrapper.find('.vs__selected').text()).toBe(newLabel);
      });

      it('using values only and no labels', async() => {
        const value = 'foo';
        const newValue = 'bananas';
        const wrapper = mount(LabeledSelect, {
          props: {
            value,
            options: [value],
          }
        });

        await wrapper.setProps({ options: [newValue] });

        // Component is from a library and class is not going to be changed
        expect(wrapper.find('.vs__selected').text()).toBe(value);
      });

      it('using translated value', async() => {
        const value = 'foo';
        const oldLabel = 'Foo';
        const newLabel = 'Baz';
        const translation = 'bananas';
        const i18nMap: Record<string, string> = { [newLabel]: translation };
        const wrapper = mount(LabeledSelect, {
          props: {
            value,
            localizedLabel: true,
            options:        [
              { label: oldLabel, value },
            ],
          },
          global: { mocks: { $store: { getters: { 'i18n/t': (text: string) => i18nMap[text] } } } }
        });

        await wrapper.setProps({
          options: [
            { label: newLabel, value },
          ]
        });

        // Component is from a library and class is not going to be changed
        expect(wrapper.find('.vs__selected').text()).toBe(translation);
      });

      it.each([
        ['empty string', ''],
        ['zero', 0],
        ['false', false],
      ])('using new label with a falsy value (%s)', async(_, value) => {
        const wrapper = mount(LabeledSelect, { props: { value, options: [{ label: 'Foo', value }] } });

        await wrapper.setProps({ options: [{ label: 'Baz', value }] });

        expect(wrapper.find('.vs__selected').text()).toBe('Baz');
      });

      it('using new label with a null value matching an empty string option', async() => {
        const wrapper = mount(LabeledSelect, { props: { value: null as any, options: [{ label: 'Foo', value: '' }] } });

        await wrapper.setProps({ options: [{ label: 'Baz', value: '' }] });

        expect(wrapper.find('.vs__selected').text()).toBe('Baz');
      });

      it('using new custom key label with a falsy value', async() => {
        const customLabelKey = 'bananas';
        const wrapper = mount(LabeledSelect, {
          props: {
            value:       '',
            optionLabel: customLabelKey,
            options:     [{ [customLabelKey]: 'Foo', value: '' }],
          }
        });

        await wrapper.setProps({ options: [{ [customLabelKey]: 'Baz', value: '' }] });

        expect(wrapper.find('.vs__selected').text()).toBe('Baz');
      });

      it('using translated value with a falsy value', async() => {
        const i18nMap: Record<string, string> = { Baz: 'bananas' };
        const wrapper = mount(LabeledSelect, {
          props: {
            value:          '',
            localizedLabel: true,
            options:        [{ label: 'Foo', value: '' }],
          },
          global: { mocks: { $store: { getters: { 'i18n/t': (text: string) => i18nMap[text] } } } }
        });

        await wrapper.setProps({ options: [{ label: 'Baz', value: '' }] });

        expect(wrapper.find('.vs__selected').text()).toBe('bananas');
      });

      // An array value is always truthy, so vue-select refreshes it itself: this guards against a regression only
      it('using new label in multiple mode with a falsy item', async() => {
        const wrapper = mount(LabeledSelect, {
          props: { value: [''], options: [{ label: 'Foo', value: '' }] },
          attrs: { multiple: true }
        });

        await wrapper.setProps({ options: [{ label: 'Baz', value: '' }] });

        expect(wrapper.find('.vs__selected').text()).toBe('Baz');
      });

      it('showing no label when a falsy value is no longer in the options', async() => {
        const wrapper = mount(LabeledSelect, { props: { value: '', options: [{ label: 'Foo', value: '' }] } });

        await wrapper.setProps({ options: [{ label: 'Baz', value: 'baz' }] });

        expect(wrapper.find('.vs__selected').exists()).toBe(false);
      });

      it('showing no label when options become empty with a falsy value', async() => {
        const wrapper = mount(LabeledSelect, { props: { value: '', options: [{ label: 'Foo', value: '' }] } });

        await wrapper.setProps({ options: [] });

        expect(wrapper.find('.vs__selected').exists()).toBe(false);
      });

      // Earlier fixes looked the option up on every label render, which was O(n²) with long lists (#9668)
      it('reducing each option once, not once per option pair, when options change with a falsy value', async() => {
        const count = 1000;
        const createOptions = (prefix: string) => Array.from({ length: count }, (_, i) => ({ label: `${ prefix } ${ i }`, value: i ? `value-${ i }` : '' }));
        const reduce = jest.fn((option: any) => (option && typeof option === 'object' ? option.value : option));
        const wrapper = mount(LabeledSelect, {
          props: {
            value: '', reduce, options: createOptions('Foo')
          }
        });

        reduce.mockClear();
        await wrapper.setProps({ options: createOptions('Baz') });

        expect(reduce).toHaveBeenCalledTimes(count);
      });
    });
  });

  describe(`given {'disabled', 'mode', 'loading'} options`, () => {
    it.each([
      ['open', false, _EDIT, false, true],
      ['open', false, _CREATE, false, true],
      ['not open', false, _VIEW, false, false],
      ['not open', false, _EDIT, true, false],
      ['not open', true, _EDIT, false, false],
    ])('should %p dropdown element if options are { disabled: %p, mode: %p, loading: %p }', async(
      _,
      disabled,
      mode,
      loading,
      isOpen
    ) => {
      const label = 'Foo';
      const value = 'foo';
      const wrapper = mount(LabeledSelect, {
        props: {
          value,
          options: [
            { label, value },
          ],
          disabled,
          mode,
          loading
        }
      });

      await wrapper.trigger('click');

      const dropdownOpen = wrapper.vm.isOpen;

      expect(dropdownOpen).toBe(isOpen);
    });
  });

  describe('given attributes from parent element', () => {
    it('should not pass classes to the select element', () => {
      const customClass = 'bananas';
      const ParentComponent = defineComponent({
        components: { LabeledSelect },
        template:   `<LabeledSelect class="${ customClass }" />`,
      });
      const wrapper = mount(ParentComponent);
      const input = wrapper.find('.v-select');

      expect(input.classes).not.toContain(customClass);
    });

    it.each([
      [true, ['bananas']],
      [false, 'bananas'],
    ])('given multiple as %p, should emit %p', async(multiple, expectation) => {
      const ParentComponent = defineComponent({
        components: { LabeledSelect },
        template:   `
          <LabeledSelect
            v-model:value="myValue"
            :multiple="${ multiple }"
            :options="options"
            :appendToBody="false"
          />`,
        data: () => ({
          myValue: [],
          options: ['bananas']
        })
      });
      const wrapper = mount(ParentComponent);

      // https://test-utils.vuejs.org/guide/essentials/event-handling#Asserting-the-arguments-of-the-event
      await wrapper.trigger('click');
      await wrapper.find('input').trigger('focus');
      await wrapper.find('.vs__dropdown-option').trigger('click');

      expect(wrapper.vm.$data.myValue).toStrictEqual(expectation);
    });
  });

  it('a11y: adding ARIA props should correctly fill out the appropriate fields on the component', async() => {
    const label = 'Foo';
    const value = 'foo';
    const ariaDescribedById = 'some-described-by-id';
    const itemLabel = 'some-label';

    const wrapper = mount(LabeledSelect, {
      props: {
        value,
        label:   itemLabel,
        options: [
          { label, value },
        ],
        required: true
      },
      attrs: { 'aria-describedby': ariaDescribedById }
    });

    const labeledSelectContainer = wrapper.find('.labeled-select');
    const ariaExpanded = labeledSelectContainer.attributes('aria-expanded');
    const ariaDescribedBy = labeledSelectContainer.attributes('aria-describedby');
    const ariaRequired = labeledSelectContainer.attributes('aria-required');
    const containerId = labeledSelectContainer.attributes('id');
    const labelFor = wrapper.find('label').attributes('for');

    const vSelectInput = wrapper.find('.v-select');

    expect(ariaExpanded).toBe('false');
    expect(ariaDescribedBy).toBe(ariaDescribedById);
    expect(ariaRequired).toBe('true');
    expect(containerId).toBe(wrapper.vm.labeledSelectLabelId);
    expect(labelFor).toBe(wrapper.vm.labeledSelectLabelId);

    // make sure it's hardcoded to a "neutral" value so that
    // in the current architecture of the component
    // screen readers won't pick up the default "Select option" aria-label
    // from the library
    expect(vSelectInput.attributes('aria-label')).toBe(`- ${ value }`);
  });

  it('should name the focusable combobox from aria-label and aria-labelledby', () => {
    const wrapper = mount(LabeledSelect, {
      props: { value: 'value-1', options: [{ label: 'label-1', value: 'value-1' }] },
      attrs: { 'aria-label': 'some-aria-label', 'aria-labelledby': 'some-label-id' }
    });

    const labeledSelectContainer = wrapper.find('.labeled-select');

    expect(labeledSelectContainer.attributes('aria-label')).toBe('some-aria-label');
    expect(labeledSelectContainer.attributes('aria-labelledby')).toBe('some-label-id');
  });

  it('should keep the selected value in the inner select when named from outside', () => {
    const wrapper = mount(LabeledSelect, {
      props: { value: 'value-1', options: [{ label: 'label-1', value: 'value-1' }] },
      attrs: { 'aria-label': 'some-aria-label', 'aria-labelledby': 'some-label-id' }
    });

    const vSelect = wrapper.find('.v-select');

    expect(vSelect.attributes('aria-label')).toBe('- value-1');
    expect(vSelect.attributes('aria-labelledby')).toBeUndefined();
  });

  it('pressing space key while focused on search should not prevent event propagation', async() => {
    const value = 'value-1';
    const options = [
      { label: 'label-1', value: 'value-1' },
      { label: 'label-2', value: 'value-2' },
    ];

    const wrapper = mount(LabeledSelect, {
      props: {
        value,
        label:      'some-label',
        options,
        searchable: true,
        loading:    false,
      }
    });

    const mockEvent = { preventDefault: jest.fn() };
    const spyFocus = jest.spyOn(wrapper.vm, 'focusSearch');
    const spyPreventDefault = jest.spyOn(mockEvent, 'preventDefault');

    const input = wrapper.find('.labeled-select');

    // open labeled-select first
    await input.trigger('keydown.enter');

    // mimic pressing space on search box inside v-select
    const search = input.find('input');

    await search.trigger('keydown.space', mockEvent);

    // eslint-disable-next-line
    expect(spyFocus).toHaveBeenCalled();
    expect(spyPreventDefault).not.toHaveBeenCalled();
  });

  describe('function: closeOnSelecting', () => {
    it('should not throw when called with undefined', () => {
      const wrapper = mount(LabeledSelect, { props: { options: [{ label: 'Foo', value: 'foo' }], value: 'foo' } });

      expect(() => wrapper.vm.closeOnSelecting(undefined)).not.toThrow();
    });

    it('should emit selecting event even when called with undefined', () => {
      const wrapper = mount(LabeledSelect, { props: { options: [{ label: 'Foo', value: 'foo' }], value: 'foo' } });

      wrapper.vm.closeOnSelecting(undefined);

      expect(wrapper.emitted('selecting')).toBeTruthy();
      expect(wrapper.emitted('selecting')![0]).toStrictEqual([undefined]);
    });

    it('should close dropdown when selected option value matches current value', async() => {
      const value = 'foo';
      const wrapper = mount(LabeledSelect, { props: { options: [{ label: 'Foo', value }], value } });

      await wrapper.trigger('click');
      expect(wrapper.vm.isOpen).toBe(true);

      wrapper.vm.closeOnSelecting({ value });
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.isOpen).toBe(false);
    });

    it('should not close dropdown when selected option value does not match current value', async() => {
      const value = 'foo';
      const wrapper = mount(LabeledSelect, {
        props: {
          options: [{ label: 'Foo', value }, { label: 'Bar', value: 'bar' }],
          value
        }
      });

      await wrapper.trigger('click');
      expect(wrapper.vm.isOpen).toBe(true);

      wrapper.vm.closeOnSelecting({ value: 'bar' });
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.isOpen).toBe(true);
    });

    it('should emit selecting event with the given option', () => {
      const value = 'foo';
      const option = { label: 'Foo', value };
      const wrapper = mount(LabeledSelect, { props: { options: [option], value } });

      wrapper.vm.closeOnSelecting(option);

      expect(wrapper.emitted('selecting')).toBeTruthy();
      expect(wrapper.emitted('selecting')![0]).toStrictEqual([option]);
    });
  });

  describe('size prop', () => {
    it.each([
      ['small'],
      ['medium'],
      ['large'],
    ])('should apply ls-%s class to root element when size is "%s"', (size) => {
      const wrapper = mount(LabeledSelect, {
        props: {
          options: ['Option1'],
          size,
        }
      });

      expect(wrapper.find('.labeled-select').classes()).toContain(`ls-${ size }`);
    });

    it('should default to ls-large class when no size prop is provided', () => {
      const wrapper = mount(LabeledSelect, { props: { options: ['Option1'] } });

      expect(wrapper.find('.labeled-select').classes()).toContain('ls-large');
    });
  });

  describe('visibleRows and visibleRowHeight props', () => {
    // 10px top and bottom padding on the dropdown menu
    const menuPadding = 20;

    it('should not set a dropdown max height when visibleRows is not provided', () => {
      const wrapper = mount(LabeledSelect, { props: { options: ['Option1'] } });

      expect(wrapper.vm.dropdownStyle).toBeUndefined();
    });

    it('should not set a dropdown max height when visibleRows is 0', () => {
      const wrapper = mount(LabeledSelect, { props: { options: ['Option1'], visibleRows: 0 } });

      expect(wrapper.vm.dropdownStyle).toBeUndefined();
    });

    it('should size the dropdown using the default row height when only visibleRows is provided', () => {
      const wrapper = mount(LabeledSelect, { props: { options: ['Option1'], visibleRows: 5 } });

      expect(wrapper.vm.dropdownStyle).toStrictEqual({ '--vs-dropdown-max-height': `${ 5 * 18 + menuPadding }px` });
    });

    it.each([
      [7, 40, 7 * 40 + menuPadding],
      [7.5, 40, 7.5 * 40 + menuPadding],
      [1, 24, 24 + menuPadding],
    ])('should size the dropdown for %s rows of %spx', (visibleRows, visibleRowHeight, expected) => {
      const wrapper = mount(LabeledSelect, {
        props: {
          options: ['Option1'], visibleRows, visibleRowHeight
        }
      });

      expect(wrapper.vm.dropdownStyle).toStrictEqual({ '--vs-dropdown-max-height': `${ expected }px` });
    });

    it('should apply the dropdown max height to the vue-select element', () => {
      const wrapper = mount(LabeledSelect, {
        props: {
          options: ['Option1'], visibleRows: 2, visibleRowHeight: 40
        }
      });

      const style = (wrapper.find('.v-select').element as HTMLElement).style;

      expect(style.getPropertyValue('--vs-dropdown-max-height')).toStrictEqual(`${ 2 * 40 + menuPadding }px`);
    });
  });

  const forceOpenWithSearch = (wrapper: any, search: string) => {
    wrapper.vm.$refs['select-input'].search = search;
    wrapper.vm.forceOpen();
  };

  describe('function: forceOpen', () => {
    it('should open the dropdown, including vue-select itself', () => {
      const wrapper = mount(LabeledSelect, { props: { options: ['Option1'] } });

      wrapper.vm.forceOpen();

      expect(wrapper.vm.isOpen).toBe(true);
      expect((wrapper.vm.$refs['select-input'] as any).open).toBe(true);
    });

    it('should keep the search text in vue-select', () => {
      const wrapper = mount(LabeledSelect, { props: { options: ['Option1'] } });

      forceOpenWithSearch(wrapper, 'opt');

      expect((wrapper.vm.$refs['select-input'] as any).search).toStrictEqual('opt');
    });
  });

  describe('function: forceClose', () => {
    it('should close the dropdown, including vue-select itself', async() => {
      const wrapper = mount(LabeledSelect, { props: { options: ['Option1'] } });

      forceOpenWithSearch(wrapper, 'opt');
      await wrapper.vm.$nextTick();

      wrapper.vm.forceClose();

      expect(wrapper.vm.isOpen).toBe(false);
      expect((wrapper.vm.$refs['select-input'] as any).open).toBe(false);
    });

    it('should clear the search text in vue-select', async() => {
      const wrapper = mount(LabeledSelect, { props: { options: ['Option1'] } });

      forceOpenWithSearch(wrapper, 'opt');
      await wrapper.vm.$nextTick();

      wrapper.vm.forceClose();

      expect((wrapper.vm.$refs['select-input'] as any).search).toStrictEqual('');
    });

    it('should not throw when vue-select is not rendered', () => {
      const wrapper = mount(LabeledSelect, { props: { options: ['Option1'] } });

      wrapper.unmount();

      expect(() => wrapper.vm.forceClose()).not.toThrow();
    });
  });

  describe('function: highlightOption', () => {
    const options = [
      { label: 'Alpha', value: 'a' },
      { label: 'Beta', value: 'b' },
      { label: 'Bravo', value: 'c' },
    ];

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should move the pointer to the option whose reduced value matches, after the next tick', async() => {
      const wrapper = mount(LabeledSelect, { props: { options } });
      const select = wrapper.vm.$refs['select-input'] as any;

      jest.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
      wrapper.vm.highlightOption('c');
      await wrapper.vm.$nextTick();

      expect(select.typeAheadPointer).toStrictEqual(2);
    });

    it('should leave the pointer where it was when no visible option has the value', async() => {
      const wrapper = mount(LabeledSelect, { props: { options } });
      const select = wrapper.vm.$refs['select-input'] as any;

      select.typeAheadPointer = 1;
      wrapper.vm.highlightOption('missing');
      await wrapper.vm.$nextTick();

      expect(select.typeAheadPointer).toStrictEqual(1);
    });

    it('should use the visible options, so the index is right while a search is typed', async() => {
      const wrapper = mount(LabeledSelect, { props: { options } });
      const select = wrapper.vm.$refs['select-input'] as any;

      jest.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
      select.search = 'b';
      await wrapper.vm.$nextTick();
      wrapper.vm.highlightOption('c');
      await wrapper.vm.$nextTick();

      expect(select.typeAheadPointer).toStrictEqual(1);
    });

    it('should scroll the option into view on the next animation frame after moving the pointer', async() => {
      const wrapper = mount(LabeledSelect, { props: { options } });
      const select = wrapper.vm.$refs['select-input'] as any;
      const frames: Parameters<typeof window.requestAnimationFrame>[0][] = [];

      jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        frames.push(cb);

        return 0;
      });
      const maybeAdjustScroll = jest.spyOn(select, 'maybeAdjustScroll').mockImplementation(() => {});

      wrapper.vm.highlightOption('b');
      await wrapper.vm.$nextTick();
      maybeAdjustScroll.mockClear();
      frames.forEach((cb) => cb(0));

      expect(maybeAdjustScroll.mock.calls).toStrictEqual([[]]);
    });
  });

  describe('keepSearchOnBlur prop', () => {
    const createWrapper = (keepSearchOnBlur = true, { attachTo, ...props }: { attachTo?: HTMLElement } & Record<string, any> = {}) => mount(LabeledSelect, {
      props: {
        options: ['nginx', 'redis'], searchable: true, placeholder: 'Search', keepSearchOnBlur, ...props
      },
      attachTo,
      global: { mocks: { $store: { getters: { 'i18n/t': (key: string, args: Record<string, string>) => `${ key }:${ args.search }` } } } },
    });

    const typeAndBlur = async(wrapper: ReturnType<typeof createWrapper>) => {
      const input = wrapper.find('input.vs__search');

      await input.trigger('focus');
      await input.setValue('ngi');
      await input.trigger('blur');

      return input;
    };

    const lastSearch = (wrapper: ReturnType<typeof createWrapper>) => wrapper.emitted('search')?.at(-1)?.[0];

    it('should clear the search text when the input loses focus without it', async() => {
      const wrapper = createWrapper(false);
      const input = await typeAndBlur(wrapper);

      expect((input.element as HTMLInputElement).value).toStrictEqual('');
    });

    it('should show the search text in place of the placeholder when the input loses focus', async() => {
      const wrapper = createWrapper();
      const input = await typeAndBlur(wrapper);

      expect(input.attributes('placeholder')).toStrictEqual('ngi');
    });

    it('should empty the search when the input loses focus', async() => {
      const wrapper = createWrapper();

      await typeAndBlur(wrapper);
      await wrapper.vm.$nextTick();

      expect(lastSearch(wrapper)).toStrictEqual('');
    });

    it('should restore the search text when the input is focused again', async() => {
      const wrapper = createWrapper();
      const input = await typeAndBlur(wrapper);

      await input.trigger('focus');

      expect((input.element as HTMLInputElement).value).toStrictEqual('ngi');
    });

    it('should restore the placeholder when the input is focused again', async() => {
      const wrapper = createWrapper();
      const input = await typeAndBlur(wrapper);

      await input.trigger('focus');

      expect(input.attributes('placeholder')).toStrictEqual('Search');
    });

    it('should search the restored text again when the input is focused again', async() => {
      const wrapper = createWrapper();
      const input = await typeAndBlur(wrapper);

      await input.trigger('focus');
      await wrapper.vm.$nextTick();

      expect(lastSearch(wrapper)).toStrictEqual('ngi');
    });

    it('should clear the search text when Escape closes the dropdown without it', async() => {
      const wrapper = createWrapper(false);
      const input = wrapper.find('input.vs__search');

      await input.trigger('focus');
      await input.setValue('ngi');
      await input.trigger('keydown', { keyCode: 27 });

      expect((input.element as HTMLInputElement).value).toStrictEqual('');
    });

    it('should keep the search text when Escape closes the dropdown', async() => {
      const wrapper = createWrapper();
      const input = wrapper.find('input.vs__search');

      await input.trigger('focus');
      await input.setValue('ngi');
      await input.trigger('keydown', { keyCode: 27 });

      expect(input.attributes('placeholder')).toStrictEqual('ngi');
    });

    it('should clear the kept search text on Escape once the dropdown is closed', async() => {
      const wrapper = createWrapper();

      await typeAndBlur(wrapper);
      await wrapper.find('.labeled-select').trigger('keydown.esc');

      expect(wrapper.find('input.vs__search').attributes('placeholder')).toStrictEqual('Search');
    });

    it('should not let Escape reach the page when it clears the kept search text', async() => {
      const wrapper = createWrapper(true, { attachTo: document.body });
      const listener = jest.fn();

      await typeAndBlur(wrapper);
      document.addEventListener('keydown', listener);
      await wrapper.find('.labeled-select').trigger('keydown.esc');
      document.removeEventListener('keydown', listener);

      expect(listener).toHaveBeenCalledTimes(0);
      wrapper.unmount();
    });

    it('should let Escape reach the page when there is no kept search text', async() => {
      const wrapper = createWrapper(true, { attachTo: document.body });
      const listener = jest.fn();

      document.addEventListener('keydown', listener);
      await wrapper.find('.labeled-select').trigger('keydown.esc');
      document.removeEventListener('keydown', listener);

      expect(listener).toHaveBeenCalledWith(expect.any(KeyboardEvent));
      wrapper.unmount();
    });

    it('should describe the kept search text on the select for assistive technology', async() => {
      const wrapper = createWrapper();

      await typeAndBlur(wrapper);

      expect(wrapper.find('.labeled-select').attributes('aria-description')).toStrictEqual('labeledSelect.keptSearch:ngi');
    });

    it('should keep the search text when the dropdown is force closed', async() => {
      const wrapper = createWrapper();

      forceOpenWithSearch(wrapper, 'ngi');
      await wrapper.vm.$nextTick();
      wrapper.vm.forceClose();
      await wrapper.vm.$nextTick();

      expect(wrapper.find('input.vs__search').attributes('placeholder')).toStrictEqual('ngi');
    });

    it('should keep the search text when a click outside closes the dropdown while focus is elsewhere', async() => {
      const wrapper = createWrapper();

      forceOpenWithSearch(wrapper, 'ngi');
      await wrapper.vm.$nextTick();
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await wrapper.vm.$nextTick();

      expect(wrapper.find('input.vs__search').attributes('placeholder')).toStrictEqual('ngi');
    });

    it('should not keep the search text when an option is selected while focus is elsewhere', async() => {
      const wrapper = createWrapper(true, { appendToBody: false });

      forceOpenWithSearch(wrapper, 'ngi');
      await wrapper.vm.$nextTick();
      await wrapper.find('.vs__dropdown-option').trigger('click');

      expect(wrapper.find('input.vs__search').attributes('placeholder')).toStrictEqual('Search');
    });

    it('should leave the search text in the input when a blur reopens the dropdown', async() => {
      const elsewhere = document.createElement('button');

      document.body.appendChild(elsewhere);

      const wrapper = createWrapper(true, { attachTo: document.body, 'onOn-blur': () => wrapper.vm.forceOpen() });
      const input = wrapper.find('input.vs__search');

      (input.element as HTMLInputElement).focus();
      await input.setValue('ngi');
      elsewhere.focus();
      await wrapper.vm.$nextTick();

      expect((input.element as HTMLInputElement).value).toStrictEqual('ngi');
      wrapper.unmount();
      elsewhere.remove();
    });

    it('should leave the search text in the input while it has focus', async() => {
      const wrapper = createWrapper(true, { attachTo: document.body });
      const input = wrapper.find('input.vs__search');

      (input.element as HTMLInputElement).focus();
      await input.setValue('ngi');
      wrapper.vm.isOpen = true;
      await wrapper.vm.$nextTick();
      wrapper.vm.isOpen = false;
      await wrapper.vm.$nextTick();

      expect((input.element as HTMLInputElement).value).toStrictEqual('ngi');
      wrapper.unmount();
    });
  });

  describe('function: clickSelect', () => {
    it('should open dropdown when clickSelect is called and not disabled', async() => {
      const label = 'Foo';
      const value = 'foo';
      const wrapper = mount(LabeledSelect, {
        props: {
          value,
          options:  [{ label, value }],
          disabled: false,
          loading:  false,
          mode:     _EDIT
        }
      });

      expect(wrapper.vm.isOpen).toBe(false);

      wrapper.vm.clickSelect();
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.isOpen).toBe(true);
    });

    it('should not open dropdown when clickSelect is called and disabled', async() => {
      const label = 'Foo';
      const value = 'foo';
      const wrapper = mount(LabeledSelect, {
        props: {
          value,
          options:  [{ label, value }],
          disabled: true,
          loading:  false,
          mode:     _EDIT
        }
      });

      expect(wrapper.vm.isOpen).toBe(false);

      wrapper.vm.clickSelect();
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.isOpen).toBe(false);
    });

    it('should not open dropdown when loading is true', async() => {
      const label = 'Foo';
      const value = 'foo';
      const wrapper = mount(LabeledSelect, {
        props: {
          value,
          options:  [{ label, value }],
          disabled: false,
          loading:  true,
          mode:     _EDIT
        }
      });

      expect(wrapper.vm.isOpen).toBe(false);

      wrapper.vm.clickSelect();
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.isOpen).toBe(false);
    });

    it('should not open dropdown when mode is _VIEW', async() => {
      const label = 'Foo';
      const value = 'foo';
      const wrapper = mount(LabeledSelect, {
        props: {
          value,
          options:  [{ label, value }],
          disabled: false,
          loading:  false,
          mode:     _VIEW
        }
      });

      expect(wrapper.vm.isOpen).toBe(false);

      wrapper.vm.clickSelect();
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.isOpen).toBe(false);
    });

    it('should not clear value if disabled', async() => {
      const label = 'Foo';
      const value = 'foo';
      const wrapper = mount(LabeledSelect, {
        props: {
          value,
          options:  [{ label, value }],
          multiple: true,
          disabled: true,
          mode:     _EDIT
        }
      });

      const clearBtn = wrapper.find('.vs__deselect');

      expect(clearBtn.exists()).toBe(true);

      await clearBtn.trigger('mousedown');
      await wrapper.vm.$nextTick();

      expect(wrapper.emitted('update:value')).toBeUndefined();
      expect(wrapper.vm.isOpen).toBe(false);
    });

    it('should not open dropdown when remove button is clicked', async() => {
      const label = 'Foo';
      const value = 'foo';
      const wrapper = mount(LabeledSelect, {
        props: {
          value,
          options:  [{ label, value }],
          multiple: true,
          mode:     _EDIT
        }
      });

      expect(wrapper.vm.isOpen).toBe(false);

      const clearBtn = wrapper.find('.vs__deselect');

      await clearBtn.trigger('mousedown');
      await wrapper.vm.$nextTick();

      expect(wrapper.emitted('update:value')).toBeUndefined();
      expect(wrapper.vm.isOpen).toBe(false);
    });

    it.each([
      [true, true, true],
      [true, false, false],
      [false, true, false],
    ])('given searchable %p and clicking the search input %p, should leave an open dropdown open: %p', async(searchable, clickSearchInput, expectedOpen) => {
      const wrapper = mount(LabeledSelect, {
        props: {
          value:   'foo',
          options: [{ label: 'Foo', value: 'foo' }],
          searchable,
          mode:    _EDIT
        }
      });

      wrapper.vm.isOpen = true;
      const searchEl = (wrapper.vm.$refs['select-input'] as any).searchEl;

      wrapper.vm.clickSelect({ target: clickSearchInput ? searchEl : wrapper.element });
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.isOpen).toBe(expectedOpen);
    });
  });

  describe('vue-select-overrides (enter key selection)', () => {
    it('should not select non-selectable options when hitting Enter', () => {
      const wrapper = mount(LabeledSelect, {
        props: {
          value:   'foo',
          options: [
            {
              label: 'Choose an existing secret:',
              value: 'header',
              kind:  'group'
            }
          ],
        }
      });

      const mappedKeysFn = wrapper.vm.mappedKeys;
      const defaultMap = {};

      const mockVm = {
        open:             true,
        typeAheadPointer: 0,
        filteredOptions:  [
          {
            label: 'Choose an existing secret:',
            value: 'header',
            kind:  'group'
          }
        ],
        selectable:       wrapper.vm.selectable,
        isOptionSelected: jest.fn().mockReturnValue(false),
        optionExists:     jest.fn().mockReturnValue(false),
        updateValue:      jest.fn(),
        $emit:            jest.fn(),
      };

      const keys = mappedKeysFn(defaultMap, mockVm);
      const enterHandler = keys[13]; // 13 is Enter

      expect(enterHandler).toBeDefined();

      enterHandler(new Event('keydown'));

      // Expect that selection was not triggered and updateValue was not called
      expect(mockVm.$emit).not.toHaveBeenCalledWith('option:selecting', {
        label: 'Choose an existing secret:',
        value: 'header',
        kind:  'group'
      });
      expect(mockVm.updateValue).not.toHaveBeenCalledWith({
        label: 'Choose an existing secret:',
        value: 'header',
        kind:  'group'
      });
    });

    it('should select selectable options when hitting Enter', () => {
      const wrapper = mount(LabeledSelect, {
        props: {
          value:   'foo',
          options: [
            {
              label: 'My Secret',
              value: 'my-secret'
            }
          ],
        }
      });

      const mappedKeysFn = wrapper.vm.mappedKeys;
      const defaultMap = {};

      const mockVm = {
        open:             true,
        typeAheadPointer: 0,
        filteredOptions:  [
          {
            label: 'My Secret',
            value: 'my-secret'
          }
        ],
        selectable:          wrapper.vm.selectable,
        isOptionSelected:    jest.fn().mockReturnValue(false),
        optionExists:        jest.fn().mockReturnValue(false),
        updateValue:         jest.fn(),
        $emit:               jest.fn(),
        multiple:            false,
        closeOnSelect:       true,
        clearSearchOnSelect: true,
        search:              'some-search',
      };

      const keys = mappedKeysFn(defaultMap, mockVm);
      const enterHandler = keys[13];

      enterHandler(new Event('keydown'));

      expect(mockVm.$emit).toHaveBeenCalledWith('option:selecting', {
        label: 'My Secret',
        value: 'my-secret'
      });
      expect(mockVm.updateValue).toHaveBeenCalledWith({
        label: 'My Secret',
        value: 'my-secret'
      });
    });
  });

  describe('function: filterOptions', () => {
    it('should return all options when search query is empty', () => {
      const options = [
        {
          label: 'Choose an existing secret:', value: 'header', kind: 'group'
        },
        { label: 'My Secret', value: 'my-secret' },
        { kind: 'divider' }
      ];
      const wrapper = mount(LabeledSelect, {
        props: {
          value: 'foo',
          options
        }
      });

      const result = wrapper.vm.filterOptions(options, '');

      expect(result).toStrictEqual(options);
    });

    it('should filter out group and divider options when search query is not empty but retain group headers that contain matching child options', () => {
      const options = [
        {
          label: 'Choose an existing secret:', value: 'header', kind: 'group'
        },
        { label: 'My Secret', value: 'my-secret' },
        { kind: 'divider' },
        { label: 'Another Secret', value: 'another-secret' }
      ];
      const wrapper = mount(LabeledSelect, {
        props: {
          value: 'foo',
          options
        }
      });

      const result = wrapper.vm.filterOptions(options, 'secret');

      expect(result).toStrictEqual([
        {
          label: 'Choose an existing secret:', value: 'header', kind: 'group'
        },
        { label: 'My Secret', value: 'my-secret' },
        { label: 'Another Secret', value: 'another-secret' }
      ]);
    });

    it('should filter out title options when empty but keep them if they contain matching child options, while keeping standard disabled options searchable', () => {
      const options = [
        {
          label:    'Choose an existing secret:',
          kind:     'title',
          disabled: true,
        },
        { label: 'My Secret', value: 'my-secret' },
        { kind: 'divider' },
        {
          label:    'Disabled Option',
          value:    'disabled-opt',
          disabled: true,
        }
      ];
      const wrapper = mount(LabeledSelect, {
        props: {
          value: 'foo',
          options
        }
      });

      const result = wrapper.vm.filterOptions(options, 'secret');

      expect(result).toStrictEqual([
        {
          label:    'Choose an existing secret:',
          kind:     'title',
          disabled: true,
        },
        { label: 'My Secret', value: 'my-secret' }
      ]);

      const resultWithDisabled = wrapper.vm.filterOptions(options, 'disabled');

      expect(resultWithDisabled).toStrictEqual([
        {
          label:    'Disabled Option',
          value:    'disabled-opt',
          disabled: true,
        }
      ]);
    });

    it('should match case-insensitively', () => {
      const options = [
        { label: 'My Secret', value: 'my-secret' }
      ];
      const wrapper = mount(LabeledSelect, {
        props: {
          value: 'foo',
          options
        }
      });

      const result = wrapper.vm.filterOptions(options, 'MY SECRET');

      expect(result).toStrictEqual([
        { label: 'My Secret', value: 'my-secret' }
      ]);
    });
  });
});

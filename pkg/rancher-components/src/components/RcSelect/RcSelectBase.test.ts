import { h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import RcSelectBase from './RcSelectBase.vue';
import RcSelectListbox from './RcSelectListbox.vue';
import type { RcSelectOption, RcSelectOptionValue, RcSelectValue } from './types';

const OPTIONS: RcSelectOption[] = [
  { label: 'Apple', value: 'apple' },
  {
    label: 'Banana', value: 'banana', disabled: true
  },
  { label: 'Blueberry', value: 'blueberry' },
  {
    label: 'Cherry', value: 'cherry', meta: 'MiB'
  },
];

let wrapper: ReturnType<typeof mount>;

/**
 * Mounts the base whose v-model updates its own prop, as a parent would.
 * Single choice behavior is covered through RcSelect in RcSelect.test.ts.
 */
const mountSelect = (props: Record<string, unknown> = {}) => {
  wrapper = mount(RcSelectBase, {
    attachTo: document.body,
    props:    {
      options:               OPTIONS,
      label:                 'Fruit',
      'onUpdate:modelValue': (value: RcSelectValue | RcSelectOptionValue[]) => wrapper.setProps({ modelValue: value }),
      ...props,
    },
  });

  return wrapper;
};

const combobox = () => wrapper.find('[role="combobox"]');

// floating-vue attaches the list to the document only while it is shown, after a tick
const press = async(key: string, init: ConstructorParameters<typeof KeyboardEvent>[1] = {}) => {
  await combobox().trigger('keydown', { key, ...init });
  await flushPromises();
};

const openList = async() => {
  await combobox().trigger('click');
  await flushPromises();
};

describe('component: RcSelectBase', () => {
  afterEach(() => {
    wrapper?.unmount();
  });

  describe('multiple', () => {
    // The value the select last set
    const lastValue = () => wrapper.emitted('update:modelValue')?.at(-1)?.[0];

    const multiple = (props: Record<string, unknown> = {}) => mountSelect({
      multiple:              true,
      modelValue:            [],
      'onUpdate:modelValue': (value: unknown) => wrapper.setProps({ modelValue: value }),
      ...props,
    });

    it('shows the selected labels in the order they were selected', () => {
      multiple({ modelValue: ['cherry', 'apple'] });

      expect(wrapper.find('.rc-select-value').text()).toStrictEqual('Cherry, Apple');
    });

    it('marks the listbox as multiselectable', async() => {
      multiple();
      await openList();

      expect(wrapper.findComponent(RcSelectListbox).find('[role="listbox"]').attributes('aria-multiselectable')).toStrictEqual('true');
    });

    it.each(['Enter', ' '])('checks the active option on "%s" and keeps the list open', async(key) => {
      multiple({ modelValue: ['apple'] });
      await openList();
      await press('ArrowDown');
      await press('ArrowDown');
      await press(key);

      expect([lastValue(), combobox().attributes('aria-expanded')]).toStrictEqual([['apple', 'cherry'], 'true']);
    });

    it('unchecks a checked option', async() => {
      multiple({ modelValue: ['apple', 'cherry'] });
      await openList();
      await press('Enter');

      expect(lastValue()).toStrictEqual(['cherry']);
    });

    it('checks the next option on Shift+ArrowDown', async() => {
      multiple();
      await openList();
      await press('ArrowDown', { shiftKey: true });

      expect(lastValue()).toStrictEqual(['blueberry']);
    });

    it('closes on Tab without changing the value', async() => {
      multiple({ modelValue: ['apple'] });
      await openList();
      await press('ArrowDown');
      await press('Tab');

      expect([wrapper.emitted('update:modelValue'), combobox().attributes('aria-expanded')]).toStrictEqual([undefined, 'false']);
    });

    it('clears to an empty array', async() => {
      multiple({ modelValue: ['apple'], clearable: true });

      await wrapper.find('.rc-field-action').trigger('click');

      expect(lastValue()).toStrictEqual([]);
    });

    it.each([
      [['apple', 'cherry'], ['cherry', 'apple'], false],
      [['apple'], ['cherry'], true],
    ])('with value %j and reset value %j, shows Reset: %s', (modelValue, resetValue, shown) => {
      multiple({ modelValue, resetValue });

      expect(wrapper.find('.rc-field-reset').exists()).toStrictEqual(shown);
    });

    it('restores a copy of the reset value', async() => {
      const resetValue = ['apple'];

      multiple({ modelValue: ['cherry'], resetValue });
      await wrapper.find('.rc-field-reset').trigger('click');

      expect([lastValue(), lastValue() === resetValue]).toStrictEqual([['apple'], false]);
    });
  });

  describe('value slot', () => {
    const withSlot = (props: Record<string, unknown> = {}) => {
      wrapper = mount(RcSelectBase, {
        attachTo: document.body,
        props:    {
          options: OPTIONS, label: 'Fruit', multiple: true, ...props
        },
        slots: { value: (slotProps: Record<string, unknown>) => h('span', { class: 'custom-value' }, `${ slotProps.isView ? 'view' : 'edit' }:${ (slotProps.values as unknown[]).join('|') }`) },
      });

      return wrapper;
    };

    it('renders the slot outside the combobox', () => {
      withSlot({ modelValue: ['apple'] });

      expect([wrapper.find('.custom-value').text(), combobox().find('.custom-value').exists()]).toStrictEqual(['edit:apple', false]);
    });

    it('covers the field with the combobox', () => {
      withSlot({ modelValue: ['apple'] });

      expect(combobox().classes()).toContain('rc-select-control-cover');
    });

    it('keeps the value text for screen readers only', () => {
      withSlot({ modelValue: ['apple', 'cherry'] });

      expect([combobox().find('.rc-select-value').text(), combobox().find('.rc-select-value').classes()]).toStrictEqual(['Apple, Cherry', ['rc-select-value', 'rc-sr-only']]);
    });

    it('reads a count once there are more than five values', () => {
      withSlot({ modelValue: ['apple', 'blueberry', 'cherry', 'a', 'b', 'c'] });

      expect(combobox().text()).toStrictEqual('%component.rcSelect.summary%');
    });

    it('replaces the value in view mode', () => {
      withSlot({ modelValue: ['apple'], mode: 'view' });

      expect(wrapper.find('.custom-value').text()).toStrictEqual('view:apple');
    });
  });
});

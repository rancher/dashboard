import { h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import RcSelect from './RcSelect.vue';
import RcSelectListbox from './RcSelectListbox.vue';
import RcFieldGroup from '@components/RcField/RcFieldGroup.vue';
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
 * Mounts a select whose v-model updates its own prop, as a parent would.
 */
const mountSelect = (props: Record<string, unknown> = {}, { attrs }: { attrs?: Record<string, unknown> } = {}) => {
  wrapper = mount(RcSelect, {
    attachTo: document.body,
    attrs,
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
const press = async(key: string, init: KeyboardEventInit = {}) => {
  await combobox().trigger('keydown', { key, ...init });
  await flushPromises();
};

const openList = async() => {
  await combobox().trigger('click');
  await flushPromises();
};

// The list is teleported out of the field, so options are found through it
const options = () => wrapper.findComponent(RcSelectListbox).findAll('[role="option"]');

const activeOption = () => document.getElementById(combobox().attributes('aria-activedescendant') || '')?.textContent?.trim();

describe('component: RcSelect', () => {
  afterEach(() => {
    wrapper?.unmount();
  });

  describe('value', () => {
    it('shows the label of the selected option', () => {
      mountSelect({ modelValue: 'blueberry' });

      expect(wrapper.find('.rc-select-value').text()).toStrictEqual('Blueberry');
    });

    it('shows the placeholder while nothing is selected', () => {
      mountSelect({ placeholder: 'Select a fruit' });

      expect(wrapper.find('.rc-select-placeholder').text()).toStrictEqual('Select a fruit');
    });

    it('shows the meta of the selected option after the value', () => {
      mountSelect({ modelValue: 'cherry' });

      expect(wrapper.find('.rc-select-end .rc-select-meta').text()).toStrictEqual('MiB');
    });

    it('reads the meta as part of the value', () => {
      mountSelect({ modelValue: 'cherry' });

      expect(combobox().text()).toStrictEqual('Cherry MiB');
    });
  });

  describe('accessibility', () => {
    it('labels the combobox with the field label', () => {
      mountSelect();

      expect(wrapper.find('label').attributes('for')).toStrictEqual(combobox().attributes('id'));
    });

    it('controls the listbox', async() => {
      mountSelect();
      await openList();

      expect(document.getElementById(combobox().attributes('aria-controls') || '')?.getAttribute('role')).toStrictEqual('listbox');
    });

    it.each([
      ['collapsed', false, 'false'],
      ['expanded', true, 'true'],
    ])('is %s', async(_, open, expected) => {
      mountSelect();

      if (open) {
        await press('ArrowDown');
      }

      expect(combobox().attributes('aria-expanded')).toStrictEqual(expected);
    });

    it('controls nothing while closed, as the list is not in the document', () => {
      mountSelect();

      expect(combobox().attributes('aria-controls')).toBeUndefined();
    });

    it('points at no option while closed', () => {
      mountSelect({ modelValue: 'apple' });

      expect(combobox().attributes('aria-activedescendant')).toBeUndefined();
    });

    it('keeps the field description after the list opens and closes', async() => {
      mountSelect({ helperText: 'Pick one' });
      const describedby = combobox().attributes('aria-describedby');

      await press('ArrowDown');
      await flushPromises();
      await press('Escape');
      await flushPromises();

      expect(combobox().attributes('aria-describedby')).toStrictEqual(describedby);
    });

    it('adds its own aria-describedby to the field description', () => {
      mountSelect({ helperText: 'Pick one' }, { attrs: { 'aria-describedby': 'extra' } });

      expect(combobox().attributes('aria-describedby')?.split(' ')).toContain('extra');
    });

    it('marks the active option selected, as selection follows focus', async() => {
      mountSelect({ modelValue: 'apple' });
      await press('ArrowDown');
      await press('ArrowDown');

      expect(options().map((option) => option.attributes('aria-selected'))).toStrictEqual(['false', 'false', 'true', 'false']);
    });

    it('checks the chosen option while another is active', async() => {
      mountSelect({ modelValue: 'apple' });
      await press('ArrowDown');
      await press('ArrowDown');

      expect(options().map((option) => option.find('.rc-select-option-check').exists())).toStrictEqual([true, false, false, false]);
    });

    it('marks disabled options', async() => {
      mountSelect();
      await openList();

      expect(options().filter((option) => option.attributes('aria-disabled') === 'true').map((option) => option.text())).toStrictEqual(['Banana']);
    });

    it.each([
      ['required', { required: true }, 'aria-required'],
      ['invalid', { validationMessage: 'Required' }, 'aria-invalid'],
    ])('is marked %s', (_, props, attribute) => {
      mountSelect(props);

      expect(combobox().attributes(attribute)).toStrictEqual('true');
    });
  });

  describe('opening from the keyboard', () => {
    it.each([
      ['ArrowDown'],
      ['Enter'],
      [' '],
    ])('opens on %p at the selected option', async(key) => {
      mountSelect({ modelValue: 'blueberry' });

      await press(key);

      expect([combobox().attributes('aria-expanded'), activeOption()]).toStrictEqual(['true', 'Blueberry']);
    });

    it('opens at the first enabled option when nothing is selected', async() => {
      mountSelect();

      await press('ArrowDown');

      expect(activeOption()).toStrictEqual('Apple');
    });

    it.each([
      ['ArrowUp', 'Apple'],
      ['Home', 'Apple'],
      ['End', 'CherryMiB'],
    ])('opens on %p at the first or last option', async(key, expected) => {
      mountSelect({ modelValue: 'blueberry' });

      await press(key);

      expect(activeOption()).toStrictEqual(expected);
    });
  });

  describe('when open', () => {
    it('moves past disabled options', async() => {
      mountSelect({ modelValue: 'apple' });

      await press('ArrowDown');
      await press('ArrowDown');

      expect(activeOption()).toStrictEqual('Blueberry');
    });

    it.each([
      ['Enter', {}],
      [' ', {}],
      ['ArrowUp', { altKey: true }],
    ])('selects the active option and closes on %p', async(key, init) => {
      mountSelect({ modelValue: 'apple' });

      await press('ArrowDown');
      await press('ArrowDown');
      await press(key, init);

      expect([wrapper.emitted('update:modelValue'), combobox().attributes('aria-expanded')]).toStrictEqual([[['blueberry']], 'false']);
    });

    it('closes on Escape without changing the value', async() => {
      mountSelect({ modelValue: 'apple' });

      await press('ArrowDown');
      await press('ArrowDown');
      await press('Escape');

      expect([wrapper.emitted('update:modelValue'), combobox().attributes('aria-expanded')]).toStrictEqual([undefined, 'false']);
    });

    it('keeps Escape from reaching a drawer or modal around it', async() => {
      mountSelect();
      const listener = jest.fn();

      await press('ArrowDown');
      document.addEventListener('keydown', listener);
      await press('Escape');
      document.removeEventListener('keydown', listener);

      expect(listener).not.toHaveBeenCalled();
    });

    it('lets Escape through while closed', async() => {
      mountSelect();
      const listener = jest.fn();

      document.addEventListener('keydown', listener);
      await press('Escape');
      document.removeEventListener('keydown', listener);

      expect(listener).toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }));
    });

    it('selects the active option and closes on Tab, letting the focus move on', async() => {
      mountSelect({ modelValue: 'apple' });

      await press('ArrowDown');
      await press('ArrowDown');
      const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });

      combobox().element.dispatchEvent(tab);
      await flushPromises();

      expect([wrapper.emitted('update:modelValue'), combobox().attributes('aria-expanded'), tab.defaultPrevented]).toStrictEqual([[['blueberry']], 'false', false]);
    });

    it('selects the active option when the focus leaves', async() => {
      mountSelect({ modelValue: 'apple' });

      await press('ArrowDown');
      await press('ArrowDown');
      await combobox().trigger('blur');

      expect([wrapper.emitted('update:modelValue'), combobox().attributes('aria-expanded')]).toStrictEqual([[['blueberry']], 'false']);
    });

    it('closes without choosing when the field is clicked', async() => {
      mountSelect({ modelValue: 'apple' });

      await press('ArrowDown');
      await press('ArrowDown');
      await combobox().trigger('click');

      expect([wrapper.emitted('update:modelValue'), combobox().attributes('aria-expanded')]).toStrictEqual([undefined, 'false']);
    });

    it('does not emit when the focus leaves on the chosen option', async() => {
      mountSelect({ modelValue: 'apple' });

      await press('ArrowDown');
      await combobox().trigger('blur');

      expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });

    it('moves to a typed option without selecting it', async() => {
      mountSelect({ modelValue: 'apple' });

      await press('ArrowDown');
      await press('c');

      expect([activeOption(), wrapper.emitted('update:modelValue')]).toStrictEqual(['CherryMiB', undefined]);
    });
  });

  describe('typeahead while closed', () => {
    it('opens at the matching option', async() => {
      mountSelect({ modelValue: 'apple' });

      await press('b');

      expect([combobox().attributes('aria-expanded'), activeOption()]).toStrictEqual(['true', 'Blueberry']);
    });

    it('does not change the value', async() => {
      mountSelect({ modelValue: 'apple' });

      await press('b');

      expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });

    it('opens at the selected option when nothing matches', async() => {
      mountSelect({ modelValue: 'blueberry' });

      await press('z');

      expect([combobox().attributes('aria-expanded'), activeOption()]).toStrictEqual(['true', 'Blueberry']);
    });

    it('ignores shortcuts', async() => {
      mountSelect({ modelValue: 'apple' });

      await press('b', { ctrlKey: true });

      expect(combobox().attributes('aria-expanded')).toStrictEqual('false');
    });
  });

  describe('pointer', () => {
    it('opens on click', async() => {
      mountSelect();

      await combobox().trigger('click');

      expect(combobox().attributes('aria-expanded')).toStrictEqual('true');
    });

    it('opens from the chevron', async() => {
      mountSelect();

      await wrapper.find('.rc-select-chevron').trigger('click');

      expect(combobox().attributes('aria-expanded')).toStrictEqual('true');
    });

    it('selects a clicked option and returns the focus', async() => {
      mountSelect();

      await openList();
      await options()[3].trigger('click');

      expect([wrapper.emitted('update:modelValue'), document.activeElement]).toStrictEqual([[['cherry']], combobox().element]);
    });

    it('ignores a click on a disabled option', async() => {
      mountSelect();

      await openList();
      await options()[1].trigger('click');

      expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });

    it('keeps the active option when another is hovered', async() => {
      mountSelect({ modelValue: 'apple' });

      await openList();
      await options()[2].trigger('mousemove');

      expect(activeOption()).toStrictEqual('Apple');
    });

    it('chooses nothing new when a click outside closes the list', async() => {
      mountSelect({ modelValue: 'apple' });

      await openList();
      await options()[2].trigger('mousemove');
      await combobox().trigger('blur');

      expect([wrapper.emitted('update:modelValue'), combobox().attributes('aria-expanded')]).toStrictEqual([undefined, 'false']);
    });
  });

  describe('clear', () => {
    it('shows no Clear button without a value', () => {
      mountSelect({ clearable: true });

      expect(wrapper.find('.rc-input-action').exists()).toBe(false);
    });

    it('empties the value', async() => {
      mountSelect({ clearable: true, modelValue: 'apple' });

      await wrapper.find('.rc-input-action').trigger('click');

      expect([wrapper.emitted('update:modelValue'), wrapper.emitted('clear')]).toStrictEqual([[[null]], [[]]]);
    });

    it('moves focus to the combobox once the Clear button goes', async() => {
      mountSelect({ clearable: true, modelValue: 'apple' });

      await wrapper.find('.rc-input-action').trigger('click');

      expect(document.activeElement).toStrictEqual(combobox().element);
    });

    it('names the Clear button', () => {
      mountSelect({ clearable: true, modelValue: 'apple' });

      expect(wrapper.find('.rc-input-action').attributes('aria-label')).toStrictEqual('%component.rcSelect.clear%');
    });
  });

  describe('reset', () => {
    it('shows no Reset link while the value equals the reset value', () => {
      mountSelect({ modelValue: 'apple', resetValue: 'apple' });

      expect(wrapper.find('.rc-field-reset').exists()).toBe(false);
    });

    it('restores the reset value', async() => {
      mountSelect({ modelValue: 'cherry', resetValue: 'apple' });

      await wrapper.find('.rc-field-reset').trigger('click');

      expect([wrapper.emitted('update:modelValue'), wrapper.emitted('reset')]).toStrictEqual([[['apple']], [[]]]);
    });

    it('moves focus to the combobox once the Reset link goes', async() => {
      mountSelect({ modelValue: 'cherry', resetValue: 'apple' });

      await wrapper.find('.rc-field-reset').trigger('click');

      expect(document.activeElement).toStrictEqual(combobox().element);
    });

    it('shows Reset without a label', () => {
      mountSelect({
        label: undefined, modelValue: 'cherry', resetValue: 'apple'
      }, { attrs: { 'aria-label': 'Fruit' } });

      expect(wrapper.find('.rc-field-reset').exists()).toBe(true);
    });
  });

  describe('disabled', () => {
    it('disables the combobox', () => {
      mountSelect({ disabled: true });

      expect(combobox().attributes('disabled')).toBeDefined();
    });

    it('does not open from the chevron', async() => {
      mountSelect({ disabled: true });

      await wrapper.find('.rc-select-chevron').trigger('click');

      expect(combobox().attributes('aria-expanded')).toStrictEqual('false');
    });

    it('hides the Clear button', () => {
      mountSelect({
        disabled: true, clearable: true, modelValue: 'apple'
      });

      expect(wrapper.find('.rc-input-action').exists()).toBe(false);
    });

    it('takes the disabled state of an RcFieldGroup', () => {
      wrapper = mount(RcFieldGroup, {
        attachTo: document.body,
        props:    { disabled: true },
        slots:    { default: () => h(RcSelect, { options: OPTIONS, label: 'Fruit' }) },
      });

      expect(combobox().attributes('disabled')).toBeDefined();
    });

    it('overrides an RcFieldGroup with its own prop', () => {
      wrapper = mount(RcFieldGroup, {
        attachTo: document.body,
        props:    { disabled: true },
        slots:    {
          default: () => h(RcSelect, {
            options: OPTIONS, label: 'Fruit', disabled: false
          })
        },
      });

      expect(combobox().attributes('disabled')).toBeUndefined();
    });
  });

  describe('view mode', () => {
    it('shows the selected label without a combobox', () => {
      mountSelect({ mode: 'view', modelValue: 'blueberry' });

      expect([combobox().exists(), wrapper.find('.rc-select-value').text()]).toStrictEqual([false, 'Blueberry']);
    });

    it('shows the meta beside the value', () => {
      mountSelect({ mode: 'view', modelValue: 'cherry' });

      expect(wrapper.find('.rc-select-meta').text()).toStrictEqual('MiB');
    });

    it('shows a dash when nothing is selected', () => {
      mountSelect({ mode: 'view' });

      expect(wrapper.find('.rc-select-value').text()).toStrictEqual('—');
    });
  });

  describe('attributes', () => {
    it('passes attributes to the combobox', () => {
      mountSelect({}, { attrs: { 'data-testid': 'fruit' } });

      expect(combobox().attributes('data-testid')).toStrictEqual('fruit');
    });

    it('puts class on the field', () => {
      mountSelect({}, { attrs: { class: 'extra' } });

      expect(wrapper.classes()).toContain('extra');
    });
  });

  describe('expose', () => {
    it('focuses the combobox', () => {
      mountSelect();

      (wrapper.vm as unknown as { focus: () => void }).focus();

      expect(document.activeElement).toStrictEqual(combobox().element);
    });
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

      await wrapper.find('.rc-input-action').trigger('click');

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
      wrapper = mount(RcSelect, {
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

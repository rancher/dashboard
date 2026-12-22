import { h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import RcSelect from './RcSelect.vue';
import RcSelectListbox from './RcSelectListbox.vue';
import RcFieldGroup from '@components/RcField/RcFieldGroup.vue';
import type { RcSelectOption, RcSelectValue } from './types';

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
      'onUpdate:modelValue': (value: RcSelectValue) => wrapper.setProps({ modelValue: value }),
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

// The list is teleported out of the field, so options are found through it
const options = () => wrapper.findComponent(RcSelectListbox).findAll('[role="option"]');

const activeOption = () => document.getElementById(combobox().attributes('aria-activedescendant') || '')?.textContent?.trim();

describe('component: RcSelect', () => {
  afterEach(() => {
    wrapper?.unmount();
  });

  describe('value', () => {
    it('shows a value with no matching option as itself, such as one not loaded yet', () => {
      mountSelect({ modelValue: 'kale', placeholder: 'Select a fruit' });

      expect(wrapper.find('.rc-select-value').text()).toStrictEqual('kale');
    });

    it.each([null, undefined, ''])('shows the placeholder for %p with no matching option', (modelValue) => {
      mountSelect({ modelValue, placeholder: 'Select a fruit' });

      expect(wrapper.find('.rc-select-placeholder').text()).toStrictEqual('Select a fruit');
    });

    it('shows an option whose value is an empty string as selected', () => {
      mountSelect({ modelValue: '', options: [{ label: 'None', value: '' }, ...OPTIONS] });

      expect(wrapper.find('.rc-select-value').text()).toStrictEqual('None');
    });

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

      expect(options().map((option) => option.find('.rc-select-option-check:not(.rc-select-option-check-hidden)').exists())).toStrictEqual([true, false, false, false]);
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

  describe('name of the list', () => {
    const listbox = () => wrapper.findComponent(RcSelectListbox).find('[role="listbox"]');

    it('comes from the label', async() => {
      mountSelect();
      await openList();

      expect(listbox().attributes('aria-label')).toStrictEqual('Fruit');
    });

    it.each([undefined, 'Label'])('comes from `aria-label` with the label %p', async(label) => {
      mountSelect({ label }, { attrs: { 'aria-label': 'Fruit' } });
      await openList();

      expect(listbox().attributes('aria-label')).toStrictEqual('Fruit');
    });

    it('comes from `aria-labelledby`', async() => {
      mountSelect({ label: undefined }, { attrs: { 'aria-labelledby': 'heading' } });
      await openList();

      expect(listbox().attributes('aria-labelledby')).toStrictEqual('heading');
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

    it.each([
      ['nothing is selected', undefined],
      ['the value has no option', 'kale'],
      ['the selected option is disabled', 'banana'],
    ])('opens at the first option when it matches and %s', async(_, modelValue) => {
      mountSelect({ modelValue, options: [...OPTIONS, { label: 'Apricot', value: 'apricot' }] });

      await press('a');

      expect(activeOption()).toStrictEqual('Apple');
    });

    it('opens at the first option when nothing is selected or matches', async() => {
      mountSelect();

      await press('z');

      expect(activeOption()).toStrictEqual('Apple');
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

      expect(wrapper.find('.rc-field-action').exists()).toBe(false);
    });

    it('empties the value', async() => {
      mountSelect({ clearable: true, modelValue: 'apple' });

      await wrapper.find('.rc-field-action').trigger('click');

      expect([wrapper.emitted('update:modelValue'), wrapper.emitted('clear')]).toStrictEqual([[[null]], [[]]]);
    });

    it('moves focus to the combobox once the Clear button goes', async() => {
      mountSelect({ clearable: true, modelValue: 'apple' });

      await wrapper.find('.rc-field-action').trigger('click');

      expect(document.activeElement).toStrictEqual(combobox().element);
    });

    it('names the Clear button', () => {
      mountSelect({ clearable: true, modelValue: 'apple' });

      expect(wrapper.find('.rc-field-action').attributes('aria-label')).toStrictEqual('%component.rcSelect.clear%');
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

      expect(wrapper.find('.rc-field-action').exists()).toBe(false);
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

  describe('groups', () => {
    const GROUPED = [
      { label: 'Fruit', options: [{ label: 'Apple', value: 'apple' }, { label: 'Cherry', value: 'cherry' }] },
      { label: 'Vegetables', options: [{ label: 'Leek', value: 'leek' }] },
    ];

    it('moves from the last option of a group to the first of the next', async() => {
      mountSelect({ options: GROUPED, modelValue: 'cherry' });
      await openList();

      await press('ArrowDown');

      expect(activeOption()).toStrictEqual('Leek');
    });

    it('finds an option in a later group by typing', async() => {
      mountSelect({ options: GROUPED });
      await openList();

      await press('l');

      expect(activeOption()).toStrictEqual('Leek');
    });

    it('chooses an option in a later group', async() => {
      mountSelect({ options: GROUPED });
      await openList();

      await press('End');
      await press('Enter');

      expect(wrapper.find('.rc-select-value').text()).toStrictEqual('Leek');
    });
  });

  describe('paging', () => {
    const PAGE: RcSelectOption[] = [{ label: 'Apple', value: 'apple' }, { label: 'Cherry', value: 'cherry' }];

    const loadMoreCount = () => wrapper.emitted('loadMore')?.length ?? 0;

    it('asks for more when the options do not fill the list', async() => {
      mountSelect({ options: PAGE, hasMore: true });
      await openList();

      expect(loadMoreCount()).toStrictEqual(1);
    });

    it('asks for more when Down Arrow passes the last option, without moving', async() => {
      mountSelect({ options: PAGE, hasMore: true });
      await openList();
      await press('End');
      const before = loadMoreCount();

      await press('ArrowDown');

      expect([loadMoreCount() - before, activeOption()]).toStrictEqual([1, 'Cherry']);
    });

    it('moves on to the first new option once the page arrives', async() => {
      mountSelect({ options: PAGE, hasMore: true });
      await openList();
      await press('End');
      await press('ArrowDown');

      await wrapper.setProps({ options: [...PAGE, { label: 'Leek', value: 'leek' }] });
      await flushPromises();

      expect(activeOption()).toStrictEqual('Leek');
    });

    it('stays on the active option when a page arrives without Down Arrow', async() => {
      mountSelect({ options: PAGE, hasMore: true });
      await openList();

      await wrapper.setProps({ options: [...PAGE, { label: 'Leek', value: 'leek' }] });
      await flushPromises();

      expect(activeOption()).toStrictEqual('Apple');
    });

    it.each([
      ['while loading', { hasMore: true, loading: true }],
      ['when there is no more', { hasMore: false }],
    ])('does not ask for more %s', async(_, props) => {
      mountSelect({ options: PAGE, ...props });
      await openList();
      await press('End');

      await press('ArrowDown');

      expect(loadMoreCount()).toStrictEqual(0);
    });

    it('asks for more when the list reaches its end', async() => {
      mountSelect({ options: PAGE, hasMore: true });
      await openList();
      const before = loadMoreCount();

      wrapper.findComponent(RcSelectListbox).vm.$emit('end');
      await flushPromises();

      expect(loadMoreCount() - before).toStrictEqual(1);
    });

    it.each([
      ['loading', { loading: true }, '%component.rcSelect.loading%'],
      ['the count after a page', { loading: false, hasMore: true }, '%component.rcSelect.loaded%'],
      ['that everything is loaded', { loading: false, hasMore: false }, '%component.rcSelect.allLoaded%'],
    ])('announces %s', async(_, props, text) => {
      mountSelect({
        options: PAGE, hasMore: true, loading: props.loading === false
      });
      await openList();

      await wrapper.setProps(props);
      await flushPromises();

      expect(wrapper.find('[aria-live="polite"]').text()).toStrictEqual(text);
    });

    it('announces nothing while the list is closed', async() => {
      mountSelect({ options: PAGE, hasMore: true });

      await wrapper.setProps({ loading: true });
      await flushPromises();

      expect(wrapper.find('[aria-live="polite"]').text()).toStrictEqual('');
    });
  });

  describe('chevron', () => {
    it.each([
      ['while the list is open', true],
      ['while the list is closed', false],
    ])('points up only %s', async(_, opened) => {
      mountSelect();

      if (opened) {
        await openList();
      }

      expect(wrapper.find('.rc-select-chevron').classes('rc-select-chevron-open')).toStrictEqual(opened);
    });
  });

  describe('clear with the mouse', () => {
    it('keeps the focus on the field while the mouse presses Clear', () => {
      mountSelect({ modelValue: 'apple', clearable: true });
      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

      wrapper.find('.rc-field-action').element.dispatchEvent(press);

      // jsdom doesn't move focus on mousedown: preventing it is what keeps focus in a browser
      expect(press.defaultPrevented).toStrictEqual(true);
    });

    it('clears without choosing the active option when the list is open', async() => {
      mountSelect({ modelValue: 'apple', clearable: true });
      await openList();
      await combobox().trigger('keydown', { key: 'ArrowDown' });

      await wrapper.find('.rc-field-action').trigger('click');

      expect([wrapper.emitted('update:modelValue'), combobox().attributes('aria-expanded')]).toStrictEqual([[[null]], 'false']);
    });
  });

  describe('end of the field', () => {
    it('opens the list from the gap between Clear and the chevron', async() => {
      mountSelect({ modelValue: 'apple', clearable: true });

      await wrapper.find('.rc-select-end').trigger('click');

      expect(combobox().attributes('aria-expanded')).toStrictEqual('true');
    });

    it('keeps the focus on the field when the mouse presses it', () => {
      mountSelect({ modelValue: 'apple', clearable: true });
      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

      wrapper.find('.rc-select-end').element.dispatchEvent(press);

      expect(press.defaultPrevented).toStrictEqual(true);
    });

    it('clears without opening the list when Clear is clicked', async() => {
      mountSelect({ modelValue: 'apple', clearable: true });

      await wrapper.find('.rc-field-action').trigger('click');

      expect([wrapper.emitted('update:modelValue'), combobox().attributes('aria-expanded')]).toStrictEqual([[[null]], 'false']);
    });
  });
});

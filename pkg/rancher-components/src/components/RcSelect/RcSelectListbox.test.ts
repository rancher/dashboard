import { mount } from '@vue/test-utils';
import RcSelectListbox from './RcSelectListbox.vue';
import type { RcSelectOption } from './types';

const OPTIONS: RcSelectOption[] = [
  { label: 'Apple', value: 'apple' },
  {
    label: 'Banana', value: 'banana', disabled: true
  },
  {
    label: 'Cherry', value: 'cherry', meta: 'MiB'
  },
];

const mountListbox = (props: Record<string, unknown> = {}) => mount(RcSelectListbox, {
  props: {
    id:          'list',
    optionId:    (index: number) => `list-${ index }`,
    options:     OPTIONS,
    selected:    [],
    activeIndex: -1,
    label:       'Fruit',
    ...props,
  },
});

const selectedStates = (wrapper: ReturnType<typeof mountListbox>) => wrapper.findAll('[role="option"]').map((option) => option.attributes('aria-selected'));

describe('component: RcSelectListbox', () => {
  it('names the listbox', () => {
    const wrapper = mountListbox();

    expect(wrapper.find('[role="listbox"]').attributes('aria-label')).toStrictEqual('Fruit');
  });

  it('gives each option its id', () => {
    const wrapper = mountListbox();

    expect(wrapper.findAll('[role="option"]').map((option) => option.attributes('id'))).toStrictEqual(['list-0', 'list-1', 'list-2']);
  });

  it('selects the active option when single select', () => {
    const wrapper = mountListbox({ selected: ['apple'], activeIndex: 2 });

    expect(selectedStates(wrapper)).toStrictEqual(['false', 'false', 'true']);
  });

  it('selects the selected values when multiselectable', () => {
    const wrapper = mountListbox({
      selected: ['apple', 'cherry'], activeIndex: 0, multiselectable: true
    });

    expect([wrapper.find('[role="listbox"]').attributes('aria-multiselectable'), selectedStates(wrapper)]).toStrictEqual(['true', ['true', 'false', 'true']]);
  });

  it('checks the selected values', () => {
    const wrapper = mountListbox({ selected: ['cherry'], activeIndex: 0 });

    expect(wrapper.findAll('[role="option"]').map((option) => option.find('.rc-select-option-check').exists())).toStrictEqual([false, false, true]);
  });

  it('shows the meta of an option', () => {
    const wrapper = mountListbox();

    expect(wrapper.findAll('.rc-select-option-meta').map((meta) => meta.text())).toStrictEqual(['MiB']);
  });

  it('emits choose for a clicked option', async() => {
    const wrapper = mountListbox();

    await wrapper.findAll('[role="option"]')[2].trigger('click');

    expect(wrapper.emitted('choose')).toStrictEqual([[2]]);
  });

  it('ignores a click on a disabled option', async() => {
    const wrapper = mountListbox();

    await wrapper.findAll('[role="option"]')[1].trigger('click');

    expect(wrapper.emitted('choose')).toBeUndefined();
  });

  it('keeps the focus on the combobox when pressed', async() => {
    const wrapper = mountListbox();
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

    wrapper.find('[role="option"]').element.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });
});

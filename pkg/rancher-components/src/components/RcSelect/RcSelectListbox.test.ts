import { flushPromises, mount } from '@vue/test-utils';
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

  it('marks the listbox multiselectable', () => {
    const wrapper = mountListbox({ multiselectable: true });

    expect(wrapper.find('[role="listbox"]').attributes('aria-multiselectable')).toStrictEqual('true');
  });

  it('checks the selected values when multiselectable', () => {
    const wrapper = mountListbox({
      selected: ['apple', 'cherry'], activeIndex: 0, multiselectable: true
    });

    expect(wrapper.findAll('[role="option"]').map((option) => option.attributes('aria-checked'))).toStrictEqual(['true', 'false', 'true']);
  });

  it('does not mix aria-selected with aria-checked when multiselectable', () => {
    const wrapper = mountListbox({
      selected: ['apple'], activeIndex: 0, multiselectable: true
    });

    expect(selectedStates(wrapper)).toStrictEqual([undefined, undefined, undefined]);
  });

  it('sets no aria-checked when single select', () => {
    const wrapper = mountListbox({ selected: ['apple'], activeIndex: 0 });

    expect(wrapper.findAll('[role="option"]').map((option) => option.attributes('aria-checked'))).toStrictEqual([undefined, undefined, undefined]);
  });

  it('checks the selected values', () => {
    const wrapper = mountListbox({ selected: ['cherry'], activeIndex: 0 });

    expect(wrapper.findAll('[role="option"]').map((option) => option.find('.rc-select-option-check:not(.rc-select-option-check-hidden)').exists())).toStrictEqual([false, false, true]);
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

  describe('groups', () => {
    const GROUPED = [
      {
        label: 'Fruit', meta: '2', options: [{ label: 'Apple', value: 'apple' }, { label: 'Cherry', value: 'cherry' }]
      },
      { label: 'Vegetables', options: [{ label: 'Leek', value: 'leek' }] },
    ];

    it('labels each group with its heading', () => {
      const wrapper = mountListbox({ options: GROUPED });

      const headings = wrapper.findAll('[role="group"]').map((group) => wrapper.find(`#${ group.attributes('aria-labelledby') }`).text());

      expect(headings).toStrictEqual(['Fruit', 'Vegetables']);
    });

    it('numbers the options across groups', () => {
      const wrapper = mountListbox({ options: GROUPED });

      expect(wrapper.findAll('[role="option"]').map((option) => option.attributes('id'))).toStrictEqual(['list-0', 'list-1', 'list-2']);
    });

    it('does not make the heading an option', () => {
      const wrapper = mountListbox({ options: GROUPED });

      expect(wrapper.findAll('[role="option"]').map((option) => option.text())).toStrictEqual(['Apple', 'Cherry', 'Leek']);
    });

    it('chooses an option in a later group by its place in the list', async() => {
      const wrapper = mountListbox({ options: GROUPED });

      await wrapper.findAll('[role="option"]')[2].trigger('click');

      expect(wrapper.emitted('choose')).toStrictEqual([[2]]);
    });

    it('keeps ungrouped options out of the accessibility tree as a group', () => {
      const wrapper = mountListbox();

      expect(wrapper.findAll('.rc-select-section').map((section) => section.attributes('role'))).toStrictEqual(['presentation']);
    });
  });

  describe('loading', () => {
    it('shows a loading row and marks the list busy', () => {
      const wrapper = mountListbox({ loading: true });

      expect([wrapper.find('.rc-select-loading').exists(), wrapper.find('[role="listbox"]').attributes('aria-busy')]).toStrictEqual([true, 'true']);
    });

    it('hides the loading row from screen readers', () => {
      const wrapper = mountListbox({ loading: true });

      expect(wrapper.find('.rc-select-loading').attributes('aria-hidden')).toStrictEqual('true');
    });

    it('is not busy while nothing loads', () => {
      const wrapper = mountListbox();

      expect([wrapper.find('.rc-select-loading').exists(), wrapper.find('[role="listbox"]').attributes('aria-busy')]).toStrictEqual([false, undefined]);
    });
  });

  describe('end', () => {
    const size = (el: Element, { scrollHeight, clientHeight, scrollTop }: Record<string, number>) => {
      Object.defineProperty(el, 'scrollHeight', { configurable: true, value: scrollHeight });
      Object.defineProperty(el, 'clientHeight', { configurable: true, value: clientHeight });
      Object.defineProperty(el, 'scrollTop', { configurable: true, value: scrollTop });
    };

    it('reports the end when the options do not fill the list', () => {
      const wrapper = mountListbox();

      expect(wrapper.emitted('end')).toStrictEqual([[]]);
    });

    it('reports the end when the list is scrolled to it', async() => {
      const wrapper = mountListbox();
      const list = wrapper.find('[role="listbox"]');

      size(list.element, {
        scrollHeight: 1000, clientHeight: 320, scrollTop: 660
      });
      await list.trigger('scroll');

      expect(wrapper.emitted('end')).toHaveLength(2);
    });

    it('does not report the end while the list is scrolled above it', async() => {
      const wrapper = mountListbox();
      const list = wrapper.find('[role="listbox"]');

      size(list.element, {
        scrollHeight: 1000, clientHeight: 320, scrollTop: 100
      });
      await list.trigger('scroll');

      expect(wrapper.emitted('end')).toHaveLength(1);
    });
  });

  describe('scrolling to the active option', () => {
    // jsdom has no layout: the list shows 0–100px, and each option is 40px tall in list order
    const layout = (list: HTMLElement, scrollTop = 0) => {
      Object.defineProperty(list, 'scrollTop', {
        configurable: true, writable: true, value: scrollTop
      });
      list.getBoundingClientRect = () => ({ top: 0, bottom: 100 } as DOMRect);
      list.querySelectorAll<HTMLElement>('[role="option"]').forEach((option, index) => {
        option.getBoundingClientRect = () => ({ top: index * 40 - list.scrollTop, bottom: (index + 1) * 40 - list.scrollTop } as DOMRect);
      });
    };

    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

    it('shows the active option when the list opens', async() => {
      const wrapper = mount(RcSelectListbox, {
        attachTo: document.body,
        props:    {
          id: 'list', optionId: (index: number) => `list-${ index }`, options: OPTIONS, selected: [], activeIndex: 2
        },
      });
      const list = wrapper.find('[role="listbox"]').element as HTMLElement;

      layout(list);
      await nextFrame();

      expect(list.scrollTop).toStrictEqual(20);
      wrapper.unmount();
    });

    it.each([
      ['below the list', 0, 2, 20],
      ['above the list', 80, 0, 0],
      ['already in view', 0, 1, 0],
    ])('scrolls only the list to an active option %s', async(_, scrollTop, activeIndex, expected) => {
      const wrapper = mount(RcSelectListbox, {
        attachTo: document.body,
        props:    {
          id: 'list', optionId: (index: number) => `list-${ index }`, options: OPTIONS, selected: [], activeIndex: -1
        },
      });
      const list = wrapper.find('[role="listbox"]').element as HTMLElement;

      layout(list, scrollTop);
      await wrapper.setProps({ activeIndex });
      await flushPromises();

      expect(list.scrollTop).toStrictEqual(expected);
      wrapper.unmount();
    });
  });
});

import { flushPromises, mount } from '@vue/test-utils';
import { createStore } from 'vuex';
import { stringFor } from '@shell/plugins/i18n';
import RcSelectMulti from './RcSelectMulti.vue';
import RcSelectListbox from './RcSelectListbox.vue';
import type { RcSelectOption, RcSelectOptionValue } from './types';

const OPTIONS: RcSelectOption[] = [
  { label: 'Apple', value: 'apple' },
  {
    label: 'Banana', value: 'banana', disabled: true
  },
  { label: 'Blueberry', value: 'blueberry' },
  { label: 'Cherry', value: 'cherry' },
];

let wrapper: ReturnType<typeof mount>;

/**
 * Mounts a select whose v-model updates its own prop, as a parent would.
 */
const mountSelect = (props: Record<string, unknown> = {}, { attrs, global }: { attrs?: Record<string, unknown>, global?: { mocks: Record<string, unknown> } } = {}) => {
  wrapper = mount(RcSelectMulti, {
    attachTo: document.body,
    attrs,
    global,
    props:    {
      options:               OPTIONS,
      label:                 'Fruit',
      'onUpdate:modelValue': (value: RcSelectOptionValue[] | undefined) => wrapper.setProps({ modelValue: value }),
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

const options = () => wrapper.findComponent(RcSelectListbox).findAll('[role="option"]');

const activeOption = () => document.getElementById(combobox().attributes('aria-activedescendant') || '')?.textContent?.trim();

const tokenLabels = () => wrapper.findAll('.rc-select-multi-tokens .rc-tag-label').map((label) => label.text());

const lastValue = () => wrapper.emitted<RcSelectOptionValue[][]>('update:modelValue')?.at(-1)?.[0];

describe('component: RcSelectMulti', () => {
  afterEach(() => {
    wrapper?.unmount();
  });

  describe('tokens', () => {
    it('shows a token for each value, in the order they were selected', () => {
      mountSelect({ modelValue: ['cherry', 'apple'] });

      expect(tokenLabels()).toStrictEqual(['Cherry', 'Apple']);
    });

    it('shows a value with no option as its raw value', () => {
      mountSelect({ modelValue: ['durian'] });

      expect(tokenLabels()).toStrictEqual(['durian']);
    });

    it('shows the placeholder while nothing is selected', () => {
      mountSelect({ placeholder: 'Pick fruit' });

      expect(combobox().text()).toStrictEqual('Pick fruit');
    });

    it('names each remove button after its value', () => {
      mountSelect({ modelValue: ['apple'] });

      expect(wrapper.find('.rc-tag-close').attributes('aria-label')).toStrictEqual('%component.rcSelectMulti.remove%');
    });

    it('keeps the remove buttons out of the Tab order', () => {
      mountSelect({ modelValue: ['apple', 'cherry'] });

      expect(wrapper.findAll('.rc-tag-close').map((button) => button.attributes('tabindex'))).toStrictEqual(['-1', '-1']);
    });

    it('has no remove button for a disabled option', () => {
      mountSelect({ modelValue: ['banana', 'apple'] });

      expect(wrapper.findAll('.rc-select-multi-token').map((token) => token.find('.rc-tag-close').exists())).toStrictEqual([false, true]);
    });
  });

  describe('clicking a token', () => {
    it('opens the list from its label', async() => {
      mountSelect({ modelValue: ['apple'] });

      await wrapper.find('.rc-select-multi-tokens .rc-tag-label').trigger('click');
      await flushPromises();

      expect([combobox().attributes('aria-expanded'), document.activeElement]).toStrictEqual(['true', combobox().element]);
    });

    it('does not open the list from its remove button', async() => {
      mountSelect({ modelValue: ['apple', 'cherry'] });

      await wrapper.find('.rc-tag-close').trigger('click');
      await flushPromises();

      expect(combobox().attributes('aria-expanded')).toStrictEqual('false');
    });

    it('does not open the list when disabled', async() => {
      mountSelect({ modelValue: ['apple'], disabled: true });

      await wrapper.find('.rc-select-multi-tokens .rc-tag-label').trigger('click');

      expect(combobox().attributes('aria-expanded')).toStrictEqual('false');
    });

    it('sizes the tokens like the field', () => {
      mountSelect({ modelValue: ['apple'], size: 'large' });

      expect(wrapper.find('.rc-select-multi-tokens .rc-tag').classes()).toContain('rc-tag-large');
    });
  });

  describe('removing a token', () => {
    it('removes its value', async() => {
      mountSelect({ modelValue: ['apple', 'cherry'] });

      await wrapper.find('.rc-tag-close').trigger('click');

      expect([lastValue(), wrapper.emitted('remove')]).toStrictEqual([['cherry'], [['apple']]]);
    });

    it('moves the focus to the combobox', async() => {
      mountSelect({ modelValue: ['apple', 'cherry'] });

      await wrapper.find('.rc-tag-close').trigger('click');
      await flushPromises();

      expect(document.activeElement).toBe(combobox().element);
    });

    it('announces the removed value', async() => {
      mountSelect({ modelValue: ['apple'] });

      await wrapper.find('.rc-tag-close').trigger('click');
      await flushPromises();

      expect(wrapper.find('[aria-live="polite"].rc-sr-only').text()).toStrictEqual('%component.rcSelectMulti.removed%');
    });
  });

  describe('accessibility', () => {
    it('labels the combobox with the field label', () => {
      mountSelect();

      expect(wrapper.find('label').attributes('for')).toStrictEqual(combobox().attributes('id'));
    });

    it('nests no buttons in the combobox', () => {
      mountSelect({ modelValue: ['apple', 'cherry'] });

      expect(combobox().find('button').exists()).toBe(false);
    });

    it('reads the selected labels as the value', () => {
      mountSelect({ modelValue: ['cherry', 'apple'] });

      expect(combobox().text()).toStrictEqual('Cherry, Apple');
    });

    it('reads a count when more than five values are selected', () => {
      const many = Array.from({ length: 6 }, (_, index) => ({ label: `Option ${ index }`, value: index }));

      mountSelect({ options: many, modelValue: many.map((option) => option.value) });

      expect(combobox().text()).toStrictEqual('%component.rcSelect.summary%');
    });

    it('marks the listbox multiselectable', async() => {
      mountSelect();
      await openList();

      expect(wrapper.findComponent(RcSelectListbox).find('[role="listbox"]').attributes('aria-multiselectable')).toStrictEqual('true');
    });

    it('checks the selected options', async() => {
      mountSelect({ modelValue: ['cherry'] });
      await openList();

      expect(options().map((option) => option.attributes('aria-checked'))).toStrictEqual(['false', 'false', 'false', 'true']);
    });

    it('controls nothing while closed', () => {
      mountSelect();

      expect(combobox().attributes('aria-controls')).toBeUndefined();
    });

    it('keeps the field description after the list opens and closes', async() => {
      mountSelect({ helperText: 'Pick some' });
      const describedby = combobox().attributes('aria-describedby');

      await press('ArrowDown');
      await press('Escape');

      expect(combobox().attributes('aria-describedby')).toStrictEqual(describedby);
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
    ])('opens on %p at the first selected option', async(key) => {
      mountSelect({ modelValue: ['cherry', 'blueberry'] });

      await press(key);

      expect([combobox().attributes('aria-expanded'), activeOption()]).toStrictEqual(['true', 'Blueberry']);
    });

    it('opens at the first option when nothing is selected', async() => {
      mountSelect();

      await press('ArrowDown');

      expect(activeOption()).toStrictEqual('Apple');
    });

    it.each([
      ['ArrowUp', 'Apple'],
      ['Home', 'Apple'],
      ['End', 'Cherry'],
    ])('opens on %p at the first or last option', async(key, expected) => {
      mountSelect({ modelValue: ['blueberry'] });

      await press(key);

      expect(activeOption()).toStrictEqual(expected);
    });

    it('opens at a typed option without changing the value', async() => {
      mountSelect();

      await press('c');

      expect([activeOption(), wrapper.emitted('update:modelValue')]).toStrictEqual(['Cherry', undefined]);
    });
  });

  describe('when open', () => {
    it.each([
      ['Enter'],
      [' '],
    ])('checks the active option on %p and stays open', async(key) => {
      mountSelect({ modelValue: ['cherry'] });

      await press('Home');
      await press(key);

      expect([lastValue(), combobox().attributes('aria-expanded')]).toStrictEqual([['cherry', 'apple'], 'true']);
    });

    it('unchecks a checked option', async() => {
      mountSelect({ modelValue: ['apple', 'cherry'] });

      await press('Home');
      await press(' ');

      expect(lastValue()).toStrictEqual(['cherry']);
    });

    it('does not check a disabled option', async() => {
      mountSelect();

      await press('Home');
      await options()[1].trigger('click');

      expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });

    it('moves past disabled options', async() => {
      mountSelect();

      await press('Home');
      await press('ArrowDown');

      expect(activeOption()).toStrictEqual('Blueberry');
    });

    it.each([
      ['ArrowDown', 'Home', ['blueberry']],
      ['ArrowUp', 'End', ['blueberry']],
    ])('moves and checks on Shift + %p', async(key, start, expected) => {
      mountSelect();

      await press(start);
      await press(key, { shiftKey: true });

      expect(lastValue()).toStrictEqual(expected);
    });

    it('does not toggle on Shift + ArrowDown at the last option', async() => {
      mountSelect({ modelValue: ['cherry'] });

      await press('End');
      await press('ArrowDown', { shiftKey: true });

      expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });

    it.each([
      ['Escape', {}],
      ['ArrowUp', { altKey: true }],
      ['Tab', {}],
    ])('closes on %p without changing the value', async(key, init) => {
      mountSelect({ modelValue: ['cherry'] });

      await press('Home');
      await press(key, init);

      expect([wrapper.emitted('update:modelValue'), combobox().attributes('aria-expanded')]).toStrictEqual([undefined, 'false']);
    });

    it('closes without changing the value when the focus leaves', async() => {
      mountSelect({ modelValue: ['cherry'] });

      await press('Home');
      await combobox().trigger('blur');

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
  });

  describe('pointer', () => {
    it('opens on click', async() => {
      mountSelect();

      await openList();

      expect(combobox().attributes('aria-expanded')).toStrictEqual('true');
    });

    it('checks a clicked option and stays open', async() => {
      mountSelect({ modelValue: ['apple'] });

      await openList();
      await options()[3].trigger('click');

      expect([lastValue(), combobox().attributes('aria-expanded')]).toStrictEqual([['apple', 'cherry'], 'true']);
    });
  });

  describe('"+N more"', () => {
    const widths = (line: number, token: number, more: number) => {
      jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function(this: HTMLElement) {
        return this.classList.contains('rc-select-multi-line') ? line : 0;
      });
      jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function(this: HTMLElement) {
        if (this.classList.contains('rc-select-multi-more-ghost')) {
          return more;
        }

        return this.classList.contains('rc-select-multi-token') ? token : 0;
      });
    };

    afterEach(() => {
      jest.restoreAllMocks();
    });

    const visibleTokens = () => wrapper.findAll('.rc-select-multi-tokens .rc-select-multi-token:not(.rc-select-multi-token-hidden)').map((token) => token.text());

    const moreButton = () => wrapper.find('button.rc-select-multi-more').element;

    // The popover takes the focus two frames after floating-vue shows it, itself a few frames after the click
    const openPopover = async() => {
      await wrapper.find('button.rc-select-multi-more').trigger('click');
      await flushPromises();
      for (let frame = 0; frame < 5; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }

      // Through `aria-controls`: popovers of earlier tests may still be in the document
      return document.getElementById(wrapper.find('button.rc-select-multi-more').attributes('aria-controls') || '') as HTMLElement;
    };

    it('shows every token when they fit', async() => {
      widths(400, 50, 40);
      mountSelect({ modelValue: ['apple', 'blueberry', 'cherry'] });
      await flushPromises();

      expect([visibleTokens(), wrapper.find('.rc-select-multi-more:not(.rc-select-multi-more-ghost)').exists()]).toStrictEqual([['Apple', 'Blueberry', 'Cherry'], false]);
    });

    it('hides the tokens that do not fit beside it', async() => {
      // 50 + 3 + 50 + 3 + 40 = 146 fits; a third token would not leave room
      widths(150, 50, 40);
      mountSelect({ modelValue: ['apple', 'blueberry', 'cherry'] });
      await flushPromises();

      expect(visibleTokens()).toStrictEqual(['Apple', 'Blueberry']);
    });

    it('always shows the first token', async() => {
      widths(30, 50, 40);
      mountSelect({ modelValue: ['apple', 'blueberry'] });
      await flushPromises();

      expect(visibleTokens()).toStrictEqual(['Apple']);
    });

    it('measures the first token at its natural width while it is shrunk to fit', async() => {
      widths(100, 0, 60);
      // Apple is 200px wide, or 40px once shrunk; Blueberry's 30px would then fit beside it
      jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function(this: HTMLElement) {
        if (this.classList.contains('rc-select-multi-more-ghost')) {
          return 60;
        }
        if (this.textContent?.trim() !== 'Apple') {
          return 30;
        }

        return this.classList.contains('rc-select-multi-token-shrink') && this.style.minWidth !== 'max-content' ? 40 : 200;
      });
      mountSelect({ modelValue: ['apple', 'blueberry'] });
      await flushPromises();

      // Measures again, now with the first token shrunk
      await wrapper.setProps({ size: 'small' });
      await flushPromises();

      expect(visibleTokens()).toStrictEqual(['Apple']);
    });

    it('shows every token when wrapping', async() => {
      widths(150, 50, 40);
      mountSelect({ modelValue: ['apple', 'blueberry', 'cherry'], wrap: true });
      await flushPromises();

      expect(visibleTokens()).toStrictEqual(['Apple', 'Blueberry', 'Cherry']);
    });

    it('lists the hidden values in a popover', async() => {
      widths(150, 50, 40);
      mountSelect({ modelValue: ['apple', 'blueberry', 'cherry'] });
      await flushPromises();

      await wrapper.find('button.rc-select-multi-more').trigger('click');
      await flushPromises();

      expect([wrapper.find('button.rc-select-multi-more').attributes('aria-expanded'), Array.from(document.querySelectorAll('.rc-select-multi-more-list .rc-tag-label')).map((label) => label.textContent)]).toStrictEqual(['true', ['Cherry']]);
    });

    it.each(['small', 'large'])('sizes the popover tokens like the field (%s)', async(size) => {
      widths(150, 50, 40);
      mountSelect({ modelValue: ['apple', 'blueberry', 'cherry'], size });
      await flushPromises();

      await wrapper.find('button.rc-select-multi-more').trigger('click');
      await flushPromises();

      expect(document.querySelector('.rc-select-multi-more-list .rc-tag')?.classList.contains(`rc-tag-${ size }`)).toBe(true);
    });

    it('keeps the popover remove buttons in the Tab order', async() => {
      widths(150, 50, 40);
      mountSelect({ modelValue: ['apple', 'blueberry', 'cherry'] });
      await flushPromises();

      await wrapper.find('button.rc-select-multi-more').trigger('click');
      await flushPromises();

      expect(document.querySelector('.rc-select-multi-more-list .rc-tag-close')?.getAttribute('tabindex')).toBeNull();
    });

    it('closes the popover on Escape and returns the focus', async() => {
      widths(150, 50, 40);
      mountSelect({ modelValue: ['apple', 'blueberry', 'cherry'] });
      await flushPromises();
      await wrapper.find('button.rc-select-multi-more').trigger('click');
      await flushPromises();

      document.querySelector('.rc-select-multi-more-list')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await flushPromises();

      expect([wrapper.find('button.rc-select-multi-more').attributes('aria-expanded'), document.activeElement]).toStrictEqual(['false', moreButton()]);
    });

    it('keeps the popover in the document until it has faded out after closing', async() => {
      widths(150, 50, 40);
      mountSelect({ modelValue: ['apple', 'blueberry', 'cherry'] });
      await flushPromises();
      const more = wrapper.find('button.rc-select-multi-more');

      await more.trigger('click');
      await flushPromises();
      const id = more.attributes('aria-controls') || '';

      await more.trigger('click');
      await flushPromises();
      const whileFading = [more.attributes('aria-expanded'), !!document.getElementById(id)];

      await new Promise((resolve) => setTimeout(resolve, 200));
      await flushPromises();

      expect([...whileFading, !!document.getElementById(id)]).toStrictEqual(['false', true, false]);
    });

    it('is a Tab stop', async() => {
      widths(150, 50, 40);
      mountSelect({ modelValue: ['apple', 'blueberry', 'cherry'] });
      await flushPromises();

      expect(moreButton().getAttribute('tabindex')).toBeNull();
    });

    describe.each([
      ['the select is disabled', { modelValue: ['apple', 'blueberry', 'cherry'], disabled: true }],
      ['every hidden value is locked', { modelValue: ['apple', 'blueberry', 'banana'] }],
    ])('when %s', (_, props) => {
      const openLocked = async() => {
        widths(150, 50, 40);
        mountSelect(props);
        await flushPromises();

        return openPopover();
      };

      it('moves the focus to the popover list', async() => {
        const list = await openLocked();

        expect([document.activeElement, list.getAttribute('tabindex')]).toStrictEqual([list, '0']);
      });

      it.each([
        ['Escape', { key: 'Escape' }],
        ['Tab', { key: 'Tab' }],
        ['Shift+Tab', { key: 'Tab', shiftKey: true }],
      ])('closes on %s and returns the focus', async(_, init) => {
        const list = await openLocked();

        list.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
        await flushPromises();

        expect([moreButton().getAttribute('aria-expanded'), document.activeElement]).toStrictEqual(['false', moreButton()]);
      });
    });

    it('moves the focus to the popover list when only locked values are left in it', async() => {
      widths(150, 50, 40);
      mountSelect({ modelValue: ['apple', 'blueberry', 'cherry', 'banana'] });
      await flushPromises();
      const list = await openPopover();

      list.querySelector<HTMLButtonElement>('.rc-tag-close')?.click();
      await flushPromises();

      expect(document.activeElement).toStrictEqual(list);
    });

    it('returns the focus to the combobox when the last hidden value is removed', async() => {
      widths(150, 50, 40);
      mountSelect({ modelValue: ['apple', 'blueberry', 'cherry'] });
      await flushPromises();
      const list = await openPopover();

      list.querySelector<HTMLButtonElement>('.rc-tag-close')?.click();
      await flushPromises();

      expect(document.activeElement).toStrictEqual(combobox().element);
    });

    describe('when the focus leaves the popover', () => {
      // Two values hidden, so the popover has two remove buttons
      const openMore = async() => {
        widths(150, 50, 40);
        // "date" has no option, so it keeps a remove button like the others
        mountSelect({ modelValue: ['apple', 'blueberry', 'cherry', 'date'] });
        await flushPromises();
        const list = await openPopover();

        return Array.from(list.querySelectorAll<HTMLButtonElement>('.rc-tag-close'));
      };

      const tab = async(target: HTMLElement, shiftKey = false) => {
        const event = new KeyboardEvent('keydown', {
          key: 'Tab', shiftKey, bubbles: true, cancelable: true
        });

        target.dispatchEvent(event);
        await flushPromises();

        return event;
      };

      const isOpen = () => wrapper.find('button.rc-select-multi-more').attributes('aria-expanded');

      it('closes on Tab from the last remove button and lets the browser move on from "+N more"', async() => {
        const buttons = await openMore();
        const event = await tab(buttons[buttons.length - 1]);

        expect([isOpen(), document.activeElement, event.defaultPrevented]).toStrictEqual(['false', moreButton(), false]);
      });

      it('closes on Shift+Tab from the first remove button and returns the focus to "+N more"', async() => {
        const buttons = await openMore();
        const event = await tab(buttons[0], true);

        expect([isOpen(), document.activeElement, event.defaultPrevented]).toStrictEqual(['false', moreButton(), true]);
      });

      it('stays open on Tab between remove buttons', async() => {
        const buttons = await openMore();
        const event = await tab(buttons[0]);

        expect([buttons.length, isOpen(), event.defaultPrevented]).toStrictEqual([2, 'true', false]);
      });

      it('closes when the focus moves to an element outside it', async() => {
        const buttons = await openMore();
        const outside = document.createElement('button');

        document.body.appendChild(outside);
        buttons[0].dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: outside }));
        await flushPromises();
        outside.remove();

        expect(isOpen()).toStrictEqual('false');
      });

      it('stays open when the focus moves to another remove button', async() => {
        const buttons = await openMore();

        buttons[0].dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: buttons[1] }));
        await flushPromises();

        expect(isOpen()).toStrictEqual('true');
      });
    });
  });

  describe('wrap', () => {
    it('opens the list when a gap between tokens is clicked', async() => {
      mountSelect({ modelValue: ['apple', 'cherry'], wrap: true });

      await wrapper.find('.rc-select-multi-tokens').trigger('click');
      await flushPromises();

      expect([combobox().attributes('aria-expanded'), document.activeElement]).toStrictEqual(['true', combobox().element]);
    });

    const spyScrollTop = () => {
      const setScrollTop = jest.fn();

      Object.defineProperty(wrapper.find('.rc-select-multi-tokens').element, 'scrollTop', {
        configurable: true, get: () => 0, set: setScrollTop
      });

      return setScrollTop;
    };

    it('scrolls to the token of a newly checked option', async() => {
      mountSelect({ modelValue: ['apple'], wrap: true });
      const setScrollTop = spyScrollTop();

      await openList();
      await options()[3].trigger('click');
      await flushPromises();

      expect(setScrollTop).toHaveBeenCalledWith(expect.any(Number));
    });

    // jsdom has no layout, so the list's heights are set by hand before the tokens change
    const setHeights = (scrollHeight: number, clientHeight = 78) => {
      const list = wrapper.find('.rc-select-multi-tokens').element;

      Object.defineProperty(list, 'scrollHeight', { configurable: true, value: scrollHeight });
      Object.defineProperty(list, 'clientHeight', { configurable: true, value: clientHeight });
    };

    it.each([
      ['overflow', true, 120, ['0', '%component.rcSelectMulti.selectedValues%']],
      ['fit', true, 78, [undefined, undefined]],
      ['wrap', false, 120, [undefined, undefined]],
    ])('makes the token list a named Tab stop only while wrapped tokens %s', async(_, wrap, scrollHeight, expected) => {
      mountSelect({ modelValue: ['apple'], wrap });
      setHeights(scrollHeight);
      await wrapper.setProps({ modelValue: ['apple', 'cherry'] });
      await flushPromises();

      const list = wrapper.find('.rc-select-multi-tokens');

      expect([list.attributes('tabindex'), list.attributes('aria-label')]).toStrictEqual(expected);
    });

    it('returns the focus to the combobox when the focused token list stops scrolling', async() => {
      mountSelect({ modelValue: ['apple', 'cherry'], wrap: true });
      setHeights(120);
      await wrapper.setProps({ modelValue: ['apple', 'cherry', 'blueberry'] });
      await flushPromises();
      (wrapper.find('.rc-select-multi-tokens').element as HTMLElement).focus();
      setHeights(78);
      await wrapper.setProps({ modelValue: ['apple', 'cherry'] });
      await flushPromises();

      expect(document.activeElement).toStrictEqual(combobox().element);
    });

    it('does not scroll when an option is unchecked', async() => {
      mountSelect({ modelValue: ['apple', 'cherry'], wrap: true });
      const setScrollTop = spyScrollTop();

      await openList();
      await options()[3].trigger('click');
      await flushPromises();

      expect(setScrollTop).not.toHaveBeenCalled();
    });
  });

  describe('reset', () => {
    it('shows no Reset link while the value holds the reset values in any order', () => {
      mountSelect({ modelValue: ['cherry', 'apple'], resetValue: ['apple', 'cherry'] });

      expect(wrapper.find('.rc-field-reset').exists()).toBe(false);
    });

    it('restores the reset values and moves the focus to the combobox', async() => {
      mountSelect({ modelValue: ['blueberry'], resetValue: ['apple'] });

      await wrapper.find('.rc-field-reset').trigger('click');
      await flushPromises();

      expect([lastValue(), document.activeElement]).toStrictEqual([['apple'], combobox().element]);
    });
  });

  describe('disabled', () => {
    it('disables the combobox', () => {
      mountSelect({ disabled: true });

      expect(combobox().attributes('disabled')).toStrictEqual('');
    });

    it('has no remove buttons', () => {
      mountSelect({ disabled: true, modelValue: ['apple'] });

      expect(wrapper.find('.rc-tag-close').exists()).toBe(false);
    });
  });

  describe('view mode', () => {
    it('shows the values as tokens without a combobox', () => {
      mountSelect({ mode: 'view', modelValue: ['apple', 'cherry'] });

      expect([tokenLabels(), wrapper.find('[role="combobox"]').exists(), wrapper.find('.rc-tag-close').exists()]).toStrictEqual([['Apple', 'Cherry'], false, false]);
    });

    it('shows a dash when nothing is selected', () => {
      mountSelect({ mode: 'view' });

      expect(wrapper.find('.rc-field-box').text()).toStrictEqual('—');
    });
  });

  describe('attributes', () => {
    it('passes attributes to the combobox', () => {
      mountSelect({}, { attrs: { 'data-testid': 'fruit' } });

      expect(combobox().attributes('data-testid')).toStrictEqual('fruit');
    });
  });

  describe('labels with HTML characters', () => {
    const label = 'R&D "east"';
    const props = { options: [{ label, value: 'rd' }], modelValue: ['rd'] };
    const store = createStore({ getters: { 'i18n/t': () => (key: string, args?: { label?: string }) => [key, args?.label].filter(Boolean).join(' ') } });
    // Dashboard's `t`, which escapes HTML unless asked for plain text
    const global = { mocks: { t: (key: string, args?: Record<string, unknown>, raw?: boolean) => stringFor(store, key, args, raw) } };

    it('names the remove button with the plain label', () => {
      mountSelect(props, { global });

      expect(wrapper.find('.rc-tag-close').attributes('aria-label')).toStrictEqual(`component.rcSelectMulti.remove ${ label }`);
    });

    it('announces the plain label when its value is removed', async() => {
      mountSelect(props, { global });

      await wrapper.find('.rc-tag-close').trigger('click');

      expect(wrapper.find('[aria-live="polite"].rc-sr-only').text()).toStrictEqual(`component.rcSelectMulti.removed ${ label }`);
    });
  });

  describe('groups', () => {
    it('labels a token from an option in a group', () => {
      mountSelect({ options: [{ label: 'Fruit', options: [{ label: 'Cherry', value: 'cherry' }] }], modelValue: ['cherry'] });

      expect(wrapper.findAll('.rc-select-multi-token').map((token) => token.text())).toStrictEqual(['Cherry']);
    });
  });
});

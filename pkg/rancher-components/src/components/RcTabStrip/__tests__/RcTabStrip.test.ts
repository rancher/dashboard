import {
  defineComponent, h, inject, nextTick, provide
} from 'vue';
import { mount } from '@vue/test-utils';
import { shortcutLabel } from '@shell/utils/platform';
import RcTabStrip from '../RcTabStrip.vue';
import type { RcTabStripApi, RcTabStripTab } from '../types';

// The menus render their content in place, always: opened or not is the dropdown's own
const RcDropdownStub = defineComponent({
  name:  'RcDropdown',
  props: { open: { type: Boolean, default: false } },
  emits: ['update:open'],
  setup(props, { emit }) {
    // What a click on the trigger does: ask for the opposite
    provide('toggleDropdown', () => emit('update:open', !props.open));
  },
  template: '<div class="dropdown-stub"><slot /><slot name="dropdownCollection" /></div>',
});

const RcDropdownTriggerStub = {
  name:     'RcDropdownTrigger',
  setup:    () => ({ toggle: inject<() => void>('toggleDropdown') }),
  template: '<button type="button" @click="toggle"><slot /></button>',
};

const TABS: RcTabStripTab[] = [
  {
    id: 'a', label: 'Alpha', testid: 'tab-a'
  },
  {
    id: 'b', label: 'Beta', testid: 'tab-b'
  },
  {
    id: 'c', label: 'Gamma', testid: 'tab-c', title: 'The third'
  },
];

type MountOptions = {
  props?: Record<string, unknown>;
  slots?: Record<string, unknown>;
  attach?: boolean;
};

const mountStrip = ({ props = {}, slots = {}, attach = false }: MountOptions = {}) => mount(RcTabStrip, {
  props: {
    tabs: TABS, activeId: 'b', tablistLabel: 'Views', ...props
  },
  slots,
  attachTo: attach ? document.body : undefined,
  global:   { stubs: { RcDropdown: RcDropdownStub, RcDropdownTrigger: RcDropdownTriggerStub } },
});

type Wrapper = ReturnType<typeof mountStrip>;

const tab = (wrapper: Wrapper, id: string) => wrapper.find(`[data-testid="tab-${ id }"]`);

const api = (wrapper: Wrapper) => wrapper.vm as unknown as RcTabStripApi;

const focusedTestid = () => (document.activeElement as HTMLElement | null)?.dataset.testid;

describe('component: RcTabStrip', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = jest.fn();
    Element.prototype.scrollTo = jest.fn();
  });

  describe('the tablist', () => {
    it('should render a tab button per tab, with its label', () => {
      const wrapper = mountStrip();

      expect(wrapper.findAll('[role="tab"]').map((el) => el.text())).toStrictEqual(['Alpha', 'Beta', 'Gamma']);
    });

    it('should name the tablist', () => {
      const wrapper = mountStrip();

      expect(wrapper.find('[role="tablist"]').attributes('aria-label')).toBe('Views');
    });

    it('should keep the tablist empty, owning every tab button instead', () => {
      const wrapper = mountStrip();
      const tablist = wrapper.find('[role="tablist"]');

      expect(tablist.element.children).toHaveLength(0);
      expect(tablist.attributes('aria-owns')?.split(' ')).toStrictEqual(wrapper.findAll('[role="tab"]').map((el) => el.attributes('id')));
    });

    it.each([
      ['a', 'false'],
      ['b', 'true'],
      ['c', 'false'],
    ])('should mark tab %s aria-selected=%s', (id, selected) => {
      const wrapper = mountStrip();

      expect(tab(wrapper, id).attributes('aria-selected')).toBe(selected);
    });

    it.each([
      ['the active tab', 'b', ['-1', '0', '-1']],
      ['the first tab when none is active', null, ['0', '-1', '-1']],
      ['the first tab when the active one isn\'t among them', 'gone', ['0', '-1', '-1']],
    ])('should give only %s a tab stop', (_, activeId, tabindexes) => {
      const wrapper = mountStrip({ props: { activeId } });

      expect(wrapper.findAll('[role="tab"]').map((el) => el.attributes('tabindex'))).toStrictEqual(tabindexes);
    });

    it('should mark the active tab\'s wrapper', () => {
      const wrapper = mountStrip();

      expect(wrapper.findAll('.view-tab-wrap').map((el) => el.classes('active'))).toStrictEqual([false, true, false]);
    });

    it('should give a tab its title', () => {
      const wrapper = mountStrip();

      expect(tab(wrapper, 'c').attributes('title')).toBe('The third');
    });
  });

  describe('selecting', () => {
    it('should emit select when a tab is clicked', async() => {
      const wrapper = mountStrip();

      await tab(wrapper, 'c').trigger('click');

      expect(wrapper.emitted('select')).toStrictEqual([['c']]);
    });

    it('should leave the active tab to the consumer', async() => {
      const wrapper = mountStrip();

      await tab(wrapper, 'c').trigger('click');

      expect(tab(wrapper, 'c').attributes('aria-selected')).toBe('false');
    });

    it.each([
      ['ArrowRight', 'b', 'c'],
      ['ArrowRight', 'c', 'a'],
      ['ArrowLeft', 'b', 'a'],
      ['ArrowLeft', 'a', 'c'],
      ['Home', 'c', 'a'],
      ['End', 'a', 'c'],
    ])('should select on %s from tab %s to tab %s', async(key, from, to) => {
      const wrapper = mountStrip({ attach: true });

      (tab(wrapper, from).element as HTMLElement).focus();
      await tab(wrapper, from).trigger('keydown', { key });
      const emitted = wrapper.emitted('select');

      wrapper.unmount();

      expect(emitted).toStrictEqual([[to]]);
    });

    it.each([
      ['ArrowRight', 'b', 'c'],
      ['ArrowLeft', 'a', 'c'],
      ['Home', 'c', 'a'],
      ['End', 'a', 'c'],
    ])('should move focus on %s from tab %s to tab %s', async(key, from, to) => {
      const wrapper = mountStrip({ attach: true });

      (tab(wrapper, from).element as HTMLElement).focus();
      await tab(wrapper, from).trigger('keydown', { key });
      await nextTick();
      const focused = focusedTestid();

      wrapper.unmount();

      expect(focused).toBe(`tab-${ to }`);
    });

    it('should step from the active tab when no tab has focus', async() => {
      const wrapper = mountStrip();

      await tab(wrapper, 'a').trigger('keydown', { key: 'ArrowRight' });

      expect(wrapper.emitted('select')).toStrictEqual([['c']]);
    });

    it('should not step along a strip of one tab', async() => {
      const wrapper = mountStrip({ props: { tabs: [TABS[0]], activeId: 'a' } });

      await tab(wrapper, 'a').trigger('keydown', { key: 'ArrowRight' });

      expect(wrapper.emitted('select')).toBeUndefined();
    });

    it.each([
      ['Delete', 'a'],
      ['Backspace', 'a'],
      ['Delete', 'c'],
      ['Backspace', 'b'],
    ])('should emit close-key with the tab\'s id on %s on tab %s, for the consumer to close it', async(key, id) => {
      const wrapper = mountStrip();

      await tab(wrapper, id).trigger('keydown', { key });

      expect(wrapper.emitted('close-key')).toStrictEqual([[id]]);
    });

    it.each([
      ['Enter'],
      ['Escape'],
      ['x'],
      [' '],
      ['ArrowUp'],
    ])('should not emit close-key on %s', async(key) => {
      const wrapper = mountStrip();

      await tab(wrapper, 'a').trigger('keydown', { key });

      expect(wrapper.emitted('close-key')).toBeUndefined();
    });

    it('should do nothing on Delete when no close-key listener is given', async() => {
      const wrapper = mountStrip();

      await expect(tab(wrapper, 'a').trigger('keydown', { key: 'Delete' })).resolves.toBeUndefined();

      expect(wrapper.findAll('[role="tab"]').map((el) => el.text())).toStrictEqual(['Alpha', 'Beta', 'Gamma']);
      expect(wrapper.emitted('select')).toBeUndefined();
    });
  });

  describe('scrolling', () => {
    it('should emit scroll when the tabs scroll', async() => {
      const wrapper = mountStrip();

      await wrapper.find('.view-tabs').trigger('scroll');

      expect(wrapper.emitted('scroll')).toStrictEqual([[]]);
    });
  });

  describe('the add button', () => {
    it('should not be there without a label', () => {
      const wrapper = mountStrip();

      expect(wrapper.find('.new-view-tab').exists()).toBe(false);
    });

    it('should show its label', () => {
      const wrapper = mountStrip({ props: { addLabel: 'New tab', addTestid: 'add' } });

      expect(wrapper.find('[data-testid="add"]').text()).toBe('New tab');
    });

    it('should be outside the tabs\' list', () => {
      const wrapper = mountStrip({ props: { addLabel: 'New tab', addTestid: 'add' } });

      expect(wrapper.find('.view-tabs-list [data-testid="add"]').exists()).toBe(false);
    });

    it('should emit add when clicked', async() => {
      const wrapper = mountStrip({ props: { addLabel: 'New tab', addTestid: 'add' } });

      await wrapper.find('[data-testid="add"]').trigger('click');

      expect(wrapper.emitted('add')).toStrictEqual([[]]);
    });
  });

  describe('renaming', () => {
    const renaming = {
      renamingId: 'b', renameValue: 'Beta', renameTestid: 'rename', renameAriaLabel: 'Rename'
    };

    it('should show a name field instead of the tab\'s button', () => {
      const wrapper = mountStrip({ props: renaming });

      expect([wrapper.find('[data-testid="rename"]').exists(), tab(wrapper, 'b').exists()]).toStrictEqual([true, false]);
    });

    it('should name the field', () => {
      const wrapper = mountStrip({ props: renaming });

      expect(wrapper.find('[data-testid="rename"]').attributes('aria-label')).toBe('Rename');
    });

    it('should focus the field once it opens', async() => {
      const wrapper = mountStrip({ attach: true });

      await wrapper.setProps(renaming);
      await nextTick();
      const focused = focusedTestid();

      wrapper.unmount();

      expect(focused).toBe('rename');
    });

    it('should update the rename value as it is typed', async() => {
      const wrapper = mountStrip({ props: renaming });

      await wrapper.find('[data-testid="rename"]').setValue('Renamed');

      expect(wrapper.emitted('update:renameValue')).toStrictEqual([['Renamed']]);
    });

    it('should commit on Enter', async() => {
      const wrapper = mountStrip({ props: renaming });

      await wrapper.find('[data-testid="rename"]').trigger('keydown', { key: 'Enter' });

      expect(wrapper.emitted('rename-commit')).toStrictEqual([['b', 'Beta']]);
    });

    it('should commit on blur', async() => {
      const wrapper = mountStrip({ props: renaming });

      await wrapper.find('[data-testid="rename"]').trigger('blur');

      expect(wrapper.emitted('rename-commit')).toStrictEqual([['b', 'Beta']]);
    });

    it('should cancel on Escape', async() => {
      const wrapper = mountStrip({ props: renaming });

      await wrapper.find('[data-testid="rename"]').trigger('keydown', { key: 'Escape' });

      expect(wrapper.emitted('rename-cancel')).toStrictEqual([[]]);
    });

    describe('where focus goes when it ends', () => {
      // As the parent does: ends the rename when it hears of the end, so the input is removed after the emit
      const mountRenaming = async(event: 'onRename-commit' | 'onRename-cancel') => {
        const wrapper: Wrapper = mountStrip({ attach: true, props: { [event]: () => wrapper.setProps({ renamingId: null }) } });

        await wrapper.setProps(renaming);
        await nextTick();

        return wrapper;
      };

      it('should focus the tab once the input is gone, after Enter', async() => {
        const wrapper = await mountRenaming('onRename-commit');

        wrapper.find('[data-testid="rename"]').element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await nextTick();
        await nextTick();
        const focused = focusedTestid();
        const emitted = wrapper.emitted('rename-commit');

        wrapper.unmount();

        expect([emitted, focused]).toStrictEqual([[['b', 'Beta']], 'tab-b']);
      });

      it('should focus the tab after Escape', async() => {
        const wrapper = await mountRenaming('onRename-cancel');

        wrapper.find('[data-testid="rename"]').element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await nextTick();
        await nextTick();
        const focused = focusedTestid();
        const emitted = wrapper.emitted('rename-cancel');

        wrapper.unmount();

        expect([emitted, focused]).toStrictEqual([[[]], 'tab-b']);
      });

      it('should not move focus to the tab on blur', async() => {
        const wrapper = await mountRenaming('onRename-commit');

        wrapper.find('[data-testid="rename"]').element.dispatchEvent(new FocusEvent('blur'));
        await nextTick();
        await nextTick();
        const focused = focusedTestid();
        const emitted = wrapper.emitted('rename-commit');

        wrapper.unmount();

        expect([emitted, focused]).toStrictEqual([[['b', 'Beta']], undefined]);
      });
    });

    it.each([
      ['', '4'],
      ['A much longer name', '18'],
    ])('should size the field to a value of "%s" as %s', (renameValue, size) => {
      const wrapper = mountStrip({ props: { ...renaming, renameValue } });

      expect(wrapper.find('[data-testid="rename"]').attributes('size')).toBe(size);
    });
  });

  describe('dragging to reorder', () => {
    // A drop swallows the click that follows it until a timer has run, which would take a later test's click
    afterEach(() => new Promise((resolve) => setTimeout(resolve)));

    const drag = async(wrapper: Wrapper, id: string) => {
      const wrap = wrapper.findAll('.view-tab-wrap')[TABS.findIndex((candidate) => candidate.id === id)];

      await wrap.trigger('mousedown', { button: 0, clientX: 0 });
      // jsdom lays nothing out, so every gap between tabs is at 0 and anywhere right of it is the end
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 20 }));
      await nextTick();
      window.dispatchEvent(new MouseEvent('mouseup'));
      await nextTick();
    };

    it('should emit the new order once a tab is dropped', async() => {
      const wrapper = mountStrip({ props: { reorderable: true } });

      await drag(wrapper, 'a');

      expect(wrapper.emitted('reorder')).toStrictEqual([[['b', 'c', 'a']]]);
    });

    it('should emit drag-start as a tab is picked up', async() => {
      const wrapper = mountStrip({ props: { reorderable: true } });

      await drag(wrapper, 'a');

      expect(wrapper.emitted('drag-start')).toStrictEqual([[]]);
    });

    it.each([
      ['the strip isn\'t reorderable', 'b', {}],
      ['the tab is locked at the front', 'a', { reorderable: true, lockedCount: 1 }],
      ['a tab is being renamed', 'c', {
        reorderable: true, renamingId: 'b', renameValue: 'Beta'
      }],
    ])('should not drag when %s', async(_, id, props) => {
      const wrapper = mountStrip({ props });

      await drag(wrapper, id);

      expect(wrapper.emitted('reorder')).toBeUndefined();
    });

    it('should not drop anything before the locked tabs', async() => {
      const wrapper = mountStrip({ props: { reorderable: true, lockedCount: 1 } });
      const wrap = wrapper.findAll('.view-tab-wrap')[2];

      await wrap.trigger('mousedown', { button: 0, clientX: 20 });
      // Left of every gap: the front, which is locked
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: -20 }));
      await nextTick();
      window.dispatchEvent(new MouseEvent('mouseup'));

      expect(wrapper.emitted('reorder')).toStrictEqual([[['a', 'c', 'b']]]);
    });

    it('should not drag on a button other than the left', async() => {
      const wrapper = mountStrip({ props: { reorderable: true } });

      await wrapper.findAll('.view-tab-wrap')[0].trigger('mousedown', { button: 2, clientX: 0 });
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 20 }));
      window.dispatchEvent(new MouseEvent('mouseup'));

      expect(wrapper.emitted('reorder')).toBeUndefined();
    });
  });

  describe('slots', () => {
    it('should render tab-before and tab-after inside the tab\'s button, either side of its label', () => {
      const wrapper = mountStrip({
        slots: {
          'tab-before': ({ tab: slotTab }: { tab: RcTabStripTab }) => h('i', { class: 'before' }, slotTab.id),
          'tab-after':  ({ active }: { active: boolean }) => h('span', { class: 'after' }, String(active)),
        }
      });

      expect(tab(wrapper, 'b').text()).toBe('b Beta true');
    });

    it('should render tab-trailing in the tab\'s wrapper, outside its button', () => {
      const wrapper = mountStrip({ slots: { 'tab-trailing': ({ tab: slotTab }: { tab: RcTabStripTab }) => h('button', { class: 'view-tab-caret', 'data-testid': `caret-${ slotTab.id }` }) } });

      expect(wrapper.findAll('.view-tab-wrap > [data-testid^="caret-"]').map((el) => el.attributes('data-testid'))).toStrictEqual(['caret-a', 'caret-b', 'caret-c']);
    });

    it('should hand focus from trailing content back to its tab with returnFocus', async() => {
      const wrapper = mountStrip({
        attach: true,
        slots:  { 'tab-trailing': ({ tab: slotTab, returnFocus }: { tab: RcTabStripTab, returnFocus: () => void }) => h('button', { 'data-testid': `caret-${ slotTab.id }`, onClick: returnFocus }) }
      });
      const caret = wrapper.find('[data-testid="caret-c"]');

      (caret.element as HTMLElement).focus();
      await caret.trigger('click');
      await nextTick();
      const focused = focusedTestid();

      wrapper.unmount();

      expect(focused).toBe('tab-c');
    });

    it('should put row-end after the scroller', () => {
      const wrapper = mountStrip({ slots: { 'row-end': () => h('button', { 'data-testid': 'close-all' }) } });

      expect(wrapper.find('.view-tabs ~ .view-tabs-row-end [data-testid="close-all"]').exists()).toBe(true);
    });
  });

  describe('exposed', () => {
    it('should focus a tab with focusTab', async() => {
      const wrapper = mountStrip({ attach: true });

      api(wrapper).focusTab('c');
      await nextTick();
      const focused = focusedTestid();

      wrapper.unmount();

      expect(focused).toBe('tab-c');
    });

    it('should give a tab\'s wrapper with wrapEl', () => {
      const wrapper = mountStrip();

      expect(api(wrapper).wrapEl('b')).toBe(wrapper.findAll('.view-tab-wrap')[1].element);
    });

    it('should give a tab\'s element id with tabElementId', () => {
      const wrapper = mountStrip();

      expect(api(wrapper).tabElementId('b')).toStrictEqual(tab(wrapper, 'b').attributes('id'));
    });

    describe('flash', () => {
      beforeEach(() => jest.useFakeTimers());
      afterEach(() => jest.useRealTimers());

      it('should flash the tab once the strip is back at its start', async() => {
        const wrapper = mountStrip();

        api(wrapper).flash('b');
        await nextTick();

        expect(wrapper.findAll('.view-tab-wrap').map((el) => el.classes('flash'))).toStrictEqual([false, true, false]);
      });

      it('should stop flashing after a moment', async() => {
        const wrapper = mountStrip();

        api(wrapper).flash('b');
        jest.runAllTimers();
        await nextTick();

        expect(wrapper.findAll('.view-tab-wrap.flash')).toHaveLength(0);
      });
    });
  });

  describe('a tab\'s menu', () => {
    const MENU_TABS: RcTabStripTab[] = TABS.map((t) => ({
      ...t, menuLabel: `${ t.label } menu`, menuTestid: `menu-${ t.id }`
    }));
    const mountMenus = (options: MountOptions = {}) => mountStrip({
      ...options,
      props: {
        tabs: MENU_TABS, tabMenu: true, ...options.props
      },
      slots: { 'tab-menu': ({ tab: slotTab }: { tab: RcTabStripTab }) => h('button', { 'data-testid': `item-${ slotTab.id }` }, 'Item'), ...options.slots },
    });
    const menus = (wrapper: Wrapper) => wrapper.findAllComponents(RcDropdownStub);
    const openMenus = (wrapper: Wrapper) => menus(wrapper).map((menu) => menu.props('open'));
    const trigger = (wrapper: Wrapper, id: string) => wrapper.find(`[data-testid="menu-${ id }"]`);

    it('should have none without tabMenu', () => {
      const wrapper = mountStrip();

      expect(menus(wrapper)).toHaveLength(0);
    });

    it('should give each tab a trigger beside its button, out of the tab sequence, with its label', () => {
      const wrapper = mountMenus();

      expect(wrapper.findAll('.view-tab-wrap > .dropdown-stub [data-testid^="menu-"]')).toHaveLength(3);
      expect(wrapper.findAll('[role="tab"] [data-testid^="menu-"]')).toHaveLength(0);
      expect(['a', 'b', 'c'].map((id) => trigger(wrapper, id).attributes('aria-label'))).toStrictEqual(['Alpha menu', 'Beta menu', 'Gamma menu']);
      expect(trigger(wrapper, 'a').attributes('tabindex')).toStrictEqual('-1');
    });

    it('should hand the tab-menu slot its tab, so each menu holds its own tab\'s items', () => {
      const wrapper = mountMenus();

      expect(menus(wrapper).map((menu) => menu.find('[data-testid^="item-"]').attributes('data-testid'))).toStrictEqual(['item-a', 'item-b', 'item-c']);
    });

    it('should hand the tab-menu slot the keys a tab answers, labelled', () => {
      let given: unknown;

      mountMenus({
        slots: {
          'tab-menu': ({ shortcuts }: { shortcuts: unknown }) => {
            given = shortcuts;

            return h('span');
          }
        }
      });

      expect(given).toStrictEqual({
        moveLeft:  shortcutLabel(['Alt', 'Shift', '←']),
        moveRight: shortcutLabel(['Alt', 'Shift', '→']),
        close:     'Delete',
      });
    });

    it('should open with the down arrow on its tab, and no other', async() => {
      const wrapper = mountMenus();

      expect(openMenus(wrapper)).toStrictEqual([false, false, false]);

      await tab(wrapper, 'b').trigger('keydown', { key: 'ArrowDown' });

      expect(openMenus(wrapper)).toStrictEqual([false, true, false]);
    });

    it('should open with a click on its trigger', async() => {
      const wrapper = mountMenus();

      await trigger(wrapper, 'c').trigger('click');

      expect(openMenus(wrapper)).toStrictEqual([false, false, true]);
    });

    it('should close when the dropdown asks to', async() => {
      const wrapper = mountMenus();

      await tab(wrapper, 'b').trigger('keydown', { key: 'ArrowDown' });
      menus(wrapper)[1].vm.$emit('update:open', false);
      await nextTick();

      expect(openMenus(wrapper)).toStrictEqual([false, false, false]);
    });

    it('should hand focus back to its tab when it closes', async() => {
      const wrapper = mountMenus({ attach: true });

      await tab(wrapper, 'b').trigger('keydown', { key: 'ArrowDown' });
      (trigger(wrapper, 'b').element as HTMLElement).focus();
      menus(wrapper)[1].vm.$emit('update:open', false);
      await nextTick();
      await nextTick();
      const focused = focusedTestid();

      wrapper.unmount();

      expect(focused).toStrictEqual('tab-b');
    });

    it('should close when the strip scrolls, still emitting scroll', async() => {
      const wrapper = mountMenus();

      await tab(wrapper, 'b').trigger('keydown', { key: 'ArrowDown' });
      await wrapper.find('.view-tabs').trigger('scroll');

      expect(openMenus(wrapper)).toStrictEqual([false, false, false]);
      expect(wrapper.emitted('scroll')).toStrictEqual([[]]);
    });

    it('should close when a tab is picked up to be dragged', async() => {
      const wrapper = mountMenus({ props: { reorderable: true } });

      await tab(wrapper, 'b').trigger('keydown', { key: 'ArrowDown' });
      await wrapper.findAll('.view-tab-wrap')[0].trigger('mousedown', { button: 0, clientX: 0 });
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 20 }));
      await nextTick();
      window.dispatchEvent(new MouseEvent('mouseup'));
      await nextTick();
      // A drop swallows the click that follows it until a timer has run
      await new Promise((resolve) => setTimeout(resolve));

      expect(openMenus(wrapper)).toStrictEqual([false, false, false]);
    });

    it('should do nothing on the down arrow without tabMenu', async() => {
      const wrapper = mountStrip();

      await tab(wrapper, 'a').trigger('keydown', { key: 'ArrowDown' });

      expect(wrapper.emitted('select')).toBeUndefined();
      expect(menus(wrapper)).toHaveLength(0);
    });
  });

  describe('for assistive tech', () => {
    const tabs = (wrapper: Wrapper) => ['a', 'b', 'c'].map((id) => tab(wrapper, id));

    it('should say nothing about a menu, keys or a panel by default', () => {
      const attributes = tab(mountStrip(), 'a').attributes();

      expect([attributes['aria-haspopup'], attributes['aria-expanded'], attributes['aria-keyshortcuts'], attributes['aria-controls']]).toStrictEqual([undefined, undefined, undefined, undefined]);
    });

    it('should say each tab has a menu, and which one is open, with tabMenu', async() => {
      const wrapper = mountStrip({ props: { tabMenu: true } });

      await tab(wrapper, 'c').trigger('keydown', { key: 'ArrowDown' });

      expect(tabs(wrapper).map((t) => t.attributes('aria-haspopup'))).toStrictEqual(['menu', 'menu', 'menu']);
      expect(tabs(wrapper).map((t) => t.attributes('aria-expanded'))).toStrictEqual(['false', 'false', 'true']);
    });

    it.each([
      [{ tabMenu: true }, 'ArrowDown'],
      [{ closeKey: true }, 'Delete Backspace'],
      [{ tabMenu: true, closeKey: true }, 'ArrowDown Delete Backspace'],
    ])('should name the keys a tab answers with %j: %s', (props, expected) => {
      expect(tab(mountStrip({ props }), 'a').attributes('aria-keyshortcuts')).toStrictEqual(expected);
    });

    it('should have every tab control the panel with panelId', () => {
      const wrapper = mountStrip({ props: { panelId: 'the-panel' } });

      expect(tabs(wrapper).map((t) => t.attributes('aria-controls'))).toStrictEqual(['the-panel', 'the-panel', 'the-panel']);
    });
  });

  describe('moving a tab without dragging', () => {
    it.each([
      ['not reorderable', { reorderable: false }, 'b', 1, false],
      ['the middle tab right', { reorderable: true }, 'b', 1, true],
      ['the middle tab left', { reorderable: true }, 'b', -1, true],
      ['the first tab left', { reorderable: true }, 'a', -1, false],
      ['the last tab right', { reorderable: true }, 'c', 1, false],
      ['a locked tab', { reorderable: true, lockedCount: 1 }, 'a', 1, false],
      ['onto a locked tab', { reorderable: true, lockedCount: 1 }, 'b', -1, false],
      ['past the locked tabs', { reorderable: true, lockedCount: 1 }, 'b', 1, true],
    ] as const)('canMoveTab is %s: %j %s by %i gives %s', (_name, props, id, step, expected) => {
      expect(api(mountStrip({ props })).canMoveTab(id, step)).toStrictEqual(expected);
    });

    it('should emit the order with the tab moved, and focus it, with moveTab', async() => {
      const wrapper = mountStrip({ props: { reorderable: true }, attach: true });

      api(wrapper).moveTab('a', 1);
      await nextTick();
      const focused = focusedTestid();
      const emitted = wrapper.emitted('reorder');

      wrapper.unmount();

      expect(emitted).toStrictEqual([[['b', 'a', 'c']]]);
      expect(focused).toStrictEqual('tab-a');
    });

    it('should emit nothing for a move it can\'t make', () => {
      const wrapper = mountStrip({ props: { reorderable: true } });

      api(wrapper).moveTab('a', -1);

      expect(wrapper.emitted('reorder')).toBeUndefined();
    });

    it.each([
      ['ArrowRight', 'b', ['a', 'c', 'b']],
      ['ArrowLeft', 'b', ['b', 'a', 'c']],
    ])('should move the focused tab with Alt+Shift+%s', async(key, id, expected) => {
      const wrapper = mountStrip({ props: { reorderable: true } });

      await tab(wrapper, id).trigger('keydown', {
        key, altKey: true, shiftKey: true
      });

      expect(wrapper.emitted('reorder')).toStrictEqual([[expected]]);
      expect(wrapper.emitted('select')).toBeUndefined();
    });

    it('should still step to the next tab on an arrow without Alt and Shift', async() => {
      const wrapper = mountStrip({ props: { reorderable: true } });

      await tab(wrapper, 'b').trigger('keydown', { key: 'ArrowRight' });

      expect(wrapper.emitted('reorder')).toBeUndefined();
      expect(wrapper.emitted('select')).toStrictEqual([['c']]);
    });

    it('should name the move keys only when reorderable', () => {
      expect(tab(mountStrip({ props: { reorderable: true } }), 'a').attributes('aria-keyshortcuts')).toStrictEqual('Alt+Shift+ArrowLeft Alt+Shift+ArrowRight');
      expect(tab(mountStrip(), 'a').attributes('aria-keyshortcuts')).toBeUndefined();
    });
  });

  describe('keeping a focused tab clear of the add button', () => {
    let observed: (() => void) | undefined;
    const original = window.ResizeObserver;

    // jsdom has none: this one hands the test its callback, to run as a resize would
    class FakeResizeObserver {
      observe = jest.fn();

      unobserve = jest.fn();

      disconnect = jest.fn();

      constructor(callback: ConstructorParameters<typeof ResizeObserver>[0]) {
        observed = () => callback([], this);
      }
    }

    beforeEach(() => {
      window.ResizeObserver = FakeResizeObserver;
    });

    afterEach(() => {
      window.ResizeObserver = original;
      observed = undefined;
    });

    it('should pad the strip\'s end by the add button\'s width, so a tab scrolled into view isn\'t under it', async() => {
      const wrapper = mountStrip({ props: { addLabel: 'New tab', addTestid: 'add' } });

      // The button's ref is set on mount, its observer once the watcher has run
      await nextTick();
      jest.spyOn(wrapper.find('[data-testid="add"]').element, 'getBoundingClientRect').mockReturnValue({ width: 96 } as DOMRect);
      observed?.();
      await nextTick();

      expect((wrapper.find('.view-tabs').element as HTMLElement).style.getPropertyValue('--rc-tab-strip-add-width')).toStrictEqual('96px');
    });

    it('should not pad the strip without an add button', () => {
      const wrapper = mountStrip();

      expect((wrapper.find('.view-tabs').element as HTMLElement).style.getPropertyValue('--rc-tab-strip-add-width')).toStrictEqual('');
    });
  });
});

import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import TableViewControls from '@shell/components/TableViews/TableViewControls.vue';
import TableViewQueryInput from '@shell/components/TableViews/TableViewQueryInput.vue';
import type { TableViewField, TableViewState } from '@shell/types/table-views';

/** The menu's lists, which the stubs of a shallow mount would leave closed */
const stubs = {
  RcDropdown:        { template: '<div><slot /><slot name="dropdownCollection" /></div>' },
  RcDropdownSubmenu: { template: '<div class="submenu"><slot /><span class="value"><slot name="after" /></span><slot name="submenu" /></div>' },
  RcDropdownGroup:   {
    props:    ['label'],
    template: '<div role="group" :aria-label="label"><slot /></div>',
  },
  RcDropdownItemRadio: {
    props:    ['checked'],
    template: '<button type="button" role="menuitemradio" :aria-checked="String(checked)"><slot /></button>',
  },
  RcDropdownItem: {
    props:    ['disabled'],
    template: '<button type="button" :disabled="disabled"><slot /></button>',
  },
};

const VIEW: TableViewState = {
  query: '', columns: null, columnOrder: null, labelColumns: [], groupBy: null, sort: null, sortDescending: false
};

const FIELDS: TableViewField[] = [{
  id: 'state', label: 'State', isLabel: false
}, {
  id: 'name', label: 'Name', isLabel: false
}];

const LAYOUTS = [{ value: 'cards', label: 'Cards' }, { value: 'list', label: 'List' }];

describe('component: TableViewControls', () => {
  const store = createStore({ getters: { 'i18n/t': () => (key: string) => key } });

  const mountWith = (props: Record<string, unknown> = {}) => shallowMount(TableViewControls, {
    props: {
      view: VIEW, fields: FIELDS, ...props
    },
    global: { plugins: [store], stubs },
  });

  const byTestId = (wrapper: ReturnType<typeof mountWith>, id: string) => wrapper.find(`[data-testid="${ id }"]`);

  describe('columns', () => {
    it('should offer them by default', () => {
      expect(byTestId(mountWith(), 'table-views-view-columns').exists()).toBe(true);
    });

    it('should leave them out for a page with no table to pick them for', () => {
      const wrapper = mountWith({ showColumns: false });

      expect(byTestId(wrapper, 'table-views-view-columns').exists()).toBe(false);
      expect(byTestId(wrapper, 'table-views-view-group').exists()).toBe(true);
    });
  });

  describe('layout', () => {
    it('should offer no layouts unless the page has some', () => {
      expect(byTestId(mountWith(), 'table-views-view-layout').exists()).toBe(false);
    });

    it('should offer the page\'s layouts in a group of their own, checking the one in use', () => {
      const wrapper = mountWith({ layoutOptions: LAYOUTS, layout: 'list' });
      const menu = byTestId(wrapper, 'table-views-view-layout');

      expect(menu.attributes('aria-label')).toBe('%tableViews.view.layout%');
      expect(menu.findAll('[role="menuitemradio"]').map((o) => [o.text(), o.attributes('aria-checked')])).toStrictEqual([['Cards', 'false'], ['List', 'true']]);
    });

    it('should put the layouts after the grouping, before Reset to Default', () => {
      const wrapper = mountWith({ layoutOptions: LAYOUTS, layout: 'cards' });
      const order = wrapper.findAll('[data-testid]').map((el) => el.attributes('data-testid'))
        .filter((id) => ['table-views-view-group', 'table-views-view-layout', 'table-views-reset'].includes(id as string));

      expect(order).toStrictEqual(['table-views-view-group', 'table-views-view-layout', 'table-views-reset']);
    });

    it('should hand the picked layout back to the page, leaving the view alone', async() => {
      const wrapper = mountWith({ layoutOptions: LAYOUTS, layout: 'cards' });

      await byTestId(wrapper, 'table-views-layout-list').trigger('click');

      expect(wrapper.emitted('update:layout')).toStrictEqual([['list']]);
      expect(wrapper.emitted('update:view')).toBeUndefined();
    });
  });

  describe('reset to default', () => {
    it('should have nothing to reset when the view and the page are as they come', () => {
      expect(byTestId(mountWith(), 'table-views-reset').attributes('disabled')).toBeDefined();
    });

    it('should reset the page\'s own settings too', () => {
      expect(byTestId(mountWith({ pageModified: true }), 'table-views-reset').attributes('disabled')).toBeUndefined();
    });

    it('should put the view back, then tell the page to put back its own', async() => {
      const wrapper = mountWith({
        view: {
          ...VIEW, query: 'name:web', groupBy: 'state', columns: ['name']
        }
      });

      await byTestId(wrapper, 'table-views-reset').trigger('click');

      expect(wrapper.emitted('update:view')).toStrictEqual([[VIEW]]);
      expect(wrapper.emitted('reset')).toStrictEqual([[]]);
    });
  });

  describe('filter box', () => {
    it('should put the page\'s words in it', () => {
      expect(mountWith({ queryPlaceholder: 'Filter app bundles' }).findComponent(TableViewQueryInput).props('placeholder')).toBe('Filter app bundles');
    });

    it('should leave it to the box\'s own words when the page has none', () => {
      expect(mountWith().findComponent(TableViewQueryInput).props('placeholder')).toBe('');
    });

    it('should hand a typed query back as the view', () => {
      const wrapper = mountWith();

      wrapper.findComponent(TableViewQueryInput).vm.$emit('update:value', 'name:web');

      expect(wrapper.emitted('update:view')).toStrictEqual([[{ ...VIEW, query: 'name:web' }]]);
    });
  });
});

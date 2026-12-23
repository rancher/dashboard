import { mount } from '@vue/test-utils';
import { createStore } from 'vuex';

import TableViewTabs from '@shell/components/TableViews/TableViewTabs.vue';
import TableViewPublishModal from '@shell/components/TableViews/TableViewPublishModal.vue';
import { TABLE_VIEWS } from '@shell/store/prefs';
import { isViewDirty, selectedViewIdFor, savedViewsByType } from '@shell/utils/table-views/views';
import type { TableViewSaved, TableViewState } from '@shell/types/table-views';
import { decodeSharedViews } from '@shell/utils/table-views/share';
import type { SharedTableView } from '@shell/utils/table-views/share';
import { announce } from '@shell/utils/aria-announce';

jest.mock('@shell/utils/aria-announce', () => ({ announce: jest.fn() }));

const EMPTY: TableViewState = {
  query: '', columns: null, labelColumns: [], groupBy: null
};

function makeView(id: string, name: string, overrides: Partial<TableViewState> = {}): TableViewSaved {
  return {
    id, name, ...EMPTY, ...overrides
  };
}

interface ExportArgs {
  format: string;
  name: string;
  view?: TableViewState;
}

/** The component's own state and handlers these tests reach into */
interface TabsInternals {
  selectedViewId: string | null;
  drafts: Record<string, TableViewState>;
  modal: { kind: string, count?: number | null, text?: string } | null;
  isDirty: boolean;
  openExport(tab: { id: string, name: string, view: TableViewSaved }): void;
  doExport(format: string): void;
  deleteView(view: TableViewSaved): void;
  discardChanges(tab: { id: string | null, name: string, view?: TableViewSaved }): void;
  saveChanges(tab: { id: string | null, name: string, view?: TableViewSaved }): void;
  openSaveAsNew(tab: { id: string | null, name: string, view?: TableViewSaved }): void;
  applyView(saved: TableViewSaved | null): void;
  resetTab(tab: { id: string | null, name: string, view?: TableViewSaved, isDefaultTab?: boolean }): void;
  persistAll(views: TableViewSaved[], defaultViewId: string | null, allIndex?: number): void;
  openShare(tab: { id: string | null, name: string, view?: TableViewSaved, isDefaultTab?: boolean }): void;
  openImport(tab: { id: string | null, name: string, view?: TableViewSaved, isDefaultTab?: boolean }): void;
  importIntoTab(tabId: string, view: SharedTableView): void;
  importFromModal(view: SharedTableView): void;
}

const internals = (wrapper: { vm: unknown }) => wrapper.vm as TabsInternals;

describe('TableViewTabs', () => {
  describe('selectedViewIdFor', () => {
    // Two saved views can hold the same config - a duplicate, or one saved on top of another -
    // and a saved view can hold the same config as the All tab
    const running = { query: 'state:Running', groupBy: 'namespace' };
    const first = makeView('aaa', 'Need attention', running);
    const second = makeView('bbb', 'test', running);
    const sameAsAll = makeView('ccc', 'same as all');
    const saved = [first, second, sameAsAll];
    const applied = { ...EMPTY, ...running };

    it('should select the view that was picked, not the first one matching its config', () => {
      expect(selectedViewIdFor(saved, applied, 'bbb')).toBe('bbb');
    });

    it('should select nothing when the All tab was picked, even if a view holds the same config', () => {
      // Otherwise clicking All jumps to that view and All can never be got back to
      expect(selectedViewIdFor(saved, { ...EMPTY }, null)).toBeNull();
    });

    it('should keep the table\'s own tab in front before any tab is picked, even holding a saved view\'s config', () => {
      // A filter typed on the table's own tab that happens to be a saved view's doesn't move to that view
      expect(selectedViewIdFor(saved, applied, undefined)).toBeNull();
    });

    it('should select nothing on a fresh unmodified list', () => {
      // Nothing picked and nothing applied is the All tab, whatever configs happen to be saved
      expect(selectedViewIdFor(saved, { ...EMPTY }, undefined)).toBeNull();
    });

    it('should keep the picked view selected once it has been edited away from', () => {
      expect(selectedViewIdFor(saved, { ...EMPTY, query: 'state:Running name:foo' }, 'bbb')).toBe('bbb');
    });

    it('should fall back to the config when the picked view has been deleted', () => {
      expect(selectedViewIdFor(saved, applied, 'gone')).toBe('aaa');
    });
  });

  describe('isViewDirty', () => {
    const sameAsAll = makeView('ccc', 'same as all');

    it('should report changes made on top of the All tab as unsaved', () => {
      // Even when a saved view happens to hold the same config as what was typed
      expect(isViewDirty([sameAsAll], { ...EMPTY, query: 'name:foo' }, null)).toBe(true);
    });

    it('should report the All tab itself as clean', () => {
      expect(isViewDirty([sameAsAll], { ...EMPTY }, null)).toBe(false);
    });
  });

  describe('opening on the default view', () => {
    // Two empty views and an empty All tab: nothing tells them apart but which one was picked
    const first = makeView('aaa', 'Untitled');
    const second = makeView('bbb', 'Untitled 2');

    function createWrapper(initialViewId?: string) {
      const stored = { test: { views: [first, second], defaultViewId: 'bbb' } };
      const store = createStore({
        getters: { 'prefs/get': () => (key: string) => (key === TABLE_VIEWS ? stored : undefined) },
        actions: { 'prefs/set': jest.fn() },
      });

      return mount(TableViewTabs, {
        props: {
          view: { ...EMPTY }, resourceType: 'test', initialViewId
        },
        global:  { plugins: [store], stubs: { RcTabStrip: false } },
        shallow: true,
      });
    }

    it('should select the view the list opened on, even when its config matches others', () => {
      expect(internals(createWrapper('bbb')).selectedViewId).toBe('bbb');
    });

    it('should select the All tab when the list did not open on a saved view', () => {
      expect(internals(createWrapper()).selectedViewId).toBeNull();
    });
  });

  describe('exporting a tab from its own menu', () => {
    const shown = makeView('aaa', 'Shown', { query: 'state:Running' });
    const other = makeView('bbb', 'Other', { query: 'name:foo', columns: ['name'] });

    function createWrapper() {
      const stored = { test: { views: [shown, other], defaultViewId: null } };
      const store = createStore({
        getters: { 'prefs/get': () => (key: string) => (key === TABLE_VIEWS ? stored : undefined) },
        actions: { 'prefs/set': jest.fn() },
      });

      return mount(TableViewTabs, {
        props: {
          view:          { ...EMPTY, query: 'state:Running' },
          resourceType:  'test',
          initialViewId: 'aaa',
          matchCount:    7,
          viewCounts:    { 'state:Running': 7, 'name:foo': 51 },
        },
        global:  { plugins: [store], stubs: { RcTabStrip: false } },
        shallow: true,
      });
    }

    const tabFor = (view: TableViewSaved) => ({
      id: view.id, name: view.name, view
    });

    it('should export the tab on screen as it stands, with no view of its own', () => {
      const wrapper = createWrapper();

      internals(wrapper).openExport(tabFor(shown));
      internals(wrapper).doExport('csv');

      expect(wrapper.emitted<[ExportArgs]>('export')?.[0]?.[0]).toStrictEqual({
        format: 'csv', name: 'Shown', view: undefined
      });
    });

    it('should export another tab with its own view and its own count, not the one on screen', () => {
      const wrapper = createWrapper();

      internals(wrapper).openExport(tabFor(other));

      expect(internals(wrapper).modal?.count).toBe(51);

      internals(wrapper).doExport('csv');

      const args = wrapper.emitted<[ExportArgs]>('export')?.[0]?.[0];

      expect(args?.name).toBe('Other');
      expect(args?.view).toMatchObject({ query: 'name:foo', columns: ['name'] });
    });

    it('should export another tab with the edits held for it, which is what its count counts', () => {
      const wrapper = createWrapper();
      const vm = internals(wrapper);

      vm.drafts = { bbb: { ...EMPTY, query: 'name:bar' } };
      vm.openExport(tabFor(other));
      vm.doExport('json');

      expect(wrapper.emitted<[ExportArgs]>('export')?.[0]?.[0]?.view?.query).toBe('name:bar');
    });
  });

  describe('a tab\'s own menu', () => {
    const first = makeView('aaa', 'Need attention', { query: 'state:Running' });
    const second = makeView('bbb', 'test', { query: 'name:foo' });

    // jsdom has no layout, so the strip's "bring the tab into sight" has nothing to scroll
    beforeAll(() => {
      Element.prototype.scrollIntoView = jest.fn();
    });

    /** A strip whose saved views change as they are written, the way the preference does */
    function createWrapper({
      views = [first, second], defaultViewId = null as string | null, view = { ...EMPTY }, initialViewId = undefined as string | undefined,
      allIndex = 0
    } = {}) {
      const growl = jest.fn();
      const store = createStore({
        state: {
          stored: {
            test: {
              views, defaultViewId, allIndex
            }
          } as Record<string, unknown>
        },
        getters:   { 'prefs/get': (state) => (key: string) => (key === TABLE_VIEWS ? state.stored : undefined) },
        mutations: { write: (state, value) => (state.stored = value) },
        actions:   {
          'prefs/set':     ({ commit }, { value }) => commit('write', value),
          'growl/success': (_ctx: unknown, payload: unknown) => growl(payload),
        },
      });
      const wrapper = mount(TableViewTabs, {
        props: {
          view, resourceType: 'test', initialViewId
        },
        global:  { plugins: [store], stubs: { RcTabStrip: false } },
        shallow: true,
      });

      // Read as the table does, through the version the preference is written with
      const stored = () => savedViewsByType<{ views: TableViewSaved[] }>(store.state.stored).test.views;
      const storedAllIndex = () => savedViewsByType<{ allIndex?: number }>(store.state.stored).test.allIndex;
      const shown = () => wrapper.emitted<[TableViewState]>('update:view')?.pop()?.[0];

      return {
        wrapper, vm: internals(wrapper), stored, storedAllIndex, shown, growl
      };
    }

    const tabFor = (view: TableViewSaved) => ({
      id: view.id, name: view.name, view
    });

    describe('on a tab that is not the one in front', () => {
      // `aaa` is in front with changes of its own, and `bbb` was left with others
      const setup = () => {
        const out = createWrapper({ view: { ...EMPTY, query: 'state:Running name:x' }, initialViewId: 'aaa' });

        out.vm.drafts = { bbb: { ...EMPTY, query: 'name:bar' } };

        return out;
      };

      it('should discard that tab\'s changes and leave the one in front alone', () => {
        const { vm, wrapper } = setup();

        vm.discardChanges(tabFor(second));

        expect(vm.drafts).toStrictEqual({});
        expect(vm.isDirty).toBe(true);
        expect(wrapper.emitted('update:view')).toBeUndefined();
      });

      it('should save that tab\'s changes over it, not the ones in front', () => {
        const { vm, stored } = setup();

        vm.saveChanges(tabFor(second));

        expect(stored().map((v) => `${ v.id }=${ v.query }`)).toStrictEqual(['aaa=state:Running', 'bbb=name:bar']);
        expect(vm.drafts).toStrictEqual({});
        expect(vm.isDirty).toBe(true);
      });

      it('should save that tab\'s changes as a new view, leaving that tab as saved', () => {
        const { vm, stored } = setup();

        vm.openSaveAsNew(tabFor(second));

        const added = stored()[2];

        expect(added.query).toBe('name:bar');
        expect(added.name).toContain('test');
        expect(vm.drafts.bbb).toBeUndefined();
        // The tab that was in front keeps its own changes for when it is gone back to
        expect(vm.drafts.aaa?.query).toBe('state:Running name:x');
      });
    });

    it('should not save the table\'s own tab, nor save it as a new view', () => {
      const { vm, stored } = createWrapper({ view: { ...EMPTY, query: 'state:Running name:x' } });
      const before = stored();

      vm.saveChanges({ id: null, name: 'All' });

      expect(stored()).toStrictEqual(before);
    });

    it('should leave the tab in front as saved once its changes are saved as a new view', () => {
      const { vm, stored } = createWrapper({ view: { ...EMPTY, query: 'state:Running name:x' }, initialViewId: 'aaa' });

      vm.openSaveAsNew(tabFor(first));

      expect(stored()[2].query).toBe('state:Running name:x');
      expect(stored()[0].query).toBe('state:Running');
      expect(vm.drafts.aaa).toBeUndefined();
    });

    it('should keep a filter typed on the table\'s own tab before any pick there, when it is a saved view\'s', async() => {
      // `bbb` is saved with `name:foo`: typing the same on the table's own tab stays on that tab
      const { vm, wrapper, shown } = createWrapper({ view: { ...EMPTY, query: 'name:foo' } });

      expect(vm.selectedViewId).toBeNull();
      expect(vm.isDirty).toBe(true);

      vm.applyView(second);
      await wrapper.setProps({ view: shown() });
      vm.applyView(null);

      expect(shown()?.query).toBe('name:foo');
    });

    it('should leave the table\'s own tab as it comes once its changes are saved as a new view, before any tab is picked', () => {
      const { vm, stored } = createWrapper({ view: { ...EMPTY, query: 'namespace:x' } });

      vm.openSaveAsNew({ id: null, name: 'All' });

      expect(stored()[2].query).toBe('namespace:x');
      expect(vm.drafts.__default).toBeUndefined();
    });

    describe('resetting a tab to the table as it comes', () => {
      it('should clear the tab in front of everything, keeping it in front with unsaved changes', () => {
        const { vm, shown } = createWrapper({
          view: {
            ...EMPTY, ...first, groupBy: 'node'
          },
          initialViewId: 'aaa'
        });

        vm.resetTab(tabFor(first));

        expect(shown()).toStrictEqual({
          query: '', columns: null, columnOrder: null, labelColumns: [], groupBy: null, sort: null, sortDescending: false
        });
        expect(vm.selectedViewId).toBe('aaa');
      });

      it('should hold the reset as changes on a tab that is not in front, leaving the one in front alone', () => {
        const { vm, wrapper } = createWrapper({ view: { ...EMPTY, query: 'state:Running' }, initialViewId: 'aaa' });

        vm.resetTab(tabFor(second));

        expect(vm.drafts.bbb).toStrictEqual(expect.objectContaining({ query: '', groupBy: null }));
        expect(wrapper.emitted('update:view')).toBeUndefined();
      });

      it('should drop held changes when the view saved is already the table as it comes', () => {
        const plain = makeView('ccc', 'Plain');
        const { vm } = createWrapper({ view: { ...EMPTY, query: 'state:Running' }, initialViewId: 'aaa' });

        vm.drafts = { ccc: { ...EMPTY, query: 'name:x' } };
        vm.resetTab(tabFor(plain));

        expect(vm.drafts.ccc).toBeUndefined();
      });
    });

    describe('the strip it feeds', () => {
      it('should key each tab by its id, with the table\'s own tab as `all` and a test id of its own', () => {
        const { vm } = createWrapper();

        expect((vm as unknown as { stripTabs: { id: string, label: string, testid: string }[] }).stripTabs.map(({ id, label, testid }) => ({
          id, label, testid
        }))).toStrictEqual([
          {
            id: 'all', label: 'tableViews.tabs.all', testid: 'table-views-tab-all'
          },
          {
            id: 'aaa', label: 'Need attention', testid: 'table-views-tab-aaa'
          },
          {
            id: 'bbb', label: 'test', testid: 'table-views-tab-bbb'
          },
        ]);
      });

      it('should hand each slot the tab it was made from, so the unsaved dot is on the tab with changes only', () => {
        const { wrapper } = createWrapper({ view: { ...EMPTY, query: 'state:Running name:x' }, initialViewId: 'aaa' });

        expect(wrapper.findAll('[data-testid="table-views-unsaved"]')).toHaveLength(1);
        expect(wrapper.find('[data-testid="table-views-tab-aaa"] [data-testid="table-views-unsaved"]').exists()).toBe(true);
      });

      it('should leave the unsaved dot off every tab when nothing has changed', () => {
        const { wrapper } = createWrapper({ view: { ...EMPTY, query: 'state:Running' }, initialViewId: 'aaa' });

        expect(wrapper.find('[data-testid="table-views-unsaved"]').exists()).toBe(false);
      });

      it.each(['Delete', 'Backspace'])('should do nothing when %s is pressed on a view tab', async(key) => {
        const { wrapper, stored, growl } = createWrapper({ view: { ...EMPTY, query: 'state:Running' }, initialViewId: 'aaa' });
        const before = stored();

        await wrapper.find('[data-testid="table-views-tab-bbb"]').trigger('keydown', { key });

        expect(stored()).toStrictEqual(before);
        expect(growl).not.toHaveBeenCalled();
        expect(wrapper.emitted('update:view')).toBeUndefined();
      });

      it('should give each tab\'s menu trigger its label and a test id of its own', () => {
        const { vm } = createWrapper();

        expect((vm as unknown as { stripTabs: { menuLabel: string, menuTestid: string }[] }).stripTabs.map(({ menuLabel, menuTestid }) => ({ menuLabel, menuTestid }))).toStrictEqual([
          { menuLabel: 'tableViews.tab.menu', menuTestid: 'table-views-tab-menu-all' },
          { menuLabel: 'tableViews.tab.menu', menuTestid: 'table-views-tab-menu-aaa' },
          { menuLabel: 'tableViews.tab.menu', menuTestid: 'table-views-tab-menu-bbb' },
        ]);
      });
    });

    describe('sharing a tab', () => {
      const sharedIn = (vm: TabsInternals) => decodeSharedViews(vm.modal?.text || '')?.tables;

      it('should hand out the tab in front as it stands, unsaved changes and all, under its name', () => {
        const { vm } = createWrapper({ view: { ...EMPTY, query: 'state:Running name:x' }, initialViewId: 'aaa' });

        vm.openShare(tabFor(first));

        expect(vm.modal?.kind).toBe('share');
        expect(sharedIn(vm)).toStrictEqual({ test: expect.objectContaining({ name: first.name, query: 'state:Running name:x' }) });
      });

      it('should hand out another tab with the changes held for it', () => {
        const { vm } = createWrapper({ view: { ...EMPTY, query: 'state:Running' }, initialViewId: 'aaa' });

        vm.drafts = { bbb: { ...EMPTY, query: 'name:held' } };
        vm.openShare(tabFor(second));

        expect(sharedIn(vm)?.test).toStrictEqual(expect.objectContaining({ name: second.name, query: 'name:held' }));
      });

      it('should open an import into a saved view, or, from the table\'s own tab, into a view added for it', () => {
        const { vm } = createWrapper();

        vm.openImport(tabFor(second));
        expect(vm.modal).toStrictEqual({ kind: 'import', tabId: 'bbb' });

        vm.openImport({
          id: null, name: 'All', isDefaultTab: true
        });
        expect(vm.modal).toStrictEqual({ kind: 'import', tabId: null });
      });
    });

    describe('a view imported into a tab', () => {
      const shared: SharedTableView = {
        ...EMPTY, name: 'Theirs', query: 'name:shared', groupBy: 'node'
      };
      const sharedState = {
        query: 'name:shared', columns: null, columnOrder: null, labelColumns: [], groupBy: 'node', sort: null, sortDescending: false
      };

      it('should replace the settings of the tab in front, as changes to save or discard, keeping its name', async() => {
        // Opened on `aaa`: what is imported matches `bbb`'s config, which mustn't take the selection over
        const { id, name, ...firstState } = first;
        const { id: _, name: __, ...secondState } = second;
        const {
          vm, wrapper, stored, shown
        } = createWrapper({ view: { ...EMPTY, ...firstState }, initialViewId: 'aaa' });
        const before = stored();

        expect(vm.selectedViewId).toBe('aaa');

        vm.importIntoTab('aaa', {
          ...EMPTY, ...secondState, name: 'Theirs'
        });
        await wrapper.setProps({ view: shown() });

        expect(vm.selectedViewId).toBe('aaa');
        expect(vm.isDirty).toBe(true);
        expect(stored()).toStrictEqual(before);
        expect(stored()[0].name).toBe(name);
        expect(id).toBe('aaa');
      });

      it('should bring another tab in front with the settings, the tab left keeping its own edits', () => {
        const { vm, stored, shown } = createWrapper({ view: { ...EMPTY, query: 'state:Running name:x' }, initialViewId: 'aaa' });
        const before = stored();

        vm.importIntoTab('bbb', shared);

        expect(shown()).toStrictEqual(sharedState);
        expect(vm.selectedViewId).toBe('bbb');
        expect(vm.drafts.aaa?.query).toBe('state:Running name:x');
        expect(stored()).toStrictEqual(before);
      });

      describe('from the modal', () => {
        beforeEach(() => jest.useFakeTimers());
        afterEach(() => jest.useRealTimers());

        it('should close it first, then import into the tab it was opened for, once the focus is back', async() => {
          const { vm, wrapper, shown } = createWrapper({ view: { ...EMPTY, query: 'state:Running' }, initialViewId: 'aaa' });

          vm.openImport(tabFor(second));
          vm.importFromModal(shared);

          expect(vm.modal).toBeNull();
          expect(wrapper.emitted('update:view')).toBeUndefined();

          await wrapper.vm.$nextTick();
          jest.runAllTimers();

          expect(vm.selectedViewId).toBe('bbb');
          expect(shown()).toStrictEqual(sharedState);
        });

        it('should, from the table\'s own tab, add a view and import into it, saved as it comes', async() => {
          const {
            vm, wrapper, stored, shown
          } = createWrapper();

          vm.openImport({
            id: null, name: 'All', isDefaultTab: true
          });
          vm.importFromModal(shared);
          await wrapper.vm.$nextTick();
          jest.runAllTimers();
          await wrapper.vm.$nextTick();

          const added = stored()[2];

          expect(stored()).toHaveLength(3);
          expect(vm.selectedViewId).toBe(added.id);
          expect(shown()).toStrictEqual(sharedState);
          // Saved as the table comes, which keeps no filter
          expect(added.query || '').toBe('');
        });

        it('should import nothing when the modal open isn\'t an import', async() => {
          const { vm, wrapper } = createWrapper({ view: { ...EMPTY, query: 'state:Running' }, initialViewId: 'aaa' });

          vm.importFromModal(shared);
          await wrapper.vm.$nextTick();
          jest.runAllTimers();

          expect(wrapper.emitted('update:view')).toBeUndefined();
        });
      });

      it('should take nothing into a tab that isn\'t a saved view', () => {
        const { vm, wrapper } = createWrapper();

        vm.importIntoTab('nope', shared);

        expect(wrapper.emitted('update:view')).toBeUndefined();
      });
    });

    describe('deleting a view', () => {
      describe('the table\'s own tab', () => {
        const third = makeView('ccc', 'third', { query: 'name:baz' });

        // [first, All, second, third], with `third` the default, which leads: [third, first, All, second]
        const setup = () => createWrapper({
          views: [first, second, third], defaultViewId: 'ccc', allIndex: 1
        });

        it('should keep its place when a view before it goes', () => {
          const { vm, storedAllIndex } = setup();

          vm.deleteView(first);

          expect(storedAllIndex()).toBe(0);
          expect((vm as unknown as { tabs: { id: string | null }[] }).tabs.map((tab) => tab.id)).toStrictEqual(['ccc', null, 'bbb']);
        });

        it('should keep its place when a view after it goes', () => {
          const { vm, storedAllIndex } = setup();

          vm.deleteView(second);

          expect(storedAllIndex()).toBe(1);
          expect((vm as unknown as { tabs: { id: string | null }[] }).tabs.map((tab) => tab.id)).toStrictEqual(['ccc', 'aaa', null]);
        });

        it('should stay where it was moved to when the view is put back after the move', () => {
          // [third, first, second, All]
          const { vm, storedAllIndex, growl } = createWrapper({
            views: [first, second, third], defaultViewId: 'ccc', allIndex: 2
          });

          vm.deleteView(second);
          // Dragged in front of `first` before the undo: [third, All, first]
          vm.persistAll([first, third], 'ccc', 0);
          growl.mock.calls[0][0].action.run();

          expect(storedAllIndex()).toBe(0);
          expect((vm as unknown as { tabs: { id: string | null }[] }).tabs.map((tab) => tab.id)).toStrictEqual(['ccc', null, 'aaa', 'bbb']);
        });

        it('should be back where it was when the view is put back', () => {
          const { vm, storedAllIndex, growl } = setup();

          vm.deleteView(first);
          growl.mock.calls[0][0].action.run();

          expect(storedAllIndex()).toBe(1);
          expect((vm as unknown as { tabs: { id: string | null }[] }).tabs.map((tab) => tab.id)).toStrictEqual(['ccc', 'aaa', null, 'bbb']);
        });
      });

      it('should drop the view from the saved list and offer it back', () => {
        const { vm, stored, growl } = createWrapper();

        vm.deleteView(second);

        // Written without its null properties
        expect(stored()).toStrictEqual([{
          id: first.id, name: first.name, query: first.query, labelColumns: first.labelColumns
        }]);
        expect(growl).toHaveBeenCalledWith(expect.objectContaining({ action: expect.objectContaining({ run: expect.any(Function) }) }));
      });

      it('should go to the default view when the one in front is deleted', () => {
        const { vm, shown } = createWrapper({
          defaultViewId: 'aaa', view: { ...EMPTY, query: 'name:foo' }, initialViewId: 'bbb'
        });

        vm.deleteView(second);

        expect(shown()).toMatchObject({ query: 'state:Running' });
        expect(vm.selectedViewId).toBe('aaa');
      });

      it('should leave none of the deleted tab\'s changes on the tab that takes its place', async() => {
        const { vm, shown, wrapper } = createWrapper({
          defaultViewId: 'aaa', view: { ...EMPTY, query: 'name:foo name:zzz' }, initialViewId: 'bbb'
        });

        vm.deleteView(second);
        // As the owning table does
        await wrapper.setProps({ view: shown() });

        expect(wrapper.props('view').query).toBe('state:Running');
        expect(vm.isDirty).toBe(false);
      });

      it('should bring back the changes held for the tab it goes to', () => {
        const { vm, shown } = createWrapper({
          defaultViewId: 'aaa', view: { ...EMPTY, query: 'name:foo' }, initialViewId: 'bbb'
        });

        vm.drafts = { aaa: { ...EMPTY, query: 'state:Running name:held' } };
        vm.deleteView(second);

        expect(shown()?.query).toBe('state:Running name:held');
      });

      it('should go to the table\'s own tab when there is no default view', () => {
        const { vm, shown } = createWrapper({ view: { ...EMPTY, query: 'name:foo' }, initialViewId: 'bbb' });

        vm.deleteView(second);

        expect(shown()).toMatchObject({ query: '', groupBy: null });
        expect(vm.selectedViewId).toBeNull();
      });

      it('should go to the table\'s own tab when the default view itself is deleted', () => {
        const { vm, shown } = createWrapper({
          defaultViewId: 'bbb', view: { ...EMPTY, query: 'name:foo' }, initialViewId: 'bbb'
        });

        vm.deleteView(second);

        expect(shown()).toMatchObject({ query: '' });
        expect(vm.selectedViewId).toBeNull();
      });

      it('should leave the tab in front alone when a different one is deleted', () => {
        const { vm, wrapper } = createWrapper({ view: { ...EMPTY, query: 'name:foo' }, initialViewId: 'bbb' });

        vm.deleteView(first);

        expect(wrapper.emitted('update:view')).toBeUndefined();
      });
    });
  });

  describe('the tablist', () => {
    const first = makeView('aaa', 'Need attention');
    const second = makeView('bbb', 'test');

    function createWrapper() {
      const stored = { test: { views: [first, second], defaultViewId: null } };
      const store = createStore({
        getters: { 'prefs/get': () => (key: string) => (key === TABLE_VIEWS ? stored : undefined) },
        actions: { 'prefs/set': jest.fn() },
      });

      return mount(TableViewTabs, {
        props:  { view: { ...EMPTY }, resourceType: 'test' },
        global: {
          plugins: [store],
          stubs:   {
            RcTabStrip:        false,
            RcDropdown:        { template: '<div><slot /></div>' },
            RcDropdownTrigger: { template: '<button><slot /></button>' },
          },
        },
        shallow: true,
      });
    }

    it('should not render a tab\'s menu button inside the tablist', () => {
      const wrapper = createWrapper();

      const buttons = wrapper.findAll('[role="tablist"] button:not([role="tab"])');

      expect(buttons).toHaveLength(0);
    });

    it('should own every tab from the tablist', () => {
      const wrapper = createWrapper();

      const owned = wrapper.find('[role="tablist"]').attributes('aria-owns')?.split(' ');
      const tabIds = wrapper.findAll('[role="tab"]').map((tab) => tab.attributes('id'));

      expect(owned).toStrictEqual(tabIds);
    });
  });

  describe('moving a tab from its menu', () => {
    const first = makeView('aaa', 'Need attention');
    const second = makeView('bbb', 'test');

    beforeAll(() => {
      Element.prototype.scrollIntoView = jest.fn();
    });

    // The table's own tab leads, locked, then the two views. The move items need the strip's ref, set once mounted
    async function createWrapper() {
      const store = createStore({
        state: {
          stored: {
            test: {
              views: [first, second], defaultViewId: null, allIndex: 0
            }
          } as Record<string, unknown>
        },
        getters:   { 'prefs/get': (state) => (key: string) => (key === TABLE_VIEWS ? state.stored : undefined) },
        mutations: { write: (state, value) => (state.stored = value) },
        actions:   { 'prefs/set': ({ commit }, { value }) => commit('write', value) },
      });
      const wrapper = mount(TableViewTabs, {
        props:  { view: { ...EMPTY }, resourceType: 'test' },
        global: {
          plugins: [store],
          stubs:   {
            RcTabStrip:          false,
            // The menus' content rendered in place, opened or not
            RcDropdown:          { template: '<div><slot /><slot name="dropdownCollection" /></div>' },
            RcDropdownTrigger:   { template: '<button><slot /></button>' },
            RcDropdownItem:      { template: '<button type="button"><slot /><slot name="after" /></button>' },
            RcDropdownSeparator: { template: '<hr>' },
          },
        },
        shallow: true,
      });
      const storedIds = () => savedViewsByType<{ views: TableViewSaved[] }>(store.state.stored).test.views.map((view) => view.id);

      await wrapper.vm.$nextTick();

      return { wrapper, storedIds };
    }

    const item = (wrapper: Awaited<ReturnType<typeof createWrapper>>['wrapper'], direction: 'left' | 'right', id: string) => wrapper.find(`[data-testid="table-views-move-${ direction }-${ id }"]`);

    it('should offer no move on the table\'s own tab, which is locked in front', async() => {
      const { wrapper } = await createWrapper();

      expect(wrapper.findAll('[data-testid^="table-views-move-left-"]').map((el) => el.attributes('data-testid'))).toStrictEqual(['table-views-move-left-aaa', 'table-views-move-left-bbb']);
    });

    it('should disable a move onto the locked tab or off the end', async() => {
      const { wrapper } = await createWrapper();
      const disabled = (direction: 'left' | 'right', id: string) => item(wrapper, direction, id).attributes('disabled') !== undefined;

      expect([disabled('left', 'aaa'), disabled('right', 'aaa'), disabled('left', 'bbb'), disabled('right', 'bbb')]).toStrictEqual([true, false, false, true]);
    });

    it('should save the new order with Move Right', async() => {
      const { wrapper, storedIds } = await createWrapper();

      await item(wrapper, 'right', 'aaa').trigger('click');

      expect(storedIds()).toStrictEqual(['bbb', 'aaa']);
    });

    it('should show the keys on the tab that do the same as Move Left and Move Right', async() => {
      const { wrapper } = await createWrapper();

      expect([item(wrapper, 'left', 'aaa').find('.menu-shortcut').text(), item(wrapper, 'right', 'aaa').find('.menu-shortcut').text()]).toStrictEqual(['Alt-Shift-←', 'Alt-Shift-→']);
    });
  });

  describe('views shared with everyone', () => {
    const mine = makeView('own', 'Mine', { query: 'name:mine' });
    const pageView = makeView('pv', 'Page view', { query: 'state:Running' });
    const single = makeView('sv', 'Single view', { query: 'name:single' });

    interface FakeConfig {
      metadata: { name: string, creationTimestamp: string };
      spec: Record<string, unknown>;
      canUpdate: boolean;
      canDelete: boolean;
      remove: jest.Mock;
    }

    interface SharedInternals extends TabsInternals {
      tabs: { id: string | null, shared?: boolean }[];
      shareView(tab: { id: string | null, name: string, view?: TableViewSaved, shared?: boolean }): void;
      unshareView(tab: { id: string | null, name: string, view?: TableViewSaved, shared?: boolean }): Promise<void>;
      setDefaultView(tab: { id: string | null, name: string, view?: TableViewSaved, isDefaultTab?: boolean }): void;
    }

    beforeAll(() => {
      Element.prototype.scrollIntoView = jest.fn();
      Element.prototype.scrollTo = jest.fn();
    });

    const config = (name: string, spec: Record<string, unknown>, canEdit: boolean): FakeConfig => ({
      metadata:  { name, creationTimestamp: '2026-01-01T00:00:00Z' },
      spec,
      canUpdate: canEdit,
      canDelete: canEdit,
      remove:    jest.fn().mockResolvedValue(undefined),
    });

    function createWrapper({
      admin = true, configs = null as FakeConfig[] | null, view = { ...EMPTY }, initialViewId = undefined as string | undefined,
      defaultViewId = null as string | null, failWrites = false, loaded = true, canCreate = null as boolean | null, order = null as string[] | null,
      attachTo = undefined as HTMLElement | undefined
    } = {}) {
      const all = configs || [
        config('page', {
          type: 'Page', page: 'test', views: [pageView], defaultViewId: 'pv'
        }, admin),
        config('single', {
          type: 'View', page: 'test', view: single
        }, admin),
      ];
      const saves: { spec: Record<string, unknown> }[] = [];
      const created: { metadata: unknown, spec: Record<string, unknown> }[] = [];
      const fromError = jest.fn();
      const growl = jest.fn();
      const written = order ? {
        views: [mine], defaultViewId, order
      } : { views: [mine], defaultViewId };
      const store = createStore({
        state: {
          stored:  { test: written } as Record<string, unknown>,
          configs: all,
          loaded,
        },
        getters: {
          'prefs/get':            (state) => (key: string) => (key === TABLE_VIEWS ? state.stored : undefined),
          'management/schemaFor': () => () => ({ collectionMethods: (canCreate ?? admin) ? ['GET', 'POST'] : ['GET'] }),
          'management/haveAll':   (state) => () => state.loaded,
          'management/all':       (state) => () => state.configs,
        },
        mutations: {
          write:   (state, value) => (state.stored = value),
          configs: (state, value) => (state.configs = value),
          loaded:  (state, value) => (state.loaded = value),
        },
        actions: {
          'prefs/set':          ({ commit }, { value }) => commit('write', value),
          'growl/success':      (_ctx: unknown, payload: unknown) => growl(payload),
          'growl/fromError':    (_ctx: unknown, payload: unknown) => fromError(payload),
          'management/findAll': jest.fn(),
          // Saved into the store, as the api's answer is
          'management/create':  ({ state, commit }, data: { metadata: { generateName: string }, spec: Record<string, unknown> }) => ({
            ...data,
            save: () => {
              if (failWrites) {
                return Promise.reject(new Error('denied'));
              }

              created.push(data);
              // Named by the api, from generateName
              commit('configs', state.configs.concat([config(`${ data.metadata.generateName }${ state.configs.length }`, data.spec, true)]));

              return Promise.resolve();
            },
          }),
          'management/clone': (_ctx: unknown, { resource }: { resource: FakeConfig }) => {
            const copy = { ...resource, spec: JSON.parse(JSON.stringify(resource.spec)) };

            return {
              ...copy,
              save: () => (failWrites ? Promise.reject(new Error('denied')) : Promise.resolve(saves.push(copy))),
            };
          },
        },
      });
      const wrapper = mount(TableViewTabs, {
        props: {
          view, resourceType: 'test', initialViewId
        },
        global:  { plugins: [store], stubs: { RcTabStrip: false } },
        shallow: true,
        attachTo,
      });

      type Entry = { views: TableViewSaved[], defaultViewId?: string, order?: string[] };
      const entry = () => savedViewsByType<Entry>(store.state.stored).test;

      return {
        wrapper, vm: wrapper.vm as unknown as SharedInternals, store, entry, saves, created, fromError, growl, configs: all
      };
    }

    const tabFor = (view: TableViewSaved, shared = false) => ({
      id: view.id, name: view.name, view, shared
    });

    it('should show the shared views after the table\'s own tab, marked, and the user\'s after them', () => {
      const { vm } = createWrapper({ defaultViewId: 'all' });

      expect(vm.tabs.map((tab) => [tab.id, !!tab.shared])).toStrictEqual([[null, false], ['pv', true], ['sv', true], ['own', false]]);
    });

    it('should mark only the shared views\' tabs, each by its own id', () => {
      const { wrapper } = createWrapper();

      expect(wrapper.findAll('[data-testid^="table-views-shared-"]').map((mark) => mark.attributes('data-testid'))).toStrictEqual([
        'table-views-shared-pv', 'table-views-shared-sv'
      ]);
    });

    it('should lead with the page\'s shared default when the user has none', () => {
      const { vm } = createWrapper();

      expect(vm.tabs[0].id).toBe('pv');
    });

    it('should open on the page\'s shared default when the shared views arrive after the list opened', async() => {
      const { wrapper, store } = createWrapper({ loaded: false });

      store.commit('loaded', true);
      await wrapper.vm.$nextTick();

      expect(wrapper.emitted<[TableViewState]>('update:view')?.pop()?.[0].query).toBe('state:Running');
    });

    it('should not move a list the user has already changed when the shared views arrive', async() => {
      const { wrapper, store } = createWrapper({ loaded: false, view: { ...EMPTY, query: 'name:typed' } });

      store.commit('loaded', true);
      await wrapper.vm.$nextTick();

      expect(wrapper.emitted('update:view')).toBeUndefined();
    });

    it('should not move the list when a shared default is set after the shared views were in', async() => {
      const { wrapper, store } = createWrapper({
        configs: [config('single', {
          type: 'View', page: 'test', view: single
        }, true)]
      });

      store.commit('configs', [
        config('page', {
          type: 'Page', page: 'test', views: [pageView], defaultViewId: 'pv'
        }, true),
        config('single', {
          type: 'View', page: 'test', view: single
        }, true),
      ]);
      await wrapper.vm.$nextTick();

      expect(wrapper.emitted('update:view')).toBeUndefined();
    });

    it('should keep `all` as the user\'s choice of the table\'s own tab over a shared default', () => {
      const { vm, entry } = createWrapper();

      vm.setDefaultView({
        id: null, name: 'All', isDefaultTab: true
      });

      expect(entry().defaultViewId).toBe('all');
      expect(vm.tabs[0].id).toBeNull();
    });

    describe('taken away by someone else', () => {
      const pageConfig = () => config('page', {
        type: 'Page', page: 'test', views: [pageView], defaultViewId: 'pv'
      }, false);
      const singleConfig = () => config('single', {
        type: 'View', page: 'test', view: single
      }, false);
      const shown: TableViewState = {
        ...EMPTY, query: 'name:single', columns: ['name'], columnOrder: ['name'], labelColumns: ['app'], groupBy: 'none', sort: 'name', sortDescending: true
      };
      const asItComes: TableViewState = {
        query: '', columns: null, columnOrder: null, labelColumns: [], groupBy: null, sort: null, sortDescending: false
      };
      const emitted = (wrapper: { emitted: (name: string) => unknown }) => ((wrapper.emitted('update:view') || []) as [TableViewState][]).map(([view]) => view);

      const asPageView = { ...asItComes, query: 'state:Running' };

      // The page's default is `pv`, so it is where the list goes, unless it is the view that went
      const gone: [string, string, FakeConfig[], string | null, TableViewState][] = [
        ['a View resource, to the page\'s default', 'sv', [pageConfig()], 'pv', asPageView],
        ['the page\'s default, to the table\'s own tab', 'pv', [singleConfig()], null, asItComes],
        ['every shared view, as they can\'t be read any more, to the table\'s own tab', 'sv', [], null, asItComes],
      ];

      it.each(gone)('should show the view the list opens on when it was %s', async(_, id, left, __, landing) => {
        const { wrapper, store } = createWrapper({
          admin: false, initialViewId: id, view: shown
        });

        store.commit('configs', left);
        await wrapper.vm.$nextTick();

        expect(emitted(wrapper)).toStrictEqual([landing]);
      });

      it.each(gone)('should put its tab in front, with no unsaved changes, when it was %s', async(_, id, left, landingId) => {
        const { wrapper, vm, store } = createWrapper({
          admin: false, initialViewId: id, view: shown
        });

        store.commit('configs', left);
        await wrapper.vm.$nextTick();
        await wrapper.setProps({ view: emitted(wrapper)[0] });

        expect(vm.selectedViewId).toBe(landingId);
        expect(vm.isDirty).toBe(false);
      });

      it.each(gone)('should leave the user where they are when it comes back, when it was %s', async(_, id, left, landingId, landing) => {
        const {
          wrapper, vm, store, configs
        } = createWrapper({
          admin: false, initialViewId: id, view: shown
        });

        store.commit('configs', left);
        await wrapper.vm.$nextTick();
        await wrapper.setProps({ view: emitted(wrapper)[0] });
        store.commit('configs', configs);
        await wrapper.vm.$nextTick();

        expect(vm.selectedViewId).toBe(landingId);
        expect(emitted(wrapper)).toStrictEqual([landing]);
      });

      it('should go to the user\'s own default over the page\'s', async() => {
        const { wrapper, vm, store } = createWrapper({
          admin: false, initialViewId: 'sv', view: shown, defaultViewId: 'own'
        });

        store.commit('configs', [pageConfig()]);
        await wrapper.vm.$nextTick();

        expect(emitted(wrapper)).toStrictEqual([{ ...asItComes, query: 'name:mine' }]);
        expect(vm.selectedViewId).toBe('own');
      });

      describe('telling a screen reader', () => {
        beforeEach(() => {
          (announce as jest.Mock).mockClear();
        });

        it('should say which view went and which one is shown', async() => {
          const { wrapper, store } = createWrapper({
            admin: false, initialViewId: 'sv', view: shown
          });

          store.commit('configs', [pageConfig()]);
          await wrapper.vm.$nextTick();

          expect(announce).toHaveBeenCalledWith('tableViews.tab.removed-{"name":"Single view","view":"Page view"}');
        });

        it('should say nothing when a view that is not in front goes', async() => {
          const { wrapper, store } = createWrapper({
            admin: false, initialViewId: 'own', view: { ...EMPTY, query: 'name:mine' }
          });

          store.commit('configs', [pageConfig()]);
          await wrapper.vm.$nextTick();

          expect(announce).not.toHaveBeenCalled();
        });
      });

      it('should not go to another view that holds the same config', async() => {
        const twin = config('twin', {
          type: 'View', page: 'test', view: makeView('twin', 'Twin', { query: 'name:single' })
        }, false);
        const { wrapper, store } = createWrapper({
          admin: false, initialViewId: 'sv', view: { ...EMPTY, query: 'name:single' }, configs: [singleConfig(), twin]
        });

        store.commit('configs', [twin]);
        await wrapper.vm.$nextTick();

        expect(emitted(wrapper)).toStrictEqual([asItComes]);
      });

      it('should bring back the changes held for the tab it goes to', async() => {
        const { wrapper, vm, store } = createWrapper({
          admin: false, view: { ...EMPTY, query: 'name:typed' }, configs: [singleConfig()]
        });

        vm.applyView(single);
        await wrapper.setProps({ view: emitted(wrapper)[0] });
        store.commit('configs', []);
        await wrapper.vm.$nextTick();

        expect(emitted(wrapper)[1]).toStrictEqual({ ...EMPTY, query: 'name:typed' });
      });

      it('should drop the changes held for it', async() => {
        const { wrapper, vm, store } = createWrapper({
          admin: false, initialViewId: 'sv', view: { ...EMPTY, query: 'name:edited' }
        });

        // Left and come back to, so its changes are held
        vm.applyView(mine);
        await wrapper.setProps({ view: { ...EMPTY, query: 'name:mine' } });
        vm.applyView(single);
        await wrapper.setProps({ view: { ...EMPTY, query: 'name:edited' } });
        store.commit('configs', [pageConfig()]);
        await wrapper.vm.$nextTick();

        expect(vm.drafts).toStrictEqual({});
      });

      it('should drop the changes held for it when it is not in front, so it comes back as saved', async() => {
        const {
          wrapper, vm, store, configs
        } = createWrapper({
          admin: false, initialViewId: 'sv', view: { ...EMPTY, query: 'name:edited' }
        });

        vm.applyView(mine);
        await wrapper.setProps({ view: { ...EMPTY, query: 'name:mine' } });
        store.commit('configs', [pageConfig()]);
        await wrapper.vm.$nextTick();
        store.commit('configs', configs);
        await wrapper.vm.$nextTick();

        expect(vm.drafts).toStrictEqual({});
      });

      it('should keep the changes held for the views still there', async() => {
        const { wrapper, vm, store } = createWrapper({
          admin: false, initialViewId: 'pv', view: { ...EMPTY, query: 'name:edited' }
        });

        vm.applyView(mine);
        await wrapper.setProps({ view: { ...EMPTY, query: 'name:mine' } });
        store.commit('configs', [pageConfig()]);
        await wrapper.vm.$nextTick();

        expect(Object.keys(vm.drafts)).toStrictEqual(['pv']);
      });

      it.each([
        ['another tab is in front', 'own', { ...EMPTY, query: 'name:mine' }],
        ['a filter was typed on the table\'s own tab', undefined, { ...EMPTY, query: 'name:typed' }],
      ])('should leave the table alone when %s', async(_, initialViewId, view) => {
        const { wrapper, store } = createWrapper({
          admin: false, initialViewId, view
        });

        store.commit('configs', [pageConfig()]);
        await wrapper.vm.$nextTick();

        expect(wrapper.emitted('update:view')).toBeUndefined();
      });

      it('should leave the table alone while another resource still holds the view', async() => {
        const { wrapper, store } = createWrapper({
          admin: false, initialViewId: 'sv', view: { ...EMPTY, query: 'name:single' }, configs: [singleConfig(), config('copy', { ...singleConfig().spec }, false)]
        });

        store.commit('configs', [config('copy', { ...singleConfig().spec }, false)]);
        await wrapper.vm.$nextTick();

        expect(wrapper.emitted('update:view')).toBeUndefined();
      });

      it('should still export the view its export was opened for', async() => {
        const { wrapper, vm, store } = createWrapper({
          admin: false, initialViewId: 'sv', view: { ...EMPTY, query: 'name:single' }
        });

        vm.openExport(tabFor(single, true));
        store.commit('configs', [pageConfig()]);
        await wrapper.vm.$nextTick();
        vm.doExport('csv');

        expect(wrapper.emitted('export')).toStrictEqual([[{
          format: 'csv', name: single.name, view: { ...EMPTY, query: 'name:single' }
        }]]);
      });

      it.each([
        ['take the focus to the tab it goes to when its tab had it', 'table-views-tab-sv', 'table-views-tab-pv'],
        ['leave the focus alone when it was elsewhere', 'table-views-tab-own', 'table-views-tab-own'],
      ])('should %s', async(_, focused, expected) => {
        const { wrapper, store } = createWrapper({
          admin: false, initialViewId: 'sv', view: { ...EMPTY, query: 'name:single' }, attachTo: document.body
        });

        (wrapper.find(`[data-testid="${ focused }"]`).element as HTMLElement).focus();
        store.commit('configs', [pageConfig()]);
        await wrapper.vm.$nextTick();
        await wrapper.vm.$nextTick();
        const testId = (document.activeElement as HTMLElement).dataset.testid;

        wrapper.unmount();

        expect(testId).toBe(expected);
      });
    });

    describe('for a user who can only read them', () => {
      it('should not save changes over a shared view', async() => {
        const { vm, saves } = createWrapper({
          admin: false, view: { ...EMPTY, query: 'name:changed' }, initialViewId: 'sv'
        });

        vm.saveChanges(tabFor(single, true));
        await Promise.resolve();

        expect(saves).toHaveLength(0);
        expect(vm.isDirty).toBe(true);
      });

      it('should not delete a shared view', async() => {
        const { vm, configs } = createWrapper({ admin: false });

        await vm.deleteView(single);

        expect(configs[1].remove).not.toHaveBeenCalled();
      });
    });

    describe('for an administrator', () => {
      it('should save changes over a shared view in its own resource', async() => {
        const { vm, saves } = createWrapper({ view: { ...EMPTY, query: 'name:changed' }, initialViewId: 'sv' });

        vm.saveChanges(tabFor(single, true));
        await new Promise((resolve) => setTimeout(resolve));

        expect(saves[0].spec.view).toStrictEqual({
          id: 'sv', name: 'Single view', query: 'name:changed', labelColumns: [], sortDescending: false
        });
      });

      it('should save changes over a view of the Page resource in its list', async() => {
        const { vm, saves } = createWrapper({ view: { ...EMPTY, query: 'name:changed' }, initialViewId: 'pv' });

        vm.saveChanges(tabFor(pageView, true));
        await new Promise((resolve) => setTimeout(resolve));

        expect((saves[0].spec.views as TableViewSaved[])[0].query).toBe('name:changed');
      });

      // Publish asks first, in a dialog of its own: confirming it is its `publish` event
      const askPublish = async(wrapper: ReturnType<typeof createWrapper>['wrapper'], vm: SharedInternals, view: TableViewSaved) => {
        vm.shareView(tabFor(view));
        await wrapper.vm.$nextTick();

        return wrapper.findComponent(TableViewPublishModal);
      };
      const flush = () => new Promise((resolve) => setTimeout(resolve));

      it('should share a view of the user\'s under its id, and keep its place', async() => {
        const {
          wrapper, vm, created, entry
        } = createWrapper({ defaultViewId: 'all' });
        const before = vm.tabs.map((tab) => tab.id || 'all');

        (await askPublish(wrapper, vm, mine)).vm.$emit('publish');
        await flush();

        expect(created[0]).toStrictEqual({
          type:     'ui.cattle.io.tableconfiguration',
          metadata: { generateName: 'view-' },
          spec:     {
            type: 'View',
            page: 'test',
            view: {
              id: 'own', name: 'Mine', query: 'name:mine', labelColumns: []
            }
          },
        });
        expect(entry().order).toStrictEqual(before);
      });

      it('should ask before publishing, and publish nothing until confirmed', async() => {
        const { wrapper, vm, created } = createWrapper();

        expect((await askPublish(wrapper, vm, mine)).exists()).toBe(true);
        expect(created).toHaveLength(0);
      });

      it.each([
        ['a filter', 'name:mine', true],
        ['no filter', '', false],
      ])('should say whether a view with %s gives its filter away', async(_, query, hasFilter) => {
        const { wrapper, vm } = createWrapper();

        expect((await askPublish(wrapper, vm, { ...mine, query })).props('hasFilter')).toBe(hasFilter);
      });

      it('should keep the user\'s view when sharing it fails', async() => {
        const {
          wrapper, vm, entry, fromError
        } = createWrapper({ failWrites: true });

        (await askPublish(wrapper, vm, mine)).vm.$emit('publish');
        await flush();

        expect(entry().views.map((v) => v.id)).toStrictEqual(['own']);
        expect(fromError).toHaveBeenCalledWith(expect.objectContaining({ err: expect.any(Error) }));
      });

      it('should offer to put a deleted View resource back, and create it again under its id', async() => {
        const { vm, created, growl } = createWrapper();

        await vm.deleteView(single);
        await growl.mock.calls[0][0].action.run();

        expect(created[0]).toStrictEqual(expect.objectContaining({
          metadata: { generateName: 'view-' },
          spec:     expect.objectContaining({ type: 'View', view: expect.objectContaining({ id: 'sv' }) })
        }));
      });

      it('should put a view of the Page resource back in its place, with the default it was', async() => {
        const {
          vm, saves, growl, store
        } = createWrapper({ defaultViewId: 'all' });

        await vm.deleteView(pageView);

        // The cluster's answer: the page as saved without it
        store.commit('configs', [
          config('page', {
            type: 'Page', page: 'test', views: []
          }, true),
          config('single', {
            type: 'View', page: 'test', view: single
          }, true),
        ]);
        await growl.mock.calls[0][0].action.run();

        expect(saves[0].spec.views).toStrictEqual([]);
        expect(saves[0].spec.defaultViewId).toBeUndefined();
        expect(saves[1].spec).toStrictEqual(expect.objectContaining({
          views: [{
            id: 'pv', name: 'Page view', query: 'state:Running', labelColumns: []
          }],
          defaultViewId: 'pv',
        }));
      });

      it('should not offer the undo to a user who can delete a View resource but not create one', async() => {
        const { vm, growl, configs } = createWrapper({ canCreate: false });

        await vm.deleteView(single);

        expect(configs[1].remove).toHaveBeenCalledWith();
        expect(growl.mock.calls[0][0].action).toBeUndefined();
      });

      it('should put a view of the user\'s own back in its place in their order', async() => {
        const { vm, growl, entry } = createWrapper({ order: ['all', 'own', 'pv', 'sv'] });

        await vm.deleteView(mine);

        expect(entry().order).toStrictEqual(['all', 'pv', 'sv']);

        await growl.mock.calls[0][0].action.run();

        expect(entry().order).toStrictEqual(['all', 'own', 'pv', 'sv']);
      });

      it('should delete a shared view for everyone, leaving the user\'s views alone', async() => {
        const { vm, configs, entry } = createWrapper();

        await vm.deleteView(single);

        expect(configs[1].remove).toHaveBeenCalledWith();
        expect(entry().views.map((v) => v.id)).toStrictEqual(['own']);
      });

      it('should go straight to the default view when they delete the shared view in front, when its removal is heard of first', async() => {
        const {
          wrapper, vm, store, configs
        } = createWrapper({ initialViewId: 'sv', view: { ...EMPTY, query: 'name:single' } });
        const [pageConfig, singleConfig] = configs;

        singleConfig.remove.mockImplementation(async() => {
          store.commit('configs', [pageConfig]);
          await wrapper.vm.$nextTick();
        });
        await vm.deleteView(single);

        expect((wrapper.emitted('update:view') as [TableViewState][]).map(([view]) => view.query)).toStrictEqual(['state:Running']);
      });

      it('should take the focus to the tab the list goes to when they delete the view in front', async() => {
        const { wrapper, vm } = createWrapper({
          initialViewId: 'sv', view: { ...EMPTY, query: 'name:single' }, attachTo: document.body
        });

        (wrapper.find('[data-testid="table-views-tab-sv"]').element as HTMLElement).focus();
        await vm.deleteView(single);
        await wrapper.vm.$nextTick();
        const testId = (document.activeElement as HTMLElement).dataset.testid;

        wrapper.unmount();

        expect(testId).toBe('table-views-tab-pv');
      });

      it('should tell a screen reader when someone else deleted the view first', async() => {
        const {
          wrapper, vm, store, configs
        } = createWrapper({ initialViewId: 'sv', view: { ...EMPTY, query: 'name:single' } });
        const [pageConfig, singleConfig] = configs;

        (announce as jest.Mock).mockClear();
        singleConfig.remove.mockImplementation(async() => {
          store.commit('configs', [pageConfig]);
          await wrapper.vm.$nextTick();
          throw new Error('not found');
        });
        await vm.deleteView(single);

        expect(announce).toHaveBeenCalledWith('tableViews.tab.removed-{"name":"Single view","view":"Page view"}');
      });

      it('should leave the telling to the deleted message when their own delete works', async() => {
        const { vm } = createWrapper({ initialViewId: 'sv', view: { ...EMPTY, query: 'name:single' } });

        (announce as jest.Mock).mockClear();
        await vm.deleteView(single);

        expect(announce).not.toHaveBeenCalled();
      });

      it('should take the focus to the tab the list goes to when someone else deleted the view first', async() => {
        const {
          wrapper, vm, store, configs
        } = createWrapper({
          initialViewId: 'sv', view: { ...EMPTY, query: 'name:single' }, attachTo: document.body
        });
        const [pageConfig, singleConfig] = configs;

        (wrapper.find('[data-testid="table-views-tab-sv"]').element as HTMLElement).focus();
        singleConfig.remove.mockImplementation(async() => {
          store.commit('configs', [pageConfig]);
          await wrapper.vm.$nextTick();
          throw new Error('not found');
        });
        await vm.deleteView(single);
        await wrapper.vm.$nextTick();
        const testId = (document.activeElement as HTMLElement).dataset.testid;

        wrapper.unmount();

        expect(testId).toBe('table-views-tab-pv');
      });

      it('should go to the table\'s own tab when they delete the page\'s default in front, before the change is heard of', async() => {
        const { wrapper, vm } = createWrapper({ initialViewId: 'pv', view: { ...EMPTY, query: 'state:Running' } });

        await vm.deleteView(pageView);

        expect((wrapper.emitted('update:view') as [TableViewState][]).map(([view]) => view.query)).toStrictEqual(['']);
        expect(vm.selectedViewId).toBeNull();
      });

      it('should go to the default view when someone else deletes the view first', async() => {
        const {
          wrapper, vm, store, configs, fromError
        } = createWrapper({ initialViewId: 'sv', view: { ...EMPTY, query: 'name:single' } });
        const [pageConfig, singleConfig] = configs;

        singleConfig.remove.mockImplementation(async() => {
          store.commit('configs', [pageConfig]);
          await wrapper.vm.$nextTick();
          throw new Error('not found');
        });
        await vm.deleteView(single);

        expect((wrapper.emitted('update:view') as [TableViewState][]).map(([view]) => view.query)).toStrictEqual(['state:Running']);
        expect(fromError).toHaveBeenCalledWith(expect.objectContaining({ err: expect.any(Error) }));
      });

      it('should keep a view they publish or stop sharing in front', async() => {
        const {
          wrapper, vm, store, configs
        } = createWrapper({ initialViewId: 'own', view: { ...EMPTY, query: 'name:mine' } });

        (await askPublish(wrapper, vm, mine)).vm.$emit('publish');
        await new Promise((resolve) => setTimeout(resolve));
        await vm.unshareView(tabFor(mine, true));
        store.commit('configs', configs);
        await wrapper.vm.$nextTick();

        expect(vm.selectedViewId).toBe('own');
        expect(wrapper.emitted('update:view')).toBeUndefined();
      });

      it('should stop sharing a view by making it the user\'s first, in its place, then deleting its resource', async() => {
        const { vm, configs, entry } = createWrapper();

        await vm.unshareView(tabFor(single, true));

        expect(entry().views.map((v) => v.id)).toStrictEqual(['sv', 'own']);
        expect(configs[1].remove).toHaveBeenCalledWith();
      });

      it('should stop sharing a view published twice, eg from two browser tabs, by deleting both its resources', async() => {
        const twice = config('single-copy', {
          type: 'View', page: 'test', view: single
        }, true);
        const elsewhere = config('other-page', {
          type: 'View', page: 'other', view: single
        }, true);
        const { vm, configs } = createWrapper({
          configs: [
            config('page', {
              type: 'Page', page: 'test', views: [pageView], defaultViewId: 'pv'
            }, true),
            config('single', {
              type: 'View', page: 'test', view: single
            }, true),
            twice,
            elsewhere,
          ]
        });

        await vm.unshareView(tabFor(single, true));

        expect(configs[1].remove).toHaveBeenCalledWith();
        expect(twice.remove).toHaveBeenCalledWith();
        expect(elsewhere.remove).not.toHaveBeenCalled();
      });

      it('should give the view back to everyone when deleting its resource fails', async() => {
        const { vm, configs, entry } = createWrapper();

        configs[1].remove.mockRejectedValue(new Error('denied'));
        await vm.unshareView(tabFor(single, true));

        expect(entry().views.map((v) => v.id)).toStrictEqual(['own']);
      });
    });
  });
});

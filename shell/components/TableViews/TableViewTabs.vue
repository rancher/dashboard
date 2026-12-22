<script setup lang="ts">
/**
 * The saved view tabs above a resource table: one per saved view, plus the table's own tab. The
 * applied view lives in the `view` prop; the filter and View menu below are TableViewControls
 */
import {
  computed, nextTick, onBeforeUnmount, onMounted, ref, watch
} from 'vue';
import type { ComponentPublicInstance } from 'vue';
import { useStore } from 'vuex';

import TableViewExportModal from '@shell/components/TableViews/TableViewExportModal.vue';
import TableViewShareModal from '@shell/components/TableViews/TableViewShareModal.vue';
import TableViewPublishModal from '@shell/components/TableViews/TableViewPublishModal.vue';
import { useI18n } from '@shell/composables/useI18n';
import { useSavedTableViews } from '@shell/composables/useSavedTableViews';
import { useGlobalTableViews } from '@shell/composables/useGlobalTableViews';
import { isMac, shortcutLabel } from '@shell/utils/platform';
import { shareTableView, sharedTableKey } from '@shell/utils/table-views/share';
import type { SharedTableView } from '@shell/utils/table-views/share';
import { registerTableViewShortcuts } from '@shell/utils/table-views/shortcuts';
import { announce } from '@shell/utils/aria-announce';
import type { TableViewShortcutAction } from '@shell/utils/table-views/shortcuts';
import { randomStr } from '@shell/utils/string';
import { isViewDirty, isViewModified, persistenceIdOf, selectedViewIdFor } from '@shell/utils/table-views/views';
import { TABLE_VIEWS } from '@shell/store/prefs';
import { ALL_TAB_KEY, defaultViewIdFor, tabOrderFor } from '@shell/utils/table-views/global';
import type { TableViewSaved, TableViewState } from '@shell/types/table-views';
import { RcDropdown, RcDropdownItem, RcDropdownSeparator, RcDropdownTrigger } from '@components/RcDropdown';
import { RcTabStrip } from '@components/RcTabStrip';
import type { RcTabStripApi } from '@components/RcTabStrip';


/** Longer than a growl's usual 5s: it is the only way back */
const UNDO_TIMEOUT = 10000;

interface Tab {
  id: string | null;
  name: string;
  view?: TableViewSaved;
  isDefaultTab?: boolean;
  /** Shared with everyone rather than the user's own */
  shared?: boolean;
}

/** The table's own tab has no id, and null also means "nothing" */
function tabKey(tab: { id?: string | null }) {
  return tab.id || ALL_TAB_KEY;
}

const props = withDefaults(defineProps<{
  view: TableViewState,
  /** query -> rows matched, counted by the table rather than read off the rows on screen */
  viewCounts?: Record<string, number | null>,
  matchCount?: number,
  resourceType?: string,
  /** A page keeping views of its own for the type - see useSavedTableViews */
  tableViewsPage?: string | null,
  /** The saved view the list opened on - see the mixin's openedViewId */
  initialViewId?: string,
}>(), {
  viewCounts:     () => ({}),
  matchCount:     0,
  resourceType:   '',
  tableViewsPage: null,
});

const emit = defineEmits<{
  'update:view': [view: TableViewState],
  export: [args: { format: string, name: string, view?: TableViewState }],
  'tab-queries': [queries: string[]],
}>();

const store = useStore();

const { t } = useI18n(store);

const {
  globalViews, sharedViews, loaded: sharedLoaded, canShare, isShared, canEdit: canEditShared, canRemove: canRemoveShared,
  share, update: updateShared, remove: removeShared
} = useGlobalTableViews(() => props.resourceType, () => props.tableViewsPage);

const {
  savedViews, defaultViewId: ownDefaultViewId, allTabIndex, tabOrder, persistAll, persist, unusedViewName
} = useSavedTableViews(() => props.resourceType, () => props.tableViewsPage, () => sharedViews.value);

/** The user's views, less any that is now shared with everyone */
const ownViews = computed(() => savedViews.value.filter((view) => !isShared(view.id)));

/** Every view the strip shows: shared, then the user's */
const allViews = computed(() => sharedViews.value.concat(ownViews.value));

/** The view the list opens on: the user's choice, else the page's shared default */
const defaultViewId = computed(() => defaultViewIdFor(ownDefaultViewId.value, globalViews.value, allViews.value.map((view) => view.id)));

/** The table a shared view is for - see sharedTableKey */
const tableKey = computed(() => sharedTableKey(props.resourceType, props.tableViewsPage));

const root = ref<HTMLElement | null>(null);

const strip = ref<RcTabStripApi | null>(null);

/** A function ref, as there is one per tab */
const tabCarets = new Map<string, Element | ComponentPublicInstance>();

const keepRef = <T, >(map: Map<string, T>, key: string, el: T | null) => {
  if (el) {
    map.set(key, el);
  } else {
    map.delete(key);
  }
};

/**
 * `undefined` if nothing is picked yet, `null` for the table's own tab, else a saved view's id. The
 * first two must differ, or a saved view holding the same config would be matched instead
 */
const pickedViewId = ref<string | null | undefined>(props.initialViewId);

/** Unsaved edits per tab, kept while the page is open so leaving a tab doesn't lose them */
const drafts = ref<Record<string, TableViewState>>({});

/**
 * An export: the tab's name, its row count (null if unknown) and, for a tab not on screen, its view.
 * A share: the tab's view as text. An import: the saved view it replaces the settings of, or null
 * from the table's own tab, which can't be changed: a new view is added to take it
 */
const modal = ref<
  { kind: 'export', name: string, count: number | null, view?: TableViewState } |
  { kind: 'share', text: string, hasFilter: boolean } |
  { kind: 'import', tabId: string | null } |
  { kind: 'publish', view: TableViewSaved } |
  null
>(null);

const renamingId = ref<string | null>(null);

const renameDraft = ref('');

const openTabMenuId = ref<string | null>(null);

const shortcuts = computed(() => {
  const modifier = isMac ? '⌘' : 'Ctrl';

  return {
    save:      shortcutLabel([modifier, 'S']),
    saveAsNew: shortcutLabel([modifier, 'Shift', 'S']),
    duplicate: shortcutLabel([modifier, 'D']),
    // On the focused tab, not the page
    moveLeft:  shortcutLabel([isMac ? '⌥' : 'Alt', 'Shift', '←']),
    moveRight: shortcutLabel([isMac ? '⌥' : 'Alt', 'Shift', '→']),
  };
});

/** The saved strip: the view the list opens on leads, then the table's own tab and the other views */
const tabs = computed<Tab[]>(() => {
  const byKey: Record<string, Tab> = {
    [ALL_TAB_KEY]: {
      id: null, name: t('tableViews.tabs.all'), isDefaultTab: true
    }
  };

  allViews.value.forEach((view) => {
    byKey[view.id] = {
      id: view.id, name: view.name, view, shared: isShared(view.id)
    };
  });

  const order = tabOrderFor({
    personal: savedViews.value, personalAllIndex: allTabIndex.value, global: globalViews.value, order: tabOrder.value
  });
  const tabs: Tab[] = order.map((key) => byKey[key]).filter(Boolean);

  // With no default set, the table's own tab leads
  const lead = tabs.findIndex((tab) => (defaultViewId.value ? tab.view?.id === defaultViewId.value : tab.isDefaultTab));

  if (lead <= 0) {
    return tabs;
  }

  return [tabs[lead]].concat(tabs.filter((_, i) => i !== lead));
});

/** The tab the list opens on can't be dragged out of the front, nor anything dropped before it */
const LOCKED_TAB_COUNT = 1;

const selectedViewId = computed(() => selectedViewIdFor(allViews.value, props.view, pickedViewId.value));

const tabOf = (key: string) => tabs.value.find((tab) => tabKey(tab) === key);

const isDirty = computed(() => isViewDirty(allViews.value, props.view, pickedViewId.value));


const draftKey = (id: string | null | undefined) => id || '__default';

/**
 * What a tab is filtering by: the box for the tab on screen, else its held edits or saved query.
 * Counts are looked up by query, so they survive the list fetching a page
 */
const tabQuery = (tab: Tab) => {
  if (tab.id === selectedViewId.value) {
    return props.view.query || '';
  }

  const draft = drafts.value[draftKey(tab.id)];

  return (draft ? draft.query : tab.view?.query) || '';
};

const tabQueries = computed(() => Array.from(new Set(tabs.value.map((tab) => tabQuery(tab)))));

const tabCount = (tab: Tab) => props.viewCounts[tabQuery(tab)];

const tabLabel = (tab: Tab) => {
  const count = tabCount(tab);

  // undefined: not counted yet. null: the api wouldn't say
  return count === undefined || count === null ? tab.name : t('tableViews.tabs.count', { name: tab.name, count });
};

const isTabDirty = (tab: Tab) => {
  if (tab.id === selectedViewId.value) {
    return isDirty.value;
  }

  return !!drafts.value[draftKey(tab.id)];
};

/** Compared by table masthead, so a second table on the page keeps its own shortcuts */
const ownsTarget = (target: EventTarget | null) => {
  // The root is a fragment (the modal is beside the tabs), so it has a ref of its own
  const el = root.value;

  if (!el?.closest || !(target instanceof Element)) {
    return false;
  }

  // The rows count as the list too; the masthead is the fallback outside table views layout
  const listOf = (node: Element) => node.closest('.has-table-views') || node.closest('.fixed-header-actions');
  const mine = listOf(el);

  return !!mine && listOf(target) === mine;
};

/** The strip names a tab by its key; its slots get the tab back as `source` */
const stripTabs = computed(() => tabs.value.map((tab) => ({
  id:     tabKey(tab),
  label:  tabLabel(tab),
  testid: tab.isDefaultTab ? 'table-views-tab-all' : `table-views-tab-${ tab.id }`,
  source: tab,
})));

/** A component, so its element is one step down */
const tabCaret = (key: string) => {
  const cmp = tabCarets.get(key);

  return cmp instanceof Element ? cmp : cmp?.$el;
};

/** The menu is positioned against its tab, so it closes when the tab moves */
const closeTabMenus = () => {
  openTabMenuId.value = null;
};

/**
 * The user's order, as their views' order and the table's own tab's place among them; and, once
 * there are shared views, as every tab's key
 */
const persistOrder = (order: string[], own: TableViewSaved[] = ownViews.value) => {
  const byId: Record<string, TableViewSaved> = {};

  own.forEach((view) => {
    byId[view.id] = view;
  });

  const ordered = order.map((key) => byId[key]).filter(Boolean);
  const allIndex = order.slice(0, order.indexOf(ALL_TAB_KEY)).filter((key) => byId[key]).length;
  // Any the order doesn't name yet go last
  const rest = own.filter((view) => !order.includes(view.id));

  persistAll(ordered.concat(rest), ownDefaultViewId.value, allIndex, sharedViews.value.length || tabOrder.value ? order : undefined);
};

const forgetDraft = (id: string | null | undefined) => {
  const key = draftKey(id);

  if (!drafts.value[key]) {
    return;
  }

  const rest = { ...drafts.value };

  delete rest[key];
  drafts.value = rest;
};

const rememberDraft = (id: string | null | undefined) => {
  const key = draftKey(id);

  if (isDirty.value) {
    drafts.value = { ...drafts.value, [key]: { ...props.view } };

    return;
  }

  forgetDraft(id);
};

/** The state a saved view applies, or the table's own tab's - always the table as it comes - for none */
const viewStateOf = (saved?: Partial<TableViewState> | null): TableViewState => ({
  query:          saved?.query || '',
  columns:        saved?.columns || null,
  columnOrder:    saved?.columnOrder || null,
  labelColumns:   saved?.labelColumns || [],
  groupBy:        saved?.groupBy || null,
  sort:           saved?.sort || null,
  sortDescending: saved?.sortDescending || false,
});

/**
 * @param saved the view to show, or null for the table's own tab
 * @param useDraft bring back unsaved edits left on the tab; off when putting it back as saved
 */
const applyView = (saved: TableViewSaved | null, useDraft = true) => {
  const from = selectedViewId.value;
  const to = saved?.id || null;
  const moving = from !== to;

  // Clicking the tab already on screen doesn't throw its edits away
  if (!moving && useDraft) {
    pickedViewId.value = to;

    return;
  }

  // Before the pick moves: unsaved changes are measured against the tab being left
  if (moving) {
    rememberDraft(from);
  }

  pickedViewId.value = to;

  const draft = useDraft ? drafts.value[draftKey(to)] : null;

  if (draft) {
    emit('update:view', { ...draft });

    return;
  }

  emit('update:view', viewStateOf(saved));
};

/** The tab in front of the user */
const selectedTab = () => (tabs.value || []).find((tab) => tab.id === selectedViewId.value);

/** A tab's state as it stands: what is on screen for the tab in front, its held edits for the rest */
const tabState = (tab: Tab): TableViewState => {
  if (tab.id === selectedViewId.value) {
    return { ...props.view };
  }

  return drafts.value[draftKey(tab.id)] || viewStateOf(tab.view);
};

/** Put a tab in front as it was left, without keeping anything for the one it replaces */
const showTab = (tab?: Tab) => {
  const id = tab?.id || null;
  const draft = drafts.value[draftKey(id)];

  pickedViewId.value = id;
  emit('update:view', draft ? { ...draft } : viewStateOf(tab?.view));
};

// The menu's actions are for the tab it was opened on, which need not be the one in front
const discardChanges = (tab = selectedTab()) => {
  if (!tab) {
    return;
  }

  forgetDraft(tab.id);

  if (tab.id === selectedViewId.value) {
    applyView(tab.view || null, false);
  }
};

/**
 * Focus a view's tab and bring it into sight. `toEnd` runs the strip to its end, where a new tab is
 * before the strip has laid it out
 */
const focusTab = (id: string | null, toEnd = false) => {
  strip.value?.focusTab(tabKey({ id }), { toEnd });
};

/** The view this user is deleting, which moves the list itself */
let deletingId: string | null = null;

/** The tab the list opens on once `goneId` has gone: the user's default, else the page's, else its own */
const defaultTabWithout = (goneId: string) => {
  const id = defaultViewIdFor(ownDefaultViewId.value, globalViews.value, allViews.value.map((view) => view.id).filter((viewId) => viewId !== goneId));

  return (tabs.value || []).find((tab) => tab.id === id);
};

/**
 * Someone else can take a view away: deleted, unpublished or no longer readable. Its held edits go with
 * it. In front, what it put on the table goes too, for the tab the list opens on, and so does the pick,
 * or its return would move the user back. `before` are the views as they were, to name the one that went
 */
const leaveGoneView = (before: TableViewSaved[] = []) => {
  const ids = new Set(allViews.value.map((view) => view.id));
  const id = pickedViewId.value;

  Object.keys(drafts.value).filter((key) => key !== draftKey(null) && !ids.has(key)).forEach(forgetDraft);

  if (!id || id === deletingId || ids.has(id)) {
    return;
  }

  // An export open on it is still of it, not of the tab taking its place
  if (modal.value?.kind === 'export' && !modal.value.view) {
    modal.value = { ...modal.value, view: { ...props.view } };
  }

  const hadFocus = strip.value?.wrapEl(id)?.contains(document.activeElement);
  const landing = defaultTabWithout(id);
  const name = before.find((view) => view.id === id)?.name;

  showTab(landing);

  if (hadFocus) {
    focusTab(landing?.id || null);
  }

  // The list changed without the user doing anything, so a screen reader is told why
  if (name) {
    announce(t('tableViews.tab.removed', { name, view: landing?.name || t('tableViews.tabs.all') }, true));
  }
};

const openRename = (saved?: { id?: string, name?: string } | null) => {
  if (!saved?.id) {
    return;
  }

  // The strip focuses the field once it is there
  renamingId.value = saved.id;
  renameDraft.value = saved.name || '';
};

const nextNewViewName = () => unusedViewName(t('tableViews.tab.newViewName'), 1);

const duplicateView = (saved: Omit<TableViewSaved, 'id'>) => {
  const name = unusedViewName(`${ saved.name } ${ t('tableViews.tab.copySuffix') }`, 2);
  const copy = {
    ...saved, id: randomStr(8), name
  };

  persist(savedViews.value.concat([copy]));
  applyView(copy);
  focusTab(copy.id, true);
  nextTick(() => openRename(copy));
};

/**
 * Saves the tab with its unsaved changes as a new view, landing like a copy: in front, its name
 * open for typing. The changes go with it, so the tab they were copied from is left as saved
 */
const openSaveAsNew = (tab = selectedTab()) => {
  if (!tab || (!isTabDirty(tab) && pickedViewId.value === undefined)) {
    return;
  }

  duplicateView({ ...viewStateOf(tabState(tab)), name: tab.name });
  forgetDraft(tab.id);
};

const saveChanges = (tab = selectedTab()) => {
  // The table's own tab can't be saved over; keeping its changes is Save as New, not this
  if (!tab?.view || !isTabDirty(tab)) {
    return;
  }

  const state = viewStateOf(tabState(tab));

  if (tab.shared) {
    // Not the user's to change: Save as New keeps the changes as a view of their own
    if (canEditShared(tab.id)) {
      updateShared(tab.view.id, state).then((saved) => saved && forgetDraft(tab.id));
    }

    return;
  }

  persist(savedViews.value.map((v) => (v.id === tab.view?.id ? { ...v, ...state } : v)));
  forgetDraft(tab.id);
};

/** Saved straight away with the table's defaults, and renamed once it is worth naming */
const addView = (): TableViewSaved => {
  const view: TableViewSaved = {
    ...viewStateOf(), id: randomStr(8), name: nextNewViewName()
  };

  persist(savedViews.value.concat([view]));
  applyView(view);
  focusTab(view.id, true);

  return view;
};

/** Clicking a tab, or arrowing to it, picks its view */
const selectTab = (key: string) => {
  const tab = tabOf(key);

  if (tab) {
    applyView(tab.view || null);
  }
};

/**
 * The chevron is out of the tab sequence, so the down arrow opens the menu. Flagged as a key press
 * first, so the menu focuses its first row
 */
const openTabMenu = (key: string) => {
  const caret = tabCaret(key);

  if (!caret) {
    return;
  }

  caret.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  caret.click();
};

/**
 * The chevron takes focus back on close, but it answers no arrows - return it to the tab, unless a
 * click has moved focus elsewhere
 */
const onTabMenuToggle = (tab: Tab, open: boolean, returnFocus: () => void) => {
  openTabMenuId.value = open ? tabKey(tab) : null;

  if (!open) {
    returnFocus();
  }
};

const commitRename = () => {
  const id = renamingId.value;
  const name = (renameDraft.value || '').trim();
  const saved = allViews.value.find((v) => v.id === id);

  renamingId.value = null;
  renameDraft.value = '';

  if (!name || !saved || name === saved.name) {
    return;
  }

  if (isShared(saved.id)) {
    if (canEditShared(saved.id)) {
      updateShared(saved.id, { name });
    }

    return;
  }

  persist(savedViews.value.map((v) => (v.id === id ? { ...v, name } : v)));
};

const cancelRename = () => {
  renamingId.value = null;
  renameDraft.value = '';
};

const openExport = (tab: Tab) => {
  // The tab on screen is exported as it stands; another as it would open, with any held edits
  if (tab.id === selectedViewId.value) {
    modal.value = {
      kind: 'export', name: tab.name, count: props.matchCount
    };

    return;
  }

  const draft = drafts.value[draftKey(tab.id)];
  const saved = tab.view;
  const count = tabCount(tab);

  modal.value = {
    kind:  'export',
    name:  tab.name,
    count: typeof count === 'number' ? count : null,
    view:  draft ? { ...draft } : viewStateOf(saved),
  };
};

const openShare = (tab: Tab) => {
  // The tab on screen as it stands, another with any edits held for it
  const view: SharedTableView = { ...viewStateOf(tabState(tab)), name: tab.name };

  modal.value = {
    kind: 'share', text: shareTableView(tableKey.value, view, persistenceIdOf(store.getters['prefs/get'](TABLE_VIEWS))), hasFilter: !!view.query
  };
};

const openImport = (tab: Tab) => {
  modal.value = { kind: 'import', tabId: tab.id };
};

const closeModal = () => {
  modal.value = null;
};

const publishFromModal = () => {
  if (modal.value?.kind === 'publish') {
    publish(modal.value.view);
  }
};

/** The dialogs are only there while open */
const modalFrame = { show: true, onClose: closeModal };

/** The table's own tab included: copying it is how to start a view from the table as it comes */
const duplicateTab = (tab: Tab) => {
  duplicateView(tab.view || { ...viewStateOf(), name: t('tableViews.tabs.all') });
};

/**
 * The table as it comes - no filter, its own grouping, columns and sort - on the tab the menu was
 * opened on, as changes to save or discard
 */
const resetTab = (tab: Tab) => {
  const reset = viewStateOf();

  if (tab.id === selectedViewId.value) {
    // Pinned, or a view matched by its config would give way to the table's own tab
    pickedViewId.value = tab.id;
    emit('update:view', reset);

    return;
  }

  if (isViewModified(viewStateOf(tab.view))) {
    drafts.value = { ...drafts.value, [draftKey(tab.id)]: reset };
  } else {
    forgetDraft(tab.id);
  }
};

const duplicateCurrent = () => {
  const tab = tabs.value.find((candidate) => candidate.id === selectedViewId.value);

  if (tab) {
    duplicateTab(tab);
  }
};

/** Picking the table's own tab is how to go back to no default */
const setDefaultView = (tab: Tab) => {
  // Over a page's shared default, the table's own tab is a choice to keep
  const ownTab = globalViews.value.defaultViewId ? ALL_TAB_KEY : null;

  persistAll(savedViews.value, tab.isDefaultTab ? ownTab : tab.view?.id || null);

  // The tab just moved to the front, so scroll there and flash it to say why the strip moved
  const key = tabKey(tab.isDefaultTab ? { id: null } : { id: tab.view?.id });

  nextTick(() => strip.value?.flash(key));
};

const isDefaultTab = (tab: Tab) => (tab.isDefaultTab ? !defaultViewId.value : defaultViewId.value === tab.view?.id);

/**
 * Deleted at once and offered back, rather than confirmed first. Undo restores its place, default
 * and held edits too
 */
const deleteView = async(saved?: TableViewSaved) => {
  if (!saved) {
    return;
  }

  const shared = isShared(saved.id);

  if (shared && !canRemoveShared(saved.id)) {
    return;
  }

  const wasSelected = selectedViewId.value === saved.id;
  const wasDefault = ownDefaultViewId.value === saved.id;
  const at = savedViews.value.findIndex((v) => v.id === saved.id);
  // The table's own tab is placed among the views by how many come before it, one fewer once this goes
  const beforeAll = at >= 0 && at < allTabIndex.value;
  // Its place in the user's order, which deleting it takes out
  const orderBefore = tabOrder.value;
  const draft = drafts.value[draftKey(saved.id)];
  // Taken before the view goes: the tab to its left, or to its right when it was the first
  const list = tabs.value || [];
  const index = list.findIndex((tab) => tab.id === saved.id);
  const neighbour = list[index > 0 ? index - 1 : index + 1];

  // Gone for everyone, so only once the cluster agrees
  deletingId = saved.id;

  const removed = shared ? await removeShared(saved.id) : null;

  deletingId = null;

  if (removed && !removed.ok) {
    // It can fail because someone else deleted it first. Its tab, and the focus with it, can be gone already
    leaveGoneView([saved]);

    if (wasSelected && pickedViewId.value !== saved.id) {
      focusTab(selectedViewId.value);
    }

    return;
  }

  const undoShared = removed?.undo;

  // Its edits go with it, so nothing of it is left on screen for the tab taking its place
  forgetDraft(saved.id);

  if (!shared) {
    persistAll(savedViews.value.filter((v) => v.id !== saved.id), ownDefaultViewId.value, allTabIndex.value - (beforeAll ? 1 : 0));
  }

  if (wasSelected) {
    const landing = defaultTabWithout(saved.id);

    showTab(landing);
    focusTab(landing?.id || null);
  } else if (neighbour) {
    focusTab(neighbour.id);
  }

  const growl = {
    title:   t('tableViews.tab.deleted'),
    // Raw, since the growl renders text: escaped, the quotes would show as `&quot;`
    message: t(shared ? 'tableViews.tab.deletedSharedMessage' : 'tableViews.tab.deletedMessage', { name: saved.name }, true),
  };

  // A shared view comes back only for a user allowed to put it back
  if (shared && !undoShared) {
    store.dispatch('growl/success', growl);

    return;
  }

  // The undo only lives on the growl: the notification centre stores a copy, and a callback can't
  // be stored
  store.dispatch('growl/success', {
    ...growl,
    timeout: UNDO_TIMEOUT,
    action:  {
      label: t('tableViews.tab.undo'),
      run:   async() => {
        // Back under its id, so it comes back to its place in everyone's order
        if (undoShared) {
          if (!await undoShared()) {
            return;
          }
        } else {
          const views = [...savedViews.value];
          const back = Math.min(Math.max(at, 0), views.length);
          // All may have been moved since: it shifts when the view comes back before it, or at its place
          // when it was before it then
          const allNow = allTabIndex.value;
          const allShifts = back < allNow || (back === allNow && beforeAll);

          views.splice(back, 0, saved);
          persistAll(views, wasDefault ? saved.id : ownDefaultViewId.value, allNow + (allShifts ? 1 : 0), orderBefore || undefined);
        }

        if (draft) {
          drafts.value = { ...drafts.value, [draftKey(saved.id)]: draft };
        }

        if (wasSelected) {
          applyView(saved);
        }
      },
    },
  });
};

/** The strip's order as it stands, so a view moving between the user's and the shared keeps its place */
const currentOrder = () => tabs.value.map(tabKey);

const publish = async(view: TableViewSaved) => {
  const order = currentOrder();

  if (await share(view)) {
    persistOrder(order, savedViews.value.filter((v) => v.id !== view.id));
  }
};

/** Shared as saved; edits held on the tab stay edits. Asked first, as everyone will see it */
const shareView = (tab: Tab) => {
  const view = tab.view;

  if (!view || tab.shared) {
    return;
  }

  modal.value = { kind: 'publish', view };
};

/** Back to the user's alone: a view of their own first, so it is never lost if the cluster says no */
const unshareView = async(tab: Tab) => {
  const view = tab.view;

  if (!view || !tab.shared) {
    return;
  }

  const order = currentOrder();
  const before = savedViews.value;
  const copy = Object.fromEntries(Object.entries(view).filter(([, v]) => v !== null && v !== '')) as TableViewSaved;

  persistOrder(order, before.filter((v) => v.id !== view.id).concat([copy]));

  if (!(await removeShared(view.id)).ok) {
    persistOrder(order, before);
  }
};

const doExport = (format: string) => {
  const exported = modal.value?.kind === 'export' ? modal.value : null;
  // Kept for the notification, which outlives the modal
  const name = exported?.name || t('tableViews.tabs.all');

  emit('export', {
    format, name, view: exported?.view
  });
  closeModal();
};

/**
 * A view imported into a tab replaces that tab's settings, as unsaved changes to save or discard, and
 * the tab is brought in front to show them. It keeps its own name: the shared view's isn't taken
 */
const importIntoTab = (tabId: string, imported: SharedTableView) => {
  const tab = (tabs.value || []).find((candidate) => candidate.id === tabId);

  if (!tab?.view) {
    return;
  }

  const view = viewStateOf(imported);

  if (tab.id === selectedViewId.value) {
    // Pinned, or a view matched by its config would give way to another tab
    pickedViewId.value = tab.id;
    emit('update:view', view);
  } else {
    // Held for the tab, then shown: the tab left keeps any edits of its own
    drafts.value = { ...drafts.value, [draftKey(tab.id)]: view };
    applyView(tab.view);
  }

  focusTab(tab.id);
};

/**
 * Once the modal has gone and handed the focus back to the menu it was opened from, or that would
 * take the focus off the tab just changed
 */
const importFromModal = (imported: SharedTableView) => {
  if (modal.value?.kind !== 'import') {
    return;
  }

  const { tabId } = modal.value;

  closeModal();

  nextTick(() => setTimeout(() => {
    if (tabId) {
      importIntoTab(tabId, imported);

      return;
    }

    // From the table's own tab: into a view added for it, as Add View adds one, once its tab is there
    const added = addView();

    nextTick(() => importIntoTab(added.id, imported));
  }));
};

const SHORTCUT_ACTIONS: Record<TableViewShortcutAction, () => void> = {
  saveChanges, openSaveAsNew, duplicateCurrent
};

watch(tabQueries, (queries) => emit('tab-queries', queries), { immediate: true });

watch(allViews, (_, before) => leaveGoneView(before));

/**
 * Shared views can come after the list has opened the first time, so a default among them is
 * opened when they arrive - unless the user has picked a tab or changed the table since. Once in,
 * a later change to them never moves the table: the list opened on its default already
 */
if (!sharedLoaded.value) {
  const stopOpeningSharedDefault = watch(sharedLoaded, (isLoaded) => {
    if (!isLoaded) {
      return;
    }

    stopOpeningSharedDefault();

    const id = defaultViewId.value;
    const view = id ? allViews.value.find((candidate) => candidate.id === id) : undefined;

    if (view && pickedViewId.value === undefined && !isViewModified(props.view)) {
      applyView(view);
    }
  });
}

/** The keys are bound in ResourceTable's shortkeys template; the list the focus is in answers them */
let unregisterShortcuts: (() => void) | null = null;

onMounted(() => {
  unregisterShortcuts = registerTableViewShortcuts({
    owns: ownsTarget,
    run:  (action) => SHORTCUT_ACTIONS[action](),
  });
});

onBeforeUnmount(() => {
  unregisterShortcuts?.();
});
</script>

<template>
  <div
    ref="root"
    class="table-views"
    data-testid="table-views-tabs"
  >
    <!-- The table's own tab is first and never renamed: its null id means "nothing being renamed" -->
    <RcTabStrip
      ref="strip"
      v-model:rename-value="renameDraft"
      :tabs="stripTabs"
      :active-id="tabKey({ id: selectedViewId })"
      :tablist-label="t('tableViews.tabs.label')"
      reorderable
      :locked-count="LOCKED_TAB_COUNT"
      :add-label="t('tableViews.tabs.newView')"
      add-testid="table-views-new-tab"
      :renaming-id="renamingId"
      :rename-aria-label="t('tableViews.tab.rename')"
      :rename-testid="`table-views-rename-input-${ renamingId }`"
      tab-menu
      :open-menu-id="openTabMenuId"
      @select="selectTab"
      @add="addView"
      @reorder="persistOrder"
      @rename-commit="commitRename"
      @rename-cancel="cancelRename"
      @menu-key="openTabMenu"
      @scroll="closeTabMenus"
      @drag-start="closeTabMenus"
    >
      <template #tab-before="{ tab: { source: tab } }">
        <i
          v-if="tab.shared"
          v-clean-tooltip="t('tableViews.tab.shared')"
          class="icon icon-groups shared-mark"
          role="img"
          :aria-label="t('tableViews.tab.shared')"
          :data-testid="`table-views-shared-${ tab.id }`"
        />
      </template>
      <template #tab-after="{ tab: { source: tab } }">
        <span
          v-if="isTabDirty(tab)"
          v-clean-tooltip="t('tableViews.view.unsavedShort')"
          class="unsaved-dot"
          data-testid="table-views-unsaved"
        />
      </template>
      <template #tab-trailing="{ tab: { id: key, source: tab }, returnFocus }">
        <!-- Positioned against the whole tab, not the chevron -->
        <rc-dropdown
          :open="openTabMenuId === key"
          :placement="'bottom-start'"
          :distance="9"
          :reference-node="() => strip?.wrapEl(key)"
          @update:open="onTabMenuToggle(tab, $event, returnFocus)"
        >
          <!-- Out of the tab sequence: the down arrow on the tab opens this -->
          <rc-dropdown-trigger
            :ref="(el) => keepRef(tabCarets, key, el)"
            v-clean-tooltip="t('tableViews.tab.menuHint')"
            variant="link"
            class="view-tab-caret"
            tabindex="-1"
            :aria-label="t('tableViews.tab.menu')"
            :data-testid="tab.isDefaultTab ? 'table-views-tab-menu-all' : `table-views-tab-menu-${ tab.id }`"
          >
            <i class="icon icon-chevron-down" />
          </rc-dropdown-trigger>
          <template #dropdownCollection>
            <div :class="['menu-panel', { 'has-notice': isTabDirty(tab) }]">
              <template v-if="isTabDirty(tab)">
                <div class="menu-notice">
                  <span class="unsaved-dot" />
                  {{ t('tableViews.view.unsaved') }}
                </div>
                <rc-dropdown-item
                  v-if="!tab.isDefaultTab && (!tab.shared || canEditShared(tab.id))"
                  data-testid="table-views-save-changes"
                  @click="saveChanges(tab)"
                >
                  <template #before>
                    <i class="icon icon-download" />
                  </template>
                  {{ t('tableViews.view.saveChanges') }}
                  <template #after>
                    <span class="menu-shortcut">{{ shortcuts.save }}</span>
                  </template>
                </rc-dropdown-item>
                <rc-dropdown-item
                  data-testid="table-views-save-as-new"
                  @click="openSaveAsNew(tab)"
                >
                  <template #before>
                    <i class="menu-gutter" />
                  </template>
                  {{ t('tableViews.view.saveAsNew') }}
                  <template #after>
                    <span class="menu-shortcut">{{ shortcuts.saveAsNew }}</span>
                  </template>
                </rc-dropdown-item>
                <rc-dropdown-item
                  data-testid="table-views-discard"
                  @click="discardChanges(tab)"
                >
                  <template #before>
                    <i class="menu-gutter" />
                  </template>
                  {{ t('tableViews.view.discard') }}
                </rc-dropdown-item>
                <rc-dropdown-separator />
              </template>

              <!-- The table's own tab can't be renamed, saved over or deleted, nor can a shared view by most -->
              <rc-dropdown-item
                v-if="!tab.isDefaultTab && (!tab.shared || canEditShared(tab.id))"
                :data-testid="`table-views-rename-${ tab.id }`"
                @click="openRename(tab.view)"
              >
                <template #before>
                  <i class="icon icon-edit" />
                </template>
                {{ t('tableViews.tab.rename') }}
              </rc-dropdown-item>
              <rc-dropdown-item
                :data-testid="tab.isDefaultTab ? 'table-views-duplicate-all' : `table-views-duplicate-${ tab.id }`"
                @click="duplicateTab(tab)"
              >
                <template #before>
                  <i class="icon icon-copy" />
                </template>
                {{ t('tableViews.tab.duplicate') }}
                <template #after>
                  <span class="menu-shortcut">{{ shortcuts.duplicate }}</span>
                </template>
              </rc-dropdown-item>
              <!-- Dragging's alternative, so a tab can be moved without a pointer. Not on the locked first tab -->
              <template v-if="strip?.canMoveTab(key, -1) || strip?.canMoveTab(key, 1)">
                <rc-dropdown-item
                  :disabled="!strip?.canMoveTab(key, -1)"
                  :data-testid="`table-views-move-left-${ tab.id }`"
                  @click="strip?.moveTab(key, -1)"
                >
                  <template #before>
                    <i class="icon icon-chevron-left" />
                  </template>
                  {{ t('tableViews.tab.moveLeft') }}
                  <template #after>
                    <span class="menu-shortcut">{{ shortcuts.moveLeft }}</span>
                  </template>
                </rc-dropdown-item>
                <rc-dropdown-item
                  :disabled="!strip?.canMoveTab(key, 1)"
                  :data-testid="`table-views-move-right-${ tab.id }`"
                  @click="strip?.moveTab(key, 1)"
                >
                  <template #before>
                    <i class="icon icon-chevron-right" />
                  </template>
                  {{ t('tableViews.tab.moveRight') }}
                  <template #after>
                    <span class="menu-shortcut">{{ shortcuts.moveRight }}</span>
                  </template>
                </rc-dropdown-item>
              </template>
              <rc-dropdown-item
                v-if="!tab.isDefaultTab"
                :disabled="!isViewModified(tabState(tab))"
                :data-testid="`table-views-reset-${ tab.id }`"
                @click="resetTab(tab)"
              >
                <template #before>
                  <i class="menu-gutter" />
                </template>
                {{ t('tableViews.view.reset') }}
              </rc-dropdown-item>

              <rc-dropdown-item
                :data-testid="tab.isDefaultTab ? 'table-views-export-all' : `table-views-export-${ tab.id }`"
                @click="openExport(tab)"
              >
                <template #before>
                  <i class="menu-gutter" />
                </template>
                {{ t('tableViews.export.label') }}
              </rc-dropdown-item>

              <rc-dropdown-item
                :class="{ selected: isDefaultTab(tab) }"
                :data-testid="tab.isDefaultTab ? 'table-views-set-default-all' : `table-views-set-default-${ tab.id }`"
                @click="setDefaultView(tab)"
              >
                <template #before>
                  <i class="menu-gutter" />
                </template>
                {{ t('tableViews.tab.setDefault') }}
                <template
                  v-if="isDefaultTab(tab)"
                  #after
                >
                  <i class="icon icon-checkmark" />
                </template>
              </rc-dropdown-item>

              <rc-dropdown-item
                v-if="!tab.isDefaultTab && !tab.shared && canShare"
                :data-testid="`table-views-publish-${ tab.id }`"
                @click="shareView(tab)"
              >
                <template #before>
                  <i class="icon icon-groups" />
                </template>
                {{ t('tableViews.tab.share') }}
              </rc-dropdown-item>
              <rc-dropdown-item
                v-if="tab.shared && canRemoveShared(tab.id)"
                :data-testid="`table-views-unpublish-${ tab.id }`"
                @click="unshareView(tab)"
              >
                <template #before>
                  <i class="menu-gutter" />
                </template>
                {{ t('tableViews.tab.unshare') }}
              </rc-dropdown-item>

              <rc-dropdown-separator />
              <rc-dropdown-item
                :data-testid="tab.isDefaultTab ? 'table-views-share-all' : `table-views-share-${ tab.id }`"
                @click="openShare(tab)"
              >
                <template #before>
                  <i class="menu-gutter" />
                </template>
                {{ t('tableViews.tab.shareView') }}
              </rc-dropdown-item>
              <rc-dropdown-item
                :data-testid="tab.isDefaultTab ? 'table-views-import-all' : `table-views-import-${ tab.id }`"
                @click="openImport(tab)"
              >
                <template #before>
                  <i class="menu-gutter" />
                </template>
                {{ t('tableViews.tab.importView') }}
              </rc-dropdown-item>

              <template v-if="!tab.isDefaultTab && (!tab.shared || canRemoveShared(tab.id))">
                <rc-dropdown-separator />
                <rc-dropdown-item
                  :data-testid="`table-views-delete-${ tab.id }`"
                  @click="deleteView(tab.view)"
                >
                  <template #before>
                    <i class="icon icon-trash" />
                  </template>
                  {{ t('tableViews.tab.delete') }}
                </rc-dropdown-item>
              </template>
            </div>
          </template>
        </rc-dropdown>
      </template>
    </RcTabStrip>
  </div>

  <!-- Each draws its own RcModal, as the Export As... action's does through the modal manager -->
  <TableViewExportModal
    v-if="modal && modal.kind === 'export'"
    :modal="modalFrame"
    :count="modal.count"
    :view-name="modal.name"
    @export="doExport"
  />
  <TableViewPublishModal
    v-else-if="modal && modal.kind === 'publish'"
    :modal="modalFrame"
    :has-filter="!!modal.view.query"
    @publish="publishFromModal"
  />
  <TableViewShareModal
    v-else-if="modal"
    :modal="modalFrame"
    :mode="modal.kind"
    :value="modal.kind === 'share' ? modal.text : ''"
    :has-filter="modal.kind === 'share' && modal.hasFilter"
    :table-key="tableKey"
    :into-new-view="modal.kind === 'import' && !modal.tabId"
    @import="importFromModal"
  />
</template>

<style lang="scss" scoped>
@import '@shell/components/TableViews/_table-views.scss';
@import '@components/RcTabStrip/_rc-tab-strip.scss';

// Each tab's menu trigger
@include rc-tab-strip-action('.view-tab-caret');

// The strip's own look is RcTabStrip's; these are for what this puts in its tabs
.table-views .view-tab {
  // Out of the flow, so a dirty tab is no wider than a clean one
  > .unsaved-dot {
    position: absolute;
    top: 2px;
    left: 100%;
    margin-left: 1px;
  }

  // Closer to its name than the tab's gap
  > .shared-mark {
    font-size: 14px;
    margin-right: -4px;
  }
}

.unsaved-dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: var(--error);
}

.menu-panel {
  // Pulled up over the popper's padding, so the banner meets the menu's rounded top
  &.has-notice {
    // The popper's 10, the menu's 3 and the panel's own 3
    margin-top: -16px;
  }

  .menu-notice {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 40px;
    margin: 0 0 8px;
    border-radius: var(--border-radius-lg) var(--border-radius-lg) 0 0;
    padding: 0 17px;
    // The informative badge wash: `--primary` goes green on Prime and reads as success
    background: var(--info-badge, var(--info-banner));
    color: var(--body-text);
    font-size: 14px;

    // In the icons' column, so the notice lines up with the rows below
    .unsaved-dot {
      box-sizing: content-box;
      border: 5px solid transparent;
      background-clip: content-box;
    }
  }

  .menu-shortcut {
    margin-left: auto;
    padding-left: 24px;
    color: var(--dropdown-secondary-text);
    font-size: 12px;
    white-space: nowrap;
  }
}
</style>

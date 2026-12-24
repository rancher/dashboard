<script setup lang="ts" generic="T extends RcTabStripTab">
/**
 * A row of tabs that scrolls sideways, with an optional add button stuck to its end. Arrows move focus
 * and select, the down arrow opens the tab's menu (`tabMenu`), Delete or Backspace asks for it to close
 * (`close-key`), and tabs can be dragged into a new order. Selection, the menu's items, closing and
 * naming are the consumer's: through events and per tab slots
 */
import {
  computed, nextTick, onBeforeUnmount, ref, useId, watch, type ComponentPublicInstance
} from 'vue';
import { RcDropdown, RcDropdownTrigger } from '@components/RcDropdown';
import { useDragReorder } from '@shell/composables/useDragReorder';
import { isMac, shortcutLabel } from '@shell/utils/platform';
import type {
  RcTabStripApi, RcTabStripFocusOptions, RcTabStripProps, RcTabStripShortcuts, RcTabStripTab
} from './types';

/** How close to an end of the strip a held tab has to be before the strip scrolls that way */
const TAB_SCROLL_EDGE = 56;

const TAB_SCROLL_STEP = 12;

const TAB_SCROLL_SETTLE_MAX_MS = 1200;

const TAB_FLASH_MS = 600;

const props = withDefaults(defineProps<RcTabStripProps<T>>(), {
  activeId:        null,
  reorderable:     false,
  lockedCount:     0,
  addLabel:        undefined,
  addTestid:       undefined,
  addAriaLabel:    undefined,
  renamingId:      null,
  renameAriaLabel: undefined,
  renameTestid:    undefined,
  tabMenu:         false,
  closeKey:        false,
  panelId:         undefined,
});

const emit = defineEmits<{
  select: [id: string];
  add: [];
  reorder: [order: string[]];
  'rename-commit': [id: string, value: string];
  'rename-cancel': [];
  'close-key': [id: string];
  scroll: [];
  'drag-start': [];
}>();

const renameValue = defineModel<string>('renameValue', { default: '' });

defineSlots<{
  'tab-before'?:(props: { tab: T, active: boolean }) => unknown;
  'tab-after'?:(props: { tab: T, active: boolean }) => unknown;
  /** Beside the tab's button, e.g. a menu or close button. `returnFocus` hands focus back to the tab from it */
  'tab-trailing'?:(props: { tab: T, active: boolean, focusTab: () => void, returnFocus: () => void }) => unknown;
  /** With `tabMenu`: the items of the tab's menu, with the keys the tab answers labelled to show beside theirs */
  'tab-menu'?:(props: { tab: T, active: boolean, shortcuts: RcTabStripShortcuts }) => unknown;
  /** After the scroller, at the end of the row */
  'row-end'?:() => unknown;
}>();

const scroller = ref<HTMLElement | null>(null);

const list = ref<{ $el: HTMLElement } | null>(null);

/** Function refs, as there is a set per tab */
const wraps = new Map<string, HTMLElement>();

const buttons = new Map<string, HTMLElement>();

const keepRef = (map: Map<string, HTMLElement>, id: string, el: unknown) => {
  if (el instanceof HTMLElement) {
    map.set(id, el);
  } else {
    map.delete(id);
  }
};

/** A function ref too: in a `v-for`, a named ref is an array */
let renameInput: HTMLInputElement | null = null;

const keepRenameInput = (el: unknown) => {
  renameInput = el instanceof HTMLInputElement ? el : null;
};

const uid = useId();

const elementIdOf = (id: string) => `${ uid }-${ id }`;

const tabElementId = (tab: T) => elementIdOf(tab.id);

/** The tab whose menu is open */
const openMenuId = ref<string | null>(null);

/** Each tab's menu trigger: a component, so its element is one step down */
const carets = new Map<string, HTMLElement>();

const keepCaret = (id: string, el: unknown) => keepRef(carets, id, (el as ComponentPublicInstance | null)?.$el ?? el);

/** The keys a tab answers, labelled as the tab's menu shows them beside the items that do the same */
const shortcuts: RcTabStripShortcuts = {
  moveLeft:  shortcutLabel([isMac ? '⌥' : 'Alt', 'Shift', '←']),
  moveRight: shortcutLabel([isMac ? '⌥' : 'Alt', 'Shift', '→']),
  close:     isMac ? '⌫' : 'Delete',
};

/** The keys a tab answers beyond moving between tabs, for assistive technology */
const tabKeyShortcuts = computed(() => [
  props.tabMenu && 'ArrowDown',
  props.closeKey && 'Delete Backspace',
  props.reorderable && 'Alt+Shift+ArrowLeft Alt+Shift+ArrowRight',
].filter(Boolean).join(' ') || undefined);

const addButton = ref<HTMLElement | null>(null);

/**
 * The sticky add button's width, kept clear at the strip's end, so a tab scrolled into view (by `focusTab` or the
 * focus itself) isn't left under the button
 */
const addButtonWidth = ref(0);

let addButtonObserver: ResizeObserver | undefined;

watch(addButton, (el) => {
  addButtonObserver?.disconnect();
  addButtonObserver = undefined;
  addButtonWidth.value = 0;

  if (el && typeof ResizeObserver !== 'undefined') {
    addButtonObserver = new ResizeObserver(() => {
      addButtonWidth.value = el.getBoundingClientRect().width;
    });
    addButtonObserver.observe(el);
  }
}, { immediate: true });

const tabBounds = ref<number[] | null>(null);

const flashId = ref<string | null>(null);

let flashTimer: ReturnType<typeof setTimeout> | undefined;

let flashFrame = 0;

let scrollFrame = 0;

const listEl = () => list.value?.$el;

/**
 * Measured once as the drag begins, relative to the list: measuring the live order swaps tabs back
 * and forth
 */
const captureSlots = () => {
  const el = listEl();

  if (!el) {
    return;
  }

  const base = el.getBoundingClientRect().left;
  const boxes = props.tabs.map((tab) => {
    const rect = wraps.get(tab.id)?.getBoundingClientRect();

    return rect ? { left: rect.left - base, right: rect.right - base } : null;
  }).filter((box): box is { left: number, right: number } => !!box);

  // The middle of the gap between two tabs
  tabBounds.value = boxes.slice(0, -1).map((box, i) => (box.right + boxes[i + 1].left) / 2);
};

const indexAt = (clientX: number) => {
  const el = listEl();

  if (!el) {
    return 0;
  }

  const x = clientX - el.getBoundingClientRect().left;
  const bounds = tabBounds.value || [];
  let i = 0;

  while (i < bounds.length && x >= bounds[i]) {
    i++;
  }

  return i;
};

/** A frame loop, so holding still at the edge keeps it scrolling */
const runEdgeScroll = () => {
  const step = () => {
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    if (!dragMoved.value) {
      return;
    }

    const strip = scroller.value;

    if (strip) {
      const rect = strip.getBoundingClientRect();

      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      if (dragPointer.value < rect.left + TAB_SCROLL_EDGE) {
        strip.scrollLeft -= TAB_SCROLL_STEP;
        // eslint-disable-next-line @typescript-eslint/no-use-before-define
        placeDragged();
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      } else if (dragPointer.value > rect.right - TAB_SCROLL_EDGE) {
        strip.scrollLeft += TAB_SCROLL_STEP;
        // eslint-disable-next-line @typescript-eslint/no-use-before-define
        placeDragged();
      }
    }

    scrollFrame = requestAnimationFrame(step);
  };

  cancelAnimationFrame(scrollFrame);
  scrollFrame = requestAnimationFrame(step);
};

const {
  heldId, order: dragOrder, moved: dragMoved, pointer: dragPointer, start: armDrag, place: placeDragged
} = useDragReorder({
  axis:         'x',
  initialOrder: () => props.tabs.map((tab) => tab.id),
  measure:      captureSlots,
  indexAt,
  firstMovable: () => props.lockedCount,
  onBegin:      () => {
    // The menu is positioned against its tab, which is moving
    openMenuId.value = null;
    emit('drag-start');
    // Otherwise the pointer selects the tab names it crosses
    window.getSelection()?.removeAllRanges();
    runEdgeScroll();
  },
  onEnd: () => {
    cancelAnimationFrame(scrollFrame);
    tabBounds.value = null;
  },
  onCommit: (order) => emit('reorder', order),
});

/** In the order being dragged to while a tab is held */
const shownTabs = computed<T[]>(() => {
  if (!dragOrder.value) {
    return props.tabs;
  }

  const byId = new Map(props.tabs.map((tab) => [tab.id, tab]));

  return dragOrder.value.map((id) => byId.get(id)).filter((tab): tab is T => !!tab);
});

/** The one tab Tab can land on (roving tabindex); the first if the active one isn't among them */
const focusableId = computed(() => (shownTabs.value.find((tab) => tab.id === props.activeId) || shownTabs.value[0])?.id);

const startDrag = (tab: T, event: MouseEvent) => {
  if (!props.reorderable || event.button !== 0 || props.renamingId || props.tabs.findIndex((candidate) => candidate.id === tab.id) < props.lockedCount) {
    return;
  }

  armDrag(tab.id, event);
};

const focusTab = (id: string, { toEnd = false }: RcTabStripFocusOptions = {}) => {
  nextTick(() => {
    const btn = buttons.get(id);

    if (!btn) {
      return;
    }

    // Focus would scroll the strip itself, fighting the run to the end
    btn.focus({ preventScroll: toEnd });

    if (!toEnd) {
      btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });

      return;
    }

    requestAnimationFrame(() => {
      const strip = scroller.value;

      if (strip) {
        strip.scrollLeft = strip.scrollWidth;
      }
    });
  });
};

/** Focus follows: with a roving tabindex, the tab left behind is no longer reachable */
const goToTab = (tab: T) => {
  emit('select', tab.id);
  focusTab(tab.id);
};

/** Moving focus selects the tab too, as the product's other tabs do */
const stepTab = (delta: number) => {
  const tabs = shownTabs.value;

  if (tabs.length < 2) {
    return;
  }

  // Not always the active tab: the consumer can leave focus elsewhere, e.g. on a deleted tab's neighbour
  const focused = tabs.findIndex((tab) => buttons.get(tab.id) === document.activeElement);
  const at = focused >= 0 ? focused : tabs.findIndex((tab) => tab.id === focusableId.value);

  goToTab(tabs[((at < 0 ? 0 : at) + delta + tabs.length) % tabs.length]);
};

const edgeTab = (which: 'first' | 'last') => {
  const tabs = shownTabs.value;
  const next = which === 'first' ? tabs[0] : tabs[tabs.length - 1];

  if (next) {
    goToTab(next);
  }
};

/** Whether a tab can move one place: the strip is reorderable, and neither the tab nor where it goes is locked or off an end */
const canMoveTab = (id: string, step: -1 | 1) => {
  const at = props.tabs.findIndex((tab) => tab.id === id);
  const to = at + step;

  return props.reorderable && at >= props.lockedCount && to >= props.lockedCount && to < props.tabs.length;
};

/** Moves a tab one place and keeps the focus on it: the way to reorder without dragging */
const moveTab = (id: string, step: -1 | 1) => {
  if (!canMoveTab(id, step)) {
    return;
  }

  const order = props.tabs.map((tab) => tab.id);
  const at = order.indexOf(id);

  [order[at], order[at + step]] = [order[at + step], order[at]];
  emit('reorder', order);
  focusTab(id);
};

/** An arrow steps to the next tab, or with Alt and Shift moves this one */
const onArrow = (tab: T, step: -1 | 1, event: KeyboardEvent) => {
  if (event.altKey && event.shiftKey) {
    moveTab(tab.id, step);
  } else {
    stepTab(step);
  }
};

/** Trailing content (a menu's trigger) can take focus back on close, but answers no arrows */
const returnFocus = (id: string) => {
  nextTick(() => {
    const active = document.activeElement;
    const btn = buttons.get(id);

    if (btn && active !== btn && wraps.get(id)?.contains(active)) {
      btn.focus();
    }
  });
};

/**
 * The trigger is out of the tab sequence, so the down arrow on the tab opens the menu. Flagged as a key press first, so
 * the menu focuses its first item
 */
const openMenu = (id: string) => {
  const caret = carets.get(id);

  caret?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  caret?.click();
};

/** The trigger answers no arrows, so focus goes back to the tab when the menu closes */
const onMenuToggle = (id: string, open: boolean) => {
  openMenuId.value = open ? id : null;

  if (!open) {
    returnFocus(id);
  }
};

/** The menu is positioned against its tab, which is moving */
const onScroll = () => {
  openMenuId.value = null;
  emit('scroll');
};

/** Waits for the scroll to finish rather than a fixed delay; the cap covers one that never does */
const flash = (id: string) => {
  const strip = scroller.value;

  if (!strip) {
    return;
  }

  strip.scrollTo({ left: 0, behavior: 'smooth' });

  clearTimeout(flashTimer);
  cancelAnimationFrame(flashFrame);

  const deadline = Date.now() + TAB_SCROLL_SETTLE_MAX_MS;

  const settle = () => {
    if (strip.scrollLeft > 1 && Date.now() < deadline) {
      flashFrame = requestAnimationFrame(settle);

      return;
    }

    flashId.value = id;
    flashTimer = setTimeout(() => {
      flashId.value = null;
    }, TAB_FLASH_MS);
  };

  settle();
};

const commitRename = (id: string) => {
  emit('rename-commit', id, renameValue.value);
};

// Ended from the keyboard, the input's removal would leave focus on the page: it goes back to the tab. A blur ends it
// with focus already somewhere else
const endRenameByKey = (id: string, commit: boolean) => {
  if (commit) {
    commitRename(id);
  } else {
    emit('rename-cancel');
  }

  focusTab(id);
};

watch(() => props.renamingId, (id) => {
  if (!id) {
    return;
  }

  nextTick(() => {
    renameInput?.focus();
    renameInput?.select();
  });
});

onBeforeUnmount(() => {
  clearTimeout(flashTimer);
  cancelAnimationFrame(flashFrame);
  addButtonObserver?.disconnect();
});

const api: RcTabStripApi = {
  focusTab,
  flash,
  wrapEl:       (id) => wraps.get(id),
  tabElementId: elementIdOf,
  canMoveTab,
  moveTab,
};

defineExpose(api);
</script>

<template>
  <!-- The rule belongs to the row, so it spans the width however far the tabs scroll -->
  <div
    class="rc-tab-strip view-tabs-row"
    :class="{ 'has-row-end': !!$slots['row-end'] }"
  >
    <!-- Empty, owning the tabs: their trailing buttons are beside them, which a tablist can't hold -->
    <div
      role="tablist"
      :aria-label="tablistLabel"
      :aria-owns="shownTabs.map(tabElementId).join(' ')"
    />
    <div
      ref="scroller"
      class="view-tabs"
      :style="addButtonWidth ? { '--rc-tab-strip-add-width': `${ addButtonWidth }px` } : undefined"
      @scroll="onScroll"
    >
      <!-- One tab stop for the strip: arrows walk it, Tab leaves for the add button -->
      <TransitionGroup
        ref="list"
        tag="div"
        name="view-tab"
        class="view-tabs-list"
        :class="{ 'is-reordering': heldId !== null }"
      >
        <div
          v-for="tab in shownTabs"
          :key="tab.id"
          :ref="(el) => keepRef(wraps, tab.id, el)"
          class="view-tab-wrap"
          :class="{
            active: activeId === tab.id,
            held: heldId === tab.id,
            flash: flashId === tab.id,
          }"
          @mousedown="startDrag(tab, $event)"
        >
          <input
            v-if="renamingId === tab.id"
            :ref="keepRenameInput"
            v-model="renameValue"
            type="text"
            class="view-tab rename-input"
            :size="Math.max(renameValue.length, 4)"
            :aria-label="renameAriaLabel"
            :data-testid="renameTestid"
            @keydown.enter.prevent="endRenameByKey(tab.id, true)"
            @keydown.esc.prevent="endRenameByKey(tab.id, false)"
            @blur="commitRename(tab.id)"
            @click.stop
          >
          <button
            v-else
            :id="tabElementId(tab)"
            :ref="(el) => keepRef(buttons, tab.id, el)"
            type="button"
            role="tab"
            class="view-tab"
            :aria-selected="activeId === tab.id"
            :aria-controls="panelId"
            :aria-haspopup="tabMenu ? 'menu' : undefined"
            :aria-expanded="tabMenu ? openMenuId === tab.id : undefined"
            :aria-keyshortcuts="tabKeyShortcuts"
            :tabindex="tab.id === focusableId ? 0 : -1"
            :title="tab.title"
            :data-testid="tab.testid"
            @click="emit('select', tab.id)"
            @keydown.left.prevent="onArrow(tab, -1, $event)"
            @keydown.right.prevent="onArrow(tab, 1, $event)"
            @keydown.home.prevent="edgeTab('first')"
            @keydown.end.prevent="edgeTab('last')"
            @keydown.down.prevent="tabMenu && openMenu(tab.id)"
            @keydown.delete="emit('close-key', tab.id)"
          >
            <slot
              name="tab-before"
              :tab="tab"
              :active="activeId === tab.id"
            />
            {{ tab.label }}
            <slot
              name="tab-after"
              :tab="tab"
              :active="activeId === tab.id"
            />
          </button>

          <slot
            name="tab-trailing"
            :tab="tab"
            :active="activeId === tab.id"
            :focus-tab="() => focusTab(tab.id)"
            :return-focus="() => returnFocus(tab.id)"
          />

          <!-- Positioned against the whole tab, not the chevron -->
          <RcDropdown
            v-if="tabMenu"
            :open="openMenuId === tab.id"
            placement="bottom-start"
            :distance="9"
            :reference-node="() => wraps.get(tab.id)"
            @update:open="onMenuToggle(tab.id, $event)"
          >
            <!-- Out of the tab sequence: the down arrow on the tab opens this -->
            <RcDropdownTrigger
              :ref="(el) => keepCaret(tab.id, el)"
              variant="link"
              class="view-tab-caret"
              tabindex="-1"
              :aria-label="tab.menuLabel"
              :data-testid="tab.menuTestid"
            >
              <i
                class="icon icon-chevron-down"
                aria-hidden="true"
              />
            </RcDropdownTrigger>
            <template #dropdownCollection>
              <slot
                name="tab-menu"
                :tab="tab"
                :active="activeId === tab.id"
                :shortcuts="shortcuts"
              />
            </template>
          </RcDropdown>
        </div>
      </TransitionGroup>

      <button
        v-if="addLabel"
        ref="addButton"
        type="button"
        class="view-tab new-view-tab"
        :aria-label="addAriaLabel"
        :data-testid="addTestid"
        @click="emit('add')"
      >
        <i class="icon icon-plus" />
        {{ addLabel }}
      </button>
    </div>

    <div
      v-if="$slots['row-end']"
      class="view-tabs-row-end"
    >
      <slot name="row-end" />
    </div>
  </div>
</template>

<style lang="scss" scoped>
@import './_rc-tab-strip.scss';

// Each tab's menu trigger
@include rc-tab-strip-action('.view-tab-caret');

// The same curve the side nav's pinned shelf uses
$drag-displace-curve: cubic-bezier(0.2, 0, 0, 1);

// Same as `cluster-scroll-shadow` in TopLevelMenu: shown along the scroll, gone at the end
@keyframes view-tab-scroll-shadow {
  0%, 88% {
    opacity: 1;
  }

  100% {
    opacity: 0;
  }
}

.rc-tab-strip {
  width: 100%;
  border-bottom: 1px solid var(--border);

  // Beside the scroller, which gives way to it
  &.has-row-end {
    display: flex;
    align-items: center;

    .view-tabs {
      flex: 1;
      min-width: 0;
    }

    // A margin, not the row's gap: the empty tablist is in the row too
    .view-tabs-row-end {
      flex: none;
      margin-left: var(--gap-md);
    }
  }

  .view-tabs {
    display: flex;
    align-items: stretch;
    gap: 24px;
    // Naming one axis sets the other to `auto`
    overflow-x: auto;
    overflow-y: hidden;
    // A tab scrolled into view stops short of the sticky add button rather than under it
    scroll-padding-inline-end: var(--rc-tab-strip-add-width, 0);
    // Room for focus rings, which a scroll box clips. None on the right, where it would show a ring
    // passing behind the add button
    padding: 3px 0 3px 3px;
    margin: -3px 0 -4px -3px;

    > * {
      flex: none;
    }

    scrollbar-width: thin;

    &::-webkit-scrollbar {
      height: 4px;
    }

    &::-webkit-scrollbar-thumb {
      border-radius: 2px;
      background: var(--scrollbar-thumb, var(--border));
    }

    &::-webkit-scrollbar-track {
      background: transparent;
    }
  }

  .view-tabs-list {
    display: flex;
    align-items: stretch;
    gap: 24px;

    > * {
      flex: none;
    }
  }

  // Only while carrying: FLIP also fires on renames and label changes
  .view-tabs-list.is-reordering {
    cursor: grabbing;

    .view-tab-move {
      transition: transform 0.2s $drag-displace-curve;
    }

    .view-tab,
    .view-tab-wrap {
      cursor: grabbing;
    }

    // Lifted like the app bar's pinned shelf rows; the extra room is given back as margin so the
    // strip doesn't reflow
    .view-tab-wrap.held {
      position: relative;
      z-index: 1;
      transform: scale(1.02);
      transition: transform 0.2s $drag-displace-curve;

      border-bottom-color: transparent;

      // Painted behind rather than padded, so the tab's box doesn't move when it is picked up
      &::before {
        content: '';
        position: absolute;
        inset: 0 -12px;
        z-index: -1;
        border-radius: var(--border-radius);
        background: color-mix(in srgb, var(--primary) 14%, transparent);
        box-shadow: 0 6px 16px rgba(0, 0, 0, 0.28);
      }
    }
  }

  // Drawn the way the app bar marks a cluster arriving on the pinned shelf
  @keyframes view-tab-arrive {
    0%   { opacity: 0; transform: translateX(-6px) scale(0.985); }
    100% { opacity: 1; transform: none; }
  }

  @keyframes view-tab-wash {
    0%   { background: color-mix(in srgb, var(--primary) 15%, transparent); }
    100% { background: transparent; }
  }

  .view-tab-wrap.flash {
    position: relative;
    animation: view-tab-arrive 0.16s ease-out;

    // Behind the tab, so the mark doesn't move it
    &::before {
      content: '';
      position: absolute;
      inset: 0 -12px;
      z-index: -1;
      border-radius: var(--border-radius);
      animation: view-tab-wash 0.6s ease-out;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .view-tab-wrap.flash {
      animation: none;
    }
  }

  .view-tab-wrap {
    user-select: none;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    border-bottom: 2px solid transparent;

    // One ring around the name and its trailing content together, drawn as a shadow so it passes under
    // the add button. Not while renaming: the field has its own
    &:has(> .view-tab:focus-visible):not(:has(.rename-input)) {
      border-radius: var(--border-radius);
      outline: none;
      box-shadow: 0 0 0 1px var(--body-bg), 0 0 0 3px var(--primary-keyboard-focus);
    }

    // The wrap rings the pair, so neither half does (the trailing half: `rc-tab-strip-action` in `_rc-tab-strip.scss`)
    .view-tab:focus,
    .view-tab:focus-visible {
      outline: none !important;
    }

    // Like the product's other tabs: every tab a link, the active one marked by its rule
    &.active {
      border-bottom-color: var(--active, var(--primary));

      .view-tab {
        color: var(--active, var(--primary));
      }
    }
  }

  .view-tab {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 100%;
    // The global button rule's 40px min-height
    min-height: 32px;
    background: transparent;
    border: none;
    padding: 0;
    cursor: pointer;
    color: var(--link);
    font-size: 14px;
    line-height: 20px;
    white-space: nowrap;

    &.rename-input {
      min-width: 60px;
      max-width: 220px;
      height: 28px;
      min-height: 28px;
      padding: 0 8px;
      border: 1px solid var(--primary);
      border-radius: var(--border-radius);
      background: var(--input-bg);
      color: var(--input-text);
      font: inherit;
      outline: none;

      // Its own ring, written out with `!important`: the global text input rule removes outlines
      &:focus-visible {
        outline: 2px solid var(--primary-keyboard-focus) !important;
        outline-offset: -1px;
      }
    }

    // Sticky at the end of the strip, casting the scroll shadow over the tabs passing under it
    &.new-view-tab {
      position: sticky;
      // Painted above the tabs passing under it
      z-index: 1;
      gap: 8px;
      height: auto;
      min-height: 32px;
      // Room on its left for tabs to pass under, given back as margin
      padding: 3px 3px 3px 8px;
      // Covers the strip's full height and padding, including the pixel an active tab's underline
      // hangs over the rule
      right: 0;
      margin: -3px 0 -3px -8px;
      align-self: stretch;
      // Square, so tabs don't show through rounded corners
      border-radius: 0;
      // The row's rule drawn back over the page colour, as a background layer
      background-color: var(--body-bg);
      background-image: linear-gradient(var(--border), var(--border));
      background-repeat: no-repeat;
      background-position: left calc(100% - 3px);
      background-size: 100% 1px;
      color: var(--link);

      &::before {
        content: "";
        position: absolute;
        top: 0;
        // Stops at the row's rule, which doesn't scroll
        bottom: 4px;
        right: 100%;
        width: 8px;
        pointer-events: none;
        background: linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--body-text) 8%, transparent) 100%);
        opacity: 0;
        animation: view-tab-scroll-shadow linear both;
        animation-timeline: scroll(nearest inline);

        @supports not (animation-timeline: scroll()) {
          opacity: 1;
        }
      }

      // Drawn, since the scroller would clip an outline
      &:focus-visible {
        outline: none;
      }

      &:focus-visible::after {
        content: "";
        position: absolute;
        inset: 0;
        pointer-events: none;
        border: 2px solid var(--primary-keyboard-focus);
        border-radius: var(--border-radius);
      }

      .icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: none;
        width: 14px;
        height: 14px;
        font-size: 14px;
        line-height: 1;
      }
    }
  }
}
</style>

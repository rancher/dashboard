<script setup lang="ts">
import {
  computed, ref, useId, watch, type ComponentPublicInstance
} from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import {
  RcDropdown, RcDropdownItem, RcDropdownSeparator, RcDropdownSubmenu, RcDropdownTrigger
} from '@components/RcDropdown';
import { RcIcon } from '@components/RcIcon';
import { RcTabStrip, type RcTabStripApi, type RcTabStripTab } from '@components/RcTabStrip';
import { useShell } from '@shell/apis';
import { useI18n } from '@shell/composables/useI18n';
import { isMac, shortcutLabel } from '@shell/utils/platform';
import { ApiTab, useApiTabs } from '../composables/useApiTabs';
import { apiUrlOf } from '../utils/api-url';
import ApiUi from './ApiUi.vue';
import SessionNameModal from './SessionNameModal.vue';

const route = useRoute();
const router = useRouter();
const shell = useShell();
const { t } = useI18n(useStore());

const {
  tabs, active, urlOf, titleOf, add, duplicate, select, close, closeAll, reorder, navigate, replace, setTitle, canGoBack, canGoForward, back, forward, goTo,
  sessions, session, saveSession, loadSession, deleteSession
} = useApiTabs();

const strip = ref<RcTabStripApi>();

// The active tab's view, which every tab controls
const panelId = useId();

const sessionName = computed(() => session.value?.name || t('internalApiUi.sessions.unsaved', {}, true));

const label = (tab: ApiTab) => titleOf(tab) || urlOf(tab) || t('internalApiUi.intro.title', {}, true);

const stripTabs = computed<RcTabStripTab[]>(() => tabs.value.map((tab) => ({
  id: tab.id, label: label(tab), title: label(tab), testid: 'api-ui-tab'
})));

// The page's `api` query param (the first, if it's repeated)
const queryUrl = () => {
  const api = route.query.api;

  return (Array.isArray(api) ? api[0] : api) || '';
};

// A url arriving in the page's own url (View in API, a shared link) opens a tab for it, unless it's the active tab's
// own: a reload, or the page keeping the url in step below. One the page can't show isn't requested, and is replaced
// by the active tab's
watch(() => route.query.api, () => {
  const url = queryUrl();

  if (!url || url === urlOf(active.value)) {
    return;
  }

  if (apiUrlOf(url)) {
    add(url);
  } else {
    router.replace({ query: urlOf(active.value) ? { api: urlOf(active.value) } : {} });
  }
}, { immediate: true });

// The page's url follows the active tab, without adding to the browser's history (each tab has its own)
watch(() => urlOf(active.value), (url) => {
  if (url !== queryUrl()) {
    router.replace({ query: url ? { api: url } : {} });
  }
}, { immediate: true });

// The new tab is focused and brought into view: it opens after the active one, which may be off screen
function addTab() {
  add();
  strip.value?.focusTab(active.value.id);
}

// The tab goes, so focus moves to the tab that's active now rather than dropping to the page
function closeTab(id: string) {
  close(id);
  strip.value?.focusTab(active.value.id);
}

function duplicateTab(id: string) {
  duplicate(id);
  strip.value?.focusTab(active.value.id);
}

// Each tab's menu trigger, to open the menu from the keyboard
const tabCarets = new Map<string, HTMLElement>();
const keepCaret = (id: string, el: unknown) => {
  const node = el instanceof Element ? el : (el as ComponentPublicInstance | null)?.$el;

  if (node instanceof HTMLElement) {
    tabCarets.set(id, node);
  } else {
    tabCarets.delete(id);
  }
};

const openTabMenuId = ref<string | null>(null);

// The keys on the focused tab that do what the menu's items do, so they can be found
const shortcuts = {
  moveLeft:  shortcutLabel([isMac ? '⌥' : 'Alt', 'Shift', '←']),
  moveRight: shortcutLabel([isMac ? '⌥' : 'Alt', 'Shift', '→']),
  close:     isMac ? '⌫' : 'Delete',
};

/**
 * The trigger is out of the tab sequence, so the down arrow on the tab opens the menu. Flagged as a key press first, so
 * the menu focuses its first item
 */
function openTabMenu(id: string) {
  const caret = tabCarets.get(id);

  caret?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  caret?.click();
}

// The trigger answers no arrows, so focus goes back to the tab when the menu closes
function onTabMenuToggle(id: string, open: boolean, returnFocus: () => void) {
  openTabMenuId.value = open ? id : null;

  if (!open) {
    returnFocus();
  }
}

/**
 * Asks for a new session's name, suggesting the first "Session n" not taken
 *
 * @param keepTabs whether it starts with the open tabs (save as) or one at the root (new)
 */
function nameSession(keepTabs: boolean) {
  const taken = sessions.value.map((s) => s.name);
  let n = sessions.value.length + 1;

  while (taken.includes(t('internalApiUi.sessions.defaultName', { n }, true))) {
    n++;
  }

  shell.modal.open(SessionNameModal, {
    props: {
      title:        t(keepTabs ? 'internalApiUi.sessions.saveAs' : 'internalApiUi.sessions.new', {}, true),
      confirmLabel: t(keepTabs ? 'generic.save' : 'generic.create'),
      initialName:  t('internalApiUi.sessions.defaultName', { n }, true),
      taken,
      onConfirm:    (name: string) => saveSession(name, keepTabs),
    }
  });
}
</script>

<template>
  <div
    class="api-tabs"
    data-testid="api-ui-tabs"
  >
    <div class="api-tabs-bar">
      <RcDropdown placement="bottom-start">
        <RcDropdownTrigger
          variant="tertiary"
          size="small"
          :aria-label="t('internalApiUi.sessions.menu', { name: sessionName }, true)"
          data-testid="api-ui-sessions"
        >
          <template #before>
            <RcIcon
              type="folder"
              size="inherit"
            />
          </template>
          {{ sessionName }}
          <template #after>
            <RcIcon
              type="chevron-down"
              size="inherit"
            />
          </template>
        </RcDropdownTrigger>
        <template #dropdownCollection>
          <RcDropdownItem
            data-testid="api-ui-sessions-new"
            @click="nameSession(false)"
          >
            <template #before>
              <RcIcon
                type="plus"
                size="inherit"
              />
            </template>
            {{ t('internalApiUi.sessions.new', {}, true) }}…
          </RcDropdownItem>
          <RcDropdownItem
            data-testid="api-ui-sessions-save-as"
            @click="nameSession(true)"
          >
            <template #before>
              <RcIcon
                type="download"
                size="inherit"
              />
            </template>
            {{ t('internalApiUi.sessions.saveAs', {}, true) }}…
          </RcDropdownItem>
          <RcDropdownSeparator />
          <RcDropdownSubmenu
            :disabled="!sessions.length"
            data-testid="api-ui-sessions-open"
          >
            <template #before>
              <RcIcon
                type="folder"
                size="inherit"
              />
            </template>
            {{ t('internalApiUi.sessions.open', {}, true) }}
            <template #submenu>
              <RcDropdownItem
                v-for="saved in sessions"
                :key="saved.id"
                data-testid="api-ui-sessions-open-item"
                @click="loadSession(saved.id)"
              >
                {{ saved.name }}
                <template
                  v-if="saved.id === session?.id"
                  #after
                >
                  <RcIcon
                    type="checkmark"
                    size="inherit"
                  />
                  <span class="sr-only">{{ t('internalApiUi.urlBar.current', {}, true) }}</span>
                </template>
              </RcDropdownItem>
            </template>
          </RcDropdownSubmenu>
          <RcDropdownItem
            v-if="session"
            data-testid="api-ui-sessions-delete"
            @click="deleteSession(session.id)"
          >
            <template #before>
              <RcIcon
                type="trash"
                size="inherit"
              />
            </template>
            {{ t('internalApiUi.sessions.delete', { name: session.name }, true) }}
          </RcDropdownItem>
          <RcDropdownSeparator />
          <RcDropdownItem
            data-testid="api-ui-tabs-close-all"
            @click="closeAll"
          >
            <template #before>
              <RcIcon
                type="close"
                size="inherit"
              />
            </template>
            {{ t('internalApiUi.tabs.closeAll', {}, true) }}
          </RcDropdownItem>
        </template>
      </RcDropdown>
    </div>

    <RcTabStrip
      ref="strip"
      :tabs="stripTabs"
      :active-id="active.id"
      :tablist-label="t('internalApiUi.tabs.label', {}, true)"
      reorderable
      :add-label="t('internalApiUi.tabs.new', {}, true)"
      add-testid="api-ui-tab-new"
      tab-menu
      :open-menu-id="openTabMenuId"
      close-key
      :panel-id="panelId"
      @select="select"
      @add="addTab"
      @reorder="reorder"
      @close-key="closeTab"
      @menu-key="openTabMenu"
      @scroll="openTabMenuId = null"
      @drag-start="openTabMenuId = null"
    >
      <template #tab-trailing="{ tab, returnFocus }">
        <!-- Positioned against the whole tab, not the chevron -->
        <RcDropdown
          :open="openTabMenuId === tab.id"
          placement="bottom-start"
          :distance="9"
          :reference-node="() => strip?.wrapEl(tab.id)"
          @update:open="onTabMenuToggle(tab.id, $event, returnFocus)"
        >
          <!-- Out of the tab sequence: the down arrow on the tab opens this, Delete on it closes the tab -->
          <RcDropdownTrigger
            :ref="(el) => keepCaret(tab.id, el)"
            v-clean-tooltip="t('internalApiUi.tabs.menuHint', {}, true)"
            variant="link"
            class="view-tab-caret"
            tabindex="-1"
            :aria-label="t('internalApiUi.tabs.menu', { name: tab.label }, true)"
            data-testid="api-ui-tab-menu"
          >
            <i
              class="icon icon-chevron-down"
              aria-hidden="true"
            />
          </RcDropdownTrigger>
          <template #dropdownCollection>
            <RcDropdownItem
              data-testid="api-ui-tab-duplicate"
              @click="duplicateTab(tab.id)"
            >
              <template #before>
                <RcIcon
                  type="copy"
                  size="inherit"
                />
              </template>
              {{ t('internalApiUi.tabs.duplicate', {}, true) }}
            </RcDropdownItem>
            <RcDropdownItem
              :disabled="!strip?.canMoveTab(tab.id, -1)"
              data-testid="api-ui-tab-move-left"
              @click="strip?.moveTab(tab.id, -1)"
            >
              <template #before>
                <RcIcon
                  type="chevron-left"
                  size="inherit"
                />
              </template>
              {{ t('internalApiUi.tabs.moveLeft', {}, true) }}
              <template #after>
                <span class="menu-shortcut">{{ shortcuts.moveLeft }}</span>
              </template>
            </RcDropdownItem>
            <RcDropdownItem
              :disabled="!strip?.canMoveTab(tab.id, 1)"
              data-testid="api-ui-tab-move-right"
              @click="strip?.moveTab(tab.id, 1)"
            >
              <template #before>
                <RcIcon
                  type="chevron-right"
                  size="inherit"
                />
              </template>
              {{ t('internalApiUi.tabs.moveRight', {}, true) }}
              <template #after>
                <span class="menu-shortcut">{{ shortcuts.moveRight }}</span>
              </template>
            </RcDropdownItem>
            <RcDropdownItem
              data-testid="api-ui-tab-close"
              @click="closeTab(tab.id)"
            >
              <template #before>
                <RcIcon
                  type="close"
                  size="inherit"
                />
              </template>
              {{ t('internalApiUi.tabs.closeTab', {}, true) }}
              <template #after>
                <span class="menu-shortcut">{{ shortcuts.close }}</span>
              </template>
            </RcDropdownItem>
          </template>
        </RcDropdown>
      </template>
    </RcTabStrip>

    <ApiUi
      :id="panelId"
      :key="active.id"
      role="tabpanel"
      :aria-labelledby="strip?.tabElementId(active.id)"
      :url="urlOf(active)"
      :can-go-back="canGoBack"
      :can-go-forward="canGoForward"
      :history="active.history"
      :at="active.at"
      @navigate="navigate"
      @back="back"
      @forward="forward"
      @go-to="goTo"
      @replace="replace"
      @open="(url) => add(url, false)"
      @title="setTitle"
    />
  </div>
</template>

<style lang="scss" scoped>
@import '@components/RcTabStrip/_rc-tab-strip.scss';

// Each tab's menu trigger, as the table views' tabs have
@include rc-tab-strip-action('.view-tab-caret');

.api-tabs {
  display: flex;
  flex-direction: column;
  gap: var(--gap-md);
  // The window's height below the header (and the layout's 20px above the page), so the view's response scrolls
  // inside it rather than the page growing. The plain layout gives its pages no space below them
  box-sizing: border-box;
  height: calc(100vh - var(--header-height) - 20px);
  padding-bottom: 20px;

  // Too narrow for the sidebar beside the response: the page grows and scrolls instead
  @media (max-width: 1000px) {
    height: auto;
    padding-bottom: 40px;
  }
}

.api-tabs-bar {
  display: flex;
  align-items: center;
}

// As the table views' tab menus show theirs
.menu-shortcut {
  margin-left: auto;
  padding-left: 24px;
  color: var(--dropdown-secondary-text);
  font-size: 12px;
  white-space: nowrap;
}
</style>

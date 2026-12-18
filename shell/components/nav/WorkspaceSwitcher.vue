<script setup lang="ts">
import { computed, watch } from 'vue';
import { useStore } from 'vuex';
import NamespaceFilter from '@shell/components/nav/NamespaceFilter.vue';
import { useI18n } from '@shell/composables/useI18n';
import { WORKSPACES } from '@shell/store/prefs';
import { NAMESPACE_FILTER_ALL, NAMESPACE_FILTER_KINDS, NAMESPACE_FILTER_NS_FULL_PREFIX } from '@shell/utils/namespace-filter';
import { validWorkspaces, type WorkspaceOption } from '@shell/utils/fleet-workspace';

withDefaults(defineProps<{
  /**
   * Show the selected workspaces without letting them be changed
   */
  disabled?: boolean
}>(), { disabled: false });

const LABEL_KEYS = {
  menu:        'workspaceFilter.label',
  all:         'workspaceFilter.all',
  input:       'workspaceFilter.input',
  clear:       'workspaceFilter.button.clear',
  clearFilter: 'workspaceFilter.button.clearFilter',
};

const store = useStore();
const { t } = useI18n(store);

const toId = (workspace: string) => `${ NAMESPACE_FILTER_NS_FULL_PREFIX }${ workspace }`;

const workspaceOptions = computed<WorkspaceOption[]>(() => store.getters['fleetWorkspaceOptions']);

const noneKnown = computed(() => !workspaceOptions.value.length);

const shownWorkspaces = computed<string[]>(() => (noneKnown.value ? Object.keys(store.getters['activeNamespaceCache']) : store.getters['selectedWorkspaces'] || []));

const options = computed(() => {
  const toOption = (label: string, value: string) => ({
    id: toId(value), kind: NAMESPACE_FILTER_KINDS.NAMESPACE, label
  });

  if (noneKnown.value) {
    return shownWorkspaces.value.map((workspace) => toOption(workspace, workspace));
  }

  // A detail page can show a workspace the user cannot list, eg one shared with them through a role
  const known = workspaceOptions.value.map(({ value }) => value);
  const unknown = shownWorkspaces.value.filter((workspace) => !known.includes(workspace));

  return [
    {
      id:    NAMESPACE_FILTER_ALL,
      kind:  NAMESPACE_FILTER_KINDS.SPECIAL,
      label: t(LABEL_KEYS.all),
    },
    {
      kind:     NAMESPACE_FILTER_KINDS.DIVIDER,
      label:    'Divider',
      disabled: true,
    },
    ...workspaceOptions.value.map(({ label, value }) => toOption(label, value)),
    ...unknown.map((workspace) => toOption(workspace, workspace)),
  ];
});

const selected = computed(() => shownWorkspaces.value.map(toId));

const select = (ids: string[]) => {
  const value = ids.map((id) => id.replace(NAMESPACE_FILTER_NS_FULL_PREFIX, ''));

  store.commit('updateWorkspace', { value, getters: store.getters });
  store.dispatch('prefs/set', { key: WORKSPACES, value });
};

const correctSelection = () => {
  const ids = workspaceOptions.value.map((option) => option.value);
  const value = validWorkspaces(store.getters['selectedWorkspaces'] || store.getters['savedWorkspaces'], ids);

  store.dispatch('setWorkspace', { value });
};

watch(workspaceOptions, correctSelection);
correctSelection();
</script>

<template>
  <NamespaceFilter
    data-testid="workspace-switcher"
    :filter-options="options"
    :selected="selected"
    :label-keys="LABEL_KEYS"
    shortcut="w"
    :disabled="disabled || noneKnown"
    @update:selected="select"
  />
</template>

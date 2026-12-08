<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { RcDropdownMenu } from '@components/RcDropdown';

const props = withDefaults(defineProps<{
  /** Extension entries (`ActionLocation.HEADER_MENU`) to list with the page's own, each carrying its `extensionAction` */
  extensionOptions?: any[],
}>(), { extensionOptions: () => [] });

const emit = defineEmits<{
  extensionAction: [action: any, event: Event],
}>();

const store = useStore();

// The page's entries count as weight 0. Sorting is stable, so ties keep the page's entries first, then extensions in
// the order added
const options = computed(() => [...(store.getters.pageActions || []), ...props.extensionOptions]
  .sort((a, b) => (Number(b.weight) || 0) - (Number(a.weight) || 0)));

const select = (event: Event, option: any) => {
  if (option.extensionAction) {
    emit('extensionAction', option.extensionAction, event);
  } else {
    store.dispatch('handlePageAction', option);
  }
};
</script>

<template>
  <rc-dropdown-menu
    :options="options"
    :button-aria-label="t('nav.actionMenu.label')"
    :dropdown-aria-label="t('nav.actionMenu.button.label')"
    data-testid="page-actions-menu-action-button"
    button-variant="tertiary"
    @select="select"
  />
</template>

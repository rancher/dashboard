<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import ButtonGroup from '@shell/components/ButtonGroup.vue';
import { useI18n } from '@shell/composables/useI18n';
import { OfferedView, ResourceView } from '../types/views';

const props = defineProps<{
  /** The views the user can switch to */
  views: OfferedView[],
  /** The view the page shows */
  currentView?: ResourceView,
}>();

const emit = defineEmits<{
  /** The api url of the view the user switched to */
  view: [url: string],
}>();

const { t } = useI18n(useStore());

const options = computed(() => props.views.map(({ view }) => ({ label: t(`internalApiUi.view.${ view }`, {}, true), value: view })));

// The button group also emits for the button that's already active
function switchView(view: ResourceView) {
  const offered = props.views.find((option) => option.view === view);

  if (offered && view !== props.currentView) {
    emit('view', offered.url);
  }
}
</script>

<template>
  <ButtonGroup
    v-if="options.length"
    :value="currentView || ''"
    :options="options"
    size="medium"
    data-testid="api-ui-views"
    @update:value="switchView"
  />
</template>

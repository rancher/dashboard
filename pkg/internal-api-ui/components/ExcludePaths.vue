<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import { useI18n } from '@shell/composables/useI18n';
import { queryParams, withParams } from '../utils/collection-query';
import { EXCLUDE_PARAM, writeSettings } from '../utils/settings';

const props = defineProps<{
  /** A steve resource or list's api url */
  apiUrl: string,
}>();

const emit = defineEmits<{
  /** The url with its excluded paths changed */
  navigate: [url: string],
}>();

const { t } = useI18n(useStore());

const paths = computed(() => queryParams(props.apiUrl).filter(([key]) => key === EXCLUDE_PARAM).map(([, value]) => value));

// The paths chosen here are also the ones later urls start with
function update(value: string[]) {
  const chosen = Array.from(new Set((value || []).map((path) => path.trim()).filter(Boolean)));

  writeSettings({ exclude: chosen });
  emit('navigate', withParams(props.apiUrl, { [EXCLUDE_PARAM]: chosen }));
}
</script>

<template>
  <LabeledSelect
    class="exclude-paths"
    :value="paths"
    :options="paths"
    :label="t('internalApiUi.exclude.label', {}, true)"
    :aria-label="t('internalApiUi.exclude.label', {}, true)"
    :placeholder="t('internalApiUi.exclude.placeholder', {}, true)"
    :tooltip="t('internalApiUi.exclude.tooltip', {}, true)"
    :multiple="true"
    :taggable="true"
    :searchable="true"
    :close-on-select="false"
    data-testid="api-ui-exclude"
    @update:value="update"
  />
</template>

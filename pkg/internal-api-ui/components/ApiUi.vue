<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useStore } from 'vuex';
import { Banner } from '@components/Banner';
import RichTranslation from '@shell/components/RichTranslation.vue';
import { useI18n } from '@shell/composables/useI18n';
import { VIEW_IN_API } from '@shell/store/prefs';
import { API_UI_CONTEXT, ApiUiContext } from './contexts';

const props = defineProps<{
  context: ApiUiContext
}>();

const store = useStore();
const route = useRoute();
const { t } = useI18n(store);

const enabled = computed(() => !!store.getters['prefs/get'](VIEW_IN_API));

const apiPath = computed(() => {
  const segments = route.params.apiPath;

  return Array.isArray(segments) ? segments.join('/') : segments || '';
});

// Taken from the full path rather than `route.query`, so repeated params (several `filter`) keep their order and encoding
const apiUrl = computed(() => {
  const { search } = new URL(route.fullPath, window.location.origin);

  return `/${ apiPath.value }${ search }`;
});

const routeClusterId = computed(() => route.params.cluster as string);

const clusterMismatch = computed(() => {
  if (props.context !== API_UI_CONTEXT.CLUSTER || !apiPath.value) {
    return false;
  }

  return apiPath.value.match(/^k8s\/clusters\/([^/]+)\//)?.[1] !== routeClusterId.value;
});
</script>

<template>
  <div class="api-ui">
    <Banner
      v-if="!enabled"
      color="warning"
      data-testid="api-ui-disabled"
    >
      <RichTranslation
        k="internalApiUi.disabled"
        tag="span"
      >
        <template #prefsLink="{ content }">
          <router-link :to="{ name: 'prefs' }">
            {{ content }}
          </router-link>
        </template>
      </RichTranslation>
    </Banner>

    <Banner
      v-else-if="clusterMismatch"
      color="error"
      data-testid="api-ui-cluster-mismatch"
    >
      {{ t('internalApiUi.clusterMismatch', { cluster: routeClusterId, path: apiUrl }, true) }}
    </Banner>

    <code
      v-else
      data-testid="api-ui-url"
    >{{ apiUrl }}</code>
  </div>
</template>

<style lang="scss" scoped>
.api-ui {
  display: flex;
  flex-direction: column;
  gap: var(--gap-md);
}
</style>

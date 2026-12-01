<script setup lang="ts">
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import { BLANK_CLUSTER } from '@shell/store/store-types';
import { pageForApiUrl } from './api-url';
import { API_UI_CONTEXT } from './contexts';

const { t } = useI18n(useStore());

const roots = [
  {
    key: 'norman', path: '/v3', to: pageForApiUrl('/v3', API_UI_CONTEXT.GLOBAL, BLANK_CLUSTER)
  },
  {
    key: 'steve', path: '/v1', to: pageForApiUrl('/v1', API_UI_CONTEXT.GLOBAL, BLANK_CLUSTER)
  },
];
</script>

<template>
  <div
    class="global-intro"
    data-testid="api-ui-global-intro"
  >
    <h1>{{ t('internalApiUi.intro.title', {}, true) }}</h1>
    <p>{{ t('internalApiUi.intro.description', {}, true) }}</p>
    <ul class="roots">
      <li
        v-for="root in roots"
        :key="root.key"
      >
        <router-link
          :to="root.to"
          :data-testid="`api-ui-root-${ root.key }`"
        >
          {{ t(`internalApiUi.intro.${ root.key }.label`, {}, true) }} <code>{{ root.path }}</code>
        </router-link>
        <p class="text-muted">
          {{ t(`internalApiUi.intro.${ root.key }.description`, {}, true) }}
        </p>
      </li>
    </ul>
  </div>
</template>

<style lang="scss" scoped>
.global-intro {
  max-width: 800px;

  .roots {
    list-style: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--gap-md);

    li p {
      margin: 4px 0 0;
    }
  }
}
</style>

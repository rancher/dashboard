<script setup lang="ts">
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';

defineProps<{
  title?: string,
  /** The API url the page requests */
  url: string,
  loading: boolean,
}>();

const emit = defineEmits<{
  reload: []
}>();

const { t } = useI18n(useStore());
</script>

<template>
  <div
    class="header-bar"
    data-testid="api-ui-header-bar"
  >
    <div class="heading">
      <h1
        v-if="title"
        data-testid="api-ui-title"
      >
        {{ title }}
      </h1>
      <code
        class="url"
        data-testid="api-ui-url"
      >{{ url }}</code>
    </div>
    <div class="actions">
      <button
        type="button"
        class="btn role-secondary"
        data-testid="api-ui-reload"
        :disabled="loading"
        @click="emit('reload')"
      >
        <i
          :class="['icon', loading ? 'icon-spinner icon-spin' : 'icon-refresh']"
          aria-hidden="true"
        />
        {{ t('internalApiUi.header.reload', {}, true) }}
      </button>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.header-bar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--gap-md);

  .heading {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;

    h1 {
      margin: 0;
    }

    .url {
      word-break: break-all;
    }
  }

  .actions {
    display: flex;
    gap: var(--gap);
    flex-shrink: 0;
  }

  .btn .icon {
    margin-right: 4px;
  }
}
</style>

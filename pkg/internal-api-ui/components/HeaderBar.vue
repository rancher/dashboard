<script setup lang="ts">
import AsyncButton, { AsyncButtonCallback } from '@shell/components/AsyncButton.vue';

defineProps<{
  title?: string,
  /** The API url the page requests */
  url: string,
  loading: boolean,
}>();

const emit = defineEmits<{
  /** `done` is called once the reload has finished, with whether it worked */
  reload: [done: AsyncButtonCallback]
}>();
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
      <AsyncButton
        mode="manual-refresh"
        action-color="role-secondary"
        component-testid="api-ui-reload"
        :disabled="loading"
        @click="(done: AsyncButtonCallback) => emit('reload', done)"
      />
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
}
</style>

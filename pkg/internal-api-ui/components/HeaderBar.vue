<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import { RcButtonSplit } from '@components/RcButtonSplit';
import { useI18n } from '@shell/composables/useI18n';
import { Operation } from './operations';

const props = defineProps<{
  title?: string,
  /** The API url the page requests */
  url: string,
  loading: boolean,
  /** What the user can do with this response, offered beside Refresh */
  operations: Operation[],
}>();

const emit = defineEmits<{
  reload: [],
  operation: [operation: Operation],
}>();

const { t } = useI18n(useStore());

const items = computed(() => props.operations.map((operation) => ({ id: operation, label: t(`internalApiUi.operation.${ operation }`, {}, true) })));

// The split button gives back the item's id as a plain string
function select(id: string) {
  const operation = props.operations.find((offered) => offered === id);

  if (operation) {
    emit('operation', operation);
  }
}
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
    <div
      class="actions"
      :data-testid="items.length ? 'api-ui-actions' : undefined"
    >
      <RcButtonSplit
        v-if="items.length"
        variant="secondary"
        :items="items"
        :left-icon="loading ? undefined : 'refresh'"
        :disabled="loading"
        :aria-label-trigger="t('internalApiUi.header.operations', {}, true)"
        @click="emit('reload')"
        @select="select"
      >
        <template
          v-if="loading"
          #before
        >
          <i
            class="icon icon-spinner icon-spin"
            aria-hidden="true"
          />
        </template>
        {{ t('internalApiUi.header.refresh', {}, true) }}
      </RcButtonSplit>
      <RcButton
        v-else
        variant="secondary"
        data-testid="api-ui-refresh"
        :left-icon="loading ? undefined : 'refresh'"
        :disabled="loading"
        @click="emit('reload')"
      >
        <template
          v-if="loading"
          #before
        >
          <i
            class="icon icon-spinner icon-spin"
            aria-hidden="true"
          />
        </template>
        {{ t('internalApiUi.header.refresh', {}, true) }}
      </RcButton>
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

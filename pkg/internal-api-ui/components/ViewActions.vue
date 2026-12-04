<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import { RcButtonSplit } from '@components/RcButtonSplit';
import { useI18n } from '@shell/composables/useI18n';
import { OPERATION, OfferedOperation } from '../types/operations';

const props = defineProps<{
  loading: boolean,
  /** What the user can do with this response, offered beside Refresh */
  operations: OfferedOperation[],
}>();

const emit = defineEmits<{
  reload: [],
  operation: [operation: OfferedOperation],
}>();

const { t } = useI18n(useStore());

const idOf = ({ operation, action }: OfferedOperation) => (action ? `${ operation }:${ action }` : operation);

const labelOf = ({ operation, action }: OfferedOperation) => (operation === OPERATION.ACTION ? t('internalApiUi.operation.action', { action }, true) : t(`internalApiUi.operation.${ operation }`, {}, true));

// The first operation is the split button's own, the rest are its menu
const first = computed(() => props.operations[0]);
const items = computed(() => props.operations.slice(1).map((offered) => ({ id: idOf(offered), label: labelOf(offered) })));

// The split button gives back the item's id as a plain string
function select(id: string) {
  const operation = props.operations.find((offered) => idOf(offered) === id);

  if (operation) {
    emit('operation', operation);
  }
}
</script>

<template>
  <div
    class="view-actions"
    data-testid="api-ui-view-actions"
  >
    <RcButton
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
    <div
      v-if="first && items.length"
      class="actions"
      data-testid="api-ui-actions"
    >
      <RcButtonSplit
        variant="secondary"
        :items="items"
        :aria-label-trigger="t('internalApiUi.header.operations', {}, true)"
        @click="emit('operation', first)"
        @select="select"
      >
        {{ labelOf(first) }}
      </RcButtonSplit>
    </div>
    <RcButton
      v-else-if="first"
      variant="secondary"
      data-testid="api-ui-operation"
      @click="emit('operation', first)"
    >
      {{ labelOf(first) }}
    </RcButton>
  </div>
</template>

<style lang="scss" scoped>
// Refresh on the left, the operations on the right
.view-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--gap);

  // The split button's dropdown places its menu against its own wrapper, which is inline: in a flex box it's the
  // button's height rather than the text line's, so the menu opens below the button, not over it
  .actions {
    display: flex;
  }
}
</style>

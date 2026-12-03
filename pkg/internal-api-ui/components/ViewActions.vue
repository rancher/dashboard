<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import { RcButtonSplit } from '@components/RcButtonSplit';
import ButtonGroup from '@shell/components/ButtonGroup.vue';
import { useI18n } from '@shell/composables/useI18n';
import { OPERATION, OfferedOperation } from './operations';
import { OfferedView, ResourceView } from './views';

const props = defineProps<{
  loading: boolean,
  /** What the user can do with this response, offered beside Refresh */
  operations: OfferedOperation[],
  /** The views the user can switch to */
  views?: OfferedView[],
  /** The view the page shows */
  currentView?: ResourceView,
}>();

const emit = defineEmits<{
  reload: [],
  operation: [operation: OfferedOperation],
  /** The api url of the view the user switched to */
  view: [url: string],
}>();

const { t } = useI18n(useStore());

const idOf = ({ operation, action }: OfferedOperation) => (action ? `${ operation }:${ action }` : operation);

const items = computed(() => props.operations.map((offered) => ({
  id:    idOf(offered),
  label: offered.operation === OPERATION.ACTION ? t('internalApiUi.operation.action', { action: offered.action }, true) : t(`internalApiUi.operation.${ offered.operation }`, {}, true),
})));

const viewOptions = computed(() => (props.views || []).map(({ view }) => ({ label: t(`internalApiUi.view.${ view }`, {}, true), value: view })));

// The button group also emits for the button that's already active
function switchView(view: ResourceView) {
  const offered = props.views?.find((option) => option.view === view);

  if (offered && view !== props.currentView) {
    emit('view', offered.url);
  }
}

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
    <ButtonGroup
      v-if="viewOptions.length"
      :value="currentView"
      :options="viewOptions"
      size="small"
      data-testid="api-ui-views"
      @update:value="switchView"
    />
    <div
      v-if="items.length"
      data-testid="api-ui-actions"
    >
      <RcButtonSplit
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
    </div>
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
</template>

<style lang="scss" scoped>
.view-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--gap);
}
</style>

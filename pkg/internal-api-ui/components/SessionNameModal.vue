<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { useStore } from 'vuex';
import { LabeledInput } from '@components/Form/LabeledInput';
import { RcButton } from '@components/RcButton';
import { RcModal } from '@components/RcModal';
import { useI18n } from '@shell/composables/useI18n';

/**
 * Names a new session. A name is needed, and one no other session has
 */
const props = defineProps<{
  modal: { show: boolean, onClose:() => void },
  title: string,
  confirmLabel: string,
  initialName: string,
  // The names other sessions have
  taken: string[],
  onConfirm: (name: string) => void,
}>();

const { t } = useI18n(useStore());

const name = ref(props.initialName);
const trimmed = computed(() => name.value.trim());
const duplicate = computed(() => props.taken.includes(trimmed.value));
const errorId = useId();

function confirm() {
  if (trimmed.value && !duplicate.value) {
    props.onConfirm(trimmed.value);
    props.modal.onClose();
  }
}
</script>

<template>
  <RcModal
    :show="modal.show"
    :title="title"
    data-testid="api-ui-session-name"
    @close="modal.onClose"
  >
    <form
      class="session-name"
      @submit.prevent="confirm"
    >
      <LabeledInput
        v-model:value="name"
        :label="t('internalApiUi.sessions.name', {}, true)"
        autofocus
        aria-required="true"
        :aria-invalid="duplicate ? 'true' : undefined"
        :aria-describedby="duplicate ? errorId : undefined"
        data-testid="api-ui-session-name-input"
      />
      <p
        v-if="duplicate"
        :id="errorId"
        class="text-error"
        role="alert"
        data-testid="api-ui-session-name-duplicate"
      >
        {{ t('internalApiUi.sessions.duplicate', { name: trimmed }, true) }}
      </p>
    </form>

    <template #actions>
      <RcButton
        variant="tertiary"
        size="large"
        data-testid="api-ui-session-name-cancel"
        @click="modal.onClose"
      >
        {{ t('generic.cancel') }}
      </RcButton>
      <RcButton
        variant="primary"
        size="large"
        :disabled="!trimmed || duplicate"
        data-testid="api-ui-session-name-confirm"
        @click="confirm"
      >
        {{ confirmLabel }}
      </RcButton>
    </template>
  </RcModal>
</template>

<style lang="scss" scoped>
.session-name {
  display: flex;
  flex-direction: column;
  gap: 8px;

  p {
    margin: 0;
  }
}
</style>

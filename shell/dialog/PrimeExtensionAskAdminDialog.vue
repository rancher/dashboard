<script setup lang="ts">
import { computed, PropType, ref } from 'vue';
import { useStore } from 'vuex';
import { LabeledInput } from '@components/Form/LabeledInput';
import { RcButton } from '@components/RcButton';
import { RcModal } from '@components/RcModal';
import { useI18n } from '@shell/composables/useI18n';
import { copyTextToClipboard } from '@shell/utils/clipboard';
import { PrimeExtensionItem } from '@shell/composables/usePrimeExtensions';

/**
 * "Ask your admin", UI only (v2.18): a ready-to-send message the user copies to their administrator.
 * A request queue (Atlassian / Slack style) is a separate project.
 */
const props = defineProps({
  /**
   * `show` and the `close` handler, from whoever owns this dialog's visibility
   */
  modal: {
    type:     Object as PropType<{ show: boolean, onClose: () => void }>,
    required: true
  },

  item: {
    type:     Object as PropType<Pick<PrimeExtensionItem, 'name' | 'label' | 'gives' | 'needs'>>,
    required: true
  },

  /**
   * What the user asks for: a Prime extension (`prime`), any other available extension (`install`), or help with an
   * installed one (`installed`), e.g. an update
   */
  kind: {
    type:    String as PropType<'prime' | 'install' | 'installed'>,
    default: 'prime'
  }
});

const store = useStore();
const { t } = useI18n(store);

const reason = ref('');
const copied = ref(false);

const message = computed(() => {
  const key = {
    prime: 'message', install: 'messageInstall', installed: 'messageInstalled'
  }[props.kind];
  const base = t(`primeExtensions.askAdmin.${ key }`, {
    name:  props.item.label,
    url:   window.location.origin,
    gives: props.item.gives,
    needs: props.item.needs,
  }, true);

  return reason.value.trim() ? `${ base }\n${ t(props.kind === 'installed' ? 'primeExtensions.askAdmin.messageReasonInstalled' : 'primeExtensions.askAdmin.messageReason', { reason: reason.value.trim() }, true) }` : base;
});

const copy = async() => {
  await copyTextToClipboard(message.value);
  copied.value = true;
  setTimeout(() => {
    copied.value = false;
  }, 3000);
};
</script>

<template>
  <RcModal
    v-bind="modal"
    :title="t('primeExtensions.askAdmin.title', {}, true)"
    data-testid="prime-extension-ask-admin"
  >
    <div class="ask-admin">
      <p class="ask-admin__lead">
        {{ t(kind === 'installed' ? 'primeExtensions.askAdmin.leadInstalled' : 'primeExtensions.askAdmin.lead', {}, true) }}
      </p>
      <LabeledInput
        v-model:value="reason"
        :label="t(kind === 'installed' ? 'primeExtensions.askAdmin.reasonLabelInstalled' : 'primeExtensions.askAdmin.reasonLabel', {}, true)"
        :placeholder="t(kind === 'installed' ? 'primeExtensions.askAdmin.reasonPlaceholderInstalled' : 'primeExtensions.askAdmin.reasonPlaceholder', {}, true)"
        data-testid="prime-extension-ask-admin-reason"
      />
      <div>
        <div class="ask-admin__label">
          {{ t('primeExtensions.askAdmin.messageLabel', {}, true) }}
        </div>
        <pre
          class="ask-admin__message"
          data-testid="prime-extension-ask-admin-message"
        >{{ message }}</pre>
      </div>
      <p class="ask-admin__who">
        {{ t('primeExtensions.askAdmin.whoIsAdmin', {}, true) }}
      </p>
    </div>

    <template #primary-action>
      <RcButton
        variant="primary"
        size="large"
        :left-icon="copied ? 'checkmark' : 'copy'"
        data-testid="prime-extension-ask-admin-copy"
        @click="copy"
      >
        {{ copied ? t('primeExtensions.askAdmin.copied', {}, true) : t('primeExtensions.askAdmin.copy', {}, true) }}
      </RcButton>
    </template>
  </RcModal>
</template>

<style lang="scss" scoped>
.ask-admin {
  display: flex;
  flex-direction: column;
  gap: 16px;

  &__lead, &__who {
    margin: 0;
  }

  &__who {
    color: var(--muted);
  }

  &__label {
    margin-bottom: 4px;
    color: var(--input-label);
  }

  &__message {
    margin: 0;
    padding: 12px 16px;
    border: 1px solid var(--border);
    border-radius: var(--border-radius-md);
    background: var(--body-bg);
    font-family: inherit;
    white-space: pre-wrap;
  }
}
</style>

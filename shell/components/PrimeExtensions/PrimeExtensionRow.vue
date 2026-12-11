<script setup lang="ts">
import { PropType } from 'vue';
import { useStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import { RcIcon } from '@components/RcIcon';
import { RcStatusBadge } from '@components/Pill';
import { useI18n } from '@shell/composables/useI18n';
import { PrimeExtensionItem } from '@shell/composables/usePrimeExtensions';

/**
 * A Prime extension in a list: what it is, why it's recommended, what it gives, and its one action
 * ("View details" for admins, where they install; ask your admin for everyone else)
 */
defineProps({
  item: {
    type:     Object as PropType<PrimeExtensionItem>,
    required: true
  },

  isAdmin: {
    type:    Boolean,
    default: false
  },

  /**
   * Offer "Not for us" on recommended extensions
   */
  canDismiss: {
    type:    Boolean,
    default: true
  }
});

const emit = defineEmits(['details', 'ask', 'dismiss', 'restore']);

const store = useStore();
const { t } = useI18n(store);
</script>

<template>
  <li
    class="prime-row"
    :data-testid="`prime-extension-${ item.name }`"
  >
    <RcIcon
      class="prime-row__icon"
      :type="item.icon"
      size="xlarge"
    />
    <div class="prime-row__body">
      <div class="prime-row__title">
        <span class="prime-row__name">{{ item.label }}</span>
        <RcStatusBadge
          v-if="item.recommended"
          v-clean-tooltip="t('primeExtensions.labels.recommendedTooltip', { reason: item.reason }, true)"
          status="info"
          data-testid="prime-extension-recommended"
        >
          {{ t('primeExtensions.labels.recommended', {}, true) }}
        </RcStatusBadge>
        <RcStatusBadge
          v-if="item.installed"
          status="success"
        >
          {{ t('primeExtensions.labels.installed', {}, true) }}
        </RcStatusBadge>
        <RcStatusBadge
          v-if="item.experimental"
          status="none"
        >
          {{ t('primeExtensions.labels.experimental', {}, true) }}
        </RcStatusBadge>
        <RcStatusBadge
          v-if="item.incompatible"
          status="warning"
        >
          {{ t('primeExtensions.labels.incompatible', {}, true) }}
        </RcStatusBadge>
      </div>
      <p
        v-if="item.recommended"
        class="prime-row__reason"
      >
        {{ item.reason }}
      </p>
      <p class="prime-row__gives">
        {{ item.gives }}
      </p>
    </div>
    <div
      v-if="!item.installed && !item.incompatible"
      class="prime-row__actions"
    >
      <RcButton
        v-if="isAdmin"
        variant="secondary"
        size="small"
        :data-testid="`prime-extension-details-${ item.name }`"
        @click="emit('details', item)"
      >
        {{ t('primeExtensions.actions.viewDetails', {}, true) }}
      </RcButton>
      <RcButton
        v-else
        variant="secondary"
        size="small"
        :data-testid="`prime-extension-ask-${ item.name }`"
        @click="emit('ask', item)"
      >
        {{ t('primeExtensions.actions.askAdmin', {}, true) }}
      </RcButton>
      <RcButton
        v-if="canDismiss && item.recommended"
        v-clean-tooltip="t('primeExtensions.actions.dismissTooltip', {}, true)"
        variant="link"
        size="small"
        :data-testid="`prime-extension-dismiss-${ item.name }`"
        @click="emit('dismiss', item)"
      >
        {{ t('primeExtensions.actions.dismiss', {}, true) }}
      </RcButton>
      <RcButton
        v-else-if="canDismiss && item.dismissed"
        variant="link"
        size="small"
        :data-testid="`prime-extension-restore-${ item.name }`"
        @click="emit('restore', item)"
      >
        {{ t('primeExtensions.actions.restore', {}, true) }}
      </RcButton>
    </div>
  </li>
</template>

<style lang="scss" scoped>
.prime-row {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 16px 0;

  & + & {
    border-top: 1px solid var(--border);
  }

  &__icon {
    flex-shrink: 0;
    margin-top: 2px;
  }

  &__body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  &__title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  &__name {
    font-size: 14px;
    font-weight: 600;
    line-height: 20px;
  }

  &__reason {
    margin: 0;
    font-size: 13px;
    line-height: 20px;
  }

  &__gives {
    margin: 0;
    font-size: 14px;
    line-height: 20px;
    color: var(--muted);
  }

  &__actions {
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    align-items: flex-end;
    gap: 4px;
  }
}
</style>

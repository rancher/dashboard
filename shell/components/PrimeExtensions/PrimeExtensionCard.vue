<script setup lang="ts">
import { computed, PropType } from 'vue';
import { useStore } from 'vuex';
import { RcItemCard, RcItemCardAction } from '@components/RcItemCard';
import { RcStatusBadge } from '@components/Pill';
import ActionMenu from '@shell/components/ActionMenuShell.vue';
import day from 'dayjs';
import AppChartCardFooter from '@shell/pages/c/_cluster/apps/charts/AppChartCardFooter.vue';
import AppChartCardSubHeader from '@shell/pages/c/_cluster/apps/charts/AppChartCardSubHeader.vue';
import { useI18n } from '@shell/composables/useI18n';
import { PrimeExtensionItem } from '@shell/composables/usePrimeExtensions';

/**
 * A Prime extension as a catalogue card (Apps and Marketplace spec, extensions variant): no buttons on the card, every
 * action in the kebab, the card itself runs the one action (the details drawer, where admins install; ask your admin
 * for everyone else).
 * "Recommended" (or "Not recommended" once dismissed) sits on the title row, just left of the kebab; other tags
 * (experimental) go in the footer under the body, behind the tag icon, as on the existing extension cards; "needs a
 * newer Rancher" is a status icon with a tooltip, as the existing cards show incompatibility. The body is short prose.
 */
const props = defineProps({
  item: {
    type:     Object as PropType<PrimeExtensionItem>,
    required: true
  },

  isAdmin: {
    type:    Boolean,
    default: false
  },

  /**
   * Offer "Not for us" (recommended) and "Recommend again" (dismissed) in the kebab
   */
  canDismiss: {
    type:    Boolean,
    default: true
  }
});

const emit = defineEmits(['install', 'ask', 'dismiss', 'restore']);

const store = useStore();
const { t } = useI18n(store);

const actionable = computed(() => !props.item.installed && !props.item.incompatible);

const actions = computed(() => {
  const list: any[] = [];

  if (actionable.value) {
    list.push(props.isAdmin ? {
      action: 'install', label: t('primeExtensions.actions.install', {}, true), enabled: true
    } : {
      action: 'ask', label: t('primeExtensions.actions.askAdmin', {}, true), enabled: true
    });
  }

  if (props.canDismiss && props.item.recommended) {
    list.push({
      action: 'dismiss', label: t('primeExtensions.actions.dismiss', {}, true), enabled: true
    });
  } else if (props.canDismiss && props.item.dismissed) {
    list.push({
      action: 'restore', label: t('primeExtensions.actions.restore', {}, true), enabled: true
    });
  }

  return list;
});

const act = () => {
  if (actionable.value) {
    emit(props.isAdmin ? 'install' : 'ask', props.item);
  }
};

const onAction = (payload: any) => {
  if (['install', 'ask', 'dismiss', 'restore'].includes(payload?.action)) {
    emit(payload.action, props.item);
  }
};

const header = computed(() => {
  const statuses: any[] = [];

  if (props.item.incompatible) {
    statuses.push({
      icon: 'icon-alert-alt', color: 'error', tooltip: { text: t('primeExtensions.labels.incompatible', {}, true) }
    });
  }

  if (props.item.installed) {
    statuses.push({
      icon: 'icon-confirmation-alt', color: 'success', tooltip: { text: t('primeExtensions.labels.installed', {}, true) }
    });
  }

  return { title: { text: props.item.label }, statuses };
});

// Same subtitle as the existing extension cards: version, then last updated
const subHeaderItems = computed(() => {
  const list = [{
    icon: 'icon-version-alt', iconTooltip: { key: 'tableHeaders.version' }, label: props.item.version
  }];

  if (props.item.updated) {
    list.push({
      icon: 'icon-refresh-alt', iconTooltip: { key: 'tableHeaders.lastUpdated' }, label: day(props.item.updated).format('MMM D, YYYY')
    });
  }

  return list;
});

// Same footer as the existing extension cards: tag icon, then the labels
const footerItems = computed(() => {
  const labels: string[] = [];

  if (props.item.experimental) {
    labels.push(t('primeExtensions.labels.experimental', {}, true));
  }

  return labels.length ? [{
    icon: 'tag-alt', iconTooltip: { key: 'generic.tags' }, labels
  }] : [];
});
</script>

<template>
  <rc-item-card
    :id="`prime-${ item.name }`"
    :header="header"
    :image="{ icon: item.icon, alt: { text: '' } }"
    :clickable="actionable"
    :data-testid="`prime-extension-card-${ item.name }`"
    @card-click="act"
  >
    <template #item-card-actions>
      <div class="prime-card__header-right">
        <!-- Focusable, so keyboard and touch users can read why it's recommended too (QA F2) -->
        <RcStatusBadge
          v-if="item.recommended"
          v-clean-tooltip="{ content: t('primeExtensions.labels.recommendedTooltip', { reason: item.reason }, true), triggers: ['hover', 'focus'] }"
          status="info"
          tabindex="0"
          :aria-label="t('primeExtensions.labels.recommendedTooltip', { reason: item.reason }, true)"
          data-testid="prime-extension-recommended"
          @click.stop
          @keydown.enter.stop
          @keydown.space.stop.prevent
        >
          {{ t('primeExtensions.labels.recommended', {}, true) }}
        </RcStatusBadge>
        <RcStatusBadge
          v-if="item.dismissed"
          v-clean-tooltip="t('primeExtensions.actions.dismissTooltip', {}, true)"
          status="none"
        >
          {{ t('primeExtensions.labels.dismissed', {}, true) }}
        </RcStatusBadge>
        <rc-item-card-action v-if="actions.length">
          <ActionMenu
            data-testid="item-card-header-action-menu"
            :button-aria-label="t('itemCard.actionMenu.label', { cardTitle: item.label })"
            :custom-actions="actions"
            @action-invoked="onAction"
          />
        </rc-item-card-action>
      </div>
    </template>
    <template #item-card-sub-header>
      <AppChartCardSubHeader :items="subHeaderItems" />
    </template>
    <template #item-card-content>
      <p class="prime-card__description">
        {{ item.description }}
      </p>
    </template>
    <template
      v-if="footerItems.length"
      #item-card-footer
    >
      <AppChartCardFooter :items="footerItems" />
    </template>
  </rc-item-card>
</template>

<style lang="scss" scoped>
.prime-card {
  &__header-right {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  // Short prose, at most 5 lines (the catalogue card clamps its description the same way, at 3)
  &__description {
    display: -webkit-box;
    -webkit-line-clamp: 5;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin: 0;
    line-height: 21px;
    word-break: break-word;
  }
}
</style>

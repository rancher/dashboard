<script>
import IconMessage from '@shell/components/IconMessage.vue';
import { RcItemCard } from '@components/RcItemCard';
import AppChartCardSubHeader from '@shell/pages/c/_cluster/apps/charts/AppChartCardSubHeader';
import AppChartCardFooter from '@shell/pages/c/_cluster/apps/charts/AppChartCardFooter.vue';

/**
 * The grid of extension cards, which doubles as the panel the page's tabs control.
 */
export default {
  name: 'ExtensionCardGrid',

  components: {
    IconMessage,
    RcItemCard,
    AppChartCardSubHeader,
    AppChartCardFooter,
  },

  props: {
    /** Id the tabs point at, so they and this panel are programmatically associated. */
    panelId: {
      type:     String,
      required: true,
    },

    /** One entry per card, already shaped for `RcItemCard`. */
    cards: {
      type:    Array,
      default: () => [],
    },

    /** Id of the selected tab's button, absent until a tab has been selected. */
    labelledBy: {
      type:    String,
      default: undefined,
    },

    /** Shown in place of the grid when the selected tab has nothing in it. */
    emptyMessage: {
      type:    String,
      default: '',
    },
  },

  emits: ['card-click', 'action-invoked'],
};
</script>

<template>
  <div
    :id="panelId"
    class="plugin-cards"
    role="tabpanel"
    :aria-labelledby="labelledBy || undefined"
    tabindex="0"
  >
    <IconMessage
      v-if="cards.length === 0"
      :vertical="true"
      :subtle="true"
      icon="icon-extension"
      class="mmt-9"
      :message="emptyMessage"
    />
    <template v-else>
      <rc-item-card
        v-for="card in cards"
        :id="card.id"
        :key="card.id"
        :class="{ 'single-card': cards.length === 1 }"
        :header="card.header"
        :image="card.image"
        :content="card.content"
        :actions="card.actions"
        :clickable="true"
        @card-click="$emit('card-click', card)"
        @action-invoked="(payload) => $emit('action-invoked', payload, card)"
      >
        <template #item-card-sub-header>
          <AppChartCardSubHeader :items="card.subHeaderItems" />
        </template>
        <template #item-card-footer>
          <AppChartCardFooter :items="card.footerItems" />
        </template>
      </rc-item-card>
    </template>
  </div>
</template>

<style lang="scss" scoped>
  .plugin-cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
    grid-gap: var(--gap-md);
    width: 100%;
    height: max-content;
    overflow: hidden;
    padding-bottom: 48px;

    .single-card {
      max-width: 500px;
    }
  }
</style>

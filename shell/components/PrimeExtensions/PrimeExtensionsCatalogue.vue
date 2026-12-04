<script setup lang="ts">
import { onMounted } from 'vue';
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import { usePrimeExtensions } from '@shell/composables/usePrimeExtensions';
import PrimeExtensionCard from '@shell/components/PrimeExtensions/PrimeExtensionCard.vue';

/**
 * rancher/ux#589: the Prime Extensions tab of the Extensions page. All 13 in one grid (recommended first), catalogue
 * cards (Apps and Marketplace spec). Read-only with "Ask your admin" for standard users.
 */
const store = useStore();
const { t } = useI18n(store);

const {
  isAdmin, loadRepos, items, recommended, openDetails, askAdmin, dismiss, restore
} = usePrimeExtensions(store, t);

onMounted(loadRepos);
</script>

<template>
  <div
    class="prime-catalogue"
    data-testid="prime-extensions-catalogue"
  >
    <p class="prime-catalogue__intro">
      {{ isAdmin ? t(recommended.length ? 'primeExtensions.intro' : 'primeExtensions.introNoneRecommended', {}, true) : t('primeExtensions.introStandardUser', {}, true) }}
    </p>

    <div class="prime-catalogue__cards">
      <PrimeExtensionCard
        v-for="item in items"
        :key="item.name"
        :item="item"
        :is-admin="isAdmin"
        @install="openDetails"
        @ask="askAdmin"
        @dismiss="dismiss(item.name)"
        @restore="restore(item.name)"
      />
    </div>
  </div>
</template>

<style lang="scss" scoped>
.prime-catalogue {
  display: flex;
  flex-direction: column;
  gap: 16px;

  &__intro {
    margin: 0;
    color: var(--muted);
  }

  // The catalogue grid (Apps and Marketplace library spec): equal columns, min 400px, 16px gaps
  &__cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(400px, 1fr));
    gap: 16px;
  }
}
</style>

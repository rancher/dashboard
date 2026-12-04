<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import { usePrimeExtensions } from '@shell/composables/usePrimeExtensions';
import PrimeExtensionCard from '@shell/components/PrimeExtensions/PrimeExtensionCard.vue';

/**
 * rancher/ux#589: "Recommended for your environment" on the home page, under the clusters table and as wide.
 * Prime only, and only while at least one suitable extension isn't installed (and wasn't dismissed). Up to 3 catalogue
 * cards in the catalogue grid; "View all Prime Extensions" goes to the Extensions page, Prime Extensions tab.
 */
const store = useStore();
const { t } = useI18n(store);

const {
  isPrime, isAdmin, repoState, loadRepos, recommended, openDetails, askAdmin, dismiss, primeTabRoute
} = usePrimeExtensions(store, t);

onMounted(loadRepos);

const visible = computed(() => isPrime.value && recommended.value.length > 0);
const top = computed(() => recommended.value.slice(0, 3));

// Admins hear about the repository in one line; the Prime Extensions tab has the full note
const repoNote = computed(() => {
  switch (repoState.value) {
  case 'none':
    return t('primeExtensions.repo.noneShort', {}, true);
  case 'downloading':
    return t('primeExtensions.repo.downloadingShort', {}, true);
  case 'failed':
    return t('primeExtensions.repo.failedShort', {}, true);
  default:
    return '';
  }
});
</script>

<template>
  <section
    v-if="visible"
    class="prime-home"
    aria-labelledby="prime-home-title"
    data-testid="prime-extensions-home"
  >
    <div class="prime-home__header">
      <div class="prime-home__heading">
        <h2
          id="prime-home-title"
          class="prime-home__title"
        >
          {{ t('primeExtensions.home.title', {}, true) }}
        </h2>
        <router-link
          :to="primeTabRoute"
          data-testid="prime-extensions-home-all"
        >
          {{ t('primeExtensions.actions.viewAll', {}, true) }}
        </router-link>
      </div>
      <p
        v-if="isAdmin && repoNote"
        class="prime-home__note"
        data-testid="prime-extensions-home-repo"
      >
        {{ repoNote }}
      </p>
    </div>
    <div class="prime-home__cards">
      <PrimeExtensionCard
        v-for="item in top"
        :key="item.name"
        :item="item"
        :is-admin="isAdmin"
        @install="openDetails"
        @ask="askAdmin"
        @dismiss="dismiss(item.name)"
      />
    </div>
  </section>
</template>

<style lang="scss" scoped>
.prime-home {
  display: flex;
  flex-direction: column;
  gap: 16px;

  // The home page spaces its panels 20px apart (`.panel:not(:first-child)` in home.vue); this section gets 16px more
  // between the clusters table and its title (rancher/ux#589 Review), so it needs at least that selector's weight
  &.panel:not(:first-child) {
    margin-top: 36px;
  }

  // Same row as the clusters table's heading (`.table-heading`: 39px high, title then link)
  &__heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 39px;
  }

  // Styled like the "Clusters" heading (an H1 there: 24px, the base heading weight)
  &__title {
    margin: 0;
    font-size: 24px;
  }

  // The repository note sits 8px under the heading row (the section's other gaps are 16px)
  &__header {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__note {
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

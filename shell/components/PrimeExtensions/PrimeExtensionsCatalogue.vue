<script setup lang="ts">
import { onMounted } from 'vue';
import { useStore } from 'vuex';
import { Banner } from '@components/Banner';
import { useI18n } from '@shell/composables/useI18n';
import { usePrimeExtensions } from '@shell/composables/usePrimeExtensions';
import PrimeExtensionCard from '@shell/components/PrimeExtensions/PrimeExtensionCard.vue';
import { CATALOG } from '@shell/config/types';
import { NAME as APP_PRODUCT } from '@shell/config/product/apps';

/**
 * rancher/ux#589: the Prime Extensions tab of the Extensions page. All 13 in one grid (recommended first), catalogue
 * cards (Apps and Marketplace spec). Read-only with "Ask your admin" for standard users.
 */
defineProps({
  /**
   * The page already shows the Prime repository downloading or failing in its own banners: don't repeat it here
   */
  hidePendingNotes: {
    type:    Boolean,
    default: false
  }
});

const store = useStore();
const { t } = useI18n(store);

const {
  isAdmin, repoState, loadRepos, items, recommended, openDetails, askAdmin, dismiss, restore
} = usePrimeExtensions(store, t);

onMounted(loadRepos);

const reposRoute = {
  name:   'c-cluster-product-resource',
  params: {
    cluster: 'local', product: APP_PRODUCT, resource: CATALOG.CLUSTER_REPO
  }
};
</script>

<template>
  <div
    class="prime-catalogue"
    data-testid="prime-extensions-catalogue"
  >
    <p class="prime-catalogue__intro">
      {{ isAdmin ? t(recommended.length ? 'primeExtensions.intro' : 'primeExtensions.introNoneRecommended', {}, true) : t('primeExtensions.introStandardUser', {}, true) }}
    </p>
    <template v-if="isAdmin">
      <Banner
        v-if="repoState === 'none'"
        color="info"
        class="prime-catalogue__banner"
        data-testid="prime-extensions-repo-none"
      >
        {{ t('primeExtensions.repo.none', {}, true) }}
      </Banner>
      <Banner
        v-else-if="repoState === 'downloading' && !hidePendingNotes"
        color="info"
        class="prime-catalogue__banner"
        data-testid="prime-extensions-repo-downloading"
      >
        <i
          class="icon icon-spinner icon-spin mr-10"
          aria-hidden="true"
        />
        {{ t('primeExtensions.repo.downloading', {}, true) }}
      </Banner>
      <Banner
        v-else-if="repoState === 'failed' && !hidePendingNotes"
        color="error"
        class="prime-catalogue__banner"
        data-testid="prime-extensions-repo-failed"
      >
        {{ t('primeExtensions.repo.failed', {}, true) }}
        <router-link
          :to="reposRoute"
          class="ml-5"
        >
          {{ t('primeExtensions.repo.retry', {}, true) }}
        </router-link>
      </Banner>
    </template>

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

  &__banner {
    margin: 0;
  }

  // The catalogue grid (Apps and Marketplace library spec): equal columns, min 400px, 16px gaps
  &__cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(400px, 1fr));
    gap: 16px;
  }
}
</style>

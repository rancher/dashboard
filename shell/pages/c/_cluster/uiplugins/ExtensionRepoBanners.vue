<script>
import Banner from '@components/Banner/Banner.vue';
import { RcButton } from '@components/RcButton';
import { isReportableExtensionRepo, repoDownloadState } from '@shell/utils/uiplugins-repos';

/**
 * The banners above the extension list that explain why the catalog may be incomplete:
 * repositories that have not been added, ones Rancher is still cloning, and ones it gave
 * up on.
 */
export default {
  name: 'ExtensionRepoBanners',

  components: { Banner, RcButton },

  props: {
    /** Every ClusterRepo; which ones are extension repositories is worked out here. */
    repos: {
      type:    Array,
      default: () => [],
    },

    /** Nothing is reported while the page is still working out what it has. */
    loading: {
      type:    Boolean,
      default: false,
    },

    /** Whether to invite the admin to add the official and partner repositories. */
    showAddReposBanner: {
      type:    Boolean,
      default: false,
    },

    /** Whether the add repositories banner can be closed, which emits `dismiss-add-repos`. */
    addReposBannerDismissable: {
      type:    Boolean,
      default: false,
    },
  },

  emits: ['add-repos', 'dismiss-add-repos'],

  computed: {
    /**
     * Extension repositories with no index yet, which is the only state in which they can
     * contribute nothing, split by whether Rancher is still working on them or has given up.
     * Repositories that already have an index are left alone even if their latest refresh
     * failed, since their extensions are still installable.
     */
    pendingRepos() {
      return this.repos
        .filter((r) => isReportableExtensionRepo(r))
        .map((r) => ({
          id:   r.id,
          name: r.nameDisplay,
          ...repoDownloadState(r)
        }))
        .filter((r) => r.state !== 'ready');
    },

    failedRepos() {
      return this.pendingRepos.filter((r) => r.state === 'failed');
    },

    downloadingRepos() {
      return this.pendingRepos.filter((r) => r.state === 'downloading');
    },

    downloadingRepoNames() {
      return this.downloadingRepos.map((r) => r.name).join(', ');
    },
  },
};
</script>

<template>
  <Banner
    v-if="!loading && showAddReposBanner"
    color="warning"
    role="status"
    class="add-repos-banner mb-20"
    data-testid="extensions-new-repos-banner"
    :closable="addReposBannerDismissable"
    @close="$emit('dismiss-add-repos')"
  >
    <span>{{ t('plugins.addRepos.banner', {}, true) }}</span>
    <RcButton
      variant="solid"
      class="ml-10"
      data-testid="extensions-new-repos-banner-action-btn"
      :aria-label="t('plugins.addRepos.bannerBtn')"
      @click="$emit('add-repos')"
    >
      {{ t('plugins.addRepos.bannerBtn') }}
    </RcButton>
  </Banner>

  <Banner
    v-if="!loading && failedRepos.length"
    color="error"
    role="alert"
    class="mb-20"
    data-testid="extensions-failed-repos-banner"
  >
    <div class="pending-repos">
      <span>{{ t('plugins.pendingRepos.failed') }}</span>
      <ul class="pending-repos__list">
        <li
          v-for="repo in failedRepos"
          :key="repo.id"
        >
          <span class="pending-repos__name">{{ repo.name }}</span>
          <!-- Rancher appends ". Will retry after <duration>" to its own message when another
               attempt is coming, so the banner does not need to say it a second time -->
          <span v-if="repo.message"> - {{ repo.message }}</span>
        </li>
      </ul>
    </div>
  </Banner>

  <Banner
    v-if="!loading && downloadingRepos.length"
    color="info"
    role="status"
    class="mb-20"
    data-testid="extensions-downloading-repos-banner"
  >
    <div class="pending-repos">
      <div v-clean-html="t('plugins.pendingRepos.downloading', { names: downloadingRepoNames }, true)" />
      <div v-clean-html="t('plugins.pendingRepos.continue', {}, true)" />
    </div>
  </Banner>
</template>

<style lang="scss" scoped>
  // Scoped to the banner element itself rather than an ancestor, so the rule still matches
  // now that these banners are the component's own root nodes.
  .add-repos-banner {
    :deep(.banner__content) {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
  }

  // `.banner__content` lays its children out in a row, so the message and the repository names
  // need a single block child of their own to read as one paragraph
  .pending-repos {
    &__list {
      margin: 5px 0 0 0;
      padding-left: 20px;
    }

    &__name {
      font-weight: 600;
    }
  }
</style>

<!-- Not scoped: the emphasis in the downloading banner comes from a translated string rendered
     with v-clean-html, which scoped styles cannot reach. `.pending-repos` is only used here. -->
<style lang="scss">
.pending-repos {
  // Emphasis is carried by weight alone. The browser default for `b` is `bolder`, which lands on
  // 700 and reads as though the text had also grown, so match the 600 used elsewhere here.
  b {
    font-weight: 600;
  }
}
</style>

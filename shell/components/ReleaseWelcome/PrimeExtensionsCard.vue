<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useStore } from 'vuex';
import { Banner } from '@components/Banner';
import { useI18n } from '@shell/composables/useI18n';
import { usePrimeExtensions } from '@shell/composables/usePrimeExtensions';
import { openReleaseWelcome } from '@shell/utils/release-welcome';
import PrimeExtensionRow from '@shell/components/PrimeExtensions/PrimeExtensionRow.vue';

/**
 * rancher/ux#589: the welcome modal's Prime extensions card, for every Prime user. The top 3 extensions that suit this
 * environment and aren't installed yet; "View all Prime Extensions" goes to the Extensions page, Prime Extensions tab.
 * Not shown when nothing suitable is left to install.
 */
const props = defineProps({
  /**
   * The extension whose details drawer was closed without installing: give focus back to its "View details" button
   */
  returnTo: {
    type:    String,
    default: ''
  }
});

const emit = defineEmits(['navigate']);

const store = useStore();
const { t } = useI18n(store);

const {
  isAdmin, repoState, loadRepos, recommended, openDetails, askAdmin, dismiss, primeTabRoute
} = usePrimeExtensions(store, t);

// "View details" (admins): the extension's details drawer, right here on the page they're on, where they can install.
// The welcome modal steps aside for the drawer, and comes back if the drawer is closed without installing
const viewDetails = (item: any) => {
  emit('navigate');
  openDetails(item, { onDismiss: () => openReleaseWelcome(store.commit, { returnTo: item.name }) });
};

// Give focus back to the row's "View details" button (where it was before the drawer opened), without scrolling the
// modal: scrolling it back to the row flickered (rancher/ux#589 Review). Runs after the modal's own initial focus
// (its Close button), and gives up after a second if the row is gone.
const restoreFocus = (tries = 20) => {
  const button = document.querySelector<HTMLElement>(`[data-testid="prime-extension-details-${ props.returnTo }"]`);

  if (button) {
    button.focus({ preventScroll: true });
  } else if (tries > 0) {
    setTimeout(() => restoreFocus(tries - 1), 50);
  }
};

onMounted(() => {
  loadRepos();

  if (props.returnTo) {
    setTimeout(restoreFocus, 100);
  }
});

const top = computed(() => recommended.value.slice(0, 3));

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
    v-if="top.length"
    class="prime-extensions"
    aria-labelledby="release-welcome-prime-extensions-title"
    data-testid="release-welcome-prime-extensions"
  >
    <h3
      id="release-welcome-prime-extensions-title"
      class="prime-extensions__title"
    >
      {{ t('primeExtensions.title', {}, true) }}
    </h3>
    <p class="prime-extensions__intro">
      {{ isAdmin ? t('primeExtensions.welcome.intro', {}, true) : t('primeExtensions.welcome.introStandardUser', {}, true) }}
    </p>
    <Banner
      v-if="isAdmin && repoNote"
      :color="repoState === 'failed' ? 'error' : 'info'"
      class="prime-extensions__banner"
      data-testid="release-welcome-prime-extensions-repo"
    >
      {{ repoNote }}
    </Banner>
    <ul class="prime-extensions__rows">
      <PrimeExtensionRow
        v-for="item in top"
        :key="item.name"
        :item="item"
        :is-admin="isAdmin"
        @details="viewDetails"
        @ask="askAdmin"
        @dismiss="dismiss(item.name)"
      />
    </ul>
    <router-link
      :to="primeTabRoute"
      class="prime-extensions__all"
      data-testid="release-welcome-prime-extensions-all"
      @click="emit('navigate')"
    >
      {{ t('primeExtensions.actions.viewAll', {}, true) }}
    </router-link>
  </section>
</template>

<style lang="scss" scoped>
.prime-extensions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--border-radius-md);
  background: var(--body-bg);

  &__title {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    line-height: 1.4;
  }

  &__intro {
    margin: 0;
    font-size: 14px;
    color: var(--muted);
  }

  &__banner {
    margin: 4px 0 0;
  }

  &__rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__all {
    align-self: flex-start;
  }
}
</style>

<script setup lang="ts">
import { PropType } from 'vue';
import { useStore } from 'vuex';
import { RcStatusBadge } from '@components/Pill';
import { useI18n } from '@shell/composables/useI18n';
import { FirstRunFeature } from '@shell/utils/dynamic-content/types';

defineProps({
  /**
   * Version in the badge, e.g. '2.16', or '2.16.1' on Prime
   */
  version: {
    type:     String,
    required: true
  },

  /**
   * Features from dynamic content. A message about the release notes is shown when not set, an empty list hides the card
   */
  features: {
    type:    Array as PropType<FirstRunFeature[]>,
    default: undefined
  }
});

const store = useStore();
const { t } = useI18n(store);

const releaseNotesUrl = store.getters['releaseNotesUrl'];
</script>

<template>
  <section
    v-if="!features || features.length"
    class="whats-new"
    aria-labelledby="release-welcome-whats-new-title"
    data-testid="release-welcome-whats-new"
  >
    <div class="whats-new__header">
      <h3
        id="release-welcome-whats-new-title"
        class="whats-new__title"
      >
        {{ t('releaseWelcome.whatsNew.title', {}, true) }}
        <RcStatusBadge
          status="info"
          data-testid="release-welcome-version"
        >
          {{ t('releaseWelcome.whatsNew.version', { version }) }}
        </RcStatusBadge>
      </h3>
      <a
        :href="releaseNotesUrl"
        target="_blank"
        rel="noopener noreferrer nofollow"
        data-testid="release-welcome-release-notes"
      >
        {{ t('releaseWelcome.whatsNew.releaseNotes') }}
        <i
          class="icon icon-external-link"
          aria-hidden="true"
        />
        <span class="sr-only">{{ t('releaseWelcome.newTab') }}</span>
      </a>
    </div>
    <ul
      v-if="features"
      class="whats-new__features"
    >
      <li
        v-for="feature in features"
        :key="feature.id"
        :data-testid="`release-welcome-feature-${ feature.id }`"
      >
        <span class="whats-new__feature-title">{{ feature.title }}</span>
        <span class="whats-new__feature-description">{{ feature.description }}</span>
      </li>
    </ul>
    <p
      v-else
      class="whats-new__message"
      data-testid="release-welcome-whats-new-message"
    >
      {{ t('releaseWelcome.whatsNew.message', {}, true) }}
    </p>
  </section>
</template>

<style lang="scss" scoped>
.whats-new {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--border-radius-md);
  background: var(--body-bg);

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  &__title {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    line-height: 1.4;
  }

  &__features {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin: 0;
    padding: 0 0 4px;
    list-style: none;
    font-size: 14px;
    line-height: 1.4;

    li {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
  }

  &__message {
    margin: 0;
    padding: 0 0 4px;
    font-size: 14px;
    line-height: 1.4;
    color: var(--muted);
  }

  &__feature-title {
    font-weight: 600;
  }

  &__feature-description {
    color: var(--muted);
  }
}
</style>

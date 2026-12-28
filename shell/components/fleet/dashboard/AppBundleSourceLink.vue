<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import { requireAsset } from '@shell/utils/require-asset';
import type { FleetDashboardAppBundle } from '@shell/components/fleet/dashboard/types';

const props = withDefaults(defineProps<{
  appBundle: FleetDashboardAppBundle;
  plain?: boolean;
}>(), { plain: false });

const store = useStore();
const { t } = useI18n(store);

const isAppCo = computed(() => !!props.appBundle.isSuseAppCollectionFromUI);

/** Where the assets can't be read, the HelmOp's icon stands in */
const appCoLogo = computed(() => {
  try {
    return requireAsset(store.getters['prefs/theme'] === 'dark' ? '@shell/assets/images/content/dark/suse.svg' : '@shell/assets/images/content/suse.svg');
  } catch (e) {
    return '';
  }
});

const label = computed(() => (isAppCo.value ? t('fleet.application.subTypes.suse-application-collection.label') : props.appBundle.source?.display || props.appBundle.source?.value));
</script>

<template>
  <span
    v-if="plain && label"
    v-clean-tooltip="label"
    class="source-text"
    data-testid="fleet-dashboard-source"
  >{{ label }}</span>
  <div
    v-else-if="label"
    class="source"
    data-testid="fleet-dashboard-source"
  >
    <img
      v-if="isAppCo && appCoLogo"
      class="appco-logo"
      :src="appCoLogo"
      alt=""
    >
    <i
      v-else
      class="icon"
      :class="appBundle.dashboardIcon"
      aria-hidden="true"
    />
    <span class="sr-only">{{ t('fleet.dashboard.card.source') }}</span>
    <a
      v-if="appBundle.source?.showLink"
      :href="appBundle.source.value"
      target="_blank"
      rel="noopener noreferrer nofollow"
      class="source-label"
    >
      {{ label }}
      <span class="sr-only">{{ t('generic.opensInNewTab') }}</span>
    </a>
    <span
      v-else
      class="source-label"
    >{{ label }}</span>
  </div>
</template>

<style lang="scss" scoped>
.source-text {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.source {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  line-height: 20px;

  .icon {
    flex: 0 0 20px;
    font-size: 16px;
    text-align: center;
    color: var(--darker);
  }

  .appco-logo {
    flex: 0 0 20px;
    width: 20px;
    height: 16px;
    object-fit: contain;
  }

  .source-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--deemphasized);
  }

  a.source-label {
    text-decoration: underline;

    &:hover, &:focus-visible {
      color: var(--link);
    }
  }
}
</style>

<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import { SUSE_APPCO_DISPLAY_NAME } from '@shell/utils/fleet-appco';
import { requireAsset } from '@shell/utils/require-asset';
import type { FleetDashboardAppBundle } from '@shell/components/fleet/dashboard/types';

const props = defineProps<{
  appBundle: FleetDashboardAppBundle;
}>();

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

const label = computed(() => (isAppCo.value ? SUSE_APPCO_DISPLAY_NAME : props.appBundle.source?.display || props.appBundle.source?.value));
</script>

<template>
  <div
    v-if="label"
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
.source {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;

  .icon {
    font-size: 16px;
    color: var(--darker);
  }

  .appco-logo {
    width: 16px;
    height: 16px;
    object-fit: contain;
  }

  .source-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>

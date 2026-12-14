<script setup lang="ts">
import type { PropType } from 'vue';
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import { RcSection, SECTION_TYPE } from '@components/RcSection';
import FleetClusterTargets, { type Cluster } from '@shell/components/fleet/FleetClusterTargets/index.vue';
import type { Target, TargetMode } from '@shell/types/fleet';

interface HelmOpTargetValue {
  metadata: { namespace: string };
  spec: { targets?: Target[] };
  targetClusters?: Cluster[];
}

defineProps({
  value: {
    type:     Object as PropType<HelmOpTargetValue>,
    required: true
  },
  realMode: {
    type:     String,
    required: true
  },
  targetsCreated: {
    type:    String as PropType<TargetMode | ''>,
    default: ''
  }
});

const emit = defineEmits(['update:targets', 'targets-created']);

const store = useStore();
const { t } = useI18n(store);
</script>

<template>
  <RcSection
    :title="t('fleet.helmOp.target.title')"
    mode="with-header"
    :type="SECTION_TYPE.PRIMARY"
    :expandable="false"
  >
    <FleetClusterTargets
      :targets="value.spec.targets"
      :matching="value.targetClusters"
      :namespace="value.metadata.namespace"
      :mode="realMode"
      :created="targetsCreated || undefined"
      :compact="true"
      data-testid="helmop-target-cluster-targets"
      @update:value="emit('update:targets', $event)"
      @created="emit('targets-created', $event)"
    />
  </RcSection>
</template>

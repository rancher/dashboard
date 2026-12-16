<script setup lang="ts">
import type { PropType } from 'vue';
import { RcSection, SECTION_TYPE } from '@components/RcSection';
import FleetClusterTargets, { type Cluster } from '@shell/components/fleet/FleetClusterTargets/index.vue';
import type { Target, TargetMode } from '@shell/types/fleet';

interface FleetTargetValue {
  metadata: { namespace: string };
  spec: { targets?: Target[] };
  targetClusters?: Cluster[];
}

defineProps({
  title: {
    type:     String,
    required: true
  },
  value: {
    type:     Object as PropType<FleetTargetValue>,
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

// eslint-disable-next-line func-call-spacing
const emit = defineEmits<{
  (e: 'update:targets', value: Target[]): void;
  (e: 'created', value: TargetMode): void;
}>();
</script>

<template>
  <RcSection
    :title="title"
    mode="with-header"
    :type="SECTION_TYPE.PRIMARY"
    :expandable="false"
    :heading-level="2"
  >
    <FleetClusterTargets
      :targets="value.spec.targets"
      :matching="value.targetClusters"
      :namespace="value.metadata.namespace"
      :mode="realMode"
      :created="targetsCreated || undefined"
      :compact="true"
      @update:value="emit('update:targets', $event)"
      @created="emit('created', $event)"
    />
  </RcSection>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import { _VIEW } from '@shell/config/query-params';
import { Banner } from '@components/Banner';
import { LabeledInput } from '@components/Form/LabeledInput';
import Checkbox from '@components/Form/Checkbox/Checkbox.vue';
import { RcSection, SECTION_TYPE } from '@components/RcSection';
import Labels from '@shell/components/form/Labels';
import UnitInput from '@shell/components/form/UnitInput';
import HelmOpAppCoResourcesSection from '@shell/components/fleet/HelmOpAppCoResourcesSection.vue';
import FleetTargetOptionsSection from '@shell/components/fleet/FleetTargetOptionsSection.vue';
import HelmOpValuesTab from '@shell/components/fleet/HelmOpValuesTab.vue';

type HelmOpAdvancedValue = {
  metadata: { namespace: string };
  spec: {
    keepResources?: boolean;
    serviceAccount?: string;
    namespace?: string;
    helm: { releaseName?: string; valuesFrom?: unknown };
  };
};

type ButtonGroupOption = { labelKey: string; value: string; disabled?: boolean };

const props = withDefaults(defineProps<{
  value: HelmOpAdvancedValue;
  mode: string;
  realMode: string;
  expanded?: boolean;
  testidPrefix?: string;
  isSuseAppCollection?: boolean;
  lockedSecrets?: string[];
  correctDriftEnabled: boolean;
  downstreamSecretsList: string[];
  downstreamConfigMapsList: string[];
  chartValues: string;
  chartValuesInit: string;
  chartDefaults?: object | null;
  chartDefaultsLoading?: boolean;
  yamlForm: string;
  yamlFormOptions: ButtonGroupOption[];
  yamlDiffModeOptions: ButtonGroupOption[];
  isYamlDiff: boolean;
  editorMode: string;
  diffMode: string;
  isRealModeEdit: boolean;
  showPolling?: boolean;
  isPollingEnabled?: boolean;
  pollingInterval?: number;
  showPollingIntervalMinValueWarning?: boolean;
  enablePollingTooltip?: string | null;
  isNullOrStaticVersion?: boolean;
}>(), {
  expanded:                           false,
  testidPrefix:                       'helmop',
  isSuseAppCollection:                false,
  lockedSecrets:                      () => [],
  chartDefaults:                      null,
  chartDefaultsLoading:               false,
  showPolling:                        false,
  isPollingEnabled:                   false,
  pollingInterval:                    undefined,
  showPollingIntervalMinValueWarning: false,
  enablePollingTooltip:               null,
  isNullOrStaticVersion:              false,
});

// eslint-disable-next-line func-call-spacing
const emit = defineEmits<{
  (e: 'update:expanded', value: boolean): void;
  (e: 'update:correct-drift', value: boolean): void;
  (e: 'update:downstream-resources', value: { kind: string; list: string[] }): void;
  (e: 'update:yaml-form'): void;
  (e: 'update:chart-values', value: string): void;
  (e: 'update:diff-mode', value: string): void;
  (e: 'toggle-polling', value: boolean): void;
  (e: 'update:polling-interval', value: number): void;
  (e: 'update:validate-polling-interval'): void;
}>();

const store = useStore();
const { t } = useI18n(store);

const isView = computed(() => props.mode === _VIEW);
const testid = (name: string) => `${ props.testidPrefix }-${ name }`;

const advancedExpanded = ref(props.expanded);
const valuesExpanded = ref(true);
const valuesTabRef = ref<{ refreshYaml?:() => void } | null>(null);

watch(() => props.expanded, (expanded) => {
  advancedExpanded.value = expanded;
});

watch(advancedExpanded, (expanded) => emit('update:expanded', expanded));

// The values editor measures itself on mount, which it can't do while a collapsed section hides it
watch([advancedExpanded, valuesExpanded], ([advanced, values]) => {
  if (advanced && values) {
    nextTick(() => valuesTabRef.value?.refreshYaml?.());
  }
});
</script>

<template>
  <RcSection
    v-model:expanded="advancedExpanded"
    :title="t('fleet.helmOp.advanced.title')"
    mode="with-header"
    :type="SECTION_TYPE.PRIMARY"
    :heading-level="2"
    expandable
    :data-testid="testid('advanced')"
  >
    <div
      v-if="isSuseAppCollection && isView"
      class="row"
    >
      <div class="col span-6">
        <LabeledInput
          v-model:value="value.spec.helm.releaseName"
          :mode="mode"
          label-key="fleet.helmOp.source.release.fullLabel"
          :placeholder="t('fleet.helmOp.source.release.placeholder', null, true)"
          :data-testid="testid('release-name')"
        />
      </div>
    </div>

    <RcSection
      :title="t('fleet.helmOp.resources.label')"
      mode="with-header"
      :type="SECTION_TYPE.SECONDARY"
      :heading-level="3"
      expandable
      :expanded="true"
      :data-testid="testid('resources')"
    >
      <HelmOpAppCoResourcesSection
        :value="value"
        :mode="mode"
        :correct-drift-enabled="correctDriftEnabled"
        :downstream-secrets-list="downstreamSecretsList"
        :downstream-config-maps-list="downstreamConfigMapsList"
        :locked-secrets="lockedSecrets"
        :data-testid="testid('resources-section')"
        @update:correct-drift="emit('update:correct-drift', $event)"
        @update:downstream-resources="emit('update:downstream-resources', $event)"
      />
    </RcSection>

    <RcSection
      :title="t('fleet.helmOp.target.clusterDeploymentSettings')"
      mode="with-header"
      :type="SECTION_TYPE.SECONDARY"
      :heading-level="3"
      expandable
      :expanded="true"
      :data-testid="testid('target-options')"
    >
      <FleetTargetOptionsSection
        :value="value"
        :mode="mode"
        :data-testid="testid('target-options-section')"
      />
    </RcSection>

    <RcSection
      v-if="showPolling"
      :title="t('fleet.helmOp.polling.label')"
      mode="with-header"
      :type="SECTION_TYPE.SECONDARY"
      :heading-level="3"
      expandable
      :expanded="true"
      :data-testid="testid('polling')"
    >
      <Checkbox
        :value="isPollingEnabled"
        type="checkbox"
        label-key="fleet.helmOp.polling.enable"
        data-testid="helmOp-enablePolling-checkbox"
        :tooltip="enablePollingTooltip || undefined"
        :mode="mode"
        :disabled="isNullOrStaticVersion"
        @update:value="emit('toggle-polling', $event)"
      />
      <template v-if="isPollingEnabled">
        <Banner
          v-if="showPollingIntervalMinValueWarning"
          color="warning"
          class="m-0"
          label-key="fleet.helmOp.polling.pollingInterval.minimumValueWarning"
          data-testid="helmOp-pollingInterval-minimumValueWarning"
        />
        <div class="row">
          <div class="col span-6">
            <UnitInput
              :value="pollingInterval"
              min="1"
              data-testid="helmOp-pollingInterval-input"
              :suffix="t('suffix.seconds', { count: pollingInterval })"
              :label="t('fleet.helmOp.polling.pollingInterval.label')"
              :mode="mode"
              tooltip-key="fleet.helmOp.polling.pollingInterval.tooltip"
              @update:value="emit('update:polling-interval', $event)"
              @blur.capture="emit('update:validate-polling-interval')"
            />
          </div>
        </div>
      </template>
    </RcSection>

    <RcSection
      :title="t('generic.labelsAndAnnotations', {}, true)"
      mode="with-header"
      :type="SECTION_TYPE.SECONDARY"
      :heading-level="3"
      expandable
      :expanded="true"
      :data-testid="testid('labels')"
    >
      <Labels
        :value="value"
        :mode="mode"
        :display-side-by-side="false"
        :add-icon="'icon-plus'"
        :use-rc-button="true"
        :compact="true"
        :data-testid="testid('labels-section')"
      />
    </RcSection>

    <RcSection
      v-model:expanded="valuesExpanded"
      :title="t('fleet.helmOp.values.title')"
      mode="with-header"
      :type="SECTION_TYPE.SECONDARY"
      :heading-level="3"
      expandable
      :data-testid="testid('values')"
    >
      <HelmOpValuesTab
        ref="valuesTabRef"
        :value="value"
        :mode="mode"
        :real-mode="realMode"
        :chart-values="chartValues"
        :chart-values-init="chartValuesInit"
        :chart-defaults="chartDefaults"
        :chart-defaults-loading="chartDefaultsLoading"
        :yaml-form="yamlForm"
        :yaml-form-options="yamlFormOptions"
        :yaml-diff-mode-options="yamlDiffModeOptions"
        :is-yaml-diff="isYamlDiff"
        :editor-mode="editorMode"
        :diff-mode="diffMode"
        :is-real-mode-edit="isRealModeEdit"
        :hide-title="true"
        :hide-banner="isSuseAppCollection && isView"
        :is-suse-app-collection="isSuseAppCollection"
        :bg-border="true"
        :compact="true"
        :data-testid="testid('values-tab')"
        @update:yaml-form="emit('update:yaml-form')"
        @update:chart-values="emit('update:chart-values', $event)"
        @update:diff-mode="emit('update:diff-mode', $event)"
      />
    </RcSection>
  </RcSection>
</template>

<script setup lang="ts">
import { ref, nextTick, computed } from 'vue';
import { useI18n } from '@shell/composables/useI18n';
import { useStore } from 'vuex';
import Banner from '@components/Banner/Banner.vue';
import ButtonGroup from '@shell/components/ButtonGroup';
import YamlEditor, { EDITOR_MODES } from '@shell/components/YamlEditor';
import YamlOverridesEditor from '@shell/components/YamlOverridesEditor.vue';
import FleetValuesFrom from '@shell/components/fleet/FleetValuesFrom.vue';
import { _VIEW } from '@shell/config/query-params';

import type { ButtonGroupOption } from '@shell/types/components/buttonGroup';

interface HelmOpResource {
  spec: { helm: { valuesFrom?: unknown } };
  metadata: { namespace: string };
}

const yaml = ref<{ refresh?:() => void } | null>(null);

const refreshYaml = () => {
  nextTick(() => {
    yaml.value?.refresh?.();
  });
};

defineExpose({ refreshYaml });

const props = withDefaults(defineProps<{
  value: HelmOpResource;
  mode: string;
  realMode: string;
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
  hideTitle?: boolean;
  isSuseAppCollection?: boolean;
  bgBorder?: boolean;
  hideBanner?: boolean;
  compact?: boolean;
}>(), {
  chartDefaults:        null,
  chartDefaultsLoading: false,
  hideTitle:            false,
  isSuseAppCollection:  false,
  bgBorder:             false,
  hideBanner:           false,
});

// eslint-disable-next-line func-call-spacing
const emit = defineEmits<{
  (e: 'update:yaml-form'): void;
  (e: 'update:chart-values', value: string): void;
  (e: 'update:diff-mode', value: string): void;
}>();

const store = useStore();
const { t } = useI18n(store);

const showOverridesEditor = computed(() => !!props.chartDefaults && !props.isYamlDiff);

const isView = computed(() => props.mode === _VIEW);

const updateYamlForm = () => {
  emit('update:yaml-form');
};

const updateChartValues = (value: string) => {
  emit('update:chart-values', value);
};

const updateDiffMode = (value: string) => {
  emit('update:diff-mode', value);
};

const updateValuesFrom = (valuesFrom: unknown) => {
  props.value.spec.helm.valuesFrom = valuesFrom;
};
</script>

<template>
  <div class="helmop-values-tab-container">
    <div v-if="compact">
      {{ t('fleet.helmOp.values.descriptionCompact') }}
    </div>
    <div data-testid="helmop-values-tab">
      <Banner
        v-if="!hideBanner"
        color="info"
        class="description mt-0"
        :label-key="isSuseAppCollection ? 'fleet.helmOp.values.appCoDescription' : 'fleet.helmOp.values.description'"
        data-testid="helmop-values-info-banner"
      />

      <h2 v-if="!hideTitle">
        {{ t('fleet.helmOp.values.title') }}
      </h2>

      <div class="mb-15">
        <div
          v-if="isRealModeEdit"
          class="yaml-form-controls"
        >
          <ButtonGroup
            :value="yamlForm"
            inactive-class="bg-disabled btn-sm"
            active-class="bg-primary btn-sm"
            :options="yamlFormOptions"
            @update:value="updateYamlForm"
          />
          <div
            class="yaml-form-controls-spacer"
          >
          &nbsp;
          </div>
          <ButtonGroup
            v-if="isYamlDiff"
            :value="diffMode"
            :options="yamlDiffModeOptions"
            inactive-class="bg-disabled btn-sm"
            active-class="bg-primary btn-sm"
            @update:value="updateDiffMode"
          />
        </div>

        <div
          v-if="chartDefaultsLoading && !isYamlDiff"
          role="status"
          data-testid="helmop-values-loading"
        >
          <i class="icon icon-lg icon-spinner icon-spin" />
          <label class="text-label ml-10">
            {{ t('fleet.helmOp.values.values.loading') }}
          </label>
        </div>
        <YamlOverridesEditor
          v-else-if="showOverridesEditor"
          class="values-overrides-editor"
          :value="chartValues"
          :defaults="chartDefaults"
          :editor-mode="isView ? EDITOR_MODES.VIEW_CODE : editorMode"
          :chart-defaults-label="t('catalog.install.section.chartDefaults.label')"
          :chart-defaults-hint="isView ? '' : t('catalog.install.section.chartDefaults.hint')"
          :overrides-label="t('catalog.install.section.overrides.label')"
          :overrides-hint="isView ? '' : t('catalog.install.section.overrides.hint')"
          testid-prefix="helmop-values"
          @update:value="updateChartValues"
        />
        <YamlEditor
          v-else
          ref="yaml"
          :class="{ 'bg-border': bgBorder }"
          :value="chartValues"
          :mode="mode"
          :initial-yaml-values="chartValuesInit"
          :scrolling="true"
          :editor-mode="editorMode"
          :hide-preview-buttons="true"
          data-testid="helmop-values-yaml-editor"
          @update:value="updateChartValues"
        />
      </div>

      <div class="mb-20">
        <FleetValuesFrom
          :value="value.spec.helm.valuesFrom"
          :namespace="value.metadata.namespace"
          :mode="realMode"
          :compact="compact"
          data-testid="helmop-values-from"
          @update:value="updateValuesFrom"
        />
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.yaml-form-controls {
  display: flex;
  margin-bottom: 15px;
}

.yaml-form-controls-spacer {
  flex: 1;
}

.values-overrides-editor {
  height: 500px;
}

.bg-border {
  border: 2px solid var(--body-bg);
}

.helmop-values-tab-container {
  display: flex;
  flex-direction: column;
  gap: var(--gap-lg);
}
</style>

<script setup lang="ts">
import { computed, type PropType } from 'vue';
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import { _VIEW } from '@shell/config/query-params';
import { SOURCE_TYPE } from '@shell/config/product/fleet';
import { LabeledInput } from '@components/Form/LabeledInput';
import Checkbox from '@components/Form/Checkbox/Checkbox.vue';
import { RcContentGroup } from '@components/Layout';
import { RcSection, SECTION_TYPE } from '@components/RcSection';
import LabeledSelect from '@shell/components/form/LabeledSelect';
import SelectOrCreateAuthSecret from '@shell/components/form/SelectOrCreateAuthSecret';

interface HelmOpSourceValue {
  metadata: { namespace: string };
  spec: {
    helmSecretName?: string;
    insecureSkipTLSVerify?: boolean;
    helm: {
      repo?: string;
      chart?: string;
      version?: string;
      releaseName?: string;
    };
  };
}

type Validator = (value: unknown) => string | undefined;

const props = defineProps({
  value: {
    type:     Object as PropType<HelmOpSourceValue>,
    required: true
  },
  mode: {
    type:     String,
    required: true
  },
  sourceType: {
    type:     String,
    required: true
  },
  sourceTypeOptions: {
    type:     Array,
    required: true
  },
  fvGetAndReportPathRules: {
    type:     Function as PropType<(path: string) => Validator[]>,
    required: true
  },
  registerBeforeHook: {
    type:     Function,
    required: true
  },
  tempCachedValues: {
    type:     Object,
    required: true
  }
});

// What the auth picker reports: a secret it picked, by name or by namespace and name, or nothing for none or a new one
type AuthValue = string | { namespace: string; name: string } | null;

// eslint-disable-next-line func-call-spacing
const emit = defineEmits<{
  (e: 'update:source-type', value: string): void;
  (e: 'update:auth', value: { value: AuthValue; key: 'helmSecretName' }): void;
  (e: 'update:cached-auth', value: { value: Record<string, string>; key: 'helmSecretName' }): void;
}>();

const store = useStore();
const { t } = useI18n(store);

const isView = computed(() => props.mode === _VIEW);
const isSelectable = (option: { disabled?: boolean }) => !option.disabled;
</script>

<template>
  <RcSection
    :title="t('fleet.helmOp.source.title')"
    mode="with-header"
    :type="SECTION_TYPE.PRIMARY"
    :heading-level="2"
    :expandable="false"
  >
    <RcContentGroup>
      <div
        v-if="!isView"
        class="row"
      >
        <div class="col span-6">
          <LabeledSelect
            :value="sourceType"
            :options="sourceTypeOptions"
            option-key="value"
            :mode="mode"
            :selectable="isSelectable"
            :label="t('fleet.helmOp.source.selectLabel')"
            data-testid="helmop-source-type"
            @update:value="emit('update:source-type', $event)"
          />
        </div>
      </div>

      <div
        v-if="sourceType === SOURCE_TYPE.TARBALL"
        class="row"
      >
        <div class="col span-6">
          <LabeledInput
            v-model:value="value.spec.helm.chart"
            :mode="mode"
            label-key="fleet.helmOp.source.tarball.label"
            :placeholder="t('fleet.helmOp.source.tarball.placeholder', null, true)"
            :rules="fvGetAndReportPathRules('spec.helm.chart')"
            :required="true"
            data-testid="helmop-source-tarball"
          />
        </div>
      </div>

      <template v-if="sourceType === SOURCE_TYPE.REPO">
        <div class="row">
          <div class="col span-6">
            <LabeledInput
              v-model:value="value.spec.helm.repo"
              :mode="mode"
              :label-key="`fleet.helmOp.source.${ sourceType }.repo.label`"
              :placeholder="t(`fleet.helmOp.source.${ sourceType }.repo.placeholder`, null, true)"
              :rules="fvGetAndReportPathRules('spec.helm.repo')"
              :required="true"
              data-testid="helmop-source-repo"
            />
          </div>
        </div>
        <div class="row">
          <div class="col span-6">
            <LabeledInput
              v-model:value="value.spec.helm.chart"
              :mode="mode"
              :label-key="`fleet.helmOp.source.${ sourceType }.chart.label`"
              :placeholder="t(`fleet.helmOp.source.${ sourceType }.chart.placeholder`, null, true)"
              :rules="fvGetAndReportPathRules('spec.helm.chart')"
              :required="true"
              data-testid="helmop-source-chart"
            />
          </div>
          <div class="col span-4">
            <LabeledInput
              v-model:value="value.spec.helm.version"
              :mode="mode"
              label-key="fleet.helmOp.source.version.label"
              :placeholder="t('fleet.helmOp.source.version.placeholder', null, true)"
              :rules="fvGetAndReportPathRules('spec.helm.version')"
              data-testid="helmop-source-version"
            />
          </div>
        </div>
      </template>

      <div
        v-if="sourceType === SOURCE_TYPE.OCI"
        class="row"
      >
        <div class="col span-6">
          <LabeledInput
            v-model:value="value.spec.helm.repo"
            :mode="mode"
            :label-key="`fleet.helmOp.source.${ sourceType }.chart.label`"
            :placeholder="t(`fleet.helmOp.source.${ sourceType }.chart.placeholder`, null, true)"
            :rules="fvGetAndReportPathRules('spec.helm.repo')"
            :required="true"
            data-testid="helmop-source-oci"
          />
        </div>
        <div class="col span-4">
          <LabeledInput
            v-model:value="value.spec.helm.version"
            :mode="mode"
            label-key="fleet.helmOp.source.version.label"
            :placeholder="t('fleet.helmOp.source.version.placeholder', null, true)"
            :rules="fvGetAndReportPathRules('spec.helm.version')"
            data-testid="helmop-source-version"
          />
        </div>
      </div>
    </RcContentGroup>

    <RcContentGroup>
      <SelectOrCreateAuthSecret
        :top-margin="false"
        data-testid="helmop-helm-auth"
        :value="value.spec.helmSecretName"
        :register-before-hook="registerBeforeHook"
        :namespace="value.metadata.namespace"
        :delegate-create-to-parent="true"
        in-store="management"
        :mode="mode"
        generate-name="helmrepo-auth-"
        label-key="fleet.helmOp.auth.helm"
        :pre-select="tempCachedValues.helmSecretName"
        :cache-secrets="true"
        :show-ssh-known-hosts="true"
        @update:value="emit('update:auth', { value: $event, key: 'helmSecretName' })"
        @inputauthval="emit('update:cached-auth', { value: $event, key: 'helmSecretName' })"
      />
      <Checkbox
        v-model:value="value.spec.insecureSkipTLSVerify"
        type="checkbox"
        label-key="fleet.helmOp.tls.insecure"
        :mode="mode"
        data-testid="helmop-insecure-skip-tls"
      />
    </RcContentGroup>

    <div class="row">
      <div class="col span-6">
        <LabeledInput
          v-model:value="value.spec.helm.releaseName"
          :mode="mode"
          label-key="fleet.helmOp.source.release.fullLabel"
          :placeholder="t('fleet.helmOp.source.release.placeholder', null, true)"
          data-testid="helmop-release-name"
        />
      </div>
    </div>
  </RcSection>
</template>

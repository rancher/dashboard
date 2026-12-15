<script setup lang="ts">
import type { PropType } from 'vue';
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import { Banner } from '@components/Banner';
import { LabeledInput } from '@components/Form/LabeledInput';
import Checkbox from '@components/Form/Checkbox/Checkbox.vue';
import { RcSection, SECTION_TYPE } from '@components/RcSection';
import Labels from '@shell/components/form/Labels';
import SelectOrCreateAuthSecret from '@shell/components/form/SelectOrCreateAuthSecret';
import UnitInput from '@shell/components/form/UnitInput';
import FleetOCIStorageSecret from '@shell/components/fleet/FleetOCIStorageSecret.vue';

interface GitRepoAdvancedValue {
  metadata: { namespace: string };
  spec: {
    helmSecretName?: string;
    helmRepoURLRegex?: string;
    serviceAccount?: string;
    targetNamespace?: string;
    keepResources?: boolean;
    ociRegistrySecret?: string;
  };
  isPollingEnabled: boolean;
  isWebhookConfigured: boolean;
}

defineProps({
  value: {
    type:     Object as PropType<GitRepoAdvancedValue>,
    required: true
  },
  mode: {
    type:     String,
    required: true
  },
  expanded: {
    type:    Boolean,
    default: false
  },
  displayHelmRepoUrlRegex: {
    type:     Boolean,
    required: true
  },
  tempCachedValues: {
    type:     Object,
    required: true
  },
  correctDriftEnabled: {
    type:     Boolean,
    required: true
  },
  pollingInterval: {
    type:    Number,
    default: undefined
  },
  showPollingIntervalWarning: {
    type:     Boolean,
    required: true
  },
  registerBeforeHook: {
    type:     Function,
    required: true
  }
});

const emit = defineEmits([
  'update:expanded',
  'oci-default',
  'update:auth',
  'update:cached-auth',
  'update:correct-drift',
  'update:polling-enabled',
  'update:polling-interval',
  'update:validate-polling-interval',
]);

const store = useStore();
const { t } = useI18n(store);
</script>

<template>
  <RcSection
    :title="t('fleet.gitRepo.advanced.title')"
    mode="with-header"
    :type="SECTION_TYPE.PRIMARY"
    expandable
    :expanded="expanded"
    data-testid="gitrepo-advanced-section"
    @update:expanded="emit('update:expanded', $event)"
  >
    <RcSection
      :title="t('fleet.gitRepo.resources.label')"
      mode="with-header"
      :type="SECTION_TYPE.SECONDARY"
      expandable
      :expanded="true"
      data-testid="gitrepo-resources-section"
    >
      <Checkbox
        :value="correctDriftEnabled"
        :tooltip="t('fleet.gitRepo.resources.correctDriftTooltip')"
        data-testid="gitRepo-correctDrift-checkbox"
        type="checkbox"
        label-key="fleet.gitRepo.resources.correctDrift"
        :mode="mode"
        @update:value="emit('update:correct-drift', $event)"
      />
      <Checkbox
        v-model:value="value.spec.keepResources"
        :tooltip="t('fleet.gitRepo.resources.keepResourcesTooltip')"
        data-testid="gitRepo-keepResources-checkbox"
        type="checkbox"
        label-key="fleet.gitRepo.resources.keepResources"
        :mode="mode"
      />
    </RcSection>

    <RcSection
      :title="t('fleet.gitRepo.clusterDeployment.title')"
      mode="with-header"
      :type="SECTION_TYPE.SECONDARY"
      expandable
      :expanded="true"
      data-testid="gitrepo-cluster-deployment-section"
    >
      <div class="row">
        <div class="col span-6">
          <LabeledInput
            v-model:value="value.spec.serviceAccount"
            :mode="mode"
            label-key="fleet.gitRepo.serviceAccount.label"
            placeholder-key="fleet.gitRepo.serviceAccount.placeholder"
            data-testid="gitrepo-service-account"
          />
        </div>
        <div class="col span-6">
          <LabeledInput
            v-model:value="value.spec.targetNamespace"
            :mode="mode"
            label-key="fleet.gitRepo.targetNamespace.label"
            placeholder-key="fleet.gitRepo.targetNamespace.placeholder"
            data-testid="gitrepo-target-namespace"
          />
        </div>
      </div>
    </RcSection>

    <RcSection
      :title="t('fleet.gitRepo.polling.label')"
      mode="with-header"
      :type="SECTION_TYPE.SECONDARY"
      expandable
      :expanded="true"
      data-testid="gitrepo-polling-section"
    >
      <Checkbox
        :value="value.isPollingEnabled"
        data-testid="gitRepo-enablePolling-checkbox"
        type="checkbox"
        label-key="fleet.gitRepo.polling.enable"
        :mode="mode"
        @update:value="emit('update:polling-enabled', $event)"
      />
      <template v-if="value.isPollingEnabled">
        <Banner
          v-if="showPollingIntervalWarning"
          color="warning"
          class="m-0"
          label-key="fleet.gitRepo.polling.pollingInterval.minimumValueWarning"
          data-testid="gitRepo-pollingInterval-minimumValueWarning"
        />
        <Banner
          v-if="value.isWebhookConfigured"
          color="warning"
          class="m-0"
          label-key="fleet.gitRepo.polling.pollingInterval.webhookWarning"
          data-testid="gitRepo-pollingInterval-webhookWarning"
        />
        <div class="row">
          <div class="col span-6">
            <UnitInput
              :value="pollingInterval"
              data-testid="gitRepo-pollingInterval-input"
              min="1"
              :suffix="t('suffix.seconds', { count: pollingInterval })"
              :label="t('fleet.gitRepo.polling.pollingInterval.label')"
              :mode="mode"
              tooltip-key="fleet.gitRepo.polling.pollingInterval.tooltip"
              @update:value="emit('update:polling-interval', $event)"
              @blur.capture="emit('update:validate-polling-interval')"
            />
          </div>
        </div>
      </template>
    </RcSection>

    <RcSection
      :title="t('fleet.gitRepo.helm.title')"
      mode="with-header"
      :type="SECTION_TYPE.SECONDARY"
      expandable
      :expanded="true"
      class="gitrepo-helm-section"
      data-testid="gitrepo-helm-section"
    >
      <SelectOrCreateAuthSecret
        data-testid="gitrepo-helm-auth"
        :value="value.spec.helmSecretName"
        :register-before-hook="registerBeforeHook"
        :namespace="value.metadata.namespace"
        :delegate-create-to-parent="true"
        in-store="management"
        :mode="mode"
        generate-name="helmrepo-auth-"
        label-key="fleet.gitRepo.auth.helm"
        :pre-select="tempCachedValues.helmSecretName"
        :cache-secrets="false"
        :show-ssh-known-hosts="true"
        @update:value="emit('update:auth', { value: $event, key: 'helmSecretName' })"
        @inputauthval="emit('update:cached-auth', { value: $event, key: 'helmSecretName' })"
      />
      <div
        v-if="displayHelmRepoUrlRegex"
        class="row"
      >
        <div
          class="col span-6"
          data-testid="gitrepo-helm-repo-url-regex"
        >
          <LabeledInput
            v-model:value="value.spec.helmRepoURLRegex"
            :mode="mode"
            label-key="fleet.gitRepo.helmRepoURLRegex"
          />
        </div>
      </div>
    </RcSection>

    <RcSection
      :title="t('fleet.gitRepo.ociStorageSecret.title')"
      mode="with-header"
      :type="SECTION_TYPE.SECONDARY"
      expandable
      :expanded="true"
      data-testid="gitrepo-oci-section"
    >
      <div class="row">
        <div class="col span-6">
          <FleetOCIStorageSecret
            :secret="value.spec.ociRegistrySecret"
            :workspace="value.metadata.namespace"
            :mode="mode"
            @update:value="value.spec.ociRegistrySecret=$event"
            @default="emit('oci-default', $event)"
          />
        </div>
      </div>
    </RcSection>

    <RcSection
      :title="t('generic.labelsAndAnnotations', {}, true)"
      mode="with-header"
      :type="SECTION_TYPE.SECONDARY"
      expandable
      :expanded="true"
      data-testid="gitrepo-labels-section"
    >
      <Labels
        :value="value"
        :mode="mode"
        :display-side-by-side="false"
        :add-icon="'icon-plus'"
        :use-rc-button="true"
        :compact="true"
      />
    </RcSection>
  </RcSection>
</template>

<style lang="scss" scoped>
  // The section already spaces its content; the spacing utilities are !important
  .gitrepo-helm-section :deep() .select-or-create-auth-secret > .mt-20:first-child {
    margin-top: 0 !important;
  }
</style>

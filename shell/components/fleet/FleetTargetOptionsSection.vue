<script setup lang="ts">
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import LabeledInput from '@components/Form/LabeledInput/LabeledInput.vue';
import { RcIcon } from '@components/RcIcon';
import { getBundleDeploymentOptionsDocsUrl } from '@shell/utils/fleet-docs';

withDefaults(defineProps<{
  value: { spec: { serviceAccount?: string; namespace?: string; targetNamespace?: string } };
  mode: string;
  // HelmOps keep the target namespace in spec.namespace, GitRepos in spec.targetNamespace
  namespaceField?: 'namespace' | 'targetNamespace';
}>(), { namespaceField: 'namespace' });

const store = useStore();
const { t } = useI18n(store);

const DOCS_URL = getBundleDeploymentOptionsDocsUrl();
</script>

<template>
  <div
    class="col gap-md"
    data-testid="fleet-target-options-section"
  >
    <p>
      {{ t('fleet.helmOp.target.clusterDeploymentDescription') }}<br>
      {{ t('generic.learnMoreAbout') }}
      <a
        :href="DOCS_URL"
        target="_blank"
        rel="noopener noreferrer nofollow"
      >
        {{ t('fleet.helmOp.target.clusterDeploymentLink') }}
        <RcIcon
          type="external-link"
          size="small"
          :aria-hidden="true"
        />
      </a>
    </p>
    <div class="col span-6 cluster-deployment-settings-input">
      <LabeledInput
        v-model:value="value.spec.serviceAccount"
        :mode="mode"
        label-key="fleet.helmOp.serviceAccount.label"
        placeholder-key="fleet.helmOp.serviceAccount.compactPlaceholder"
        data-testid="fleet-target-options-service-account"
      />
      <p class="sub-description">
        {{ t('fleet.helmOp.serviceAccount.compactDescription') }}
      </p>
    </div>
    <div class="col span-6 cluster-deployment-settings-input">
      <LabeledInput
        v-model:value="value.spec[namespaceField]"
        :mode="mode"
        label-key="fleet.helmOp.targetNamespace.label"
        placeholder-key="fleet.helmOp.targetNamespace.compactPlaceholder"
        data-testid="fleet-target-options-namespace"
      />
      <p class="sub-description">
        {{ t('fleet.helmOp.targetNamespace.compactDescription') }}
      </p>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.gap-md {
  display: flex;
  flex-direction: column;
  gap: var(--gap-md);
}

.cluster-deployment-settings-input {
  display: flex;
  gap: 4px;
  flex-direction: column;
}

.sub-description {
  font-size: 12px;
}
</style>

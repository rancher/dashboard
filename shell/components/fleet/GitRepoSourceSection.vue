<script setup lang="ts">
import { computed, type PropType } from 'vue';
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import { Banner } from '@components/Banner';
import { LabeledInput } from '@components/Form/LabeledInput';
import { RcContentGroup } from '@components/Layout';
import { RcSection, SECTION_TYPE } from '@components/RcSection';
import LabeledSelect from '@shell/components/form/LabeledSelect';
import InputWithSelect from '@shell/components/form/InputWithSelect';
import SelectOrCreateAuthSecret from '@shell/components/form/SelectOrCreateAuthSecret';
import FleetGitRepoPaths, { type Subpath } from '@shell/components/fleet/FleetGitRepoPaths.vue';

interface GitRepoSourceValue {
  metadata: { namespace: string };
  spec: {
    repo?: string;
    clientSecretName?: string;
    paths?: string[];
    bundles?: Subpath[];
  };
}

type Validator = (value: unknown) => string | undefined;

const props = defineProps({
  value: {
    type:     Object as PropType<GitRepoSourceValue>,
    required: true
  },
  mode: {
    type:     String,
    required: true
  },
  refType: {
    type:     String,
    required: true
  },
  refValue: {
    type:     String,
    required: true
  },
  touched: {
    type:    Object as PropType<Record<string, number>>,
    default: undefined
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
  },
  isGithubDotComRepository: {
    type:     Boolean,
    required: true
  },
  isBasicAuthSelected: {
    type:     Boolean,
    required: true
  },
  isTls: {
    type:     Boolean,
    required: true
  },
  tlsMode: {
    type:     String,
    required: true
  },
  tlsOptions: {
    type:     Array,
    required: true
  },
  caBundle: {
    type:    String,
    default: null
  },
  specifyOption: {
    type:     String,
    required: true
  }
});

// What the auth picker reports: a secret it picked, by name or by namespace and name, or nothing for none or a new one
type AuthValue = string | { namespace: string; name: string } | null;

// eslint-disable-next-line func-call-spacing
const emit = defineEmits<{
  (e: 'update:ref', value: { selected: string; text: string }): void;
  (e: 'update:paths', value: { paths: string[]; bundles: Subpath[] }): void;
  (e: 'touched', value: Record<string, number>): void;
  (e: 'update:auth', value: { value: AuthValue; key: 'clientSecretName' }): void;
  (e: 'update:cached-auth', value: { value: Record<string, string>; key: 'clientSecretName' }): void;
  (e: 'update:tls-mode', value: string): void;
  (e: 'update:ca-bundle', value: string): void;
}>();

const store = useStore();
const { t } = useI18n(store);

const refRules = computed<Validator[]>(() => [
  () => (props.refValue ? undefined : t('validation.required', { key: t(`fleet.gitRepo.ref.${ props.refType }Label`) }, true))
]);
</script>

<template>
  <RcSection
    :title="t('fleet.gitRepo.repo.title')"
    mode="with-header"
    :type="SECTION_TYPE.PRIMARY"
    :heading-level="2"
    :expandable="false"
    class="gitrepo-source-section"
  >
    <RcContentGroup>
      <div class="row">
        <div class="col span-6">
          <LabeledInput
            v-model:value="value.spec.repo"
            :mode="mode"
            label-key="fleet.gitRepo.repo.label"
            :placeholder="t('fleet.gitRepo.repo.placeholder', null, true)"
            :required="true"
            :rules="fvGetAndReportPathRules('spec.repo')"
            data-testid="gitrepo-repo-url"
          />
        </div>
        <div class="col span-6">
          <InputWithSelect
            :data-testid="`gitrepo-${refType}`"
            :mode="mode"
            :select-label="t('fleet.gitRepo.ref.label')"
            :select-value="refType"
            :text-label="t(`fleet.gitRepo.ref.${refType}Label`)"
            :text-placeholder="t(`fleet.gitRepo.ref.${refType}Placeholder`)"
            :text-value="refValue"
            :text-required="true"
            :text-rules="refRules"
            :options="[{label: t('fleet.gitRepo.ref.branch'), value: 'branch'}, {label: t('fleet.gitRepo.ref.revision'), value: 'revision'}]"
            @update:value="emit('update:ref', $event)"
          />
        </div>
      </div>
    </RcContentGroup>

    <RcContentGroup>
      <Banner
        v-if="isGithubDotComRepository && isBasicAuthSelected"
        color="warning"
        class="m-0"
        label-key="fleet.gitRepo.auth.githubdotcomPasswordBanner"
        data-testid="gitrepo-githubdotcom-password-warning"
      />
      <SelectOrCreateAuthSecret
        :top-margin="false"
        data-testid="gitrepo-git-auth"
        :value="value.spec.clientSecretName"
        :register-before-hook="registerBeforeHook"
        :namespace="value.metadata.namespace"
        :delegate-create-to-parent="true"
        in-store="management"
        :pre-select="tempCachedValues.clientSecretName"
        :mode="mode"
        generate-name="gitrepo-auth-"
        label-key="fleet.gitRepo.auth.git"
        :cache-secrets="false"
        :show-ssh-known-hosts="true"
        :allow-github-app="true"
        :is-github-dot-com-repository="isGithubDotComRepository"
        @update:value="emit('update:auth', { value: $event, key: 'clientSecretName' })"
        @inputauthval="emit('update:cached-auth', { value: $event, key: 'clientSecretName' })"
      />
      <div
        v-if="isTls"
        class="row"
      >
        <div class="col span-6">
          <LabeledSelect
            :label="t('fleet.gitRepo.tls.label')"
            :mode="mode"
            :value="tlsMode"
            :options="tlsOptions"
            data-testid="gitrepo-tls-mode"
            @update:value="emit('update:tls-mode', $event)"
          />
        </div>
        <div
          v-if="tlsMode === specifyOption"
          class="col span-6"
        >
          <LabeledInput
            :value="caBundle"
            :mode="mode"
            type="multiline"
            label-key="fleet.gitRepo.caBundle.label"
            placeholder-key="fleet.gitRepo.caBundle.placeholder"
            data-testid="gitrepo-ca-bundle"
            @update:value="emit('update:ca-bundle', $event)"
          />
        </div>
      </div>
    </RcContentGroup>

    <RcSection
      :title="t('fleet.gitRepo.paths.title')"
      mode="with-header"
      :type="SECTION_TYPE.SECONDARY"
      :heading-level="3"
      expandable
      :expanded="true"
      data-testid="gitrepo-paths-section"
    >
      <FleetGitRepoPaths
        :value="{
          paths: value.spec.paths || [],
          bundles: value.spec.bundles || []
        }"
        :mode="mode"
        :touched="touched"
        @update:value="emit('update:paths', $event)"
        @touched="emit('touched', $event)"
      />
    </RcSection>
  </RcSection>
</template>

<style lang="scss" scoped>
  .gitrepo-source-section :deep() .input-container .in-input.labeled-select {
    min-width: 110px;
    width: 20%;
  }
</style>

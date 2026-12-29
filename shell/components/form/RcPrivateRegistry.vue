<script setup lang="ts">
import { ref, watch, onMounted, computed } from 'vue';
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import Banner from '@components/Banner/Banner.vue';
import { Checkbox } from '@components/Form/Checkbox';
import LabeledInput from '@components/Form/LabeledInput/LabeledInput.vue';
import RcSelectOrCreateAuthSecret from '@shell/components/form/RcSelectOrCreateAuthSecret.vue';
import { MANAGEMENT } from '@shell/config/types';
import { SETTING } from '@shell/config/settings';
import { PRIVATE_REGISTRY_CONTEXT } from '@shell/components/form/PrivateRegistry.constants';
import type { PrivateRegistryContext } from '@shell/components/form/PrivateRegistry.constants';
import { RcContentGroup } from '@components/Layout';
const props = withDefaults(defineProps<{
  value?: string | null;
  enabled?: boolean;
  mode?: string;
  rules?: Function[];
  checkboxTestId?: string;
  inputTestId?: string;
  pullSecret?: string;
  registerBeforeHook: Function;
  context?:PrivateRegistryContext;
  defaultRegistry?: string;
  namespace?: string;
  inStore?: string;
  showPullSecrets?: boolean;
  noneLabel?: string | null;
  skipPullSecrets?: boolean;
  repoDefaultPullSecrets?: string[];
  existingValuesPullSecrets?: string[];
  /**
   * In-progress pull secret choice (e.g. a new secret's type and credentials) which only exists in the form until save.
   * Bind with v-model so it survives this component being unmounted, e.g. when it's within a collapsed RcSection
   */
  authSecretDraft?: Record<string, any> | null;
}>(), {
  value:                     undefined,
  enabled:                   false,
  mode:                      'edit',
  rules:                     () => [],
  checkboxTestId:            undefined,
  inputTestId:               undefined,
  pullSecret:                undefined,
  context:                   PRIVATE_REGISTRY_CONTEXT.PROVISIONING,
  defaultRegistry:           undefined,
  namespace:                 'fleet-default',
  inStore:                   'management',
  showPullSecrets:           true,
  noneLabel:                 undefined,
  skipPullSecrets:           false,
  repoDefaultPullSecrets:    () => [],
  existingValuesPullSecrets: () => [],
  authSecretDraft:           null,
});

const emit = defineEmits<{
  'update:value': [val: string | undefined];
  'update:enabled': [val: boolean];
  'update:pullSecret': [val: string | undefined];
  'update:skipPullSecrets': [val: boolean];
  'update:authSecretDraft': [val: Record<string, any>];
}>();

const store = useStore();
const { t } = useI18n(store);

// Respect `enabled` as well as `value`, otherwise remounting with the registry enabled but no URL yet unchecks the box
const showInput = ref(props.enabled || !!props.value);
const globalRegistry = ref('');
const defaultPullSecrets = ref<string[]>([]);
const localSkipPullSecrets = ref(props.skipPullSecrets);

const isCharts = computed(() => props.context === PRIVATE_REGISTRY_CONTEXT.CHARTS);
const isImporting = computed(() => props.context === PRIVATE_REGISTRY_CONTEXT.IMPORTING);

const descriptionKey = computed(() => {
  if (isCharts.value) {
    return 'catalog.chart.registry.tooltip';
  }
  if (isImporting.value) {
    return 'cluster.privateRegistry.importedDescription';
  }

  return 'cluster.privateRegistry.description';
});

const checkboxLabelKey = computed(() => {
  if (isCharts.value) {
    return 'catalog.chart.registry.custom.checkBoxLabel';
  }

  return 'cluster.privateRegistry.label';
});

const checkboxTooltipKey = computed(() => {
  if (isCharts.value) {
    return 'catalog.chart.registry.tooltip';
  }

  return undefined;
});

onMounted(() => {
  if (props.defaultRegistry) {
    globalRegistry.value = props.defaultRegistry;
  } else {
    const registrySetting = store.getters['management/byId'](MANAGEMENT.SETTING, SETTING.SYSTEM_DEFAULT_REGISTRY);

    globalRegistry.value = registrySetting?.value || registrySetting?.defaultValue;
  }

  const pullSecretsSetting = store.getters['management/byId'](MANAGEMENT.SETTING, SETTING.SYSTEM_DEFAULT_REGISTRY_PULL_SECRETS);

  if (props.repoDefaultPullSecrets?.length) {
    defaultPullSecrets.value = props.repoDefaultPullSecrets;
  } else if (pullSecretsSetting?.value ) {
    defaultPullSecrets.value = pullSecretsSetting?.value.split(',').map((s: string) => s.trim());
  }
});

const hasMultipleDefaultSecrets = computed(() => {
  return defaultPullSecrets.value?.length > 1;
});

/**
 * On upgrade, if the chart values already contain multiple imagePullSecrets,
 * the dropdown cannot represent them.  Show a banner instead and let the
 * user edit the values YAML directly.
 */
const hasMultipleExistingPullSecrets = computed(() => {
  return (props.existingValuesPullSecrets?.length ?? 0) > 1;
});

/**
 * Format a list of names with commas and "and" before the last item.
 * e.g. ["a"] => "<code>a</code>"
 *      ["a", "b"] => "<code>a</code> and <code>b</code>"
 *      ["a", "b", "c"] => "<code>a</code>, <code>b</code>, and <code>c</code>"
 */
function formatSecretList(names: string[]): string {
  const wrapped = names.map((n) => `<code>${ n }</code>`);

  const and = t('generic.and');

  if (wrapped.length <= 1) {
    return wrapped[0] || '';
  }
  if (wrapped.length === 2) {
    return `${ wrapped[0] }${ and }${ wrapped[1] }`;
  }

  return `${ wrapped.slice(0, -1).join(', ') },${ and }${ wrapped[wrapped.length - 1] }`;
}

/**
 * If there is exactly one default pull secret configured, we can show that it is the default in the secret dropdown.
 * If there is more than one, UI can't be certain which secret will be used
 * so a banner listing all secrets is shown instead.
 */
const defaultPullSecretLabel = computed(() => {
  if (props.noneLabel) {
    return props.noneLabel;
  }
  if (!defaultPullSecrets.value?.length) {
    return null;
  }
  if (defaultPullSecrets.value?.length === 1) {
    return t('catalog.chart.registry.pullSecret.defaultLabel', { name: defaultPullSecrets.value[0] });
  }

  return t('catalog.chart.registry.pullSecret.defaultLabelGeneric');
});

const existingValuesBannerHtml = computed(() => {
  if (!props.existingValuesPullSecrets?.length) {
    return '';
  }

  return t('catalog.chart.registry.pullSecret.existingValuesBanner', { secrets: formatSecretList(props.existingValuesPullSecrets) }, true);
});

const defaultSecretsBannerHtml = computed(() => {
  if (!defaultPullSecrets.value?.length) {
    return '';
  }

  return t('catalog.chart.registry.pullSecret.defaultSecretsBanner', { secrets: formatSecretList(defaultPullSecrets.value) }, true);
});

watch(() => props.enabled, (neu) => {
  if (typeof neu === 'boolean' && neu !== showInput.value) {
    showInput.value = neu;
  }
});

watch(showInput, (neu, old) => {
  if (neu !== props.enabled) {
    emit('update:enabled', neu);
  }
  if (!neu && old && props.value) {
    emit('update:value', undefined);
    emit('update:pullSecret', undefined);
  }
});

watch(() => props.value, (neu) => {
  if (!!neu && !showInput.value) {
    showInput.value = true;
  }
});

watch(() => props.pullSecret, (neu, old) => {
  if (neu && !props.value) {
    emit('update:value', globalRegistry.value);
  }
  if (!neu && old && props.value === globalRegistry.value) {
    emit('update:value', undefined);
  }
});

watch(localSkipPullSecrets, (neu) => {
  emit('update:skipPullSecrets', neu);
  if (neu) {
    emit('update:pullSecret', undefined);
  }
});

watch(() => props.skipPullSecrets, (neu) => {
  if (neu !== localSkipPullSecrets.value) {
    localSkipPullSecrets.value = neu;
  }
});

</script>

<template>
  <RcContentGroup>
    <Banner
      color="info"
      :label-key="descriptionKey"
      class="m-0"
    />
    <Checkbox
      v-model:value="showInput"
      :mode="mode"
      :label="t(checkboxLabelKey)"
      :tooltip="checkboxTooltipKey ? t(checkboxTooltipKey) : undefined"
      :data-testid="checkboxTestId"
    />
  </RcContentGroup>
  <template v-if="showInput">
    <div class="row">
      <div class="col span-6">
        <LabeledInput
          :value="value || globalRegistry"
          :mode="mode"
          :rules="rules"
          :required="!globalRegistry"
          label-key="catalog.chart.registry.custom.inputLabel"
          :data-testid="inputTestId"
          :placeholder="t('catalog.chart.registry.custom.placeholder')"
          @update:value="(val) => emit('update:value', val)"
        />
      </div>
    </div>
    <template v-if="showPullSecrets">
      <RcContentGroup>
        <Checkbox
          v-if="isCharts"
          v-model:value="localSkipPullSecrets"
          :mode="mode"
          :label="t('catalog.chart.registry.pullSecret.skipOption')"
          data-testid="registry-skip-pull-secrets-checkbox"
        />
        <Banner
          v-if="hasMultipleExistingPullSecrets && !localSkipPullSecrets"
          color="info"
        >
          <span v-clean-html="existingValuesBannerHtml" />
        </Banner>
        <Banner
          v-if="!hasMultipleExistingPullSecrets && hasMultipleDefaultSecrets && !localSkipPullSecrets"
          color="info"
        >
          <span v-clean-html="defaultSecretsBannerHtml" />
        </Banner>
        <div :class="{'col span-6': !isCharts}">
          <RcSelectOrCreateAuthSecret
            v-if="!localSkipPullSecrets && !hasMultipleExistingPullSecrets"
            :value="pullSecret"
            :namespace="namespace"
            :allow-ssh="isCharts"
            :allow-rke="!isCharts"
            :vertical="!isCharts"
            :in-store="inStore"
            limit-to-namespace
            fixed-image-pull-secret
            :none-label="defaultPullSecretLabel"
            :image-pull-secret-docker-json-url-config="value || globalRegistry"
            :register-before-hook="registerBeforeHook"
            :pre-select="authSecretDraft ?? undefined"
            @update:value="(val) => emit('update:pullSecret', val)"
            @inputauthval="(val) => emit('update:authSecretDraft', val)"
          />
        </div>
      </RcContentGroup>
    </template>
  </template>
</template>

<style lang="scss" scoped>
:deep(.banner__content) {
  display: block;
}
</style>

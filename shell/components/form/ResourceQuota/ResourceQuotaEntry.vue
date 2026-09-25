<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';

import Select from '@shell/components/form/Select';
import UnitInput from '@shell/components/form/UnitInput';
import { LabeledInput } from '@components/Form/LabeledInput';
import { RcButton } from '@components/RcButton';

import { TYPES, isEmptyLimit } from './shared';
import { _VIEW } from '@shell/config/query-params';
import { useI18n } from '@shell/composables/useI18n';

const props = defineProps<{
  id: string,
  index: number,
  mode: string,
  types: any[],
  duplicate?: boolean,
}>();

const emit = defineEmits(['remove']);

const store = useStore();
const { t } = useI18n(store);

const resourceType = defineModel<string>('resourceType');
const resourceIdentifier = defineModel<string>('resourceIdentifier');
const projectLimit = defineModel<string | number>('projectLimit');
const namespaceDefaultLimit = defineModel<string | number>('namespaceDefaultLimit');

const typeOption = computed(() => {
  return props.types.find((type) => type.value === resourceType.value) || {};
});

const isView = computed(() => props.mode === _VIEW);

const isCustom = computed(() => {
  return resourceType.value === TYPES.EXTENDED;
});

const removeAriaLabel = computed(() => {
  let identifier;

  if (isCustom.value) {
    identifier = resourceIdentifier.value || t('generic.ariaLabel.genericRow', { index: String(props.index) });
  } else {
    identifier = typeOption.value?.label || t('generic.ariaLabel.genericRow', { index: String(props.index) });
  }

  return t('resourceQuota.ariaLabel.remove', { identifier });
});

const requiredRule = (key: string) => (value: string | number | null | undefined) => {
  return isEmptyLimit(value) ? t(key) : undefined;
};

// A custom identifier is a single key in the spec, so it has to be set and unique
const customTypeRule = (value: string | number | null | undefined) => {
  return requiredRule('resourceQuota.errors.customTypeRequired')(value) || (props.duplicate ? t('resourceQuota.errors.duplicateIdentifier') : undefined);
};

const customTypeRules = computed(() => (isCustom.value && !isView.value ? [customTypeRule] : []));
const projectLimitRules = computed(() => (isView.value ? [] : [requiredRule('resourceQuota.errors.projectLimitRequired')]));
const namespaceDefaultLimitRules = computed(() => (isView.value ? [] : [requiredRule('resourceQuota.errors.namespaceDefaultLimitRequired')]));

const remove = (id: string) => {
  emit('remove', id);
};

const updateResourceIdentifier = (resourceType: string) => {
  if (resourceType === TYPES.EXTENDED) {
    return;
  }

  resourceIdentifier.value = resourceType;
};
</script>

<template>
  <div
    role="row"
    class="row mb-10"
  >
    <Select
      v-model:value="resourceType"
      class="mr-10"
      :mode="mode"
      :options="types"
      :aria-label="t('resourceQuota.ariaLabel.resourceType', { row: index })"
      data-testid="projectrow-type-input"
      @update:value="updateResourceIdentifier"
    />
    <LabeledInput
      v-model:value="resourceIdentifier"
      :disabled="!isCustom"
      :required="isCustom && !isView"
      :mode="mode"
      :placeholder="t('resourceQuota.resourceIdentifier.placeholder')"
      :rules="customTypeRules"
      :require-dirty="false"
      :aria-label="t('resourceQuota.ariaLabel.resourceIdentifier', { row: index })"
      class="mr-10"
      data-testid="projectrow-custom-type-input"
    />
    <UnitInput
      v-model:value="projectLimit"
      class="mr-10"
      :mode="mode"
      :required="!isView"
      :rules="projectLimitRules"
      :require-dirty="false"
      :placeholder="typeOption.placeholder"
      :increment="typeOption.increment"
      :input-exponent="typeOption.inputExponent"
      :base-unit="typeOption.baseUnit"
      :output-modifier="true"
      :aria-label="t('resourceQuota.ariaLabel.projectLimit', { row: index })"
      data-testid="projectrow-project-quota-input"
    />
    <UnitInput
      v-model:value="namespaceDefaultLimit"
      :mode="mode"
      :required="!isView"
      :rules="namespaceDefaultLimitRules"
      :require-dirty="false"
      :placeholder="typeOption.placeholder"
      :increment="typeOption.increment"
      :input-exponent="typeOption.inputExponent"
      :base-unit="typeOption.baseUnit"
      :output-modifier="true"
      :aria-label="t('resourceQuota.ariaLabel.namespaceDefaultLimit', { row: index })"
      data-testid="projectrow-namespace-quota-input"
    />
    <RcButton
      v-if="!isView"
      variant="tertiary"
      :aria-label="removeAriaLabel"
      @click="remove(id)"
    >
      {{ t('generic.remove') }}
    </RcButton>
  </div>
</template>

<style lang='scss' scoped>
  .row {
    display: flex;
    flex-direction: row;
    justify-content: space-evenly;
  }
</style>

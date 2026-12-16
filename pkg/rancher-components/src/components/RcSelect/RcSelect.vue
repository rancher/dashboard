<script setup lang="ts">
/**
 * A single choice select with a label, helper text, and validation message.
 * It follows the WAI-ARIA select-only combobox pattern: the field keeps the
 * focus, arrow keys move through the options, and typing jumps to an option
 * by its label.
 *
 * Attributes other than `class` and `style` go to the combobox element.
 *
 * The select registers validation with the form when given a `name` inside
 * vee-validate's `useForm`.
 *
 * Example:
 *
 * <rc-select
 *   v-model="protocol"
 *   label="Protocol"
 *   placeholder="Select a protocol"
 *   :options="[
 *     { label: 'TCP', value: 'tcp' },
 *     { label: 'UDP', value: 'udp' },
 *   ]"
 *   required
 * />
 *
 * <rc-select v-model="memory" label="Memory" :options="[{ label: '512', value: 512, meta: 'MiB' }]" clearable />
 */
import { ref } from 'vue';
import RcSelectBase from './RcSelectBase.vue';
import type { RcSelectExpose, RcSelectOptionValue, RcSelectProps, RcSelectValue } from './types';

const props = withDefaults(defineProps<RcSelectProps>(), {
  mode:              undefined,
  disabled:          undefined,
  size:              'medium',
  label:             undefined,
  tooltip:           undefined,
  helperText:        undefined,
  validationMessage: undefined,
  validationStatus:  'error',
  id:                undefined,
  name:              undefined,
  placeholder:       undefined,
  resetValue:        undefined,
});

const model = defineModel<RcSelectValue>();

const emit = defineEmits<{
  clear: [];
  reset: [];
  loadMore: [];
}>();

// The base is single choice here, so it never sets an array
const onUpdate = (value: RcSelectValue | RcSelectOptionValue[]) => {
  model.value = Array.isArray(value) ? value[0] : value;
};

const base = ref<RcSelectExpose | null>(null);

defineExpose<RcSelectExpose>({
  focus: () => base.value?.focus(),
  blur:  () => base.value?.blur(),
});
</script>

<template>
  <rc-select-base
    ref="base"
    v-bind="props"
    :model-value="model"
    @update:model-value="onUpdate"
    @clear="emit('clear')"
    @reset="emit('reset')"
    @load-more="emit('loadMore')"
  />
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { useStore } from 'vuex';
import { isEmpty } from 'lodash';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import { useI18n } from '@shell/composables/useI18n';
import { resourceNames } from '@shell/utils/string';

/**
 * Kubernetes deletion propagation policies
 * https://kubernetes.io/docs/concepts/architecture/garbage-collection/#cascading-deletion
 */
const PROPAGATION_POLICIES = ['Background', 'Foreground', 'Orphan'] as const;

type PropagationPolicy = typeof PROPAGATION_POLICIES[number];

interface RemovableWorkload {
  remove(opt: { params: { propagationPolicy: PropagationPolicy } }): Promise<unknown>;
  currentRouter(): { push(location: object): void };
}

const props = withDefaults(defineProps<{
  value?: RemovableWorkload[];
  names?: string[];
  type: string;
  close:() => void;
  doneLocation?: object;
}>(), {
  value:        () => [],
  names:        () => [],
  doneLocation: undefined,
});

const emit = defineEmits<{ errors: [error: unknown] }>();

// PromptRemove binds all of its own data to the custom prompt; keep it off the root element
defineOptions({ inheritAttrs: false });

const store = useStore();
const { t } = useI18n(store);

const descriptionId = useId();
const propagationPolicy = ref<PropagationPolicy>('Background');

const options = computed(() => PROPAGATION_POLICIES.map((value) => ({
  value,
  label: t(`promptRemove.${ value.toLowerCase() }`),
})));

const selectedPolicyDescription = computed(() => t(`promptRemove.propagationPolicy${ propagationPolicy.value }`));

async function remove(confirm: (success: boolean) => void) {
  // doneLocation will recompute to undefined when the delete request completes
  const goTo = props.doneLocation ? { ...props.doneLocation } : undefined;

  try {
    await Promise.all(props.value.map((resource) => resource.remove({ params: { propagationPolicy: propagationPolicy.value } })));

    if (goTo && !isEmpty(goTo)) {
      props.value[0]?.currentRouter().push(goTo);
    }
    props.close();
  } catch (err) {
    emit('errors', (err as Error)?.message || err);
    confirm(false);
  }
}

defineExpose({ remove });
</script>

<template>
  <div class="mt-10">
    <div class="mb-20">
      {{ t('promptRemove.attemptingToRemove', { type }) }} <span
        v-clean-html="resourceNames(names, null, t)"
        class="body"
      />
    </div>
    <p class="mb-10">
      {{ t('promptRemove.propagationPolicyLabel') }}
    </p>
    <LabeledSelect
      v-model:value="propagationPolicy"
      class="propagation-policy"
      data-testid="prompt-remove-propagation-policy"
      :label="t('promptRemove.propagationPolicy')"
      :options="options"
      :searchable="false"
      :aria-describedby="descriptionId"
    />
    <p
      :id="descriptionId"
      class="mt-10"
    >
      {{ selectedPolicyDescription }}
    </p>
  </div>
</template>

<style lang='scss' scoped>
  .body {
    font-weight: 600;
  }

  .propagation-policy {
    width: 100%;
  }
</style>

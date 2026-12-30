<script setup lang="ts">
import { computed, ref } from 'vue';
import { useStore } from 'vuex';
import { isEmpty } from 'lodash';
import { Banner } from '@components/Banner';
import { Checkbox } from '@components/Form/Checkbox';
import { useI18n } from '@shell/composables/useI18n';
import { exceptionToErrorsArray } from '@shell/utils/error';
import { resourceNames } from '@shell/utils/string';

interface Toleration {
  key?: string;
  operator?: string;
  value?: string | null;
  effect?: string;
  tolerationSeconds?: number;
}

interface UninstallOptions {
  automaticCPTolerations?: boolean;
  operationTolerations?: Toleration[];
}

interface RemovableApp {
  status?: {
    automaticCPTolerations?: boolean;
    tolerations?: Toleration[];
  };
  remove(opt?: UninstallOptions): Promise<unknown>;
  currentRouter(): { push(location: object): void };
}

const props = withDefaults(defineProps<{
  value?: RemovableApp[];
  names?: string[];
  type: string;
  close:() => void;
  doneLocation?: object;
  warning?: string;
  error?: unknown;
}>(), {
  value:        () => [],
  names:        () => [],
  doneLocation: undefined,
  warning:      '',
  error:        undefined,
});

defineOptions({ inheritAttrs: false });

const store = useStore();
const { t } = useI18n(store);

const applyTolerations = ref(true);
const errors = ref<string[]>([]);

function appHasTolerations(app: RemovableApp): boolean {
  return Boolean(app.status?.automaticCPTolerations || app.status?.tolerations?.length);
}

function uninstallOptionsFor(app: RemovableApp): UninstallOptions | undefined {
  const status = app.status;

  if (!applyTolerations.value || !status || (!status.automaticCPTolerations && !status.tolerations?.length)) {
    return undefined;
  }

  const opt: UninstallOptions = {};

  if (status.automaticCPTolerations) {
    opt.automaticCPTolerations = true;
  }

  if (status.tolerations?.length) {
    opt.operationTolerations = status.tolerations;
  }

  return opt;
}

const hasTolerations = computed(() => props.value.some(appHasTolerations));

const allErrors = computed(() => [
  ...(props.error ? exceptionToErrorsArray(props.error) : []),
  ...errors.value,
]);

async function remove(confirm: (success: boolean) => void) {
  const goTo = props.doneLocation ? { ...props.doneLocation } : undefined;

  errors.value = [];

  try {
    await Promise.all(props.value.map((resource) => resource.remove(uninstallOptionsFor(resource))));

    if (goTo && !isEmpty(goTo)) {
      props.value[0]?.currentRouter().push(goTo);
    }
    props.close();
  } catch (err) {
    errors.value = exceptionToErrorsArray(err);
    confirm(false);
  }
}

defineExpose({ remove });
</script>

<template>
  <div class="mt-10">
    <div class="mb-10">
      {{ t('promptRemove.attemptingToRemove', { type }) }} <span
        v-clean-html="resourceNames(names, null, t)"
        class="body"
      />
    </div>
    <div
      v-if="warning"
      class="text-warning mb-10 mt-10"
    >
      {{ warning }}
    </div>
    <Checkbox
      v-if="hasTolerations"
      v-model:value="applyTolerations"
      class="mt-10"
      data-testid="prompt-remove-apply-tolerations"
      :label="t('promptRemoveApp.applyTolerations', { count: value.length })"
    />
    <Banner
      v-for="(err, i) in allErrors"
      :key="i"
      color="error"
      role="alert"
      :label="err"
    />
  </div>
</template>

<style lang='scss' scoped>
  .body {
    font-weight: 600;
  }
</style>

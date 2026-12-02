<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import { useStore } from 'vuex';
import { Banner } from '@components/Banner';
import Tabbed from '@shell/components/Tabbed/index.vue';
import Tab from '@shell/components/Tabbed/Tab.vue';
import { useI18n } from '@shell/composables/useI18n';
import { OPERATION, Operation } from './operations';
import SchemaField from './SchemaField.vue';

const props = defineProps<{
  /** The request body, edited in place field by field */
  value: Record<string, unknown>,
  /** The schema's `resourceFields` */
  fields?: Record<string, any> | null,
  operation: Operation,
}>();

const emit = defineEmits<{
  'update:value': [value: Record<string, unknown>],
  'update:valid': [valid: boolean],
}>();

const { t } = useI18n(useStore());

// The fields this operation can set: `create` ones on a create, `update` ones on an edit (as the old api-ui)
const shown = computed(() => Object.entries(props.fields || {})
  .filter(([, field]) => (props.operation === OPERATION.CREATE ? field?.create : field?.update))
  .sort(([a], [b]) => a.localeCompare(b)));

// Shown together in tabs at the end of the form, as the dashboard's own forms do
const TABBED_FIELDS = ['labels', 'annotations'];

const tabbed = computed(() => TABBED_FIELDS.map((name) => shown.value.find(([shownName]) => shownName === name)).filter((entry): entry is [string, any] => !!entry));
const inline = computed(() => shown.value.filter(([name]) => !TABBED_FIELDS.includes(name)));

const validity = reactive<Record<string, boolean>>({});

watch(() => shown.value.every(([name]) => validity[name] !== false), (valid) => emit('update:valid', valid), { immediate: true });

function update(name: string, fieldValue: unknown) {
  // Only this field changes: everything else in the body, known to the form or not, is kept
  emit('update:value', { ...props.value, [name]: fieldValue });
}
</script>

<template>
  <div
    class="schema-form"
    data-testid="api-ui-form"
  >
    <Banner
      v-if="!shown.length"
      color="info"
      data-testid="api-ui-form-empty"
    >
      {{ t(fields ? 'internalApiUi.form.noFields' : 'internalApiUi.form.noSchema', {}, true) }}
    </Banner>
    <SchemaField
      v-for="[name, field] in inline"
      :key="name"
      :name="name"
      :field="field"
      :value="value[name]"
      @update:value="(fieldValue: unknown) => update(name, fieldValue)"
      @update:valid="(valid: boolean) => validity[name] = valid"
    />
    <Tabbed
      v-if="tabbed.length"
      :use-hash="false"
      data-testid="api-ui-form-tabs"
    >
      <Tab
        v-for="([name, field], i) in tabbed"
        :key="name"
        :name="name"
        :label="t(`internalApiUi.form.tab.${ name }`, {}, true)"
        :weight="tabbed.length - i"
      >
        <SchemaField
          :name="name"
          :field="field"
          :titled="false"
          :value="value[name]"
          @update:value="(fieldValue: unknown) => update(name, fieldValue)"
          @update:valid="(valid: boolean) => validity[name] = valid"
        />
      </Tab>
    </Tabbed>
  </div>
</template>

<style lang="scss" scoped>
.schema-form {
  display: flex;
  flex-direction: column;
  // Room for each input's type sub-label, which sits below its box
  gap: 32px;
}
</style>

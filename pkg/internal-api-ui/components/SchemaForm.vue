<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { Banner } from '@components/Banner';
import Tabbed from '@shell/components/Tabbed/index.vue';
import Tab from '@shell/components/Tabbed/Tab.vue';
import { useI18n } from '@shell/composables/useI18n';
import { STORE } from '@shell/store/store-types';
import { ApiSchemaField } from '../types/api-schema';
import { OPERATION, Operation } from '../types/operations';
import SchemaField from './SchemaField.vue';

const props = defineProps<{
  /** The request body, edited in place field by field */
  value: Record<string, unknown>,
  /** The schema's `resourceFields` */
  fields?: Record<string, ApiSchemaField> | null,
  operation: Operation,
  /** The collection (as an API path) of each field's referenced type, e.g. `clusterId` → `/v3/clusters` */
  references?: Record<string, string>,
}>();

const emit = defineEmits<{
  'update:value': [value: Record<string, unknown>],
  'update:valid': [valid: boolean],
}>();

const REFERENCE_PAGE_SIZE = 100;

const store = useStore();
const { t } = useI18n(store);

// The fields this operation can set: `create` ones on a create, `update` ones on an edit (as the old api-ui), all of an
// action's input
const shown = computed(() => Object.entries(props.fields || {})
  .filter(([, field]) => {
    if (props.operation === OPERATION.ACTION) {
      return true;
    }

    return props.operation === OPERATION.CREATE ? field?.create : field?.update;
  })
  .sort(([a], [b]) => a.localeCompare(b)));

// Shown together in tabs at the end of the form, as the dashboard's own forms do
const TABBED_FIELDS = ['labels', 'annotations'];

const tabbed = computed(() => TABBED_FIELDS.map((name) => shown.value.find(([shownName]) => shownName === name)).filter((entry): entry is [string, any] => !!entry));
const inline = computed(() => shown.value.filter(([name]) => !TABBED_FIELDS.includes(name)));

const validity = reactive<Record<string, boolean>>({});

watch(() => shown.value.every(([name]) => validity[name] !== false), (valid) => emit('update:valid', valid), { immediate: true });

const referenceOptions = ref<Record<string, { options: { label: string, value: string }[], partial: boolean }>>({});

/**
 * Options for each shown `reference[x]` field: the first page of the referenced collection, one request per collection.
 * Norman can't search by part of a name, so the rest can only be typed as an id. A field whose collection isn't known
 * or can't be fetched stays a text input
 */
watch([shown, () => props.references], async() => {
  const fields = shown.value
    .map(([name, field]) => [name, /^reference\[/.test(field?.type || '') ? props.references?.[name] : undefined])
    .filter((entry): entry is [string, string] => !!entry[1]);
  const pages: Record<string, any> = {};

  await Promise.all(Array.from(new Set(fields.map(([, collection]) => collection))).map(async(collection) => {
    pages[collection] = await store.dispatch(`${ STORE.MANAGEMENT }/request`, { url: `${ collection }?limit=${ REFERENCE_PAGE_SIZE }&sort=name`, redirectUnauthorized: false }).catch((e: any) => {
      // A collection the user can't list (403) or that isn't there (404) leaves the field a text input
      if (![403, 404].includes(e?._status)) {
        console.info(`internal-api-ui: the options for ${ collection } couldn't be fetched`, e); // eslint-disable-line no-console
      }

      return undefined;
    });
  }));

  referenceOptions.value = Object.fromEntries(fields
    .filter(([, collection]) => pages[collection])
    .map(([name, collection]) => {
      const page = pages[collection];
      const options = (page.data || []).map((resource: any) => ({ label: resource.name ? `${ resource.name } (${ resource.id })` : resource.id, value: resource.id }));

      return [name, { options, partial: !!page.pagination?.partial }];
    }));
}, { immediate: true });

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
      :reference="referenceOptions[name]"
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

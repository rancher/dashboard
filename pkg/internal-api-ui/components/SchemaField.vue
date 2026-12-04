<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { LabeledInput } from '@components/Form/LabeledInput';
import { Checkbox } from '@components/Form/Checkbox';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import ArrayList from '@shell/components/form/ArrayList.vue';
import KeyValue from '@shell/components/form/KeyValue.vue';
import { useI18n } from '@shell/composables/useI18n';
import { ApiSchemaField } from '../types/api-schema';

const props = withDefaults(defineProps<{
  name: string,
  /** The field's definition from the schema's `resourceFields` */
  field: ApiSchemaField,
  value: unknown,
  /** Whether a list or key / value field shows the name as its title (not when something around it already does) */
  titled?: boolean,
  /** A `reference[x]` field's choices: the first page of the referenced collection, `partial` when there are more */
  reference?: { options: { label: string, value: string }[], partial: boolean },
}>(), { titled: true, reference: undefined });

const emit = defineEmits<{
  'update:value': [value: unknown],
  /** Whether what's typed can be sent (a number that isn't one, JSON that doesn't parse, a required field left empty) */
  'update:valid': [valid: boolean],
}>();

const FIELD_KIND = {
  TEXT:          'text',
  MULTILINE:     'multiline',
  PASSWORD:      'password',
  NUMBER:        'number',
  INT_OR_STRING: 'intOrString',
  BOOLEAN:       'boolean',
  ENUM:          'enum',
  REFERENCE:     'reference',
  ARRAY:         'array',
  MAP:           'map',
  JSON:          'json',
} as const;

type FieldKind = typeof FIELD_KIND[keyof typeof FIELD_KIND];

const TEXT_TYPES = ['string', 'dnsLabel', 'dnsLabelRestricted', 'hostname', 'date', 'version', 'base64', 'reference'];

const { t } = useI18n(useStore());

// `array[map[string]]` → ['array', 'map', 'string']
const typeList = computed<string[]>(() => (props.field?.type || 'string').replace(/\]+$/, '').split('['));

const kind = computed<FieldKind>(() => {
  const [type, subtype] = typeList.value;

  switch (type) {
  case 'multiline':
    return FIELD_KIND.MULTILINE;
  case 'password':
  case 'masked':
    return FIELD_KIND.PASSWORD;
  case 'int':
  case 'float':
    return FIELD_KIND.NUMBER;
  case 'intOrString':
    return FIELD_KIND.INT_OR_STRING;
  case 'boolean':
    return FIELD_KIND.BOOLEAN;
  case 'enum':
    return FIELD_KIND.ENUM;
  case 'reference':
    return props.reference ? FIELD_KIND.REFERENCE : FIELD_KIND.TEXT;
  case 'array':
    return typeList.value.length === 2 && TEXT_TYPES.includes(subtype) ? FIELD_KIND.ARRAY : FIELD_KIND.JSON;
  case 'map':
    return typeList.value.length === 2 && subtype === 'string' ? FIELD_KIND.MAP : FIELD_KIND.JSON;
  default:
    // Anything else is an embedded type (its own schema): edited as JSON, as the old api-ui did
    return TEXT_TYPES.includes(type) ? FIELD_KIND.TEXT : FIELD_KIND.JSON;
  }
});

const nullable = computed(() => !!props.field?.nullable);
const isNull = computed(() => props.value === null);

// Typed text is kept as typed, so a number or JSON that doesn't parse stays on screen with its error
const raw = ref(toRaw(props.value));

function toRaw(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }

  return kind.value === FIELD_KIND.JSON ? JSON.stringify(value, null, 2) : String(value);
}

/**
 * What the typed text means as the field's value, or an error saying why it can't be sent
 */
const parsed = computed<{ value?: unknown, error?: string }>(() => {
  const text = raw.value;

  if (text === '') {
    return { value: kind.value === FIELD_KIND.TEXT || kind.value === FIELD_KIND.MULTILINE || kind.value === FIELD_KIND.PASSWORD ? '' : undefined };
  }

  switch (kind.value) {
  case FIELD_KIND.NUMBER: {
    const isInt = typeList.value[0] === 'int';
    const valid = isInt ? /^-?\d+$/.test(text.trim()) : text.trim() !== '' && Number.isFinite(Number(text));

    return valid ? { value: Number(text) } : { error: t(isInt ? 'internalApiUi.form.invalidInt' : 'internalApiUi.form.invalidNumber', {}, true) };
  }
  case FIELD_KIND.INT_OR_STRING:
    return { value: /^-?\d+$/.test(text.trim()) ? Number(text) : text };
  case FIELD_KIND.JSON:
    try {
      return { value: JSON.parse(text) };
    } catch (e: any) {
      return { error: t('internalApiUi.form.invalidJson', { message: e.message }, true) };
    }
  default:
    return { value: text };
  }
});

const empty = computed(() => {
  const value = props.value;

  return value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
});

const error = computed(() => {
  if (isNull.value && nullable.value && !props.field?.required) {
    return undefined;
  }

  return parsed.value.error || (props.field?.required && empty.value ? t('internalApiUi.form.required', {}, true) : undefined);
});

watch(error, (neu) => emit('update:valid', !neu), { immediate: true });

function onText(text: string) {
  raw.value = text;

  if (!parsed.value.error) {
    emit('update:value', parsed.value.value);
  }
}

function setNull(checked: boolean) {
  if (checked) {
    emit('update:value', null);
  } else {
    raw.value = '';
    emit('update:value', kind.value === FIELD_KIND.BOOLEAN ? false : parsed.value.value);
  }
}

const NULL_OPTION = '__null__';

const selectOptions = computed(() => {
  let options: { label: string, value: unknown }[];

  if (kind.value === FIELD_KIND.BOOLEAN) {
    options = [{ label: 'false', value: false }, { label: 'true', value: true }];
  } else if (kind.value === FIELD_KIND.REFERENCE) {
    options = props.reference?.options || [];
  } else {
    options = (props.field?.options || []).map((option: string) => ({ label: option, value: option }));
  }

  return nullable.value && !props.field?.required ? [{ label: t('internalApiUi.form.null', {}, true), value: NULL_OPTION }, ...options] : options;
});

const textType = computed(() => {
  switch (kind.value) {
  case FIELD_KIND.PASSWORD:
    return 'password';
  case FIELD_KIND.MULTILINE:
  case FIELD_KIND.JSON:
    return 'multiline';
  default:
    return 'text';
  }
});

const usesSelect = computed(() => kind.value === FIELD_KIND.ENUM || kind.value === FIELD_KIND.REFERENCE || (kind.value === FIELD_KIND.BOOLEAN && nullable.value));
// Only the first page of a reference's collection is listed, so any other id can be typed
const isReference = computed(() => kind.value === FIELD_KIND.REFERENCE);
const selectValue = computed<string | boolean | undefined>(() => {
  if (isNull.value) {
    return NULL_OPTION;
  }

  return typeof props.value === 'string' || typeof props.value === 'boolean' ? props.value : undefined;
});
// Selects carry NULL as an option; every other nullable field gets a NULL checkbox. Norman marks some required fields
// nullable too (a project's `name`): a required field never offers NULL
const showNullCheckbox = computed(() => nullable.value && !props.field?.required && !usesSelect.value);
const rules = computed(() => [() => error.value]);
</script>

<template>
  <div
    class="schema-field"
    :data-testid="`api-ui-field-${ name }`"
  >
    <div class="input">
      <template v-if="usesSelect">
        <LabeledSelect
          :label="name"
          :aria-label="name"
          :tooltip="field.description"
          :required="!!field.required"
          :options="selectOptions"
          :value="selectValue"
          :searchable="isReference"
          :taggable="isReference"
          :create-option="(typed: string) => ({ label: typed, value: typed })"
          @update:value="(selected: unknown) => emit('update:value', selected === NULL_OPTION ? null : selected)"
        />
        <p
          v-if="isReference && reference?.partial"
          class="text-muted reference-partial"
          data-testid="api-ui-reference-partial"
        >
          {{ t('internalApiUi.form.referencePartial', { count: reference.options.length }, true) }}
        </p>
      </template>
      <Checkbox
        v-else-if="kind === FIELD_KIND.BOOLEAN"
        :label="name"
        :tooltip="field.description"
        :value="!!value"
        @update:value="(checked: boolean) => emit('update:value', checked)"
      />
      <ArrayList
        v-else-if="kind === FIELD_KIND.ARRAY && !isNull"
        :title="titled ? name : undefined"
        :value="Array.isArray(value) ? value : []"
        :required="!!field.required"
        mode="edit"
        @update:value="(items: unknown[]) => emit('update:value', items)"
      />
      <KeyValue
        v-else-if="kind === FIELD_KIND.MAP && !isNull"
        :title="titled ? name : undefined"
        :value="value && typeof value === 'object' ? value : {}"
        :as-map="true"
        mode="edit"
        @update:value="(map: unknown) => emit('update:value', map)"
      />
      <LabeledInput
        v-else
        :label="name"
        :sub-label="field.type"
        :tooltip="field.description"
        :required="!!field.required"
        :type="textType"
        :value="isNull ? '' : raw"
        :disabled="isNull"
        :rules="rules"
        :require-dirty="false"
        @update:value="onText"
      />
    </div>
    <Checkbox
      v-if="showNullCheckbox"
      class="null"
      :label="t('internalApiUi.form.null', {}, true)"
      :value="isNull"
      @update:value="setNull"
    />
  </div>
</template>

<style lang="scss" scoped>
.schema-field {
  display: flex;
  align-items: flex-start;
  gap: var(--gap-md);

  .input {
    flex: 1;
    min-width: 0;
  }

  .reference-partial {
    margin: var(--gap-sm) 0 0;
  }

  .null {
    flex-shrink: 0;
    margin-top: 16px;
  }
}
</style>

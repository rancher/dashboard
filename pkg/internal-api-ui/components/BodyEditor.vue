<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { jsonParseLinter } from '@codemirror/lang-json';
import { EditorView as CodeMirrorView } from '@codemirror/view';
import { Banner } from '@components/Banner';
import { RcCodeMirror } from '@components/RcCodeMirror';
import ButtonGroup from '@shell/components/ButtonGroup.vue';
import { useI18n } from '@shell/composables/useI18n';
import { ApiBody } from '../types/api-request';
import { ApiSchemaField } from '../types/api-schema';
import { Operation } from '../types/operations';
import SchemaForm from './SchemaForm.vue';

const props = defineProps<{
  /** The request body */
  value: ApiBody,
  /** The schema's `resourceFields`, for the form */
  fields?: Record<string, ApiSchemaField> | null,
  operation: Operation,
  /** Only the JSON view, for a body the schema's fields don't describe (a patch) */
  jsonOnly?: boolean,
  /** For the form: the collection (as an API path) of each field's referenced type */
  references?: Record<string, string>,
  /** Where the page wants the Form / JSON switch, beside its other view controls. None: above the editor */
  toolbar?: HTMLElement,
}>();

const emit = defineEmits<{
  'update:value': [value: ApiBody],
  /** Whether the body can be sent: the JSON parses and the form has no errors */
  'update:valid': [valid: boolean],
  /** Whether the form or the JSON is shown */
  'update:view': [view: 'form' | 'json'],
}>();

const EDITOR_VIEW = {
  FORM: 'form',
  JSON: 'json',
} as const;

type EditorView = typeof EDITOR_VIEW[keyof typeof EDITOR_VIEW];

const { t } = useI18n(useStore());

// Without fields the form has nothing to show but why, so JSON comes first
const view = ref<EditorView>(props.jsonOnly || !props.fields ? EDITOR_VIEW.JSON : EDITOR_VIEW.FORM);
const views = [
  { label: t('internalApiUi.editor.form', {}, true), value: EDITOR_VIEW.FORM },
  { label: t('internalApiUi.editor.json', {}, true), value: EDITOR_VIEW.JSON },
];

const formValid = ref(true);
const jsonText = ref('');
const jsonError = ref<string>();
const lintJson = jsonParseLinter();

// The form edits an object: JSON that parses to anything else can't go back to it
const formable = computed(() => props.value !== null && typeof props.value === 'object' && !Array.isArray(props.value));

watch(view, (neu) => {
  if (neu === EDITOR_VIEW.JSON) {
    jsonText.value = JSON.stringify(props.value, null, 2);
    jsonError.value = undefined;
  }
  emit('update:view', neu);
}, { immediate: true });

// Given a height, the JSON scrolls inside it rather than growing
const jsonExtensions = [CodeMirrorView.theme({ '.cm-scroller': { overflow: 'auto' } })];

function onJson(text: string) {
  jsonText.value = text;

  try {
    const parsed = JSON.parse(text);

    jsonError.value = undefined;
    emit('update:value', parsed);
  } catch (e: any) {
    // The last body that parsed stays the body: only valid JSON is ever sent
    jsonError.value = e.message;
  }
}

watch(() => (view.value === EDITOR_VIEW.JSON ? !jsonError.value : formValid.value), (valid) => emit('update:valid', valid), { immediate: true });
</script>

<template>
  <div
    class="body-editor"
    data-testid="api-ui-body-editor"
  >
    <Teleport
      :to="toolbar"
      :disabled="!toolbar"
    >
      <ButtonGroup
        v-if="!jsonOnly"
        v-model:value="view"
        :options="views"
        :disabled="!!jsonError || (view === EDITOR_VIEW.JSON && !formable)"
        size="medium"
        data-testid="api-ui-editor-view"
      />
    </Teleport>

    <template v-if="view === EDITOR_VIEW.FORM">
      <SchemaForm
        :value="value"
        :fields="fields"
        :operation="operation"
        :references="references"
        @update:value="(neu) => emit('update:value', neu)"
        @update:valid="(valid) => formValid = valid"
      />
    </template>
    <template v-else>
      <Banner
        v-if="jsonError"
        color="error"
        data-testid="api-ui-json-error"
      >
        {{ t('internalApiUi.editor.invalidJson', { message: jsonError }, true) }}
      </Banner>
      <Banner
        v-else-if="!formable && !jsonOnly"
        color="info"
      >
        {{ t('internalApiUi.editor.notAnObject', {}, true) }}
      </Banner>
      <div class="json">
        <RcCodeMirror
          :model-value="jsonText"
          language="json"
          :linter="lintJson"
          line-wrapping
          :extensions="jsonExtensions"
          :aria-label="t('internalApiUi.editor.jsonLabel', {}, true)"
          data-testid="api-ui-json-editor"
          @update:model-value="onJson"
        />
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
// Fills the height its parent gives it (the write flow's, in JSON), the JSON scrolling inside. Never shorter than its
// banners and the JSON box's minimum, so the buttons after it stay below it and the page scrolls instead
.body-editor {
  display: flex;
  flex-direction: column;
  gap: var(--gap-md);
  flex: 1;

  .json {
    flex: 1;
    border: 1px solid var(--border);
    border-radius: var(--border-radius);
    min-height: 200px;
    // Its minimum is the 200px, not the length of the JSON in it
    contain: size;
  }
}
</style>

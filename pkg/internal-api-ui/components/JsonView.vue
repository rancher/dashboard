<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { RcCodeMirror } from '@components/RcCodeMirror';
import { useI18n } from '@shell/composables/useI18n';
import { pageForApiUrl } from './api-url';
import { ApiUiContext } from './contexts';

const props = defineProps<{
  data: any,
  context: ApiUiContext,
  clusterId: string,
  /** The API root the response came from, e.g. `/v3` */
  apiRoot?: string,
  /** The schema of the response's type, to link its `reference[...]` fields */
  schemaId?: string,
  /** `reference[...]` field name → the referenced type's collection url */
  references?: Record<string, string>,
  /** Link the names in each `actions` map (a resource's or a collection's), emitting `action` when one is clicked */
  linkActions?: boolean,
}>();

const emit = defineEmits<{
  /** An action name was clicked: the action, and the object (the response, or one of a collection's items) it runs on */
  action: [name: string, target: any],
}>();

interface Link {
  from: number,
  to: number,
  /** The page the link opens */
  page?: string,
  /** The action the link runs */
  action?: { name: string, target: any },
}

const router = useRouter();
const { t } = useI18n(useStore());

const origins = computed(() => {
  try {
    return [new URL(props.data?.links?.self).origin];
  } catch (e) {
    return [];
  }
});

const page = (url: string) => pageForApiUrl(url, props.context, props.clusterId, origins.value);

/**
 * The dashboard page a value links to, if any
 *
 * @param key the value's key in its parent
 * @param parent the object holding the value
 * @param inActions whether the value is inside an `actions` map (POST urls, never followed)
 */
function linkFor(key: string | number | undefined, value: unknown, parent: any, inActions: boolean): string | undefined {
  if (inActions || typeof value !== 'string') {
    return undefined;
  }

  // Only objects with links are API resources: `type` elsewhere is resource data (e.g. a service's `spec.type`)
  const isResource = !!parent?.links;

  if (key === 'id' && isResource && parent.links.self) {
    return page(parent.links.self);
  }

  if (key === 'type' && isResource && props.apiRoot) {
    return page(`${ props.apiRoot }/schemas/${ value }`);
  }

  const referenceCollection = props.references?.[key as string];

  if (referenceCollection && parent?.type === props.schemaId) {
    return page(`${ referenceCollection }/${ value }`);
  }

  if (/^(https?:\/\/|\/)/.test(value)) {
    return page(value);
  }

  return undefined;
}

/**
 * The response as `JSON.stringify(data, null, 2)` would write it, with the position of each value that links somewhere
 */
const json = computed(() => {
  const links: Link[] = [];
  let text = '';

  const write = (value: any, indent: string, key: string | number | undefined, parent: any, inActions: boolean) => {
    if (value !== null && typeof value === 'object') {
      const isArray = Array.isArray(value);
      const entries: [string | number, any][] = isArray ? value.map((v: any, i: number) => [i, v]) : Object.entries(value);

      if (!entries.length) {
        text += isArray ? '[]' : '{}';

        return;
      }

      // The values of a resource's `actions` map are POST urls, not something to open. Its keys name the actions
      const isActions = !inActions && key === 'actions' && !!parent?.links;
      const childInActions = inActions || isActions;
      const childIndent = `${ indent }  `;

      text += isArray ? '[\n' : '{\n';
      entries.forEach(([childKey, child], i) => {
        text += childIndent;
        if (!isArray) {
          const from = text.length;

          text += JSON.stringify(childKey);

          if (isActions && props.linkActions) {
            links.push({
              from, to: text.length, action: { name: String(childKey), target: parent }
            });
          }

          text += ': ';
        }
        write(child, childIndent, childKey, value, childInActions);
        text += i < entries.length - 1 ? ',\n' : '\n';
      });
      text += `${ indent }${ isArray ? ']' : '}' }`;

      return;
    }

    const from = text.length;
    const target = linkFor(key, value, parent, inActions);

    text += JSON.stringify(value);

    if (target) {
      links.push({
        from, to: text.length, page: target
      });
    }
  };

  write(props.data, '', undefined, undefined, false);

  return { text, links };
});

// An action link opens a form rather than a page, so it has no href: its `data-action` is its index in the links
const buildLinks = (): DecorationSet => Decoration.set(json.value.links.map(({ from, to, page }, index) => Decoration.mark({
  tagName:    'a',
  class:      'api-ui-link',
  attributes: page ? { href: router.resolve(page).href, 'data-page': page } : { role: 'button', 'data-action': String(index) },
}).range(from, to)));

const refreshLinks = StateEffect.define<null>();

// The text and its link ranges come from the same `json` computed. Rebuilt when the document is replaced, and when
// only the links change (e.g. the referenced schemas arrive after the response)
const linkField = StateField.define<DecorationSet>({
  create:  buildLinks,
  update:  (links, tr) => (tr.docChanged || tr.effects.some((e) => e.is(refreshLinks)) ? buildLinks() : links),
  provide: (field) => EditorView.decorations.from(field),
});

const editorView = shallowRef<EditorView>();

// After RcCodeMirror has applied a new document, so the ranges always match the text
watch(() => json.value.links, () => editorView.value?.dispatch({ effects: refreshLinks.of(null) }), { flush: 'post' });

const followLinks = EditorView.domEventHandlers({
  click(event) {
    const link = (event.target as HTMLElement)?.closest?.('a.api-ui-link');

    // Modified clicks keep the browser's behaviour (a new tab or window from the href)
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return false;
    }

    event.preventDefault();

    const action = link.hasAttribute('data-action') ? json.value.links[Number(link.getAttribute('data-action'))]?.action : undefined;

    if (action) {
      emit('action', action.name, action.target);
    } else {
      router.push(link.getAttribute('data-page') as string);
    }

    return true;
  }
});

// The marks are rendered by CodeMirror, outside this component's scoped styles
const linkTheme = EditorView.theme({
  '.api-ui-link': {
    color:          'var(--link)',
    textDecoration: 'underline',
    cursor:         'pointer',
  }
});

const extensions: Extension[] = [linkField, followLinks, linkTheme];
</script>

<template>
  <div
    class="json-view"
    data-testid="api-ui-json"
  >
    <RcCodeMirror
      :model-value="json.text"
      language="json"
      read-only
      line-wrapping
      :extensions="extensions"
      :aria-label="t('internalApiUi.json.label', {}, true)"
      @ready="(view) => editorView = view"
    />
  </div>
</template>

<style lang="scss" scoped>
.json-view {
  border: 1px solid var(--border);
  border-radius: var(--border-radius);
}
</style>

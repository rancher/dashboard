<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import { useStore } from 'vuex';
import { ensureSyntaxTree, foldEffect, unfoldAll } from '@codemirror/language';
import { StateEffect, StateField, type Extension } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { RcButton } from '@components/RcButton';
import { RcCodeMirror } from '@components/RcCodeMirror';
import { useI18n } from '@shell/composables/useI18n';
import { apiUrlOf } from '../utils/api-url';
import { ApiBody } from '../types/api-request';

const props = defineProps<{
  data: ApiBody,
  /** The API root the response came from, e.g. `/v3` */
  apiRoot?: string,
  /** The schema of the response's type, to link its `reference[...]` fields */
  schemaId?: string,
  /** `reference[...]` field name → the referenced type's collection url */
  references?: Record<string, string>,
  /** Link the names in each `actions` map (a resource's or a collection's), emitting `action` when one is clicked */
  linkActions?: boolean,
  /** Start each response with its root's fields folded, but these. None given: start open */
  foldExcept?: string[],
  /** The page shows Collapse all / Expand all itself, calling the exposed `collapseAll` / `expandAll` */
  hideFoldActions?: boolean,
  /** Fill the height its parent gives it and scroll inside, rather than grow with the response */
  fill?: boolean,
}>();

const emit = defineEmits<{
  /** An action name was clicked: the action, and the object (the response, or one of a collection's items) it runs on */
  action: [name: string, target: any],
  /** A link was followed: the api url it goes to */
  navigate: [url: string],
  /** A link was opened apart (ctrl, meta, shift or middle click): the api url to open in a new tab */
  open: [url: string],
}>();

interface Link {
  from: number,
  to: number,
  /** The api url the link goes to */
  url?: string,
  /** The action the link runs */
  action?: { name: string, target: any },
}

const { t } = useI18n(useStore());

const origins = computed(() => {
  try {
    return [new URL(props.data?.links?.self).origin];
  } catch (e) {
    return [];
  }
});

const page = (url: string) => apiUrlOf(url, origins.value);

/**
 * The api url a value links to, if any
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
        from, to: text.length, url: target
      });
    }
  };

  write(props.data, '', undefined, undefined, false);

  return { text, links };
});

// Links go to an api url in the page's tabs rather than a page of their own, so none has an href: its `data-link` is
// its index in the links
const buildLinks = (): DecorationSet => Decoration.set(json.value.links.map(({ from, to, url }, index) => Decoration.mark({
  tagName:    'a',
  class:      'api-ui-link',
  attributes: { role: url ? 'link' : 'button', 'data-link': String(index) },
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

const linkAt = (event: MouseEvent): Link | undefined => {
  const link = (event.target as HTMLElement)?.closest?.('a.api-ui-link');

  return link ? json.value.links[Number(link.getAttribute('data-link'))] : undefined;
};

/**
 * A plain click follows a link in this tab, or runs an action. A ctrl, meta or shift click, or a middle click, opens a
 * link's url in a new tab (an action has nowhere else to open)
 */
const followLinks = EditorView.domEventHandlers({
  click(event) {
    const link = linkAt(event);

    if (!link || event.button !== 0 || event.altKey) {
      return false;
    }

    event.preventDefault();

    if (link.action) {
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey) {
        emit('action', link.action.name, link.action.target);
      }
    } else if (link.url) {
      emit(event.metaKey || event.ctrlKey || event.shiftKey ? 'open' : 'navigate', link.url);
    }

    return true;
  },
  auxclick(event) {
    const link = linkAt(event);

    if (!link?.url || event.button !== 1) {
      return false;
    }

    event.preventDefault();
    emit('open', link.url);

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

// Filling a box of a set height, the editor scrolls itself rather than growing
const fillTheme = EditorView.theme({ '.cm-scroller': { overflow: 'auto' } });

const extensions = computed<Extension[]>(() => [linkField, followLinks, linkTheme, ...(props.fill ? [fillTheme] : [])]);

/**
 * Folds the object or array value of each of the root's fields but `except`, leaving the root open. A field left open
 * holding objects, a list (a collection's `data`) or a map (a schema definition's `definitions`), has each of them folded
 * the same way, so they read as resources do.
 * From a tree of the whole document: the state's own stops short of a long response's end
 */
function collapseAll(except: string[] = []) {
  const view = editorView.value;
  const root = view ? ensureSyntaxTree(view.state, view.state.doc.length, 5000)?.topNode.getChild('Object') : undefined;

  if (!view || !root) {
    return;
  }

  const kept = except.map((field) => JSON.stringify(field));
  const multiline = (node: SyntaxNode) => view.state.doc.lineAt(node.from).number !== view.state.doc.lineAt(node.to).number;
  const foldable = (node: SyntaxNode | null): node is SyntaxNode => (node?.name === 'Object' || node?.name === 'Array') && multiline(node);
  const fieldsOf = (object: SyntaxNode) => object.getChildren('Property').map((property) => ({
    name:  view.state.sliceDoc(property.firstChild?.from, property.firstChild?.to),
    value: property.lastChild,
  }));

  const ranges = fieldsOf(root).flatMap(({ name, value }) => {
    if (!kept.includes(name)) {
      return foldable(value) ? [value] : [];
    }

    // The objects it holds: a list's items, or a map's values
    const items = value?.name === 'Array' ? value.getChildren('Object') : (value?.name === 'Object' ? fieldsOf(value).map((field) => field.value).filter((item): item is SyntaxNode => item?.name === 'Object') : []);

    return items.flatMap((item) => fieldsOf(item).map((field) => field.value).filter(foldable));
  });

  view.dispatch({ effects: ranges.map((value) => foldEffect.of({ from: value.from + 1, to: value.to - 1 })) });
}

function expandAll() {
  if (editorView.value) {
    unfoldAll(editorView.value);
  }
}

// Each new response starts folded as asked, once the editor holds it
watch([editorView, () => json.value.text], () => {
  if (props.foldExcept) {
    collapseAll(props.foldExcept);
  }
}, { flush: 'post' });

// For a page that shows Collapse all / Expand all itself
defineExpose({ collapseAll: () => collapseAll(), expandAll });
</script>

<template>
  <div
    class="json-view"
    :class="{ fill }"
    data-testid="api-ui-json"
  >
    <div
      v-if="!hideFoldActions"
      class="fold-actions"
    >
      <RcButton
        variant="tertiary"
        size="small"
        data-testid="api-ui-json-collapse-all"
        @click="collapseAll()"
      >
        {{ t('internalApiUi.json.collapseAll', {}, true) }}
      </RcButton>
      <RcButton
        variant="tertiary"
        size="small"
        data-testid="api-ui-json-expand-all"
        @click="expandAll"
      >
        {{ t('internalApiUi.json.expandAll', {}, true) }}
      </RcButton>
    </div>
    <div class="editor">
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
  </div>
</template>

<style lang="scss" scoped>
.json-view {
  display: flex;
  flex-direction: column;
  gap: 4px;

  .fold-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--gap);
  }

  .editor {
    border: 1px solid var(--border);
    border-radius: var(--border-radius);
  }

  &.fill {
    flex: 1;
    min-height: 0;

    .editor {
      flex: 1;
      min-height: 0;
    }
  }
}
</style>

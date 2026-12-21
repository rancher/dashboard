<script setup lang="ts" generic="T extends RcComboboxOption">
/**
 * A text field that suggests values from a list below it, which narrows as the user types: the ARIA
 * combobox pattern, with the focus staying in the field throughout. The list opens on a click in the field
 * or the down arrow and shows every option, then narrows to what's typed since; arrows move through it,
 * Enter or a click picks an option (`select`), Escape closes it. Enter with nothing picked (`enter`) and
 * Escape with the list closed (`escape`) are the consumer's.
 *
 * The field takes the attributes given to the component (placeholder, aria-label, data-testid, ...), but
 * `class` and `style`, which go on its wrapper. Something inside the field at its end (a button) goes in
 * the `input-end` slot, and the field's text stops short of it.
 *
 * Example:
 *
 *  <rc-combobox
 *    v-model="draft"
 *    :options="recent"
 *    :current-id="shownId"
 *    aria-label="Url"
 *    @select="(option) => open(option.id)"
 *    @enter="go"
 *  >
 *    <template #input-end>
 *      <rc-button size="small" @click="go">Go</rc-button>
 *    </template>
 *  </rc-combobox>
 */
import {
  computed, nextTick, onBeforeUnmount, onMounted, ref, useAttrs, useId
} from 'vue';
import { RcIcon } from '@components/RcIcon';
import type { RcComboboxApi, RcComboboxOption, RcComboboxProps } from './types';

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<RcComboboxProps<T>>(), {
  currentId:    null,
  filter:       undefined,
  listLabel:    undefined,
  currentLabel: undefined,
  invalid:      false,
});

const emit = defineEmits<{
  /** An option was picked. The field's text is left as it is */
  select: [option: T];
  /** Enter with no option picked */
  enter: [];
  /** Escape with the list closed */
  escape: [];
}>();

const value = defineModel<string>({ default: '' });

defineSlots<{
  /** How an option shows. By default its label */
  option?:(props: { option: T, highlighted: boolean, current: boolean }) => unknown;
  /** Inside the field, at its end */
  'input-end'?:() => unknown;
}>();

const attrs = useAttrs();
const wrapperAttrs = computed(() => ({ class: attrs.class, style: attrs.style }));
const inputAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;

  return rest;
});

const listId = `rc-combobox-${ useId() }`;
const optionId = (i: number) => `${ listId }-${ i }`;

const input = ref<HTMLInputElement | null>(null);
const end = ref<HTMLElement | null>(null);

const listOpen = ref(false);
// What's been typed since the list opened
const query = ref('');
const highlighted = ref(-1);

const matches = (option: T, text: string) => option.label.toLowerCase().includes(text.toLowerCase());

const shown = computed(() => {
  const text = query.value.trim();

  return text ? props.options.filter((option) => (props.filter || matches)(option, text)) : props.options;
});

const expanded = computed(() => listOpen.value && shown.value.length > 0);

function open() {
  if (!listOpen.value) {
    listOpen.value = true;
    query.value = '';
    highlighted.value = -1;
  }
}

function close() {
  listOpen.value = false;
  highlighted.value = -1;
}

function onInput() {
  open();
  query.value = value.value;
  highlighted.value = -1;
}

function move(by: number) {
  if (!expanded.value) {
    open();

    return;
  }

  highlighted.value = Math.max(-1, Math.min(shown.value.length - 1, highlighted.value + by));
  nextTick(() => document.getElementById(optionId(highlighted.value))?.scrollIntoView?.({ block: 'nearest' }));
}

function pick(option: T) {
  close();
  emit('select', option);
}

function onEnter() {
  const option = expanded.value ? shown.value[highlighted.value] : undefined;

  if (option) {
    pick(option);
  } else {
    close();
    emit('enter');
  }
}

function onEscape() {
  if (expanded.value) {
    close();
  } else {
    emit('escape');
  }
}

// The field's text stops short of what's at its end, however wide that is
const endWidth = ref(0);
let observer: ResizeObserver | undefined;

onMounted(() => {
  if (end.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => {
      endWidth.value = end.value?.offsetWidth || 0;
    });
    observer.observe(end.value);
  }
});

onBeforeUnmount(() => observer?.disconnect());

defineExpose<RcComboboxApi>({ focus: () => input.value?.focus() });
</script>

<template>
  <div
    class="rc-combobox"
    v-bind="wrapperAttrs"
  >
    <input
      ref="input"
      v-model="value"
      type="text"
      class="rc-combobox-input"
      :class="{ invalid }"
      :style="endWidth ? { paddingRight: `${ endWidth + 12 }px` } : undefined"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="expanded"
      :aria-controls="listId"
      :aria-activedescendant="expanded && highlighted >= 0 ? optionId(highlighted) : undefined"
      :aria-invalid="invalid"
      v-bind="inputAttrs"
      @click="open"
      @input="onInput"
      @blur="close"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
      @keydown.enter.prevent="onEnter"
      @keydown.esc.prevent="onEscape"
    >
    <div
      v-if="$slots['input-end']"
      ref="end"
      class="rc-combobox-end"
    >
      <slot name="input-end" />
    </div>
    <!-- A press keeps the focus in the field, so the list is still there for the click -->
    <ul
      v-show="expanded"
      :id="listId"
      role="listbox"
      class="rc-combobox-list"
      :aria-label="listLabel"
      data-testid="rc-combobox-list"
    >
      <li
        v-for="(option, i) in shown"
        :id="optionId(i)"
        :key="option.id"
        role="option"
        :aria-selected="i === highlighted"
        :class="{ highlighted: i === highlighted, current: option.id === currentId }"
        data-testid="rc-combobox-option"
        @mousedown.prevent
        @mouseenter="highlighted = i"
        @click="pick(option)"
      >
        <span class="rc-combobox-label">
          <slot
            name="option"
            :option="option"
            :highlighted="i === highlighted"
            :current="option.id === currentId"
          >
            {{ option.label }}
          </slot>
        </span>
        <RcIcon
          v-if="option.id === currentId"
          type="checkmark"
          size="inherit"
          :aria-label="currentLabel"
        />
      </li>
    </ul>
  </div>
</template>

<style lang="scss" scoped>
// `--rc-combobox-font-family` sets the field's and options' font, e.g. monospace for urls
.rc-combobox {
  position: relative;
  min-width: 0;
}

.rc-combobox-input {
  width: 100%;
  font-family: var(--rc-combobox-font-family, inherit);

  &.invalid {
    border-color: var(--error);
  }
}

.rc-combobox-end {
  position: absolute;
  top: 50%;
  right: 6px;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
}

.rc-combobox-list {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  z-index: z-index('hoverOverContent');
  max-height: 300px;
  overflow-y: auto;
  margin: 4px 0 0;
  padding: 4px 0;
  list-style: none;
  background: var(--dropdown-bg);
  border: 1px solid var(--dropdown-border);
  border-radius: 4px;
  box-shadow: 0 5px 20px var(--shadow);

  li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
    cursor: pointer;
    color: var(--dropdown-text);

    &.highlighted {
      background: var(--dropdown-hover-bg);
    }

    &.current {
      font-weight: bold;
    }
  }
}

.rc-combobox-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--rc-combobox-font-family, inherit);
}
</style>

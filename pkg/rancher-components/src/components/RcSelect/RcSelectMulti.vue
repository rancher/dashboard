<script setup lang="ts">
/**
 * A multiple choice select with a label, helper text, and validation message.
 * It follows the WAI-ARIA select-only combobox pattern for focus and keys,
 * with the listbox pattern's multiple selection: Space or Enter checks or
 * unchecks the active option, and the list stays open.
 *
 * Each selected value shows as a token with a button to remove it. Tokens
 * that don't fit on one line are listed by a "+N more" button, unless `wrap`
 * lets the field grow.
 *
 * Attributes other than `class` and `style` go to the combobox element.
 *
 * The select registers validation with the form when given a `name` inside
 * vee-validate's `useForm`.
 *
 * Example:
 *
 * <rc-select-multi
 *   v-model="regions"
 *   label="Regions"
 *   placeholder="Select regions"
 *   :options="[
 *     { label: 'us-east-1', value: 'us-east-1' },
 *     { label: 'eu-west-1', value: 'eu-west-1' },
 *   ]"
 * />
 */
import {
  computed, nextTick, onBeforeUnmount, onMounted, ref, useAttrs, watch
} from 'vue';
import RcField from '@components/RcField/RcField.vue';
import { useFieldValidation } from '@components/RcField/useFieldValidation';
import RcIcon from '@components/RcIcon/RcIcon.vue';
import RcTag from '@components/Pill/RcTag/RcTag.vue';
import RcButton from '@components/RcButton/RcButton.vue';
import RcSelectListbox from './RcSelectListbox.vue';
import RcSelectPopper from './RcSelectPopper.vue';
import { PAGE_STEP, useListbox } from './useListbox';
import type { RcSelectExpose, RcSelectMultiProps, RcSelectOptionValue } from './types';

const EMPTY_VALUE = '—';

// Above this many values the combobox reads a count instead of every label
const SUMMARY_LIMIT = 5;

// Space between tokens, and between the last token and "+N more" (Figma)
const TOKEN_GAP = 3;

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<RcSelectMultiProps>(), {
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

const model = defineModel<RcSelectOptionValue[]>();

const emit = defineEmits<{
  reset: [];
  remove: [value: RcSelectOptionValue];
}>();

const attrs = useAttrs();

const controlAttrs = computed(() => {
  const {
    class: _class, style: _style, 'aria-describedby': _describedby, ...rest
  } = attrs;

  return rest;
});

const describedbyWith = (fieldDescribedby: string | undefined) => {
  const ids = [fieldDescribedby, attrs['aria-describedby'] as string | undefined].filter(Boolean);

  return ids.length ? ids.join(' ') : undefined;
};

const values = computed(() => model.value ?? []);

// In the order they were selected. A value with no option keeps its raw value
// as its label, so a value saved earlier isn't dropped when the options change.
const tokens = computed(() => values.value.map((value) => {
  const option = props.options.find((candidate) => candidate.value === value);

  return {
    value,
    label:  option?.label ?? String(value),
    locked: !!option?.disabled,
  };
}));

const summary = computed(() => (tokens.value.length > SUMMARY_LIMIT ? undefined : tokens.value.map((token) => token.label).join(', ')));

const resettable = computed(() => {
  if (props.resetValue === undefined) {
    return false;
  }

  const reset = new Set(props.resetValue);

  return values.value.length !== reset.size || values.value.some((value) => !reset.has(value));
});

const validation = useFieldValidation({
  name:              () => props.name,
  value:             model,
  validationMessage: () => props.validationMessage,
  validationStatus:  () => props.validationStatus,
});

const listbox = useListbox(() => props.options);

const control = ref<HTMLButtonElement | null>(null);
const open = ref(false);

// The menu lines up with the field's border, not with the combobox inside it
const fieldBox = () => control.value?.closest('.rc-field-box') ?? control.value;

watch(listbox.activeIndex, () => {
  if (open.value) {
    nextTick(() => {
      const id = listbox.activeId.value;
      const option = id ? document.getElementById(id) : null;

      // `scrollIntoView` is missing in jsdom
      option?.scrollIntoView?.({ block: 'nearest' });
    });
  }
});

const firstSelectedIndex = () => props.options.findIndex((option) => !option.disabled && values.value.includes(option.value));

const show = (index?: number) => {
  const selected = firstSelectedIndex();

  listbox.activate(index ?? (selected >= 0 ? selected : listbox.first()));
  open.value = true;
};

const hide = () => {
  open.value = false;
};

const toggleOpen = () => {
  if (open.value) {
    hide();
  } else {
    show();
  }
};

/**
 * Checks or unchecks an option. The list stays open.
 */
const toggleOption = (index: number) => {
  const option = props.options[index];

  if (!option || option.disabled) {
    return;
  }

  model.value = values.value.includes(option.value) ? values.value.filter((value) => value !== option.value) : [...values.value, option.value];
};

const moveAndToggle = (step: number) => {
  const before = listbox.activeIndex.value;

  listbox.move(step);

  // At either end the active option doesn't move, so it isn't toggled again
  if (listbox.activeIndex.value !== before) {
    toggleOption(listbox.activeIndex.value);
  }
};

const isTypeahead = (event: KeyboardEvent) => event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;

const onClosedKeydown = (event: KeyboardEvent) => {
  switch (event.key) {
  case 'ArrowDown':
  case 'Enter':
  case ' ':
    event.preventDefault();
    show();
    break;
  case 'ArrowUp':
  case 'Home':
    event.preventDefault();
    show(listbox.first());
    break;
  case 'End':
    event.preventDefault();
    show(listbox.last());
    break;
  default:
    if (isTypeahead(event)) {
      event.preventDefault();
      show();
      listbox.typeahead(event.key);
    }
  }
};

const onOpenKeydown = (event: KeyboardEvent) => {
  switch (event.key) {
  case 'ArrowDown':
    event.preventDefault();
    if (event.shiftKey) {
      moveAndToggle(1);
    } else {
      listbox.move(1);
    }
    break;
  case 'ArrowUp':
    event.preventDefault();
    if (event.altKey) {
      hide();
    } else if (event.shiftKey) {
      moveAndToggle(-1);
    } else {
      listbox.move(-1);
    }
    break;
  case 'Home':
    event.preventDefault();
    listbox.activate(listbox.first());
    break;
  case 'End':
    event.preventDefault();
    listbox.activate(listbox.last());
    break;
  case 'PageDown':
    event.preventDefault();
    listbox.move(PAGE_STEP);
    break;
  case 'PageUp':
    event.preventDefault();
    listbox.move(-PAGE_STEP);
    break;
  case 'Enter':
  case ' ':
    event.preventDefault();
    toggleOption(listbox.activeIndex.value);
    break;
  case 'Escape':
    // Only the select closes, not a drawer or modal around it
    event.preventDefault();
    event.stopPropagation();
    hide();
    break;
  case 'Tab':
    // Every toggle has already changed the value, so leaving only closes the list
    hide();
    break;
  default:
    if (isTypeahead(event)) {
      event.preventDefault();
      listbox.typeahead(event.key);
    }
  }
};

const onKeydown = (event: KeyboardEvent) => {
  if (open.value) {
    onOpenKeydown(event);
  } else {
    onClosedKeydown(event);
  }
};

const onBlur = (event: FocusEvent) => {
  hide();
  validation.onBlur(event);
};

watch(() => props.options, () => {
  if (open.value && listbox.activeIndex.value >= props.options.length) {
    listbox.activate(listbox.first());
  }
});

// Read by a polite live region. Cleared first so removing the same label twice is announced twice.
const removedLabel = ref<string | null>(null);

const announceRemoved = async(label: string) => {
  removedLabel.value = null;
  await nextTick();
  removedLabel.value = label;
};

const moreOpen = ref(false);
const moreButtonComponent = ref<InstanceType<typeof RcButton> | null>(null);
// floating-vue anchors the popover to an element, not a component
const moreButton = computed<HTMLElement | null>(() => moreButtonComponent.value?.$el ?? null);
const moreList = ref<HTMLElement | null>(null);

const closeMore = ({ refocus = false } = {}) => {
  moreOpen.value = false;

  if (refocus) {
    control.value?.focus();
  }
};

const removeButtonsInMore = () => Array.from(moreList.value?.querySelectorAll<HTMLButtonElement>('.rc-tag-close') ?? []);

const toggleMore = () => {
  hide();
  moreOpen.value = !moreOpen.value;
};

// floating-vue emits `apply-show` while the popover is still hidden, and a hidden
// element can't take the focus. It unhides it on the next frame.
const onMoreShown = () => requestAnimationFrame(() => requestAnimationFrame(() => removeButtonsInMore()[0]?.focus()));

/**
 * Removes a selected value. The token's remove button goes with it, so the
 * focus moves to the next remove button in the "+N more" popover, or to the
 * combobox.
 */
const remove = async(value: RcSelectOptionValue, { fromMore = false } = {}) => {
  const token = tokens.value.find((candidate) => candidate.value === value);
  const position = fromMore ? hiddenTokens.value.findIndex((candidate) => candidate.value === value) : -1;

  model.value = values.value.filter((candidate) => candidate !== value);
  emit('remove', value);
  announceRemoved(token?.label ?? String(value));

  await nextTick();

  const remaining = fromMore ? removeButtonsInMore() : [];

  if (remaining.length) {
    remaining[Math.min(position, remaining.length - 1)].focus();
  } else {
    closeMore();
    control.value?.focus();
  }
};

// The token row lets clicks through to the combobox under it, except on tokens,
// whose close buttons must take them. A click on the rest of a token does what
// a click on the field does.
const isCloseButton = (event: Event) => event.target instanceof Element && !!event.target.closest('.rc-tag-close');

const onTokenMousedown = (event: MouseEvent) => {
  if (!isCloseButton(event)) {
    // Keeps the focus on the combobox, as a click on the field would
    event.preventDefault();
  }
};

const onTokenClick = (event: MouseEvent, disabled: boolean) => {
  if (!disabled && !isCloseButton(event)) {
    control.value?.focus();
    toggleOpen();
  }
};

const reset = () => {
  model.value = [...(props.resetValue ?? [])];
  emit('reset');
  // The Reset link goes away once the value matches
  control.value?.focus();
};

// How many tokens fit on one line beside "+N more". The rest stay rendered,
// hidden, so they can still be measured.
const line = ref<HTMLElement | null>(null);
const tokenEls = ref<HTMLElement[]>([]);
const moreGhost = ref<HTMLElement | null>(null);
const visibleCount = ref(Number.POSITIVE_INFINITY);

const setTokenEl = (index: number, el: unknown) => {
  if (el instanceof HTMLElement) {
    tokenEls.value[index] = el;
  }
};

const measure = () => {
  const available = line.value?.clientWidth ?? 0;
  const widths = tokenEls.value.slice(0, tokens.value.length).map((el) => Math.max(el.offsetWidth, el.scrollWidth));

  // Without layout (no width yet, or jsdom) every token shows
  if (props.wrap || !available) {
    visibleCount.value = tokens.value.length;

    return;
  }

  const moreWidth = TOKEN_GAP + (moreGhost.value?.offsetWidth ?? 0);
  let used = 0;
  let count = 0;

  for (let index = 0; index < widths.length; index++) {
    const next = used + (index ? TOKEN_GAP : 0) + widths[index];
    const reserve = index < widths.length - 1 ? moreWidth : 0;

    if (next + reserve > available) {
      break;
    }

    used = next;
    count++;
  }

  // The first token always shows, truncated if it's wider than the field
  visibleCount.value = Math.max(1, count);
};

const hiddenTokens = computed(() => tokens.value.slice(visibleCount.value));

watch(hiddenTokens, (hidden) => {
  if (!hidden.length && moreOpen.value) {
    closeMore({ refocus: true });
  }
});

watch([tokens, () => props.wrap, () => props.size], () => nextTick(measure), { deep: true });

let resizeObserver: ResizeObserver | undefined;

// Re-measures when the field resizes, or a token does, as when the web font loads
const observe = () => {
  resizeObserver?.disconnect();
  [line.value, ...tokenEls.value.slice(0, tokens.value.length)].forEach((el) => el && resizeObserver?.observe(el));
};

onMounted(() => {
  measure();

  // jsdom has no ResizeObserver
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => measure());
    observe();
    watch([line, tokens], () => nextTick(observe), { deep: true });
  }
});

onBeforeUnmount(() => resizeObserver?.disconnect());

defineExpose<RcSelectExpose>({
  focus: () => control.value?.focus(),
  blur:  () => control.value?.blur(),
});
</script>

<template>
  <rc-field
    :id="props.id"
    :class="['rc-select-multi', attrs.class, { 'rc-select-multi-wrap': props.wrap }]"
    :style="attrs.style"
    :mode="props.mode"
    :disabled="props.disabled"
    :size="props.size"
    :label="props.label"
    :required="props.required"
    :tooltip="props.tooltip"
    :helper-text="props.helperText"
    :validation-message="validation.message.value"
    :validation-status="validation.status.value"
    :resettable="resettable"
    @reset="reset"
  >
    <template #default="{ id, describedby, invalid, required, disabled, isView }">
      <template v-if="isView">
        <ul
          v-if="tokens.length"
          class="rc-select-multi-tokens rc-select-multi-tokens-view"
        >
          <li
            v-for="token in tokens"
            :key="token.value"
            class="rc-select-multi-token"
          >
            <rc-tag
              type="inactive"
              :size="props.size"
              class="rc-select-multi-tag"
            >
              {{ token.label }}
            </rc-tag>
          </li>
        </ul>
        <span v-else>{{ EMPTY_VALUE }}</span>
      </template>
      <template v-else>
        <!-- Covers the whole box, under the tokens, so a click anywhere but a button opens the list -->
        <button
          :id="id"
          ref="control"
          v-bind="controlAttrs"
          type="button"
          role="combobox"
          class="rc-select-multi-control rc-field-control"
          :aria-expanded="open && !disabled"
          :aria-controls="open ? listbox.listboxId : undefined"
          :aria-activedescendant="open ? listbox.activeId.value : undefined"
          :aria-describedby="describedbyWith(describedby)"
          :aria-invalid="invalid || undefined"
          :aria-required="required || undefined"
          :disabled="disabled"
          @click="toggleOpen"
          @keydown="onKeydown"
          @blur="onBlur"
        >
          <span
            v-if="!tokens.length"
            class="rc-select-multi-placeholder"
          >{{ props.placeholder }}</span>
          <span
            v-else
            class="rc-sr-only"
          >{{ summary ?? t('component.rcSelectMulti.summary', { count: tokens.length }) }}</span>
        </button>

        <!-- Outside the combobox: an interactive element must not be nested in one -->
        <div
          ref="line"
          class="rc-select-multi-line"
        >
          <ul
            v-if="tokens.length"
            class="rc-select-multi-tokens"
          >
            <li
              v-for="(token, index) in tokens"
              :key="token.value"
              :ref="(el) => setTokenEl(index, el)"
              class="rc-select-multi-token"
              :class="{
                'rc-select-multi-token-hidden': index >= visibleCount,
                'rc-select-multi-token-shrink': visibleCount === 1,
              }"
              @mousedown="onTokenMousedown"
              @click="onTokenClick($event, disabled)"
            >
              <!-- The close button is not a Tab stop: keyboard users uncheck the value in the list -->
              <rc-tag
                type="inactive"
                :size="props.size"
                :disabled="disabled"
                :show-close="!disabled && !token.locked"
                :close-focusable="false"
                :close-aria-label="t('component.rcSelectMulti.remove', { label: token.label })"
                class="rc-select-multi-tag"
                @close="remove(token.value)"
              >
                {{ token.label }}
              </rc-tag>
            </li>
          </ul>
          <rc-button
            v-if="hiddenTokens.length"
            ref="moreButtonComponent"
            type="button"
            variant="link"
            size="inherit"
            tabindex="-1"
            class="rc-select-multi-more"
            :aria-expanded="moreOpen"
            :aria-controls="moreOpen ? `${listbox.listboxId}-more` : undefined"
            @mousedown.prevent
            @click="toggleMore"
          >
            <span class="rc-select-multi-more-text">{{ t('component.rcSelectMulti.more', { count: hiddenTokens.length }) }}</span>
          </rc-button>
          <!-- Measures the widest "+N more" -->
          <span
            ref="moreGhost"
            class="rc-select-multi-more rc-select-multi-more-ghost"
            aria-hidden="true"
          >{{ t('component.rcSelectMulti.more', { count: tokens.length }) }}</span>
        </div>

        <!-- Lets clicks through to the combobox under it -->
        <rc-icon
          type="chevron-down"
          size="inherit"
          class="rc-select-multi-chevron"
        />

        <span
          class="rc-sr-only"
          aria-live="polite"
        >{{ removedLabel ? t('component.rcSelectMulti.removed', { label: removedLabel }) : '' }}</span>

        <rc-select-popper
          :shown="open && !disabled"
          :reference-node="fieldBox"
        >
          <rc-select-listbox
            :id="listbox.listboxId"
            :option-id="listbox.optionId"
            :options="props.options"
            :selected="values"
            :active-index="listbox.activeIndex.value"
            :label="props.label"
            multiselectable
            @choose="toggleOption"
          />
        </rc-select-popper>

        <!-- Mounted on opening: floating-vue reads the reference node once, when it mounts -->
        <rc-select-popper
          v-if="moreOpen && hiddenTokens.length"
          :shown="true"
          :reference-node="() => moreButton"
          :auto-size="false"
          auto-hide
          @hide="closeMore()"
          @shown="onMoreShown"
        >
          <ul
            :id="`${listbox.listboxId}-more`"
            ref="moreList"
            class="rc-select-multi-more-list"
            :aria-label="t('component.rcSelectMulti.moreValues')"
            @keydown.esc.stop.prevent="closeMore({ refocus: true })"
          >
            <li
              v-for="token in hiddenTokens"
              :key="token.value"
              class="rc-select-multi-token"
            >
              <rc-tag
                type="inactive"
                :size="props.size"
                :disabled="disabled"
                :show-close="!disabled && !token.locked"
                :close-aria-label="t('component.rcSelectMulti.remove', { label: token.label })"
                class="rc-select-multi-tag"
                @close="remove(token.value, { fromMore: true })"
              >
                {{ token.label }}
              </rc-tag>
            </li>
          </ul>
        </rc-select-popper>
      </template>
    </template>
  </rc-field>
</template>

<style lang="scss" scoped>
// Multiple choice select (Figma Rancher-DS 1819:6883)
.rc-select-multi {
  --rc-select-multi-token-padding-x: 8px;
  --rc-select-multi-token-font-size: 14px;
  --rc-select-multi-line-padding-x: 4px;

  &.rc-field-small {
    --rc-select-multi-token-padding-x: 4px;
    --rc-select-multi-token-font-size: 12px;
  }

  &.rc-field-large {
    --rc-select-multi-token-padding-x: 12px;
    --rc-select-multi-token-font-size: 16px;
  }

  &.rc-select-multi-wrap, &.rc-field-view {
    --rc-field-box-height: auto;
  }
}

// The global `button` rules set a min-height, padding, border and colors.
// The extra classes outrank them; the field box draws the chrome instead.
.rc-field-box .rc-select-multi-control.rc-field-control {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  min-height: 0;
  height: auto;
  margin: 0;
  padding: 0 var(--rc-field-padding-x);
  border: 0;
  border-radius: inherit;
  background: none;
  box-shadow: none;
  color: inherit;
  font: inherit;
  line-height: inherit;
  text-align: left;
  cursor: pointer;

  &:focus, &:focus-visible {
    outline: none;
    box-shadow: none;
  }

  &:disabled {
    cursor: not-allowed;
  }
}

.rc-select-multi-placeholder {
  overflow: hidden;
  min-width: 0;
  color: var(--input-placeholder);
  white-space: nowrap;
  text-overflow: ellipsis;
}

// Over the combobox, letting clicks through except on its buttons
.rc-select-multi-line {
  position: relative;
  display: flex;
  flex: 1 1 0;
  align-items: center;
  // TOKEN_GAP, so the measured fit matches the layout
  gap: 3px;
  min-width: 0;
  // Figma pads the tokens 4px from the border, less than the field's text
  margin-left: calc(var(--rc-select-multi-line-padding-x) - var(--rc-field-padding-x));
  pointer-events: none;

  .rc-select-multi-wrap & {
    padding: 3px 0;
  }
}

.rc-select-multi-tokens {
  display: flex;
  flex: 0 1 auto;
  gap: 3px;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;

  .rc-select-multi-wrap &, &.rc-select-multi-tokens-view {
    flex-wrap: wrap;
  }

  &.rc-select-multi-tokens-view {
    margin-left: calc(var(--rc-select-multi-line-padding-x) - var(--rc-field-padding-x));
  }
}

.rc-select-multi-token {
  display: flex;
  // Keeps its width so "+N more" counts what doesn't fit; a token alone shrinks to the field
  flex: none;
  min-width: 0;
  max-width: 100%;

  &.rc-select-multi-token-shrink {
    flex: 0 1 auto;
  }

  .rc-select-multi-wrap &, .rc-select-multi-tokens-view & {
    flex: 0 1 auto;
  }

  .rc-select-multi-line & {
    pointer-events: auto;
    cursor: pointer;
  }

  .rc-field-disabled .rc-select-multi-line & {
    cursor: not-allowed;
  }

  &.rc-select-multi-token-hidden {
    position: absolute;
    visibility: hidden;
  }
}

// A disabled field is the tag's own gray, so the tag takes the disabled border color (Figma)
.rc-field-disabled .rc-select-multi-tag.rc-tag.inactive {
  border-color: var(--input-disabled-border);
  background: var(--input-disabled-border);
  color: var(--input-disabled-text);
}

.rc-select-multi-more {
  --rc-button-padding: 0 0 0 var(--rc-select-multi-token-padding-x);

  flex: none;
  white-space: nowrap;
  pointer-events: auto;

  // The ghost is a plain span, so it takes the padding RcButton gives the button
  &.rc-select-multi-more-ghost {
    position: absolute;
    visibility: hidden;
    padding: var(--rc-button-padding);
  }
}

// On the text, not the button: RcButton's size="inherit" sets the button's font
.rc-select-multi-more-text, .rc-select-multi-more-ghost {
  font-size: var(--rc-select-multi-token-font-size);

  .rc-field-disabled & {
    color: var(--input-disabled-text);
  }
}

.rc-select-multi-chevron {
  position: relative;
  flex: none;
  font-size: var(--rc-field-font-size);
  pointer-events: none;
}

// The "+N more" popover, drawn like the Popover menu
.rc-select-multi-more-list {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  box-sizing: border-box;
  max-width: 320px;
  max-height: 320px;
  overflow-y: auto;
  margin: 0;
  padding: 8px;
  border: 1px solid var(--dropdown-border);
  border-radius: 6px;
  background: var(--dropdown-bg);
  box-shadow: 4px 4px 8px 0 rgba(0, 0, 0, 0.04);
  list-style: none;

  .rc-select-multi-token {
    max-width: 100%;
  }
}

.rc-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}
</style>

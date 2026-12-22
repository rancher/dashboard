<script setup lang="ts">
/**
 * A multiple-choice select that displays each selected value as a removable
 * token. It shares RcSelect's base implementation, so it has the same keyboard
 * navigation, validation, and field layout, with multiple selection from the
 * listbox pattern.
 *
 * Tokens that don't fit on one line collapse into a "+N more" button unless
 * `wrap` lets the field grow, up to three lines of tokens that then scroll.
 *
 * Attributes other than `class` and `style` go to the combobox element.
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
  computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch
} from 'vue';
import RcTag from '@components/Pill/RcTag/RcTag.vue';
import RcButton from '@components/RcButton/RcButton.vue';
import { FIELD_EMPTY_VALUE } from '@components/RcField/useFieldControl';
import RcSelectBase from './RcSelectBase.vue';
import RcSelectPopper from './RcSelectPopper.vue';
import { flattenOptions } from './useListbox';
import type {
  RcSelectBaseExpose, RcSelectExpose, RcSelectMultiProps, RcSelectOptionValue, RcSelectValue
} from './types';

// Space between tokens, and between the last token and "+N more" (Figma)
const TOKEN_GAP = 3;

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
  loadMore: [];
}>();

// `wrap` belongs to this component; forward the remaining props to RcSelectBase
const selectProps = computed(() => {
  const { wrap: _wrap, ...rest } = props;

  return rest;
});

const onUpdate = (value: RcSelectValue | RcSelectOptionValue[]) => {
  model.value = Array.isArray(value) ? value : [];
};

const select = ref<RcSelectBaseExpose | null>(null);
const moreId = useId();

const values = computed(() => model.value ?? []);

// In the order they were selected. A value with no option keeps its raw value
// as its label, so a value saved earlier isn't dropped when the options change.
const tokens = computed(() => values.value.map((value) => {
  const option = flattenOptions(props.options).find((candidate) => candidate.value === value);

  return {
    value,
    label:  option?.label ?? String(value),
    locked: !!option?.disabled,
  };
}));

// Read by a polite live region. Cleared first so removing the same label twice is announced twice.
const removedLabel = ref<string | null>(null);

const announceRemoved = async(label: string) => {
  removedLabel.value = null;
  await nextTick();
  removedLabel.value = label;
};

const moreOpen = ref(false);
// Stays true after closing until the popover has faded out
const moreMounted = ref(false);
const moreButtonComponent = ref<InstanceType<typeof RcButton> | null>(null);
// floating-vue anchors the popover to an element, not a component
const moreButton = computed<HTMLElement | null>(() => moreButtonComponent.value?.$el ?? null);
const moreList = ref<HTMLElement | null>(null);

const focus = () => select.value?.focus();

/**
 * Closes the "+N more" popover. `refocus` returns focus to its button, which
 * works in a disabled select too, unlike the combobox.
 */
const closeMore = ({ refocus = false } = {}) => {
  moreOpen.value = false;

  if (refocus) {
    moreButton.value?.focus();
  }
};

const removeButtonsInMore = () => Array.from(moreList.value?.querySelectorAll<HTMLButtonElement>('.rc-tag-close') ?? []);

/**
 * Focuses a remove button in the popover, or the list itself when its values
 * can't be removed, so that Escape and the arrow keys work there.
 */
const focusInMore = (position = 0) => {
  const buttons = removeButtonsInMore();

  (buttons[Math.min(position, buttons.length - 1)] ?? moreList.value)?.focus();
};

const toggleMore = (closeList: () => void) => {
  closeList();
  moreOpen.value = !moreOpen.value;
  moreMounted.value ||= moreOpen.value;
};

const onMoreHidden = () => {
  if (!moreOpen.value) {
    moreMounted.value = false;
  }
};

/**
 * Closes the popover when Tab or Shift+Tab leaves it. Because the popover
 * renders at the end of the document, default Tab navigation would move to the
 * end of the page instead of the next field:
 * - Tab from the last remove button moves focus to "+N more" so the browser
 *   advances to whatever follows the select.
 * - Shift+Tab from the first remove button returns focus to "+N more".
 *
 * Without remove buttons, the list is the popover's only Tab stop.
 */
const onMoreKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'Tab') {
    return;
  }

  const buttons = removeButtonsInMore();
  const stops: (HTMLElement | null)[] = buttons.length ? buttons : [moreList.value];

  if (event.shiftKey && event.target === stops[0]) {
    event.preventDefault();
    closeMore({ refocus: true });
  } else if (!event.shiftKey && event.target === stops[stops.length - 1]) {
    closeMore({ refocus: true });
  }
};

// Close the popover on any other focus exit (such as a screen reader command).
// When a remove button is removed, `relatedTarget` is null and `remove` restores focus.
const onMoreFocusout = (event: FocusEvent) => {
  const next = event.relatedTarget;

  if (next instanceof Node && !moreList.value?.contains(next)) {
    closeMore();
  }
};

// floating-vue emits `apply-show` while the popover is still hidden and
// unfocusable, then unhides it on the next frame. Check `moreOpen` so a
// closing popover's buttons don't steal focus back.
const onMoreShown = () => requestAnimationFrame(() => requestAnimationFrame(() => {
  if (moreOpen.value) {
    focusInMore();
  }
}));

/**
 * Removes a selected value. Because the token's remove button is removed with
 * it, focus moves to the next remove button in the "+N more" popover (or its
 * list, if the values left can't be removed) or back to the combobox.
 */
const remove = async(value: RcSelectOptionValue, { fromMore = false } = {}) => {
  const token = tokens.value.find((candidate) => candidate.value === value);
  const position = fromMore ? hiddenTokens.value.findIndex((candidate) => candidate.value === value) : -1;

  model.value = values.value.filter((candidate) => candidate !== value);
  select.value?.touch();
  emit('remove', value);
  announceRemoved(token?.label ?? String(value));

  await nextTick();

  if (fromMore && hiddenTokens.value.length) {
    focusInMore(position);
  } else {
    closeMore();
    focus();
  }
};

// The token row passes clicks through to the combobox underneath, except on
// tokens so their close buttons work. Clicking elsewhere on a token acts like
// a click on the field.
const isCloseButton = (event: Event) => event.target instanceof Element && !!event.target.closest('.rc-tag-close');

const onTokenMousedown = (event: MouseEvent) => {
  if (!isCloseButton(event)) {
    // Keep focus on the combobox, matching a click on the field
    event.preventDefault();
  }
};

const onTokenClick = (event: MouseEvent, disabled: boolean, toggleList: () => void) => {
  if (!disabled && !isCloseButton(event)) {
    focus();
    toggleList();
  }
};

// Track how many tokens fit on one line beside "+N more". Overflowing tokens
// stay rendered but hidden so they can still be measured.
const line = ref<HTMLElement | null>(null);
const tokenList = ref<HTMLElement | null>(null);
const tokenEls = ref<HTMLElement[]>([]);
const moreGhost = ref<HTMLElement | null>(null);
const visibleCount = ref(Number.POSITIVE_INFINITY);

const setTokenEl = (index: number, el: unknown) => {
  if (el instanceof HTMLElement) {
    tokenEls.value[index] = el;
  }
};

// Set while wrapped tokens scroll, so keyboard users can reach the hidden ones
const tokensOverflow = ref(false);

// A lone token shrinks to fit the field. Measuring it shrunk would make room for
// the next token, which stops it shrinking, and so on without end.
const naturalWidth = (el: HTMLElement) => {
  el.style.minWidth = 'max-content';
  const width = el.offsetWidth;

  el.style.minWidth = '';

  return width;
};

const measure = () => {
  const list = tokenList.value;

  tokensOverflow.value = !!props.wrap && !!list && list.scrollHeight > list.clientHeight;

  const available = line.value?.clientWidth ?? 0;

  // Without layout (no width yet, or in jsdom), show every token
  if (props.wrap || !available) {
    visibleCount.value = tokens.value.length;

    return;
  }

  const widths = tokenEls.value.slice(0, tokens.value.length).map(naturalWidth);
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

  // Always show the first token, truncating it if it's wider than the field
  visibleCount.value = Math.max(1, count);
};

const hiddenTokens = computed(() => tokens.value.slice(visibleCount.value));

// Losing its Tab stop would drop the focus to the page, so return it to the combobox
watch(tokensOverflow, (overflow) => {
  if (!overflow && tokenList.value && document.activeElement === tokenList.value) {
    focus();
  }
});

// With `wrap`, tokens past three lines scroll. A new token goes at the end,
// so scroll to it to show what was just checked.
watch(() => tokens.value.length, async(length, before) => {
  if (props.wrap && length > before) {
    await nextTick();
    if (tokenList.value) {
      tokenList.value.scrollTop = tokenList.value.scrollHeight;
    }
  }
});

watch(hiddenTokens, (hidden) => {
  if (!hidden.length && moreOpen.value) {
    closeMore();
    // The "+N more" button goes away with the last hidden value
    focus();
  }
});

watch([tokens, () => props.wrap, () => props.size], () => nextTick(measure), { deep: true });

let resizeObserver: ResizeObserver | undefined;

// Re-measure when the field or a token resizes (for example, when the web font loads)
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
  focus,
  blur: () => select.value?.blur(),
});
</script>

<template>
  <rc-select-base
    ref="select"
    v-bind="selectProps"
    :model-value="model"
    multiple
    :class="['rc-select-multi', { 'rc-select-multi-wrap': props.wrap }]"
    @update:model-value="onUpdate"
    @reset="emit('reset')"
    @load-more="emit('loadMore')"
  >
    <template #value="{ isView, disabled, toggle, close }">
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
        <span v-else>{{ FIELD_EMPTY_VALUE }}</span>
      </template>
      <template v-else>
        <div
          ref="line"
          class="rc-select-multi-line"
        >
          <!-- Handles clicks on tokens, and with `wrap` on the gaps of the scrolling list -->
          <!-- A Tab stop only while it scrolls (axe scrollable-region-focusable) -->
          <ul
            v-if="tokens.length"
            ref="tokenList"
            class="rc-select-multi-tokens"
            :tabindex="tokensOverflow ? 0 : undefined"
            :aria-label="tokensOverflow ? t('component.rcSelectMulti.selectedValues') : undefined"
            @mousedown="onTokenMousedown"
            @click="onTokenClick($event, disabled, toggle)"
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
            >
              <!-- The close button is not a Tab stop: keyboard users uncheck the value in the list -->
              <rc-tag
                type="inactive"
                :size="props.size"
                :disabled="disabled"
                :show-close="!disabled && !token.locked"
                :close-focusable="false"
                :close-aria-label="t('component.rcSelectMulti.remove', { label: token.label }, true)"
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
            class="rc-select-multi-more"
            :aria-expanded="moreOpen"
            :aria-controls="moreOpen ? moreId : undefined"
            @mousedown.prevent
            @click="toggleMore(close)"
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

        <span
          class="rc-sr-only"
          aria-live="polite"
        >{{ removedLabel ? t('component.rcSelectMulti.removed', { label: removedLabel }, true) : '' }}</span>

        <!-- Mount on open because floating-vue reads the reference node once on
             mount, and unmount after the close fade finishes. -->
        <rc-select-popper
          v-if="moreMounted && hiddenTokens.length"
          :shown="moreOpen"
          :reference-node="() => moreButton"
          :auto-size="false"
          auto-hide
          @hide="closeMore()"
          @shown="onMoreShown"
          @hidden="onMoreHidden"
        >
          <ul
            :id="moreId"
            ref="moreList"
            class="rc-select-multi-more-list"
            :tabindex="disabled || hiddenTokens.every((token) => token.locked) ? 0 : undefined"
            :aria-label="t('component.rcSelectMulti.moreValues')"
            @keydown.esc.stop.prevent="closeMore({ refocus: true })"
            @keydown="onMoreKeydown"
            @focusout="onMoreFocusout"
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
                :close-aria-label="t('component.rcSelectMulti.remove', { label: token.label }, true)"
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
  </rc-select-base>
</template>

<style lang="scss" scoped>
@import '../_mixins.scss';

// Multiple choice select (Figma Rancher-DS 1819:6883)
.rc-select-multi {
  --rc-select-multi-token-height: 24px;
  --rc-select-multi-token-padding-x: 8px;
  --rc-select-multi-token-font-size: 14px;
  --rc-select-multi-line-padding-x: 4px;
  // The chevron sits as far from the tokens (or their scrollbar) as from the border
  --rc-select-end-padding-start: var(--rc-field-padding-x);

  &.rc-field-small {
    --rc-select-multi-token-height: 16px;
    --rc-select-multi-token-padding-x: 4px;
    --rc-select-multi-token-font-size: 12px;
  }

  &.rc-field-large {
    --rc-select-multi-token-height: 32px;
    --rc-select-multi-token-padding-x: 12px;
    --rc-select-multi-token-font-size: 16px;
  }

  &.rc-select-multi-wrap, &.rc-field-view {
    --rc-field-box-height: auto;
  }
}

// Sits over the combobox and passes clicks through except on its buttons
.rc-select-multi-line {
  position: relative;
  display: flex;
  flex: 1 1 0;
  align-items: center;
  // Matches TOKEN_GAP so measured fit matches layout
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

  // At most three lines of tokens, then the rest scroll, so a long selection
  // doesn't push the form down (design). Takes the pointer to scroll.
  .rc-select-multi-wrap .rc-select-multi-line & {
    max-height: calc(3 * var(--rc-select-multi-token-height) + 2 * 3px);
    overflow-y: auto;
    pointer-events: auto;
    cursor: pointer;

    .rc-field-disabled & {
      cursor: not-allowed;
    }

    &:focus-visible {
      @include focus-outline;
    }
  }

  &.rc-select-multi-tokens-view {
    // Match a line of text so a view field aligns with adjacent text fields
    --rc-tag-block-size: var(--rc-field-line-height);
  }
}

.rc-select-multi-token {
  display: flex;
  // Keep natural width so "+N more" counts overflow; a lone token shrinks to fit the field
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

// A disabled field matches the tag's gray, so the tag uses the disabled border color (Figma)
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

  // A 24px target (WCAG 2.5.8) that doesn't make the line, and so the field, taller
  &.rc-button {
    height: 24px;
    margin-block: -3px;
  }

  // The ghost is a plain span, so it takes the padding RcButton gives the button
  &.rc-select-multi-more-ghost {
    position: absolute;
    visibility: hidden;
    padding: var(--rc-button-padding);
  }
}

// Applied to the text rather than the button because RcButton's size="inherit" sets the button's font
.rc-select-multi-more-text, .rc-select-multi-more-ghost {
  font-size: var(--rc-select-multi-token-font-size);

  .rc-field-disabled & {
    color: var(--input-disabled-text);
  }
}

// The "+N more" popover, styled like the Popover menu
.rc-select-multi-more-list {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  // Keeps the remove buttons of small tokens 24px apart (WCAG 2.5.8)
  gap: 8px;
  box-sizing: border-box;
  max-width: 320px;
  max-height: 320px;
  overflow-y: auto;
  margin: 0;
  padding: 8px;
  border: 1px solid var(--dropdown-border);
  border-radius: 6px;
  background: var(--dropdown-bg);
  box-shadow: var(--popover-shadow);
  list-style: none;

  &:focus-visible {
    @include focus-outline;
  }

  .rc-select-multi-token {
    max-width: 100%;
  }
}

.rc-sr-only {
  @include rc-sr-only;
}
</style>

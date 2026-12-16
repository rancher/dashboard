<script setup lang="ts">
/**
 * The engine of RcSelect and RcSelectMulti: a select with a label, helper
 * text, and validation message, following the WAI-ARIA select-only combobox
 * pattern. The field keeps the focus, arrow keys move through the options,
 * and typing jumps to an option by its label.
 *
 * Internal to Rancher Components: it is not exported. Use RcSelect or
 * RcSelectMulti.
 *
 * With `multiple` it adds the listbox pattern's multiple selection: the value
 * is an array, Space or Enter checks or unchecks the active option, and the
 * list stays open.
 *
 * The `value` slot draws the value in place of the label, as RcSelectMulti
 * does with tokens. It goes outside the combobox, so it can hold buttons; the
 * combobox then covers the field and reads the value to screen readers only.
 * Content in the slot must let clicks through to the combobox
 * (`pointer-events: none`) or call `focus` and `toggle` itself.
 *
 * With `hasMore` it loads options a page at a time: it emits `load-more` when
 * the list reaches its end, and Down Arrow moves on to the new options once
 * they arrive.
 *
 * Attributes other than `class` and `style` go to the combobox element.
 */
import {
  computed, ref, useAttrs, useSlots, watch
} from 'vue';
import RcField from '@components/RcField/RcField.vue';
import { useFieldValidation } from '@components/RcField/useFieldValidation';
import RcIcon from '@components/RcIcon/RcIcon.vue';
import RcInputAction from '@components/RcInput/RcInputAction.vue';
import RcSelectListbox from './RcSelectListbox.vue';
import RcSelectPopper from './RcSelectPopper.vue';
import { flattenOptions, PAGE_STEP, useListbox } from './useListbox';
import type {
  RcSelectBaseProps, RcSelectExpose, RcSelectOptionValue, RcSelectValue, RcSelectValueSlotProps
} from './types';

const EMPTY_VALUE = '—';

// Above this many values the combobox reads a count instead of every label
const SUMMARY_LIMIT = 5;

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<RcSelectBaseProps>(), {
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

const model = defineModel<RcSelectValue | RcSelectOptionValue[]>();

const emit = defineEmits<{
  clear: [];
  reset: [];
  loadMore: [];
}>();

defineSlots<{
  value?:(props: RcSelectValueSlotProps) => unknown;
}>();

const attrs = useAttrs();
const slots = useSlots();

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

const toValues = (value: RcSelectValue | RcSelectOptionValue[]) => {
  if (Array.isArray(value)) {
    return value;
  }

  return value === null || value === undefined ? [] : [value];
};

// In the order they were selected
const values = computed(() => toValues(model.value));

// Groups opened up: the listbox numbers options in this order
const options = computed(() => flattenOptions(props.options));

const labelOf = (value: RcSelectOptionValue) => options.value.find((option) => option.value === value)?.label ?? String(value);

// The single choice, for its label and meta
const selected = computed(() => (props.multiple ? undefined : options.value.find((option) => option.value === model.value)));

// A single value with no option, such as one on a page not loaded yet, shows as
// itself rather than as empty. An empty string counts only as an option's value.
const unmatchedSingle = computed(() => !props.multiple && !selected.value && model.value !== null && model.value !== undefined && model.value !== '');

const hasValue = computed(() => (props.multiple ? values.value.length > 0 : !!selected.value || unmatchedSingle.value));

const hasValueSlot = computed(() => !!slots.value);

// The value as text: shown, unless the `value` slot draws it, and read by the combobox
const valueText = computed(() => (props.multiple || unmatchedSingle.value ? values.value.map(labelOf).join(', ') : selected.value?.label) || undefined);

// Under a `value` slot only screen readers hear the text, so a long list becomes a count
const readsCount = computed(() => hasValueSlot.value && values.value.length > SUMMARY_LIMIT);

const resettable = computed(() => {
  if (props.resetValue === undefined) {
    return false;
  }
  if (!props.multiple) {
    return model.value !== props.resetValue;
  }

  const reset = new Set(toValues(props.resetValue));

  return values.value.length !== reset.size || values.value.some((value) => !reset.has(value));
});

const validation = useFieldValidation({
  name:              () => props.name,
  value:             model,
  validationMessage: () => props.validationMessage,
  validationStatus:  () => props.validationStatus,
});

const listbox = useListbox(options);

const control = ref<HTMLButtonElement | null>(null);
const open = ref(false);

// The menu lines up with the field's border, not with the button inside it
const fieldBox = () => control.value?.closest('.rc-field-box') ?? control.value;

const show = (index?: number) => {
  const firstSelected = options.value.findIndex((option) => !option.disabled && values.value.includes(option.value));

  listbox.activate(index ?? (firstSelected >= 0 ? firstSelected : listbox.first()));
  open.value = true;
};

const hide = () => {
  open.value = false;
  advanceOnLoad = false;
  announcement.value = null;
};

/**
 * Checks or unchecks an option, with `multiple`. The list stays open.
 */
const toggleOption = (index: number) => {
  const option = options.value[index];

  if (!option || option.disabled) {
    return;
  }

  model.value = values.value.includes(option.value) ? values.value.filter((value) => value !== option.value) : [...values.value, option.value];
};

/**
 * Sets the value to an option and closes the list. The focus stays on, or
 * goes back to, the combobox unless the user is leaving it. With `multiple`,
 * checks or unchecks the option instead.
 */
const choose = (index: number, { refocus = true } = {}) => {
  if (props.multiple) {
    toggleOption(index);

    return;
  }

  const option = options.value[index];

  if (option && !option.disabled && model.value !== option.value) {
    model.value = option.value;
  }

  hide();

  if (refocus) {
    control.value?.focus();
  }
};

/**
 * Leaving the combobox, by Tab or a click elsewhere, chooses the active option
 * of a single select. Every toggle of a multiple select has already changed the
 * value, so leaving it only closes the list.
 */
const leave = () => {
  if (props.multiple) {
    hide();
  } else {
    choose(listbox.activeIndex.value, { refocus: false });
  }
};

const moveAndToggle = (step: number) => {
  const before = listbox.activeIndex.value;

  listbox.move(step);

  // At either end the active option doesn't move, so it isn't toggled again
  if (listbox.activeIndex.value !== before) {
    toggleOption(listbox.activeIndex.value);
  }
};

const toggle = () => {
  if (open.value) {
    hide();
  } else {
    show();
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
      // Typing opens the list rather than changing the value, so the user hears where they are in it
      event.preventDefault();
      show();
      listbox.typeahead(event.key);
    }
  }
};

// Down Arrow on the last option asks for the next page, then moves on to it once it arrives
let advanceOnLoad = false;

const loadMore = () => {
  if (props.hasMore && !props.loading) {
    emit('loadMore');
  }
};

/**
 * Moves the active option forward, or at the last option asks for more.
 */
const moveDown = (step: number) => {
  if (props.hasMore && listbox.activeIndex.value === listbox.last()) {
    advanceOnLoad = true;
    loadMore();

    return;
  }

  listbox.move(step);
};

// What a polite live region reads while the list is open: loading, then how many options there are
const announcement = ref<'loading' | 'loaded' | 'allLoaded' | null>(null);

watch(() => props.loading, (loading, wasLoading) => {
  if (loading) {
    announcement.value = 'loading';
  } else if (wasLoading) {
    announcement.value = props.hasMore ? 'loaded' : 'allLoaded';
  }
});

watch(() => options.value.length, (length, before) => {
  if (advanceOnLoad && open.value && length > before) {
    listbox.move(1);
  }
  advanceOnLoad = false;
});

const onOpenKeydown = (event: KeyboardEvent) => {
  switch (event.key) {
  case 'ArrowDown':
    event.preventDefault();
    if (props.multiple && event.shiftKey) {
      moveAndToggle(1);
    } else {
      moveDown(1);
    }
    break;
  case 'ArrowUp':
    event.preventDefault();
    if (event.altKey) {
      if (props.multiple) {
        hide();
      } else {
        choose(listbox.activeIndex.value);
      }
    } else if (props.multiple && event.shiftKey) {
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
    moveDown(PAGE_STEP);
    break;
  case 'PageUp':
    event.preventDefault();
    listbox.move(-PAGE_STEP);
    break;
  case 'Enter':
  case ' ':
    event.preventDefault();
    choose(listbox.activeIndex.value);
    break;
  case 'Escape':
    // Only the select closes, not a drawer or modal around it
    event.preventDefault();
    event.stopPropagation();
    hide();
    break;
  case 'Tab':
    // Lets the focus move on
    leave();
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

// Escape and a click on the field close the list without choosing
const onBlur = (event: FocusEvent) => {
  if (open.value) {
    leave();
  }

  validation.onBlur(event);
};

const clear = () => {
  hide();
  model.value = props.multiple ? [] : null;
  emit('clear');
  // The Clear button goes away once the value is empty
  control.value?.focus();
};

const reset = () => {
  model.value = Array.isArray(props.resetValue) ? [...props.resetValue] : props.resetValue;
  emit('reset');
  // The Reset link goes away once the value matches
  control.value?.focus();
};

const onEndClick = (disabled: boolean) => {
  if (!disabled) {
    control.value?.focus();
    toggle();
  }
};

watch(options, () => {
  if (open.value && listbox.activeIndex.value >= options.value.length) {
    listbox.activate(listbox.first());
  }
});

const focus = () => control.value?.focus();

const slotProps = (isView: boolean, disabled: boolean): RcSelectValueSlotProps => ({
  values: values.value,
  isView,
  disabled,
  focus,
  toggle,
  close:  hide,
});

defineExpose<RcSelectExpose>({
  focus,
  blur: () => control.value?.blur(),
});
</script>

<template>
  <rc-field
    :id="props.id"
    :class="['rc-select', attrs.class]"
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
        <slot
          v-if="hasValueSlot"
          name="value"
          v-bind="slotProps(true, disabled)"
        />
        <span
          v-else
          class="rc-select-value"
        >{{ valueText ?? EMPTY_VALUE }}</span>
        <span
          v-if="selected?.meta"
          class="rc-select-end"
        >
          <span class="rc-select-meta">{{ selected.meta }}</span>
          <!-- Keeps the meta where it is in edit mode -->
          <rc-icon
            type="chevron-down"
            size="inherit"
            class="rc-select-chevron rc-select-chevron-spacer"
          />
        </span>
      </template>
      <template v-else>
        <button
          :id="id"
          ref="control"
          v-bind="controlAttrs"
          type="button"
          role="combobox"
          class="rc-select-control rc-field-control"
          :class="{ 'rc-select-control-cover': hasValueSlot }"
          :aria-expanded="open && !disabled"
          :aria-controls="open ? listbox.listboxId : undefined"
          :aria-activedescendant="open ? listbox.activeId.value : undefined"
          :aria-describedby="describedbyWith(describedby)"
          :aria-invalid="invalid || undefined"
          :aria-required="required || undefined"
          :disabled="disabled"
          @click="toggle"
          @keydown="onKeydown"
          @blur="onBlur"
        >
          <span
            v-if="!hasValue"
            class="rc-select-value rc-select-placeholder"
          >{{ props.placeholder }}</span>
          <span
            v-else
            class="rc-select-value"
            :class="{ 'rc-sr-only': hasValueSlot }"
          >{{ readsCount ? t('component.rcSelect.summary', { count: values.length }) : valueText }}</span>
          <span
            v-if="selected?.meta"
            class="rc-sr-only"
          >{{ ' ' + selected.meta }}</span>
        </button>
        <!-- Outside the combobox: an interactive element must not be nested in one -->
        <slot
          v-if="hasValueSlot"
          name="value"
          v-bind="slotProps(false, disabled)"
        />
        <!-- The whole area, gaps included, opens the list like the field, except Clear -->
        <span
          class="rc-select-end"
          @mousedown.prevent
          @click="onEndClick(disabled)"
        >
          <span
            v-if="selected?.meta"
            class="rc-select-meta"
            aria-hidden="true"
          >{{ selected.meta }}</span>
          <rc-input-action
            v-if="props.clearable && hasValue && !disabled"
            icon="close"
            :label="t('component.rcSelect.clear')"
            :size="props.size"
            @click.stop="clear"
          />
          <rc-icon
            type="chevron-down"
            size="inherit"
            class="rc-select-chevron"
            :class="{ 'rc-select-chevron-open': open && !disabled }"
          />
        </span>

        <rc-select-popper
          :shown="open && !disabled"
          :reference-node="fieldBox"
        >
          <rc-select-listbox
            :id="listbox.listboxId"
            :option-id="listbox.optionId"
            :options="props.options"
            :loading="props.loading"
            :selected="values"
            :active-index="listbox.activeIndex.value"
            :label="props.label"
            :multiselectable="props.multiple"
            @choose="choose"
            @end="loadMore"
          />
        </rc-select-popper>
        <span
          class="rc-sr-only"
          aria-live="polite"
        >{{ open && announcement ? t(`component.rcSelect.${ announcement }`, { count: options.length }) : '' }}</span>
      </template>
    </template>
  </rc-field>
</template>

<style lang="scss" scoped>
.rc-select {
  --rc-select-end-gap: 12px;

  &.rc-field-small {
    --rc-select-end-gap: 8px;
  }

  &.rc-field-large {
    --rc-select-end-gap: 16px;
  }
}

// The global `button` rules set a min-height, padding, border and colors.
// The extra classes outrank them; the field box draws the chrome instead.
.rc-field-box .rc-select-control.rc-field-control {
  display: flex;
  flex: 1 1 0;
  align-items: center;
  align-self: stretch;
  min-width: 0;
  min-height: 0;
  height: auto;
  // The field pads its box; the button fills the padding so all of the field opens the list
  margin: 0 0 0 calc(-1 * var(--rc-field-padding-x));
  padding: 0 0 0 var(--rc-field-padding-x);
  border: 0;
  border-radius: 0;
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

  // Under the `value` slot's content, so a click anywhere but one of its buttons opens the list
  &.rc-select-control-cover {
    position: absolute;
    inset: 0;
    margin: 0;
    padding: 0 var(--rc-field-padding-x);
    border-radius: inherit;
  }
}

.rc-select-value {
  flex: 1 1 0;
  overflow: hidden;
  min-width: 0;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.rc-select-placeholder {
  color: var(--input-placeholder);
}

.rc-select-end {
  // Above a covering combobox
  position: relative;
  display: flex;
  flex: none;
  // Over the field's gap before it and padding after it, as the combobox covers the
  // padding before it, so every point of the field opens the list
  align-self: stretch;
  align-items: center;
  margin: 0 calc(-1 * var(--rc-field-padding-x)) 0 calc(-1 * var(--rc-field-gap));
  padding: 0 var(--rc-field-padding-x) 0 var(--rc-field-gap);
  gap: var(--rc-select-end-gap);
  cursor: pointer;

  .rc-field-disabled & {
    cursor: not-allowed;
  }

  .rc-field-view & {
    cursor: auto;
  }
}

.rc-select-meta {
  color: var(--input-label);
  font-size: var(--rc-field-meta-font-size);
  white-space: nowrap;
}

.rc-select-chevron {
  font-size: var(--rc-field-font-size);
  transition: transform 150ms ease-in-out;

  // Points up while the list is open, as LabeledSelect's does
  &.rc-select-chevron-open {
    transform: rotate(180deg);
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
}

.rc-select-chevron-spacer {
  visibility: hidden;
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


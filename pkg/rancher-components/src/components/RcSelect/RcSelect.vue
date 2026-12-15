<script setup lang="ts">
/**
 * A single choice select with a label, helper text, and validation message.
 * It follows the WAI-ARIA select-only combobox pattern: the field keeps the
 * focus, arrow keys move through the options, and typing jumps to an option
 * by its label.
 *
 * Attributes other than `class` and `style` go to the combobox element.
 *
 * The select registers validation with the form when given a `name` inside
 * vee-validate's `useForm`.
 *
 * Example:
 *
 * <rc-select
 *   v-model="protocol"
 *   label="Protocol"
 *   placeholder="Select a protocol"
 *   :options="[
 *     { label: 'TCP', value: 'tcp' },
 *     { label: 'UDP', value: 'udp' },
 *   ]"
 *   required
 * />
 *
 * <rc-select v-model="memory" label="Memory" :options="[{ label: '512', value: 512, meta: 'MiB' }]" clearable />
 */
import {
  computed, nextTick, ref, useAttrs, watch
} from 'vue';
import RcField from '@components/RcField/RcField.vue';
import { useFieldValidation } from '@components/RcField/useFieldValidation';
import RcIcon from '@components/RcIcon/RcIcon.vue';
import RcInputAction from '@components/RcInput/RcInputAction.vue';
import RcSelectListbox from './RcSelectListbox.vue';
import { PAGE_STEP, useListbox } from './useListbox';
import type { RcSelectExpose, RcSelectProps, RcSelectValue } from './types';

const EMPTY_VALUE = '—';

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<RcSelectProps>(), {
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

const model = defineModel<RcSelectValue>();

const emit = defineEmits<{
  clear: [];
  reset: [];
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

const selectedIndex = computed(() => props.options.findIndex((option) => option.value === model.value));
const selected = computed(() => props.options[selectedIndex.value]);
const hasValue = computed(() => !!selected.value);
const resettable = computed(() => props.resetValue !== undefined && model.value !== props.resetValue);

const validation = useFieldValidation({
  name:              () => props.name,
  value:             model,
  validationMessage: () => props.validationMessage,
  validationStatus:  () => props.validationStatus,
});

const listbox = useListbox(() => props.options);

const control = ref<HTMLButtonElement | null>(null);
const open = ref(false);

// The menu lines up with the field's border, not with the button inside it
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

const show = (index?: number) => {
  listbox.activate(index ?? (selectedIndex.value >= 0 && !selected.value?.disabled ? selectedIndex.value : listbox.first()));
  open.value = true;
};

const hide = () => {
  open.value = false;
};

/**
 * Sets the value to an option and closes the list. The focus stays on, or
 * goes back to, the combobox unless the user is leaving it.
 */
const choose = (index: number, { refocus = true } = {}) => {
  const option = props.options[index];

  if (option && !option.disabled && model.value !== option.value) {
    model.value = option.value;
  }

  hide();

  if (refocus) {
    control.value?.focus();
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

const onOpenKeydown = (event: KeyboardEvent) => {
  switch (event.key) {
  case 'ArrowDown':
    event.preventDefault();
    listbox.move(1);
    break;
  case 'ArrowUp':
    event.preventDefault();
    if (event.altKey) {
      choose(listbox.activeIndex.value);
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
    choose(listbox.activeIndex.value);
    break;
  case 'Escape':
    // Only the select closes, not a drawer or modal around it
    event.preventDefault();
    event.stopPropagation();
    hide();
    break;
  case 'Tab':
    // Chooses the active option, then lets the focus move on
    choose(listbox.activeIndex.value, { refocus: false });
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

// Leaving the combobox with the list open chooses the active option.
// Escape and a click on the field close it without choosing.
const onBlur = (event: FocusEvent) => {
  if (open.value) {
    choose(listbox.activeIndex.value, { refocus: false });
  }

  validation.onBlur(event);
};

const clear = () => {
  model.value = null;
  emit('clear');
  // The Clear button goes away once the value is empty
  control.value?.focus();
};

const reset = () => {
  model.value = props.resetValue;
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

watch(() => props.options, () => {
  if (open.value && listbox.activeIndex.value >= props.options.length) {
    listbox.activate(listbox.first());
  }
});

defineExpose<RcSelectExpose>({
  focus: () => control.value?.focus(),
  blur:  () => control.value?.blur(),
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
        <span class="rc-select-value">{{ selected?.label ?? EMPTY_VALUE }}</span>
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
            class="rc-select-value"
            :class="{ 'rc-select-placeholder': !hasValue }"
          >{{ selected?.label ?? props.placeholder }}</span>
          <span
            v-if="selected?.meta"
            class="rc-sr-only"
          >{{ ' ' + selected.meta }}</span>
        </button>
        <span class="rc-select-end">
          <span
            v-if="selected?.meta"
            class="rc-select-meta"
            aria-hidden="true"
            @mousedown.prevent
            @click="onEndClick(disabled)"
          >{{ selected.meta }}</span>
          <rc-input-action
            v-if="props.clearable && hasValue && !disabled"
            icon="close"
            :label="t('component.rcSelect.clear')"
            :size="props.size"
            @click="clear"
          />
          <rc-icon
            type="chevron-down"
            size="inherit"
            class="rc-select-chevron"
            @mousedown.prevent
            @click="onEndClick(disabled)"
          />
        </span>

        <!-- floating-vue sets, then removes, aria-describedby on the elements in its default slot.
             The combobox is a reference node instead, so it keeps the field's description. -->
        <v-dropdown
          class="rc-select-popper-anchor"
          no-auto-focus
          :triggers="[]"
          :shown="open && !disabled"
          :auto-hide="false"
          :distance="4"
          :reference-node="fieldBox"
          :auto-size="true"
          placement="bottom-start"
          popper-class="rc-select-popper"
        >
          <template #popper>
            <rc-select-listbox
              :id="listbox.listboxId"
              :option-id="listbox.optionId"
              :options="props.options"
              :selected="[model]"
              :active-index="listbox.activeIndex.value"
              :label="props.label"
              @choose="choose"
            />
          </template>
        </v-dropdown>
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
  display: flex;
  flex: none;
  align-items: center;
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
}

.rc-select-chevron-spacer {
  visibility: hidden;
}

.rc-select-popper-anchor {
  display: contents;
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

<style lang="scss">
// floating-vue teleports the popper to <body>, out of this component's scope.
// Its theme and the shell's global popper rule draw a padded, bordered box and
// an arrow; the listbox draws the menu itself, so the popper only positions it.
.rc-select-popper.v-popper__popper {
  border: 0;
  background: none;
  box-shadow: none;

  .v-popper__wrapper, .v-popper__inner {
    overflow: visible;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: none;
    box-shadow: none;
  }

  .v-popper__arrow-container {
    display: none;
  }
}
</style>

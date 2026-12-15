<script setup lang="ts">
/**
 * The options list of a select, drawn as the design system's Popover menu.
 * The combobox that owns it keeps the focus and tracks the active option with
 * {@link useListbox}, so the list only renders and reports pointer input.
 *
 * This is designed to construct selects and should not be commonly used for
 * Dashboard feature development.
 *
 * Example:
 *
 * <rc-select-listbox
 *   :id="listbox.listboxId"
 *   :option-id="listbox.optionId"
 *   :options="options"
 *   :selected="[model]"
 *   :active-index="listbox.activeIndex.value"
 *   :label="label"
 *   @choose="choose"
 * />
 */
import RcIcon from '@components/RcIcon/RcIcon.vue';
import type { RcSelectOption, RcSelectOptionValue } from './types';

const props = defineProps<{
  id: string;
  optionId:(index: number) => string;
  options: RcSelectOption[];
  /**
   * The values that are selected.
   */
  selected: (RcSelectOptionValue | null | undefined)[];
  activeIndex: number;
  /**
   * The accessible name of the list, usually the field's label.
   */
  label?: string;
  /**
   * Lets more than one option be selected, marked with `aria-checked`.
   * Otherwise `aria-selected` follows the active option, as the WAI-ARIA
   * select-only combobox pattern describes, and `selected` only draws the
   * check.
   */
  multiselectable?: boolean;
}>();

// Hovering only highlights an option. The active option moves by keyboard alone,
// because leaving the combobox chooses it.
const emit = defineEmits<{
  choose: [index: number];
}>();

const isSelected = (option: RcSelectOption) => props.selected.includes(option.value);

// APG recommends aria-checked for multiple selection and says not to mix it with
// aria-selected in one list. If screen readers don't announce aria-checked on
// the active descendant, fall back to aria-selected for checked options.
const ariaSelected = (index: number) => (props.multiselectable ? undefined : index === props.activeIndex);
const ariaChecked = (option: RcSelectOption) => (props.multiselectable ? isSelected(option) : undefined);
</script>

<template>
  <!-- The combobox keeps the focus, so a press here must not take it -->
  <ul
    :id="props.id"
    role="listbox"
    class="rc-select-listbox"
    :aria-label="props.label"
    :aria-multiselectable="props.multiselectable || undefined"
    @mousedown.prevent
  >
    <li
      v-for="(option, index) in props.options"
      :id="props.optionId(index)"
      :key="option.value"
      role="option"
      class="rc-select-option"
      :class="{
        'rc-select-option-active': index === props.activeIndex,
        'rc-select-option-selected': isSelected(option),
      }"
      :aria-selected="ariaSelected(index)"
      :aria-checked="ariaChecked(option)"
      :aria-disabled="option.disabled || undefined"
      @click="!option.disabled && emit('choose', index)"
    >
      <span class="rc-select-option-label">{{ option.label }}</span>
      <span
        v-if="option.meta || isSelected(option)"
        class="rc-select-option-end"
      >
        <span
          v-if="option.meta"
          class="rc-select-option-meta"
        >{{ option.meta }}</span>
        <rc-icon
          v-if="isSelected(option)"
          type="checkmark"
          size="inherit"
          class="rc-select-option-check"
        />
      </span>
    </li>
  </ul>
</template>

<style lang="scss" scoped>
// Popover menu (Figma Rancher-DS, Overlays 1076:658)
.rc-select-listbox {
  box-sizing: border-box;
  max-height: 320px;
  overflow-y: auto;
  margin: 0;
  padding: 8px;
  border: 1px solid var(--dropdown-border);
  border-radius: 6px;
  background: var(--dropdown-bg);
  box-shadow: 4px 4px 8px 0 rgba(0, 0, 0, 0.04);
  list-style: none;
}

.rc-select-option {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 8px;
  border-radius: 4px;
  color: var(--dropdown-text);
  font-size: 14px;
  line-height: 20px;
  cursor: pointer;

  &.rc-select-option-active, &:hover:not([aria-disabled]) {
    background: var(--dropdown-hover-bg);
  }

  &.rc-select-option-selected {
    color: var(--dropdown-highlight-text);
  }

  &[aria-disabled] {
    color: var(--dropdown-disabled-text);
    cursor: not-allowed;
  }
}

.rc-select-option-label {
  flex: 1 1 0;
  overflow: hidden;
  min-width: 0;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.rc-select-option-end {
  display: flex;
  flex: none;
  align-items: center;
  gap: 12px;
}

.rc-select-option-meta {
  color: var(--dropdown-secondary-text);
  font-size: 13px;
}

.rc-select-option-check {
  font-size: 16px;
}
</style>

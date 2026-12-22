<script setup lang="ts">
/**
 * Options list for a select, styled as the design system's Popover menu. The
 * owning combobox keeps focus and tracks the active option with
 * {@link useListbox}, so this component only renders options and reports
 * pointer input.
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
import {
  computed, nextTick, onMounted, ref, watch
} from 'vue';
import RcIcon from '@components/RcIcon/RcIcon.vue';
import {
  isRcSelectOptionGroup, type RcSelectItem, type RcSelectOption, type RcSelectOptionGroup, type RcSelectOptionValue
} from './types';

// Request more options when scrolled within this distance of the end
const END_THRESHOLD = 36;

const props = defineProps<{
  id: string;
  optionId:(index: number) => string;
  /**
   * Options and option groups. Options are indexed sequentially across
   * flattened groups, matching `optionId` and `activeIndex`.
   */
  options: RcSelectItem[];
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
   * The id of an element that names the list, in place of `label`.
   */
  labelledby?: string;
  /**
   * Allows multiple options to be selected, marked with `aria-checked`.
   * Otherwise, `aria-selected` follows the active option per the WAI-ARIA
   * select-only combobox pattern, and `selected` only renders the checkmark.
   */
  multiselectable?: boolean;
  /**
   * Shows a loading row at the end of the list.
   */
  loading?: boolean;
}>();

// Hovering only highlights an option. The active option moves by keyboard alone,
// because leaving the combobox chooses it.
const emit = defineEmits<{
  choose: [index: number];
  /**
   * Emitted when the list scrolls to its end or its options don't fill it.
   */
  end: [];
}>();

type Section = {
  group?: RcSelectOptionGroup;
  entries: { option: RcSelectOption; index: number }[];
};

// Runs of ungrouped options and groups, with each option's flat index
const sections = computed(() => {
  const result: Section[] = [];
  let index = 0;
  let run: Section | undefined;

  props.options.forEach((item) => {
    if (isRcSelectOptionGroup(item)) {
      run = undefined;
      result.push({ group: item, entries: item.options.map((option) => ({ option, index: index++ })) });
    } else {
      if (!run) {
        run = { entries: [] };
        result.push(run);
      }
      run.entries.push({ option: item, index: index++ });
    }
  });

  return result;
});

const groupId = (section: number) => `${ props.id }-group-${ section }`;

const root = ref<HTMLElement | null>(null);

const checkEnd = () => {
  const el = root.value;

  if (el && el.scrollHeight - el.scrollTop - el.clientHeight <= END_THRESHOLD) {
    emit('end');
  }
};

/**
 * Scrolls the list, and only the list, so the active option is in view. The
 * page itself must not scroll.
 */
const scrollToActive = () => {
  const list = root.value;
  const option = props.activeIndex >= 0 ? document.getElementById(props.optionId(props.activeIndex)) : null;

  if (!list || !option) {
    return;
  }

  const listRect = list.getBoundingClientRect();
  const optionRect = option.getBoundingClientRect();

  if (optionRect.top < listRect.top) {
    list.scrollTop -= listRect.top - optionRect.top;
  } else if (optionRect.bottom > listRect.bottom) {
    list.scrollTop += optionRect.bottom - listRect.bottom;
  }
};

watch(() => props.activeIndex, () => nextTick(scrollToActive));

onMounted(() => {
  // A first page that doesn't fill the list can't be scrolled to load the next
  checkEnd();
  // Show the initially selected option once the popper lays out the list on the next frame.
  requestAnimationFrame(scrollToActive);
});
watch(() => [props.options, props.loading], () => nextTick(checkEnd));

const isSelected = (option: RcSelectOption) => props.selected.includes(option.value);

// APG recommends aria-checked for multiple selection and says not to mix it with
// aria-selected in one list. If screen readers don't announce aria-checked on
// the active descendant, fall back to aria-selected for checked options.
const ariaSelected = (index: number) => (props.multiselectable ? undefined : index === props.activeIndex);
const ariaChecked = (option: RcSelectOption) => (props.multiselectable ? isSelected(option) : undefined);
</script>

<template>
  <!-- Prevent pointer presses from stealing focus from the combobox -->
  <div
    :id="props.id"
    ref="root"
    role="listbox"
    class="rc-select-listbox"
    :aria-label="props.label"
    :aria-labelledby="props.labelledby"
    :aria-multiselectable="props.multiselectable || undefined"
    :aria-busy="props.loading || undefined"
    @mousedown.prevent
    @scroll="checkEnd"
  >
    <ul
      v-for="(section, sectionIndex) in sections"
      :key="section.group ? `group-${ sectionIndex }` : `options-${ sectionIndex }`"
      :role="section.group ? 'group' : 'presentation'"
      class="rc-select-section"
      :class="{ 'rc-select-group': section.group }"
      :aria-labelledby="section.group ? groupId(sectionIndex) : undefined"
    >
      <!-- The group is named by its label alone, not the meta beside it -->
      <li
        v-if="section.group"
        role="presentation"
        class="rc-select-group-label"
      >
        <span
          :id="groupId(sectionIndex)"
          class="rc-select-option-label"
        >{{ section.group.label }}</span>
        <span
          v-if="section.group.meta"
          class="rc-select-option-meta"
        >{{ section.group.meta }}</span>
      </li>
      <li
        v-for="{ option, index } in section.entries"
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
        <!-- Every option keeps room for the check, so a long label ends at the same place whether or not it's selected -->
        <span class="rc-select-option-end">
          <span
            v-if="option.meta"
            class="rc-select-option-meta"
          >{{ option.meta }}</span>
          <rc-icon
            type="checkmark"
            size="inherit"
            class="rc-select-option-check"
            :class="{ 'rc-select-option-check-hidden': !isSelected(option) }"
          />
        </span>
      </li>
    </ul>
    <!-- The select announces loading through its live region -->
    <div
      v-if="props.loading"
      class="rc-select-loading"
      aria-hidden="true"
    >
      <rc-icon
        type="spinner"
        size="inherit"
        class="icon-spin"
      />
      {{ t('component.rcSelect.loading') }}
    </div>
  </div>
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
  box-shadow: var(--popover-shadow);
}

.rc-select-section {
  margin: 0;
  padding: 0;
  list-style: none;

  // Group labels separate the sections, so there's no divider between them
  & + .rc-select-section {
    margin-top: 8px;
  }
}

.rc-select-group-label {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 8px;
  color: var(--dropdown-text);
  font-size: 14px;
  font-weight: bold;
  line-height: 20px;
}

// "Indent + Text": a 16px indent and an 8px gap before the label
.rc-select-group .rc-select-option {
  padding-left: 32px;
}

.rc-select-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  color: var(--dropdown-secondary-text);
  font-size: 14px;
  line-height: 20px;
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
  // Not bold in a group's title (Figma)
  font-weight: 400;
}

.rc-select-option-check {
  font-size: 16px;

  &.rc-select-option-check-hidden {
    visibility: hidden;
  }
}
</style>

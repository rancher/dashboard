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
import {
  computed, nextTick, onMounted, ref, watch
} from 'vue';
import RcIcon from '@components/RcIcon/RcIcon.vue';
import {
  isRcSelectOptionGroup, type RcSelectItem, type RcSelectOption, type RcSelectOptionGroup, type RcSelectOptionValue
} from './types';

// Within this distance of the end, the list asks for more options
const END_THRESHOLD = 36;

const props = defineProps<{
  id: string;
  optionId:(index: number) => string;
  /**
   * Options and groups of options. Options are numbered in order, groups
   * opened up, as `optionId` and `activeIndex` count them.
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
   * Lets more than one option be selected, marked with `aria-checked`.
   * Otherwise `aria-selected` follows the active option, as the WAI-ARIA
   * select-only combobox pattern describes, and `selected` only draws the
   * check.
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
   * The list is scrolled to its end, or its options don't fill it.
   */
  end: [];
}>();

type Section = {
  group?: RcSelectOptionGroup;
  entries: { option: RcSelectOption; index: number }[];
};

// Runs of ungrouped options and each group, with every option's place in the flat list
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
  // Opening at the selected option: show it. The popper lays the list out on the next frame.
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
  <!-- The combobox keeps the focus, so a press here must not take it -->
  <div
    :id="props.id"
    ref="root"
    role="listbox"
    class="rc-select-listbox"
    :aria-label="props.label"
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
  box-shadow: 4px 4px 8px 0 rgba(0, 0, 0, 0.04);
}

.rc-select-section {
  margin: 0;
  padding: 0;
  list-style: none;

  // The Popover menu's divider
  & + .rc-select-section {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--dropdown-divider);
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
}

.rc-select-option-check {
  font-size: 16px;
}
</style>

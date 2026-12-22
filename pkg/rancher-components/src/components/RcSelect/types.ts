import type { RcFieldProps } from '@components/RcField/types';

export type RcSelectOptionValue = string | number;

export type RcSelectValue = RcSelectOptionValue | null | undefined;

export type RcSelectOption = {
  /**
   * Text shown for the option and for the selected value. Typeahead matches
   * from the start of this text.
   */
  label: string;
  value: RcSelectOptionValue;
  /**
   * Disables the option so it stays visible but cannot be selected.
   */
  disabled?: boolean;
  /**
   * Secondary text on the right of the option and the selected value, such as
   * a unit of measurement.
   */
  meta?: string;
};

/**
 * Options shown under a heading. Put every option in a group once one is
 * grouped: the design doesn't mix grouped and ungrouped options in one list.
 */
export type RcSelectOptionGroup = {
  /**
   * Group heading text. It is not selectable.
   */
  label: string;
  options: RcSelectOption[];
  /**
   * Secondary text on the right of the heading, such as a count.
   */
  meta?: string;
};

/**
 * An entry in a select's `options`: either a single option or an option group.
 */
export type RcSelectItem = RcSelectOption | RcSelectOptionGroup;

export const isRcSelectOptionGroup = (item: RcSelectItem): item is RcSelectOptionGroup => 'options' in item;

/**
 * Props for options that load a page at a time, such as from a paginated API.
 */
export type RcSelectPagingProps = {
  /**
   * Shows a loading indicator at the end of the list.
   */
  loading?: boolean;
  /**
   * Indicates that more options can be loaded. The select emits `load-more`
   * when scrolled to the end, when Down Arrow passes the last option, or when
   * options don't fill the list. Append the next page to `options`.
   */
  hasMore?: boolean;
};

export type RcSelectProps = Omit<RcFieldProps, 'resettable'> & RcSelectPagingProps & {
  /**
   * The options, or groups of options under headings.
   */
  options: RcSelectItem[];
  /**
   * Registers the select for validation with vee-validate.
   */
  name?: string;
  /**
   * A hint shown while nothing is selected.
   */
  placeholder?: string;
  /**
   * Shows a button to clear the selection when a value is selected.
   */
  clearable?: boolean;
  /**
   * Value restored by Reset. The Reset link appears while the current value
   * differs from it.
   */
  resetValue?: RcSelectValue;
};

/**
 * Props for RcSelectBase, the shared base for RcSelect and RcSelectMulti.
 * Internal to Rancher Components and not exported.
 */
export type RcSelectBaseProps = Omit<RcSelectProps, 'resetValue'> & {
  /**
   * Value restored by Reset. The Reset link appears while the current value
   * differs from it. With `multiple`, the order of the values doesn't count.
   */
  resetValue?: RcSelectValue | RcSelectOptionValue[];
  /**
   * Allows selecting multiple options. The value is an array, Space and Enter
   * check or uncheck the active option, and the list stays open.
   */
  multiple?: boolean;
};

/**
 * Props passed to RcSelectBase's `value` slot. Internal to Rancher Components
 * and not exported.
 */
export type RcSelectValueSlotProps = {
  /** The selected values, in the order they were selected. */
  values: RcSelectOptionValue[];
  /** True in view mode, where the slot replaces the value. */
  isView: boolean;
  disabled: boolean;
  /** Focuses the combobox. */
  focus: () => void;
  /** Opens or closes the list. */
  toggle: () => void;
  /** Closes the list. */
  close: () => void;
};

/**
 * The methods RcSelect exposes on a template ref.
 */
export type RcSelectExpose = {
  focus: () => void;
  blur: () => void;
};

/**
 * RcSelectBase's methods for the selects built on it. Not exported.
 */
export type RcSelectBaseExpose = RcSelectExpose & {
  /**
   * Marks the field touched and validates it, for a value changed outside the
   * list (such as removing a token), so its error shows as a choice's does.
   */
  touch: () => void;
};

export type RcSelectMultiProps = Omit<RcFieldProps, 'resettable'> & RcSelectPagingProps & {
  /**
   * The options, or groups of options under headings.
   */
  options: RcSelectItem[];
  /**
   * Registers the select for validation with vee-validate.
   */
  name?: string;
  /**
   * A hint shown while nothing is selected.
   */
  placeholder?: string;
  /**
   * Values restored by Reset. The Reset link appears while the selected
   * values differ from them. Their order doesn't count.
   */
  resetValue?: RcSelectOptionValue[];
  /**
   * Wraps selected values onto up to three lines, growing the field; more
   * values scroll. Otherwise, the field stays on one line and a "+N more"
   * button lists overflowing values.
   */
  wrap?: boolean;
};

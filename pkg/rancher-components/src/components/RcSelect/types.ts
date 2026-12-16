import type { RcFieldProps } from '@components/RcField/types';

export type RcSelectOptionValue = string | number;

export type RcSelectValue = RcSelectOptionValue | null | undefined;

export type RcSelectOption = {
  /**
   * The text shown for the option and for the value once it is selected.
   * Typeahead matches the start of it.
   */
  label: string;
  value: RcSelectOptionValue;
  /**
   * Shows the option but keeps it from being selected.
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
   * The heading. It isn't an option and can't be chosen.
   */
  label: string;
  options: RcSelectOption[];
  /**
   * Secondary text on the right of the heading, such as a count.
   */
  meta?: string;
};

/**
 * An entry of a select's `options`: an option, or a group of them.
 */
export type RcSelectItem = RcSelectOption | RcSelectOptionGroup;

export const isRcSelectOptionGroup = (item: RcSelectItem): item is RcSelectOptionGroup => 'options' in item;

/**
 * Props for options that load a page at a time, such as from a paginated API.
 */
export type RcSelectPagingProps = {
  /**
   * Shows that options are loading, at the end of the list.
   */
  loading?: boolean;
  /**
   * There are more options to load. The select emits `load-more` when the list
   * is scrolled to its end, when Down Arrow passes the last option, and while
   * the options don't fill the list. Add the next page to the end of
   * `options`.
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
   * Shows a button to clear the selection when there is one.
   */
  clearable?: boolean;
  /**
   * The value Reset restores. The Reset link shows while the value differs
   * from it.
   */
  resetValue?: RcSelectValue;
};

/**
 * Props of RcSelectBase, the engine RcSelect and RcSelectMulti are built on.
 * Internal to Rancher Components: not exported.
 */
export type RcSelectBaseProps = Omit<RcSelectProps, 'resetValue'> & {
  /**
   * The value Reset restores. The Reset link shows while the value differs
   * from it, or with `multiple`, while it holds other values in any order.
   */
  resetValue?: RcSelectValue | RcSelectOptionValue[];
  /**
   * Selects any number of options. The value is an array, Space and Enter
   * check or uncheck the active option, and the list stays open.
   */
  multiple?: boolean;
};

/**
 * What the `value` slot of RcSelectBase receives. Internal to Rancher
 * Components: not exported.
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
   * The values Reset restores. The Reset link shows while the value holds
   * other values, in any order.
   */
  resetValue?: RcSelectOptionValue[];
  /**
   * Wraps the selected values onto more lines, growing the field. Otherwise
   * the field keeps one line and a "+N more" button lists the values that
   * don't fit.
   */
  wrap?: boolean;
};

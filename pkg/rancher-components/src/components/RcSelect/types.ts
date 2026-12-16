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

export type RcSelectProps = Omit<RcFieldProps, 'resettable'> & {
  options: RcSelectOption[];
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

export type RcSelectMultiProps = Omit<RcFieldProps, 'resettable'> & {
  options: RcSelectOption[];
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

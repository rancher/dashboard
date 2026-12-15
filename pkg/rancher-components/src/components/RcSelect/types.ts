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

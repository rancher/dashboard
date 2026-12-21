export interface RcComboboxOption {
  /** Unique within the options. Also what `currentId` names the option by */
  id: string | number;

  /** The option's text, and what the default filter matches against */
  label: string;
}

export interface RcComboboxProps<T extends RcComboboxOption = RcComboboxOption> {
  /** What the list offers. With none (or none matching) the list stays closed */
  options: T[];

  /** The option shown as the one in use, with a checkmark */
  currentId?: string | number | null;

  /**
   * Whether an option matches what's been typed since the list opened. By default its label contains it,
   * ignoring case. Opening the list shows every option, whatever's already in the field
   */
  filter?: (option: T, query: string) => boolean;

  /** Names the list for assistive technology */
  listLabel?: string;

  /** Names the checkmark on the current option for assistive technology */
  currentLabel?: string;

  /** The field's value is wrong: an error border, and `aria-invalid` */
  invalid?: boolean;
}

/** What a template ref to the combobox can call */
export interface RcComboboxApi {
  focus: () => void;
}

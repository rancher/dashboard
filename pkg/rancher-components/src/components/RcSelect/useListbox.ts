import {
  computed, ref, toValue, useId, type MaybeRefOrGetter
} from 'vue';
import { isRcSelectOptionGroup, type RcSelectItem, type RcSelectOption } from './types';

export const TYPEAHEAD_RESET_MS = 500;

export const PAGE_STEP = 10;

/**
 * The options of a select's `options` in order, with groups opened up. The
 * listbox numbers options by their place in this list.
 *
 * @param items - Options and groups of options.
 * @returns Every option, in order.
 */
export const flattenOptions = (items: RcSelectItem[]): RcSelectOption[] => items.flatMap((item) => (isRcSelectOptionGroup(item) ? item.options : [item]));

/**
 * Tracks the active option of a listbox the way the WAI-ARIA select-only
 * combobox pattern describes: arrow keys, Home, End, Page Up and Page Down
 * move it past disabled options, and typing moves it to the next option whose
 * label starts with what was typed.
 *
 * The listbox does not take the focus. The combobox points at the active
 * option with `aria-activedescendant`.
 *
 * Example:
 *
 * const listbox = useListbox(() => props.options);
 *
 * listbox.activate(listbox.first());
 * listbox.move(1);
 * const match = listbox.typeahead('b');
 *
 * @param options - The options, as a value, ref or getter.
 * @returns The listbox id, the active option and the functions that move it.
 */
export const useListbox = (options: MaybeRefOrGetter<RcSelectOption[]>) => {
  const listboxId = `rc-listbox-${ useId() }`;

  const optionId = (index: number) => `${ listboxId }-option-${ index }`;

  const activeIndex = ref(-1);

  const enabledIndexes = computed(() => toValue(options).flatMap((option, index) => (option.disabled ? [] : [index])));

  const activeId = computed(() => (activeIndex.value >= 0 ? optionId(activeIndex.value) : undefined));

  const first = () => enabledIndexes.value[0] ?? -1;

  const last = () => enabledIndexes.value[enabledIndexes.value.length - 1] ?? -1;

  const activate = (index: number) => {
    activeIndex.value = index;
  };

  /**
   * Moves the active option by `step` enabled options, stopping at either end.
   */
  const move = (step: number) => {
    const enabled = enabledIndexes.value;

    if (!enabled.length) {
      return;
    }

    const current = enabled.indexOf(activeIndex.value);
    const from = current === -1 ? (step > 0 ? -1 : enabled.length) : current;
    const to = Math.min(Math.max(from + step, 0), enabled.length - 1);

    activeIndex.value = enabled[to];
  };

  let typed = '';
  let typedTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Finds the option for a typed character and makes it active. Characters
   * typed within {@link TYPEAHEAD_RESET_MS} of each other build up a prefix.
   * Repeating one character cycles through the options that start with it.
   *
   * @returns The index of the matching option, or -1 when none matches.
   */
  const typeahead = (char: string): number => {
    clearTimeout(typedTimer);
    typedTimer = setTimeout(() => {
      typed = '';
    }, TYPEAHEAD_RESET_MS);

    const lower = char.toLowerCase();
    const repeated = typed.length > 0 && typed === lower.repeat(typed.length);

    typed += lower;

    const search = repeated ? lower : typed;
    const enabled = enabledIndexes.value;
    const current = enabled.indexOf(activeIndex.value);
    // A new search starts after the active option, so a single letter moves on.
    // A longer prefix can still match the active option itself.
    const start = typed.length === 1 || repeated ? current + 1 : Math.max(current, 0);
    const ordered = [...enabled.slice(start), ...enabled.slice(0, start)];
    const list = toValue(options);
    const match = ordered.find((index) => list[index].label.toLowerCase().startsWith(search));

    if (match === undefined) {
      return -1;
    }

    activeIndex.value = match;

    return match;
  };

  return {
    listboxId,
    optionId,
    activeIndex,
    activeId,
    first,
    last,
    activate,
    move,
    typeahead,
  };
};

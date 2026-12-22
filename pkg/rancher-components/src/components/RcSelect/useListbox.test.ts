import { ref } from 'vue';
import { flattenOptions, useListbox, TYPEAHEAD_RESET_MS } from './useListbox';
import type { RcSelectOption } from './types';

jest.mock('vue', () => ({ ...jest.requireActual('vue'), useId: () => 'test' }));

const OPTIONS: RcSelectOption[] = [
  { label: 'Apple', value: 'apple' },
  {
    label: 'Banana', value: 'banana', disabled: true
  },
  { label: 'Blueberry', value: 'blueberry' },
  { label: 'Cherry', value: 'cherry' },
  { label: 'cranberry', value: 'cranberry' },
  {
    label: 'Date', value: 'date', disabled: true
  },
];

const INDEX = Object.fromEntries(OPTIONS.map((option, index) => [option.value, index]));

describe('composable: useListbox', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  describe('ids', () => {
    it('gives each option an id within the listbox', () => {
      const listbox = useListbox(OPTIONS);

      expect([listbox.listboxId, listbox.optionId(2)]).toStrictEqual(['rc-listbox-test', 'rc-listbox-test-option-2']);
    });

    it('has no active id before an option is active', () => {
      const listbox = useListbox(OPTIONS);

      expect(listbox.activeId.value).toBeUndefined();
    });

    it('names the active option', () => {
      const listbox = useListbox(OPTIONS);

      listbox.activate(3);

      expect(listbox.activeId.value).toStrictEqual('rc-listbox-test-option-3');
    });
  });

  describe('first and last', () => {
    it('skip disabled options', () => {
      const listbox = useListbox(OPTIONS);

      expect([listbox.first(), listbox.last()]).toStrictEqual([INDEX.apple, INDEX.cranberry]);
    });

    it('return -1 when every option is disabled', () => {
      const listbox = useListbox([{
        label: 'A', value: 'a', disabled: true
      }]);

      expect([listbox.first(), listbox.last()]).toStrictEqual([-1, -1]);
    });
  });

  describe('move', () => {
    it.each([
      ['down past a disabled option', INDEX.apple, 1, INDEX.blueberry],
      ['up past a disabled option', INDEX.blueberry, -1, INDEX.apple],
      ['down a page, stopping at the last enabled option', INDEX.apple, 10, INDEX.cranberry],
      ['up a page, stopping at the first enabled option', INDEX.cherry, -10, INDEX.apple],
      ['down from no active option to the first', -1, 1, INDEX.apple],
      ['up from no active option to the last', -1, -1, INDEX.cranberry],
    ])('moves %s', (_, from, step, expected) => {
      const listbox = useListbox(OPTIONS);

      listbox.activate(from);
      listbox.move(step);

      expect(listbox.activeIndex.value).toStrictEqual(expected);
    });

    it('does nothing when every option is disabled', () => {
      const listbox = useListbox([{
        label: 'A', value: 'a', disabled: true
      }]);

      listbox.move(1);

      expect(listbox.activeIndex.value).toStrictEqual(-1);
    });

    it('follows changes to the options', () => {
      const options = ref<RcSelectOption[]>([{ label: 'A', value: 'a' }]);
      const listbox = useListbox(options);

      options.value = [{
        label: 'A', value: 'a', disabled: true
      }, { label: 'B', value: 'b' }];
      listbox.move(1);

      expect(listbox.activeIndex.value).toStrictEqual(1);
    });
  });

  describe('typeahead', () => {
    it('moves to the next option starting with the character', () => {
      const listbox = useListbox(OPTIONS);

      listbox.activate(INDEX.apple);

      expect(listbox.typeahead('c')).toStrictEqual(INDEX.cherry);
    });

    it('ignores case', () => {
      const listbox = useListbox(OPTIONS);

      listbox.activate(INDEX.cherry);

      expect(listbox.typeahead('C')).toStrictEqual(INDEX.cranberry);
    });

    it('skips disabled options', () => {
      const listbox = useListbox(OPTIONS);

      expect(listbox.typeahead('b')).toStrictEqual(INDEX.blueberry);
    });

    it('matches a prefix typed in quick succession', () => {
      jest.useFakeTimers();
      const listbox = useListbox(OPTIONS);

      listbox.typeahead('c');
      const match = listbox.typeahead('r');

      expect(match).toStrictEqual(INDEX.cranberry);
    });

    it('keeps the active option while it still matches a longer prefix', () => {
      jest.useFakeTimers();
      const listbox = useListbox(OPTIONS);

      listbox.typeahead('c');
      const match = listbox.typeahead('h');

      expect(match).toStrictEqual(INDEX.cherry);
    });

    it('cycles through the options when one character repeats', () => {
      jest.useFakeTimers();
      const listbox = useListbox(OPTIONS);

      const matches = ['c', 'c', 'c'].map((char) => listbox.typeahead(char));

      expect(matches).toStrictEqual([INDEX.cherry, INDEX.cranberry, INDEX.cherry]);
    });

    it('starts a new search after a pause', () => {
      jest.useFakeTimers();
      const listbox = useListbox(OPTIONS);

      listbox.typeahead('c');
      jest.advanceTimersByTime(TYPEAHEAD_RESET_MS);
      const match = listbox.typeahead('a');

      expect(match).toStrictEqual(INDEX.apple);
    });

    it('returns -1 and keeps the active option when nothing matches', () => {
      jest.useFakeTimers();
      const listbox = useListbox(OPTIONS);

      listbox.activate(INDEX.cherry);
      const match = listbox.typeahead('t');

      expect([match, listbox.activeIndex.value]).toStrictEqual([-1, INDEX.cherry]);
    });

    it('matches nothing once the typed prefix fails', () => {
      jest.useFakeTimers();
      const listbox = useListbox(OPTIONS);

      const matches = ['t', 'e', 's', 't'].map((char) => listbox.typeahead(char));

      expect(matches).toStrictEqual([-1, -1, -1, -1]);
    });
  });

  describe('flattenOptions', () => {
    it('opens up groups in order', () => {
      expect(flattenOptions([
        { label: 'Apple', value: 'apple' },
        { label: 'Vegetables', options: [{ label: 'Leek', value: 'leek' }, { label: 'Kale', value: 'kale' }] },
        { label: 'Cherry', value: 'cherry' },
      ]).map((option) => option.value)).toStrictEqual(['apple', 'leek', 'kale', 'cherry']);
    });

    it('returns an empty list for no options', () => {
      expect(flattenOptions([])).toStrictEqual([]);
    });
  });
});

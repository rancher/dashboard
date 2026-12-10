import ResourceTableViews from '@shell/mixins/resource-table-views';
import { UI } from '@shell/config/types';
import { TABLE_VIEWS } from '@shell/store/prefs';
import { savedViewsPref } from '@shell/utils/table-views/views';

type Fn = (this: object, ...args: unknown[]) => unknown;
const { computed } = ResourceTableViews as unknown as { computed: Record<string, Fn> };
const savedViews = computed.savedViews;

const ownView = {
  id: 'mine', name: 'Mine', query: 'state:active'
};

function table(prefs: Record<string, unknown> = {}) {
  const schemaFor = jest.fn((type: string, fuzzy = false, allowThrow = true) => {
    if (allowThrow) {
      throw new Error("Schemas aren't loaded yet");
    }

    return null;
  });
  const getters = {
    'management/schemaFor': schemaFor,
    'management/haveAll':   jest.fn(() => false),
    'management/all':       jest.fn(() => []),
    'prefs/get':            (key: string) => prefs[key],
  };

  return {
    ctx: {
      $store: { getters }, schema: { id: 'pod' }, tableViewsPage: null
    },
    schemaFor,
  };
}

describe('the table\'s views once logging out has emptied the store', () => {
  it('should have no views rather than throw', () => {
    const { ctx } = table();

    expect(savedViews.call(ctx)).toStrictEqual([]);
  });

  it('should still have the user\'s own views', () => {
    const { ctx } = table({ [TABLE_VIEWS]: savedViewsPref({ pod: [ownView] }) });

    expect(savedViews.call(ctx)).toStrictEqual([ownView]);
  });

  it('should ask for the shared views\' schema without throwing', () => {
    const { ctx, schemaFor } = table();

    savedViews.call(ctx);

    expect(schemaFor).toHaveBeenCalledWith(UI.TABLE_CONFIGURATION, false, false);
  });
});

import { defineComponent, h } from 'vue';
import { mount } from '@vue/test-utils';
import { createStore } from 'vuex';

import { useGlobalTableViews } from '@shell/composables/useGlobalTableViews';
import { UI } from '@shell/config/types';

function setup() {
  const schemaFor = jest.fn((type: string, fuzzy = false, allowThrow = true) => {
    if (allowThrow) {
      throw new Error("Schemas aren't loaded yet");
    }

    return null;
  });
  const findAll = jest.fn();
  const store = createStore({
    getters: {
      'management/schemaFor': () => schemaFor,
      'management/haveAll':   () => () => false,
      'management/all':       () => () => [],
    },
    actions: { 'management/findAll': findAll },
  });
  let views: ReturnType<typeof useGlobalTableViews>;

  mount(defineComponent({
    setup() {
      views = useGlobalTableViews(() => 'pod');

      return () => h('div');
    }
  }), { global: { plugins: [store] } });

  return {
    views: views!, schemaFor, findAll
  };
}

describe('useGlobalTableViews once logging out has emptied the store', () => {
  it('should have no shared views rather than throw', () => {
    const { views } = setup();

    expect(views.sharedViews.value).toStrictEqual([]);
  });

  it('should have nothing left to load', () => {
    const { views } = setup();

    expect(views.loaded.value).toStrictEqual(true);
  });

  it('should not offer to share a view', () => {
    const { views } = setup();

    expect(views.canShare.value).toStrictEqual(false);
  });

  it('should not ask for the shared views', () => {
    const { findAll } = setup();

    expect(findAll).not.toHaveBeenCalled();
  });

  it('should ask for their schema without throwing', () => {
    const { schemaFor } = setup();

    expect(schemaFor).toHaveBeenCalledWith(UI.TABLE_CONFIGURATION, false, false);
  });
});

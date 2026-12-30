import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import ExcludePaths from '../ExcludePaths.vue';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import { SETTINGS_STORAGE_KEY } from '../../utils/settings';

// `jest.setup.js` mocks `useI18n`, which translates a key to `%key%`
const store = createStore({ getters: { 'i18n/t': () => (key: string) => `%${ key }%` } });

const mountPaths = (apiUrl: string) => shallowMount(ExcludePaths, {
  props:  { apiUrl },
  global: { plugins: [store] },
});

const select = (wrapper: ReturnType<typeof mountPaths>) => wrapper.findComponent(LabeledSelect);

describe('component: ExcludePaths', () => {
  let setItem: jest.SpyInstance;

  beforeEach(() => {
    localStorage.clear();
    setItem = jest.spyOn(Storage.prototype, 'setItem');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('select', () => {
    it.each([
      ['/v1/configmaps', []],
      ['/v1/configmaps?exclude=a&pagesize=5&exclude=b.c', ['a', 'b.c']],
    ])('should have the exclude params of %s as its value', (url, expected) => {
      expect(select(mountPaths(url)).props('value')).toStrictEqual(expected);
    });

    it.each([
      ['multiple', 'true'],
      ['taggable', 'true'],
      ['searchable', 'true'],
      ['label', '%internalApiUi.exclude.label%'],
      ['aria-label', '%internalApiUi.exclude.label%'],
      ['tooltip', '%internalApiUi.exclude.tooltip%'],
    ])('should give the select %s as %s', (name, expected) => {
      expect(select(mountPaths('/v1/configmaps')).attributes()[name]).toStrictEqual(expected);
    });
  });

  describe('update:value', () => {
    it.each([
      ['/v1/configmaps?exclude=old', [], '/v1/configmaps', []],
      ['/v1/configmaps?exclude=old&pagesize=5', null, '/v1/configmaps?pagesize=5', []],
    ])('should navigate with no exclude and store an empty list for %s with %j', (url, value, expectedUrl, stored) => {
      const wrapper = mountPaths(url);

      select(wrapper).vm.$emit('update:value', value);

      expect(wrapper.emitted('navigate')).toStrictEqual([[expectedUrl]]);
      expect(setItem).toHaveBeenCalledWith(SETTINGS_STORAGE_KEY, JSON.stringify({ exclude: stored }));
    });

    it.each([
      ['/v1/configmaps?exclude=old&pagesize=5', ['a', ' b ', 'a', ''], '/v1/configmaps?pagesize=5&exclude=a&exclude=b', ['a', 'b']],
      ['/v1/configmaps', ['n'], '/v1/configmaps?exclude=n', ['n']],
    ])('should navigate with the trimmed, unique paths and store them for %s with %j', (url, value, expectedUrl, stored) => {
      const wrapper = mountPaths(url);

      select(wrapper).vm.$emit('update:value', value);

      expect(wrapper.emitted('navigate')).toStrictEqual([[expectedUrl]]);
      expect(setItem).toHaveBeenCalledWith(SETTINGS_STORAGE_KEY, JSON.stringify({ exclude: stored }));
    });
  });
});

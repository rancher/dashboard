import { shallowMount, VueWrapper } from '@vue/test-utils';
import { useI18n } from '@shell/composables/useI18n';
import CollectionPaging from '../CollectionPaging.vue';
import { COLLECTION_MODE, CollectionMode } from '../../utils/collection-query';

// LabeledSelect's mixins use the rest of vuex
jest.mock('vuex', () => ({ ...jest.requireActual('vuex'), useStore: () => ({}) }));

// The package's own strings, so the plural and the position are the real ones. Any other key comes back as it is
jest.mock('@shell/composables/useI18n', () => {
  const fs = jest.requireActual('fs');
  const path = jest.requireActual('path');
  const yaml = jest.requireActual('js-yaml');
  const IntlMessageFormat = jest.requireActual('intl-messageformat').default;
  const strings = yaml.load(fs.readFileSync(path.resolve(process.cwd(), 'pkg/internal-api-ui/l10n/en-us.yaml'), 'utf8'));

  const t = (key: string, args?: Record<string, unknown>) => {
    const message = key.split('.').reduce((node: any, part) => node?.[part], strings);

    if (typeof message !== 'string') {
      return key;
    }

    return new IntlMessageFormat(message, 'en', undefined, { ignoreTag: true }).format(args || {});
  };

  return { useI18n: () => ({ t }) };
});

// The real one takes its props from a mixin, which a stub can't read back
const LabeledSelectStub = {
  name:     'LabeledSelect',
  props:    ['value', 'options', 'ariaLabel', 'size'],
  emits:    ['update:value'],
  template: '<div />',
};

describe('component: CollectionPaging', () => {
  const t = useI18n(undefined as any).t;

  const mountComponent = (mode: CollectionMode, apiUrl: string, response: any, pageSizeOptions = [10, 50, 100]) => shallowMount(CollectionPaging, {
    props: {
      mode, apiUrl, response, pageSizeOptions
    },
    global: {
      stubs: { LabeledSelect: LabeledSelectStub },
      mocks: { t },
    },
  });

  const mountNorman = (pagination: Record<string, any> = {}, apiUrl = '/v3/clusters?limit=10') => mountComponent(COLLECTION_MODE.NORMAN, apiUrl, { pagination });
  const mountVai = (apiUrl: string, count?: number) => mountComponent(COLLECTION_MODE.STEVE_VAI, apiUrl, count === undefined ? {} : { count });

  const button = (wrapper: VueWrapper<any>, id: string) => wrapper.findComponent(`[data-testid="api-ui-paging-${ id }"]`);
  // The stubbed button shows its disabled attribute as a string
  const disabledOf = (wrapper: VueWrapper<any>) => ['first', 'prev', 'next', 'last'].map((id) => button(wrapper, id).attributes('disabled') === 'true');
  const summary = (wrapper: VueWrapper<any>) => wrapper.find('[data-testid="api-ui-paging-summary"]').text();

  describe('summary', () => {
    it.each([
      [1, '1 item'],
      [0, '0 items'],
      [2, '2 items'],
    ])('should say %s as "%s" for norman\'s total', (total, text) => {
      expect(summary(mountNorman({ total }))).toBe(text);
    });

    it.each([
      [1, '1 item'],
      [0, '0 items'],
      [2, '2 items'],
    ])('should say %s as "%s" for vai\'s count', (count, text) => {
      expect(summary(mountVai('/v1/pods?pagesize=10', count))).toBe(text);
    });
  });

  describe('norman', () => {
    const pagination = {
      first: '/v3/clusters?limit=10', previous: '/v3/clusters?marker=m1', next: '/v3/clusters?marker=m3', last: '/v3/clusters?marker=m9', total: 25, limit: 10
    };

    it.each([
      ['first', pagination.first],
      ['prev', pagination.previous],
      ['next', pagination.next],
      ['last', pagination.last],
    ])('should emit navigate with the pagination link for %s', async(id, url) => {
      const wrapper = mountNorman(pagination);

      await button(wrapper, id).trigger('click');

      expect(wrapper.emitted('navigate')).toStrictEqual([[url]]);
    });

    it('should disable First and Previous without previous', () => {
      const wrapper = mountNorman({ ...pagination, previous: undefined });

      expect(disabledOf(wrapper)).toStrictEqual([true, true, false, false]);
    });

    it('should disable Next and Last without next', () => {
      const wrapper = mountNorman({ ...pagination, next: undefined });

      expect(disabledOf(wrapper)).toStrictEqual([false, false, true, true]);
    });

    it('should enable every button with both a previous and a next page', () => {
      expect(disabledOf(mountNorman(pagination))).toStrictEqual([false, false, false, false]);
    });

    it('should emit nothing for a disabled button', async() => {
      const wrapper = mountNorman({ ...pagination, previous: undefined });

      await button(wrapper, 'prev').trigger('click');

      expect(wrapper.emitted('navigate')).toBeUndefined();
    });

    it('should show no position', () => {
      const wrapper = mountNorman(pagination);

      expect(wrapper.find('[data-testid="api-ui-paging-position"]').text()).toBe('');
    });

    it('should show "<total> items" as the summary', () => {
      expect(summary(mountNorman(pagination))).toBe('25 items');
    });

    it('should show no summary without total', () => {
      expect(summary(mountNorman({ ...pagination, total: undefined }))).toBe('');
    });
  });

  describe('steve-vai', () => {
    it.each([
      ['/v1/pods?pagesize=10&page=3', '3 / 5'],
      ['/v1/pods?pagesize=10', '1 / 5'],
      ['/v1/pods?pagesize=10&page=abc', '1 / 5'],
      ['/v1/pods?pagesize=10&page=0', '1 / 5'],
      ['/v1/pods?pagesize=10&page=-2', '1 / 5'],
    ])('should show the page of %s as %s', (url, position) => {
      const wrapper = mountVai(url, 45);

      expect(wrapper.find('[data-testid="api-ui-paging-position"]').text()).toBe(position);
    });

    it.each([
      [45, 10, '1 / 5'],
      [40, 10, '1 / 4'],
      [41, 10, '1 / 5'],
      [5, 10, '1 / 1'],
      [45, 20, '1 / 3'],
    ])('should count %s items of %s a page as %s', (count, size, position) => {
      const wrapper = mountVai(`/v1/pods?pagesize=${ size }`, count);

      expect(wrapper.find('[data-testid="api-ui-paging-position"]').text()).toBe(position);
    });

    it('should show "1 / 1" and "0 items" for a missing count', () => {
      const wrapper = mountVai('/v1/pods?pagesize=10');

      expect(wrapper.find('[data-testid="api-ui-paging-position"]').text()).toBe('1 / 1');
      expect(summary(wrapper)).toBe('0 items');
    });

    it('should emit the url with page set for each button, keeping the other params', async() => {
      const wrapper = mountVai('/v1/pods?filter=a=b&pagesize=10&page=3', 45);

      await button(wrapper, 'first').trigger('click');
      await button(wrapper, 'prev').trigger('click');
      await button(wrapper, 'next').trigger('click');
      await button(wrapper, 'last').trigger('click');

      expect(wrapper.emitted('navigate')).toStrictEqual([
        ['/v1/pods?filter=a=b&pagesize=10&page=1'],
        ['/v1/pods?filter=a=b&pagesize=10&page=2'],
        ['/v1/pods?filter=a=b&pagesize=10&page=4'],
        ['/v1/pods?filter=a=b&pagesize=10&page=5'],
      ]);
    });

    it('should disable First and Previous on the first page', () => {
      expect(disabledOf(mountVai('/v1/pods?pagesize=10&page=1', 45))).toStrictEqual([true, true, false, false]);
    });

    it('should disable Next and Last on the last page', () => {
      expect(disabledOf(mountVai('/v1/pods?pagesize=10&page=5', 45))).toStrictEqual([false, false, true, true]);
    });

    it('should disable every button with a single page', () => {
      expect(disabledOf(mountVai('/v1/pods?pagesize=10', 5))).toStrictEqual([true, true, true, true]);
    });

    it('should show the position between Previous and Next', () => {
      const wrapper = mountVai('/v1/pods?pagesize=10&page=2', 45);
      const line = wrapper.findAll('.line')[0];

      expect(Array.from(line.element.children).map((child) => child.getAttribute('data-testid'))).toStrictEqual([
        'api-ui-paging-first', 'api-ui-paging-prev', 'api-ui-paging-position', 'api-ui-paging-next', 'api-ui-paging-last',
      ]);
    });

    it('should show "<count> items" as the summary', () => {
      expect(summary(mountVai('/v1/pods?pagesize=10', 45))).toBe('45 items');
    });
  });

  describe('page size', () => {
    const select = (wrapper: VueWrapper<any>) => wrapper.findComponent(LabeledSelectStub);

    it('should offer the given options plus the current size, sorted', () => {
      const wrapper = mountVai('/v1/pods?pagesize=25', 45);

      expect(select(wrapper).props('options')).toStrictEqual([
        { label: '10', value: 10 },
        { label: '25', value: 25 },
        { label: '50', value: 50 },
        { label: '100', value: 100 },
      ]);
    });

    it('should not repeat the current size when it is already an option', () => {
      const wrapper = mountVai('/v1/pods?pagesize=50', 45);

      expect(select(wrapper).props('options')).toHaveLength(3);
    });

    it('should select the size in the url', () => {
      expect(select(mountVai('/v1/pods?pagesize=25', 45)).props('value')).toBe(25);
    });

    it('should select norman\'s limit param, else the response\'s limit', () => {
      expect(select(mountNorman({ limit: 50 }, '/v3/clusters?limit=25')).props('value')).toBe(25);
      expect(select(mountNorman({ limit: 50 }, '/v3/clusters')).props('value')).toBe(50);
    });

    it('should emit the norman url with the limit set and marker dropped', () => {
      const wrapper = mountNorman({}, '/v3/clusters?limit=25&marker=abc&sort=name');

      select(wrapper).vm.$emit('update:value', 50);

      expect(wrapper.emitted('navigate')).toStrictEqual([['/v3/clusters?sort=name&limit=50']]);
    });

    it('should emit the vai url with pagesize set and page dropped', () => {
      const wrapper = mountVai('/v1/pods?pagesize=25&page=3&filter=a', 45);

      select(wrapper).vm.$emit('update:value', 50);

      expect(wrapper.emitted('navigate')).toStrictEqual([['/v1/pods?filter=a&pagesize=50']]);
    });

    it('should label the select with the page size string', () => {
      expect(select(mountVai('/v1/pods?pagesize=25', 45)).props('ariaLabel')).toBe('Page size');
    });
  });

  describe('aria labels', () => {
    it.each(['first', 'prev', 'next', 'last'])('should label the %s button from sortableTable.ariaLabel.%sPageBtn', (id) => {
      const wrapper = mountVai('/v1/pods?pagesize=10&page=2', 45);

      expect(button(wrapper, id).attributes('aria-label')).toBe(`sortableTable.ariaLabel.${ id }PageBtn`);
    });
  });
});

import { flushPromises, shallowMount } from '@vue/test-utils';
import { reactive } from 'vue';
import NamespaceFilter from '@shell/components/nav/NamespaceFilter.vue';
import { NAMESPACE_FILTERS } from '@shell/store/prefs';
import { createNamespaceFilterKey, NAMESPACE_FILTER_KINDS } from '@shell/utils/namespace-filter';

describe('NamespaceFilter chip layout', () => {
  const namespaces = [
    'cattle-capi-system',
    'cattle-fleet-clusters-system',
    'cattle-fleet-local-system',
    'cattle-fleet-system',
    'cattle-global-data',
    'cattle-impersonation-system',
    'namespace-with-a-name-that-is-longer-than-the-entire-filter-field',
  ].map((label) => ({
    id: `ns://${ label }`, kind: NAMESPACE_FILTER_KINDS.NAMESPACE, label
  }));
  let widths: number[];
  const product = {
    name: 'fixture', inStore: 'cluster', customNamespaceFilter: true
  };
  const preferenceKey = createNamespaceFilterKey('local', product);
  let preferences: Record<string, string[]>;
  let wrapper: ReturnType<typeof shallowMount>;

  beforeEach(async() => {
    preferences = reactive({ [preferenceKey]: namespaces.slice(0, 6).map((ns) => ns.id) });
    widths = [152, 208, 189, 155, 148, 216, 520];

    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function(this: HTMLElement) {
      if (this.classList.contains('ns-dropdown')) {
        return 280;
      }
      if (this.classList.contains('ns-values')) {
        return this.parentElement?.querySelector('.ns-more') ? 196 : 234;
      }
      const index = namespaces.findIndex((ns) => this.textContent?.includes(ns.label));
      const naturalWidth = widths[index] || 0;

      return Math.min(naturalWidth, parseFloat(this.style.maxWidth) || Infinity);
    });
    jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function(this: HTMLElement) {
      return this.classList.contains('ns-dropdown') ? 278 : this.offsetWidth;
    });
    jest.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function(this: HTMLElement) {
      return Math.max(this.offsetWidth, Array.from(this.children).reduce((width, child) => width + (child instanceof HTMLElement ? child.offsetWidth + 5 : 0), 0));
    });

    wrapper = shallowMount(NamespaceFilter, {
      global: {
        mocks: {
          t:      (key: string, args?: { more: number }) => (key === 'namespaceFilter.more' ? `+${ args?.more }` : key),
          $store: {
            getters: {
              clusterId:                        'local',
              currentProduct:                   product,
              currentStore:                     () => '',
              'i18n/t':                         (key: string) => key,
              'type-map/optionsFor':            () => ({}),
              'prefs/get':                      (key: string) => (key === NAMESPACE_FILTERS ? preferences : undefined),
              'cluster/paginationEnabled':      () => false,
              'cluster/namespaceFilterOptions': () => namespaces,
            },
            dispatch: jest.fn((action: string, { key, ids }: { key: string, ids: string[] }) => {
              if (action === 'switchNamespaces') {
                preferences[key] = ids;
              }
            }),
            commit: jest.fn(),
          },
          $route:      { params: {} },
          $fetchState: { pending: false },
        },
        directives: { 'clean-tooltip': () => {}, shortkey: () => {} },
      },
    });
    await flushPromises();
  });

  afterEach(() => {
    wrapper.unmount();
  });

  it('keeps the next long chip removable after removing the first of six selections', async() => {
    await wrapper.find('[data-testid="namespaces-values-close-0"]').trigger('mousedown');
    await flushPromises();

    expect(wrapper.find('[data-testid="namespaces-value-0"]').isVisible()).toBe(true);
  });

  it('keeps a final chip visible when the previous overflow badge reduced the measured space', async() => {
    preferences[preferenceKey] = [namespaces[5].id];
    await flushPromises();

    expect(wrapper.find('[data-testid="namespaces-value-0"]').isVisible()).toBe(true);
  });

  it('does not replace a long selection with a count-only summary', async() => {
    preferences[preferenceKey] = [namespaces[1].id, namespaces[5].id];
    await flushPromises();

    expect(wrapper.find('[data-testid="namespaces-values-total"]').exists()).toBe(false);
  });

  it('counts the selections beyond the first visible chip', async() => {
    preferences[preferenceKey] = [namespaces[1].id, namespaces[5].id];
    await flushPromises();

    expect(wrapper.find('.ns-more').text()).toBe('+1');
  });

  it('removes the overflow badge when only one selection remains', async() => {
    preferences[preferenceKey] = [namespaces[5].id];
    await flushPromises();

    expect(wrapper.find('.ns-more').exists()).toBe(false);
  });

  it('keeps a namespace wider than the entire control removable', async() => {
    preferences[preferenceKey] = [namespaces[6].id];
    await flushPromises();

    expect(wrapper.find('[data-testid="namespaces-values-close-0"]').isVisible()).toBe(true);
  });

  it('shows all chips that fit even when the previous selection had an overflow badge', async() => {
    widths[0] = 110;
    widths[1] = 119;
    preferences[preferenceKey] = [namespaces[0].id, namespaces[1].id];
    await flushPromises();

    expect(wrapper.findAll('.ns-value').map((chip) => chip.isVisible())).toStrictEqual([true, true]);
  });

  it('allows every selected namespace to be removed without opening the dropdown', async() => {
    const removed = [];

    for (let i = 0; i < 6; i++) {
      removed.push(wrapper.find('[data-testid="namespaces-value-0"] > div').text());
      await wrapper.find('[data-testid="namespaces-values-close-0"]').trigger('mousedown');
      await flushPromises();
    }

    expect(removed).toStrictEqual(namespaces.slice(0, 6).map((ns) => ns.label));
  });
});

import { flushPromises, shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import ClusterSwitcher from '../ClusterSwitcher.vue';
import ResourceLabeledSelect from '@shell/components/form/ResourceLabeledSelect.vue';
import { MANAGEMENT } from '@shell/config/types';
import { PAGINATION_CONTEXT } from '../../config/pagination';

// `jest.setup.js` mocks `useI18n`, which translates a key to `%key%`
const store = createStore({ getters: { 'i18n/t': () => (key: string) => `%${ key }%` } });

const mountSwitcher = (url: string) => shallowMount(ClusterSwitcher, {
  props:  { url },
  global: { plugins: [store] },
});

const select = (wrapper: ReturnType<typeof mountSwitcher>) => wrapper.findComponent(ResourceLabeledSelect);

describe('component: ClusterSwitcher', () => {
  it.each([
    ['/v1/configmaps', 'local'],
    ['/v1', 'local'],
    ['/k8s/clusters/c-1/v1/pods', 'c-1'],
  ])('should show the select for %s with the cluster %s', (url, value) => {
    const wrapper = mountSwitcher(url);

    expect(select(wrapper).exists()).toStrictEqual(true);
    expect(select(wrapper).attributes().value).toStrictEqual(value);
  });

  it.each([
    ['/v3/clusters'],
    [''],
  ])('should not show the select for %s', (url) => {
    expect(select(mountSwitcher(url)).exists()).toStrictEqual(false);
  });

  it.each([
    ['/v1/configmaps?pagesize=10&filter=a=b', 'c-1', '/k8s/clusters/c-1/v1/configmaps?pagesize=10&filter=a=b'],
    ['/k8s/clusters/c-1/v1/pods/ns/x', 'local', '/v1/pods/ns/x'],
    ['/k8s/clusters/c-1/v1', 'c-2', '/k8s/clusters/c-2/v1'],
  ])('should emit go for %s switched to %s: %s', (url, chosen, expected) => {
    const wrapper = mountSwitcher(url);

    select(wrapper).vm.$emit('update:value', chosen);

    expect(wrapper.emitted('go')).toStrictEqual([[expected]]);
  });

  it.each([
    ['/v1/pods', 'local'],
    ['/k8s/clusters/c-1/v1/pods', 'c-1'],
    ['/v1/pods', ''],
    ['/v1/pods', undefined],
  ])('should emit nothing for %s when %s is chosen', (url, chosen) => {
    const wrapper = mountSwitcher(url);

    select(wrapper).vm.$emit('update:value', chosen);

    expect(wrapper.emitted('go')).toBeUndefined();
  });

  it.each<['resourceType' | 'inStore' | 'context', string]>([
    ['resourceType', MANAGEMENT.CLUSTER],
    ['inStore', 'management'],
    ['context', PAGINATION_CONTEXT],
  ])('should give the select its %s as %s', (prop, expected) => {
    expect(select(mountSwitcher('/v1/pods')).props(prop)).toStrictEqual(expected);
  });

  it('should label the select', () => {
    expect(select(mountSwitcher('/v1/pods')).attributes()['aria-label']).toStrictEqual('%internalApiUi.urlBar.cluster%');
  });

  describe('a cluster the user can\'t see', () => {
    const mountWithFind = (url: string, find: jest.Mock) => shallowMount(ClusterSwitcher, {
      props:  { url },
      global: {
        plugins: [createStore({
          getters: { 'i18n/t': () => (key: string) => `%${ key }%` },
          actions: { 'management/find': (_ctx: unknown, args: unknown) => find(args) },
        })],
      },
    });

    it('should ask for the url\'s cluster once, without caching or watching it', async() => {
      const find = jest.fn().mockResolvedValue({});

      mountWithFind('/k8s/clusters/c-1/v1/pods', find);
      await flushPromises();

      expect(find).toHaveBeenCalledWith({
        type: MANAGEMENT.CLUSTER, id: 'c-1', opt: { transient: true, watch: false }
      });
      expect(find).toHaveBeenCalledTimes(1);
    });

    it('should keep the cluster as the value when the user can see it', async() => {
      const wrapper = mountWithFind('/v1/pods', jest.fn().mockResolvedValue({}));

      await flushPromises();

      expect(select(wrapper).attributes().value).toStrictEqual('local');
    });

    it.each([403, 404])('should show no value when the user can\'t see it (%i)', async(status) => {
      const wrapper = mountWithFind('/v1/pods', jest.fn().mockRejectedValue({ _status: status }));

      await flushPromises();

      expect(select(wrapper).attributes().value).toBeUndefined();
    });

    it.each([
      ['a 5xx', { _status: 500 }],
      ['a dropped connection', new Error('Network Error')],
    ])('should keep the value, and log, when the check fails with %s', async(_, error) => {
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      const wrapper = mountWithFind('/v1/pods', jest.fn().mockRejectedValue(error));

      await flushPromises();

      expect(select(wrapper).attributes().value).toStrictEqual('local');
      expect(log).toHaveBeenCalledWith('internal-api-ui: couldn\'t check cluster local', error);
      log.mockRestore();
    });

    it('should ask again for a new url\'s cluster, and not blank it for the old one\'s late answer', async() => {
      let rejectOld: (e: unknown) => void = () => {};
      const find = jest.fn()
        .mockImplementationOnce(() => new Promise((resolve, reject) => {
          rejectOld = reject;
        }))
        .mockResolvedValueOnce({});
      const wrapper = mountWithFind('/k8s/clusters/c-1/v1/pods', find);

      await wrapper.setProps({ url: '/k8s/clusters/c-2/v1/pods' });
      await flushPromises();
      rejectOld({ _status: 404 });
      await flushPromises();

      expect(find).toHaveBeenNthCalledWith(2, {
        type: MANAGEMENT.CLUSTER, id: 'c-2', opt: { transient: true, watch: false }
      });
      expect(select(wrapper).attributes().value).toStrictEqual('c-2');
    });
  });

  describe('all resources settings', () => {
    it('should map models to value and label, keeping local and harvester clusters', () => {
      const settings = select(mountSwitcher('/v1/pods')).props('allResourcesSettings') as any;
      const clusters = [
        { id: 'local', nameDisplay: 'Local' },
        {
          id: 'c-h', nameDisplay: 'Harvester', isHarvester: true
        },
        { id: 'c-1', nameDisplay: 'One' },
      ];

      expect(settings.updateResources(clusters)).toStrictEqual([
        { value: 'local', label: 'Local' },
        { value: 'c-h', label: 'Harvester' },
        { value: 'c-1', label: 'One' },
      ]);
    });

    it('should not filter the clusters it is given', () => {
      const settings = select(mountSwitcher('/v1/pods')).props('allResourcesSettings') as any;

      expect(settings.updateResources([{ id: 'a', nameDisplay: 'A' }, { id: 'b', nameDisplay: 'B' }, { id: 'c', nameDisplay: 'C' }])).toHaveLength(3);
    });
  });

  describe('paginated resource settings', () => {
    const settings = () => select(mountSwitcher('/v1/pods')).props('paginatedResourceSettings') as any;

    it('should map raw JSON to value and label, falling back to the id, and leave mapped ones', () => {
      expect(settings().updateResources([
        { id: 'c-1', spec: { displayName: 'One' } },
        { id: 'c-2', spec: {} },
        { id: 'c-3' },
        { value: 'c-4', label: 'Four' },
      ])).toStrictEqual([
        { value: 'c-1', label: 'One' },
        { value: 'c-2', label: 'c-2' },
        { value: 'c-3', label: 'c-3' },
        { value: 'c-4', label: 'Four' },
      ]);
    });

    it('should request with a displayName partial filter for search text', () => {
      const opts: any = { opts: { filter: 'abc' }, filters: [{ stale: true }] };
      const result = settings().requestSettings(opts);

      expect(result.filters).toHaveLength(1);
      expect(result.filters[0].fields).toStrictEqual([expect.objectContaining({
        field: 'spec.displayName', value: 'abc', exact: false
      })]);
    });

    it('should request with no filter without search text', () => {
      expect(settings().requestSettings({ opts: { filter: '' }, filters: [{ stale: true }] }).filters).toStrictEqual([]);
    });

    it('should request without grouping by namespace', () => {
      expect(settings().requestSettings({ opts: { filter: '' }, filters: [] }).groupByNamespace).toStrictEqual(false);
    });

    it('should request sorted by displayName ascending', () => {
      expect(settings().requestSettings({ opts: { filter: '' }, filters: [] }).sort).toStrictEqual([{ asc: true, field: 'spec.displayName' }]);
    });
  });
});

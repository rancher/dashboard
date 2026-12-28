import type { ComponentPublicInstance } from 'vue';
import { flushPromises, shallowMount, VueWrapper } from '@vue/test-utils';
import Chart from '@shell/pages/c/_cluster/fleet/application/suse-app-collection/chart.vue';
import { FLEET } from '@shell/config/types';

const mockRouter = { push: jest.fn(), replace: jest.fn() };
let mockRoute: { name: string, params: Record<string, string>, query: Record<string, string> };
let mockStore: { getters: Record<string, unknown>, dispatch?: jest.Mock };

jest.mock('vue-router', () => ({
  useRoute:  () => mockRoute,
  useRouter: () => mockRouter,
}));

jest.mock('vuex', () => ({ ...jest.requireActual('vuex'), useStore: () => mockStore }));

const createWrapper = async(query: Record<string, string>) => {
  mockRoute = {
    name: 'c-cluster-fleet-application-appco-chart', params: { cluster: '_' }, query
  };
  mockStore = {
    getters: {
      currentCluster:    undefined,
      'management/byId': () => undefined,
      'catalog/chart':   () => ({ chartNameDisplay: 'Redis', versions: [{ version: '1.0.0' }] }),
      'i18n/t':          (key: string) => key,
      workspace:         'fleet-default',
    },
    dispatch: jest.fn().mockResolvedValue(undefined),
  };

  const wrapper = shallowMount(Chart, {
    global: {
      stubs: {
        ChartDetailHeader: { template: '<div><slot name="back-link" /><slot name="action" /></div>' },
        'router-link':     { props: ['to'], template: '<a data-testid="back-link"><slot /></a>' },
      },
    },
  });

  await flushPromises();

  return wrapper;
};

describe('page: fleet/application/suse-app-collection/chart', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    ['the workspace in the URL', { workspace: 'team-a' }, 'team-a'],
    ['the workspace picked for new resources when the URL has none', {}, 'fleet-default'],
  ])('should install into %s', async(_, extra, expected) => {
    const wrapper = await createWrapper({
      'repo-type': 'cluster', repo: 'fleet-appco-repo', chart: 'redis', secret: 'fleet-appco-auth-a', ...extra
    });

    await wrapper.find('[data-testid="appco-chart-install-btn"]').trigger('click');

    expect(mockRouter.push).toHaveBeenCalledWith({
      name:   'c-cluster-fleet-application-resource-create',
      params: { cluster: '_', resource: FLEET.HELM_OP },
      query:  {
        type: FLEET.SUSE_APP_COLLECTION, chart: 'redis', version: '1.0.0', secret: 'fleet-appco-auth-a', workspace: expected
      },
    });
  });

  it('should keep the workspace on the way back to the charts', async() => {
    const wrapper = await createWrapper({
      'repo-type': 'cluster', repo: 'fleet-appco-repo', chart: 'redis', secret: 'fleet-appco-auth-a', workspace: 'team-a'
    });

    const backLink = wrapper.findComponent('[data-testid="back-link"]') as unknown as VueWrapper<ComponentPublicInstance<{ to: unknown }>>;

    expect(backLink.props('to')).toStrictEqual({
      name: 'c-cluster-fleet-application-appco-charts', params: { cluster: '_' }, query: { secret: 'fleet-appco-auth-a', workspace: 'team-a' }
    });
  });
});

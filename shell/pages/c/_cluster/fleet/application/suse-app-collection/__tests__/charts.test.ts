import { flushPromises, shallowMount } from '@vue/test-utils';
import Charts from '@shell/pages/c/_cluster/fleet/application/suse-app-collection/charts.vue';
import AppCoPageHeader from '@shell/components/fleet/AppCoPageHeader.vue';
import AppCoChartGrid from '@shell/components/fleet/AppCoChartGrid.vue';
import { SECRET_TYPES } from '@shell/config/secret';

const mockRouter = { push: jest.fn(), replace: jest.fn() };
let mockRoute: { params: Record<string, string>, query: Record<string, string> };
let mockStore: { getters: Record<string, unknown>, dispatch?: jest.Mock };

jest.mock('vue-router', () => ({
  useRoute:  () => mockRoute,
  useRouter: () => mockRouter,
}));

jest.mock('vuex', () => ({ ...jest.requireActual('vuex'), useStore: () => mockStore }));

jest.mock('@shell/utils/fleet-appco', () => ({
  ...jest.requireActual('@shell/utils/fleet-appco'),
  fetchAppCoCharts:           jest.fn(),
  ensureAppCoImagePullSecret: jest.fn(),
  ensureAppCoResources:       jest.fn(),
}));

const { fetchAppCoCharts } = jest.requireMock('@shell/utils/fleet-appco') as { fetchAppCoCharts: jest.Mock };

const secret = (namespace: string, name: string) => ({
  metadata: { namespace, name }, _type: SECRET_TYPES.BASIC, decodedData: { username: `${ name }-user` }
});

const createWrapper = async(query: Record<string, string>, secrets: unknown[] = []) => {
  mockRoute = { params: { cluster: '_' }, query };
  mockStore = {
    getters: {
      'management/all': () => secrets,
      'i18n/t':         (key: string) => key,
      workspace:        'fleet-default',
    },
    dispatch: jest.fn().mockResolvedValue(undefined),
  };

  const wrapper = shallowMount(Charts);

  await flushPromises();

  return wrapper;
};

describe('page: fleet/application/suse-app-collection/charts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchAppCoCharts.mockResolvedValue({ entries: { redis: [{ version: '1.0.0' }] }, repoState: null });
  });

  it.each([
    ['the workspace in the URL', { secret: 'fleet-appco-auth-a', workspace: 'team-a' }, 'team-a'],
    ['the workspace picked for new resources when the URL has none', { secret: 'fleet-appco-auth-a' }, 'fleet-default'],
  ])('should show %s next to the access token', async(_, query, expected) => {
    const wrapper = await createWrapper(query);

    expect(wrapper.findComponent(AppCoPageHeader).props('workspace')).toBe(expected);
  });

  it('should show the user of the access token from its own workspace', async() => {
    const wrapper = await createWrapper({ secret: 'fleet-appco-auth-a', workspace: 'team-a' }, [
      secret('fleet-default', 'fleet-appco-auth-a'), { ...secret('team-a', 'fleet-appco-auth-a'), decodedData: { username: 'team-a-user' } }
    ]);

    expect(wrapper.findComponent(AppCoPageHeader).props('secretLabel')).toBe('team-a-user');
  });

  it('should keep the workspace when going to edit the access token', async() => {
    const wrapper = await createWrapper({ secret: 'fleet-appco-auth-a', workspace: 'team-a' });

    wrapper.findComponent(AppCoPageHeader).vm.$emit('edit-credentials');

    expect(mockRouter.push).toHaveBeenCalledWith({
      name: 'c-cluster-fleet-application-appco-credentials', params: { cluster: '_' }, query: { secret: 'fleet-appco-auth-a', workspace: 'team-a' }
    });
  });

  it('should keep the workspace when opening a chart', async() => {
    const wrapper = await createWrapper({ secret: 'fleet-appco-auth-a', workspace: 'team-a' });

    wrapper.findComponent(AppCoChartGrid).vm.$emit('select-chart', { name: 'redis' });

    expect(mockRouter.push).toHaveBeenCalledWith(expect.objectContaining({
      name:  'c-cluster-fleet-application-appco-chart',
      query: expect.objectContaining({
        chart: 'redis', secret: 'fleet-appco-auth-a', workspace: 'team-a'
      }),
    }));
  });

  it('should use the access token of the workspace when none was given', async() => {
    const wrapper = await createWrapper({ workspace: 'team-a' }, [secret('fleet-default', 'fleet-appco-auth-d'), secret('team-a', 'fleet-appco-auth-a')]);

    wrapper.findComponent(AppCoPageHeader).vm.$emit('edit-credentials');

    expect(mockRouter.push).toHaveBeenCalledWith(expect.objectContaining({ query: { secret: 'fleet-appco-auth-a', workspace: 'team-a' } }));
  });

  it('should take the access token, not its image-pull secret, when none was given', async() => {
    const pullSecret = { metadata: { namespace: 'team-a', name: 'fleet-appco-auth-a-image-pull-secret' }, _type: SECRET_TYPES.DOCKER_JSON };
    const wrapper = await createWrapper({ workspace: 'team-a' }, [pullSecret, secret('team-a', 'fleet-appco-auth-b')]);

    wrapper.findComponent(AppCoPageHeader).vm.$emit('edit-credentials');

    expect(mockRouter.push).toHaveBeenCalledWith(expect.objectContaining({ query: { secret: 'fleet-appco-auth-b', workspace: 'team-a' } }));
  });

  it('should ask for an access token when the workspace only has an image-pull secret', async() => {
    await createWrapper({ workspace: 'team-a' }, [{ metadata: { namespace: 'team-a', name: 'fleet-appco-auth-a-image-pull-secret' }, _type: SECRET_TYPES.DOCKER_JSON }]);

    expect(mockRouter.replace).toHaveBeenCalledWith(expect.objectContaining({ name: 'c-cluster-fleet-application-appco-credentials' }));
    expect(fetchAppCoCharts).not.toHaveBeenCalled();
  });

  it('should ask for an access token in the same workspace when it has none', async() => {
    await createWrapper({ workspace: 'team-a' }, [secret('fleet-default', 'fleet-appco-auth-d')]);

    expect(mockRouter.replace).toHaveBeenCalledWith({
      name: 'c-cluster-fleet-application-appco-credentials', params: { cluster: '_' }, query: { workspace: 'team-a' }
    });
    expect(fetchAppCoCharts).not.toHaveBeenCalled();
  });
});

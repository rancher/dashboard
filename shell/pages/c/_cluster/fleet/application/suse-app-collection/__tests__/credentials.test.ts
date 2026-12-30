import { reactive } from 'vue';
import type { ComponentPublicInstance } from 'vue';
import { flushPromises, shallowMount, VueWrapper } from '@vue/test-utils';
import Credentials from '@shell/pages/c/_cluster/fleet/application/suse-app-collection/credentials.vue';
import { SECRET_TYPES } from '@shell/config/secret';
import { RcButton } from '@components/RcButton';

const mockRouter = { push: jest.fn(), replace: jest.fn() };
let mockRoute: { name: string, params: Record<string, string>, query: Record<string, string> };
let mockStore: ReturnType<typeof createStore>;

jest.mock('vue-router', () => ({
  useRoute:  () => mockRoute,
  useRouter: () => mockRouter,
}));

jest.mock('vuex', () => ({ ...jest.requireActual('vuex'), useStore: () => mockStore }));

jest.mock('@shell/utils/fleet-appco', () => ({
  ...jest.requireActual('@shell/utils/fleet-appco'),
  createAppCoAuthSecret: jest.fn(),
  ensureAppCoResources:  jest.fn(),
}));

const { createAppCoAuthSecret, ensureAppCoResources } = jest.requireMock('@shell/utils/fleet-appco') as { createAppCoAuthSecret: jest.Mock, ensureAppCoResources: jest.Mock };

const CHARTS = 'c-cluster-fleet-application-appco-charts';
const WORKSPACE_SELECT = '[data-testid="appco-credentials-workspace"]';
const TOKEN_SELECT = '[data-testid="appco-credentials-select"]';

const secret = (namespace: string, name: string) => ({
  metadata: { namespace, name }, _type: SECRET_TYPES.BASIC, decodedData: { username: `${ name }-user` }
});

const WORKSPACE_OPTIONS = [{ label: 'fleet-default', value: 'fleet-default' }, { label: 'team-a', value: 'team-a' }, { label: 'team-b', value: 'team-b' }];

const createStore = (secrets: unknown[], workspaceOptions = WORKSPACE_OPTIONS) => ({
  getters: {
    'management/all':       () => secrets,
    'management/schemaFor': () => ({ id: 'secret' }),
    'i18n/t':               (key: string) => key,
    'i18n/exists':          () => false,
    workspace:              'fleet-default',
    fleetWorkspaceOptions:  workspaceOptions,
  },
  dispatch: jest.fn().mockResolvedValue(undefined),
});

const createWrapper = async(query: Record<string, string>, secrets: unknown[], workspaceOptions?: typeof WORKSPACE_OPTIONS) => {
  mockRoute = reactive({
    name: 'c-cluster-fleet-application-appco-credentials', params: { cluster: '_' }, query
  });
  mockStore = createStore(secrets, workspaceOptions);

  const wrapper = shallowMount(Credentials);

  await flushPromises();

  return wrapper;
};

type Option = { value?: string, disabled?: boolean };
type Wrapper = Awaited<ReturnType<typeof createWrapper>>;

type Child = VueWrapper<ComponentPublicInstance<{ value?: string, options: Option[] }>>;

const child = (wrapper: Wrapper, selector: string) => wrapper.findComponent(selector) as unknown as Child;
const values = (options: Option[]) => options.filter((o) => !o.disabled).map((o) => o.value);
const tokenValues = (wrapper: Wrapper) => values(child(wrapper, TOKEN_SELECT).props('options'));

describe('page: fleet/application/suse-app-collection/credentials', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should offer every workspace, set to the one in the URL', async() => {
    const wrapper = await createWrapper({ secret: 'fleet-appco-auth-a', workspace: 'team-a' }, [secret('team-a', 'fleet-appco-auth-a')]);
    const select = child(wrapper, WORKSPACE_SELECT);

    expect(select.props('value')).toBe('team-a');
    expect(values(select.props('options'))).toStrictEqual(['fleet-default', 'team-a', 'team-b']);
  });

  it.each([
    ['the workspaces offered leave it out', WORKSPACE_OPTIONS, ['team-c', 'fleet-default', 'team-a', 'team-b']],
    ['no workspaces are offered', [], ['team-c']],
  ])('should still offer the workspace in the URL when %s', async(_, workspaceOptions, expected) => {
    const wrapper = await createWrapper({ secret: 'fleet-appco-auth-c', workspace: 'team-c' }, [secret('team-c', 'fleet-appco-auth-c')], workspaceOptions);
    const select = child(wrapper, WORKSPACE_SELECT);

    expect(select.props('value')).toBe('team-c');
    expect(values(select.props('options'))).toStrictEqual(expected);
  });

  it('should start on the workspace picked for new resources when the URL has none', async() => {
    const wrapper = await createWrapper({ secret: 'fleet-appco-auth-d' }, [secret('fleet-default', 'fleet-appco-auth-d')]);

    expect(child(wrapper, WORKSPACE_SELECT).props('value')).toBe('fleet-default');
  });

  it('should only offer the access tokens of the workspace', async() => {
    const wrapper = await createWrapper({ secret: 'fleet-appco-auth-a', workspace: 'team-a' }, [
      secret('team-a', 'fleet-appco-auth-a'), secret('fleet-default', 'fleet-appco-auth-d')
    ]);

    expect(tokenValues(wrapper)).toStrictEqual(['__add_new__', 'fleet-appco-auth-a']);
  });

  it('should put a newly picked workspace in the URL, without the access token of the old one', async() => {
    const wrapper = await createWrapper({ secret: 'fleet-appco-auth-a', workspace: 'team-a' }, [secret('team-a', 'fleet-appco-auth-a')]);

    child(wrapper, WORKSPACE_SELECT).vm.$emit('update:value', 'team-b');

    expect(mockRouter.replace).toHaveBeenCalledWith({
      name: 'c-cluster-fleet-application-appco-credentials', params: { cluster: '_' }, query: { workspace: 'team-b' }
    });
  });

  it('should select the first access token of a newly picked workspace', async() => {
    const wrapper = await createWrapper({ secret: 'fleet-appco-auth-a', workspace: 'team-a' }, [
      secret('team-a', 'fleet-appco-auth-a'), secret('team-b', 'fleet-appco-auth-b')
    ]);

    mockRoute.query = { workspace: 'team-b' };
    await flushPromises();

    expect(child(wrapper, TOKEN_SELECT).props('value')).toBe('fleet-appco-auth-b');
  });

  it('should create a new access token in a newly picked workspace that has none', async() => {
    const wrapper = await createWrapper({ secret: 'fleet-appco-auth-a', workspace: 'team-a' }, [secret('team-a', 'fleet-appco-auth-a')]);

    createAppCoAuthSecret.mockResolvedValue({ metadata: { name: 'fleet-appco-auth-new' } });
    mockRoute.query = { workspace: 'team-b' };
    await flushPromises();

    child(wrapper, '[data-testid="appco-credentials-username"]').vm.$emit('update:value', 'me');
    child(wrapper, '[data-testid="appco-credentials-token"]').vm.$emit('update:value', 'token');
    await flushPromises();
    await wrapper.find('[data-testid="appco-credentials-save"]').trigger('click');
    await flushPromises();

    expect(createAppCoAuthSecret).toHaveBeenCalledWith(mockStore, expect.objectContaining({ publicKey: 'me', privateKey: 'token' }), 'team-b');
    expect(ensureAppCoResources).toHaveBeenCalledWith(mockStore, 'fleet-appco-auth-new', 'team-b', expect.any(Function));
  });

  it('should save the access token in the picked workspace and go on to its charts', async() => {
    const wrapper = await createWrapper({ secret: 'fleet-appco-auth-a', workspace: 'team-a' }, [secret('team-a', 'fleet-appco-auth-a')]);

    await wrapper.find('[data-testid="appco-credentials-save"]').trigger('click');
    await flushPromises();

    expect(ensureAppCoResources).toHaveBeenCalledWith(mockStore, 'fleet-appco-auth-a', 'team-a', expect.any(Function));
    expect(mockRouter.push).toHaveBeenCalledWith({
      name: CHARTS, params: { cluster: '_' }, query: { secret: 'fleet-appco-auth-a', workspace: 'team-a' }
    });
  });

  it('should skip to the charts of the first access token of the workspace when none was given', async() => {
    await createWrapper({ workspace: 'team-a' }, [secret('team-a', 'fleet-appco-auth-a')]);

    expect(mockRouter.replace).toHaveBeenCalledWith({
      name: CHARTS, params: { cluster: '_' }, query: { secret: 'fleet-appco-auth-a', workspace: 'team-a' }
    });
  });

  it('should go back to the charts it came from on cancel, after another workspace was picked', async() => {
    const wrapper = await createWrapper({ secret: 'fleet-appco-auth-a', workspace: 'team-a' }, [secret('team-a', 'fleet-appco-auth-a')]);

    mockRoute.query = { workspace: 'team-b' };
    await flushPromises();
    await wrapper.find('[data-testid="appco-credentials-cancel"]').trigger('click');

    expect(mockRouter.push).toHaveBeenCalledWith({
      name: CHARTS, params: { cluster: '_' }, query: { secret: 'fleet-appco-auth-a', workspace: 'team-a' }
    });
  });

  it('should cancel to the create page from an outline button when it did not come from the charts', async() => {
    const wrapper = await createWrapper({}, []);
    const cancel = wrapper.findComponent<typeof RcButton>('[data-testid="appco-credentials-cancel"]');

    await cancel.trigger('click');

    expect(cancel.props('variant')).toBe('outline');
    expect(mockRouter.push).toHaveBeenCalledWith({ name: 'c-cluster-fleet-application-create', params: { cluster: '_' } });
  });
});

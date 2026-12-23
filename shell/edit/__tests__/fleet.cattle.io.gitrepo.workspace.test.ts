import { reactive } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { _CLONE, _CREATE, _EDIT, _VIEW } from '@shell/config/query-params';
import { AUTH_TYPE, SECRET } from '@shell/config/types';
import { AFTER_SAVE_HOOKS, BEFORE_SAVE_HOOKS } from '@shell/mixins/child-hook';
import GitRepo from '@shell/models/fleet.cattle.io.gitrepo';
import GitRepoComponent from '@shell/edit/fleet.cattle.io.gitrepo.vue';
import GitRepoAdvancedSection from '@shell/components/fleet/GitRepoAdvancedSection.vue';
import FleetTargetSection from '@shell/components/fleet/FleetTargetSection.vue';
import { getFleetPolicyDefaults } from '@shell/utils/fleet-policy';
import { sortBy } from '@shell/utils/sort';
import { existsInNamespace, retargetToWorkspaceFromStore } from '@shell/utils/fleet-workspace';

jest.mock('@shell/utils/fleet-policy', () => ({ getFleetPolicyDefaults: jest.fn() }));
jest.mock('@shell/utils/fleet-workspace', () => ({
  ...jest.requireActual('@shell/utils/fleet-workspace'),
  existsInNamespace:            jest.fn(),
  retargetToWorkspaceFromStore: jest.fn(),
}));

const mockPolicyDefaults = getFleetPolicyDefaults as jest.Mock;
const mockExists = existsInNamespace as jest.Mock;
const mockRetarget = retargetToWorkspaceFromStore as jest.Mock;

const t = (key: string, args?: object) => (args ? `${ key }:${ JSON.stringify(args) }` : key);

const createStore = (workspace = 'fleet-default') => ({
  dispatch: jest.fn(),
  commit:   jest.fn(),
  state:    {
    allWorkspaces: [{ id: 'fleet-default' }, { id: 'fleet-local' }, { id: 'team-a' }],
    allNamespaces: [],
  },
  getters: {
    'i18n/t':                  t,
    'i18n/exists':             jest.fn(),
    t,
    currentStore:              () => 'current_store',
    'current_store/schemaFor': jest.fn(),
    'current_store/all':       jest.fn(),
    'features/get':            () => false,
    workspace,
  },
  rootGetters: { 'i18n/t': jest.fn() },
});

const mountGitRepo = ({
  mode = _CREATE, realMode = mode, spec = {}, namespace = 'fleet-default', store = createStore(),
  stubs = {
    GitRepoSourceSection: true, FleetTargetSection: true, GitRepoAdvancedSection: true
  }
}: any = {}) => {
  const value = reactive(new GitRepo({
    type:         'fleet.cattle.io.gitrepo',
    apiVersion:   'fleet.cattle.io/v1alpha1',
    kind:         'GitRepo',
    metadata:     { name: 'repo', namespace },
    spec:         { repo: 'https://github.com/rancher/fleet-examples', ...spec },
    status:       {},
    currentRoute: () => {},
  }, {
    getters: {
      schemaFor: () => ({ linkFor: jest.fn() }), byId: () => undefined, all: () => []
    },
    dispatch:    jest.fn(),
    rootState:   { $extension: { getPlugins: () => ({}) } },
    rootGetters: { 'i18n/t': jest.fn() },
  })) as any;

  const wrapper = mount(GitRepoComponent, {
    props: {
      value, liveValue: value, mode, realMode
    },
    global: {
      mocks: {
        t,
        $store:      store,
        $fetchState: { pending: false },
        $route:      { query: { AS: '' }, name: { endsWith: () => false } },
      },
      // These tests are about the page's workspace handling, not what the sections render
      stubs: { Loading: true, ...stubs },
    },
  });

  return {
    wrapper, value, store
  };
};

const followHeader = (wrapper: { vm: object }, neu: string, old: string) => {
  const watchers = GitRepoComponent.watch as Record<string, (neu: string, old: string) => void>;

  watchers.workspace.call(wrapper.vm, neu, old);
};

const move = async(wrapper: any, value: any, workspace: string) => {
  value.metadata.namespace = workspace;
  await wrapper.vm.$nextTick();
  await wrapper.vm.workspaceChange;
};

describe('view: fleet.cattle.io.gitrepo - workspace', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPolicyDefaults.mockResolvedValue({ clientSecretName: '', helmSecretName: '' });
    mockRetarget.mockImplementation((store, targets) => Promise.resolve({
      targets, removedClusters: [], removedClusterGroups: []
    }));
    mockExists.mockResolvedValue(true);
  });

  it('offers the workspaces in the form, without creating a namespace', () => {
    const { wrapper } = mountGitRepo();
    const field = wrapper.findComponent({ name: 'NameNsDescription' });

    expect(field.props('namespaced')).toBe(true);
    expect(field.props('namespaceOptions')).toStrictEqual(['fleet-default', 'fleet-local', 'team-a']);
    expect(field.props('namespaceCreateAllowed')).toBe(false);
    expect(field.props('namespaceLabel')).toBe('nameNsDescription.workspace.label');
  });

  describe('when the workspace changes on create', () => {
    it('keeps the secrets that exist in the new workspace and removes the others', async() => {
      const { wrapper, value } = mountGitRepo({ spec: { clientSecretName: 'git-creds', helmSecretName: 'helm-creds' } });

      mockExists.mockImplementation((store, type, workspace, name) => Promise.resolve(type === SECRET && name === 'helm-creds'));

      await move(wrapper, value, 'team-a');

      expect(mockExists).toHaveBeenCalledWith(expect.anything(), SECRET, 'team-a', 'git-creds');
      expect(value.spec.clientSecretName).toBeUndefined();
      expect(value.spec.helmSecretName).toBe('helm-creds');
      expect(wrapper.vm.workspaceNotice).toContain('fleet.workspaces.moved.removed');
      expect(wrapper.vm.workspaceNotice).toContain('fleet.workspaces.moved.secret:{\\"name\\":\\"git-creds\\"}');
      expect(wrapper.find('[data-testid="gitrepo-workspace-notice"]').attributes('role')).toBe('status');
    });

    it('drops an existing secret picked in the form, which is cached against the old workspace', async() => {
      const { wrapper, value } = mountGitRepo();

      const cached = wrapper.vm.tempCachedValues as Record<string, object | undefined>;

      cached.clientSecretName = { selected: 'fleet-default/git-creds' };
      cached.helmSecretName = {
        selected: 'basic', publicKey: 'user', privateKey: 'pass'
      };

      await move(wrapper, value, 'team-a');

      expect(cached.clientSecretName).toBeUndefined();
      expect(cached.helmSecretName).toStrictEqual({
        selected: 'basic', publicKey: 'user', privateKey: 'pass'
      });
    });

    it('replaces the credential the old workspace policy filled in with the new workspace one', async() => {
      mockPolicyDefaults.mockImplementation((store, namespace) => Promise.resolve({ clientSecretName: `${ namespace }-default`, helmSecretName: '' }));

      const { wrapper, value } = mountGitRepo();

      await wrapper.vm.applyPolicyDefaults();
      expect(value.spec.clientSecretName).toBe('fleet-default-default');

      await move(wrapper, value, 'team-a');

      expect(mockExists).not.toHaveBeenCalledWith(expect.anything(), SECRET, 'team-a', 'fleet-default-default');
      expect(value.spec.clientSecretName).toBe('team-a-default');
      expect(wrapper.vm.workspaceNotice).toBe('');
    });

    it('retargets and lists the clusters and cluster groups that were removed', async() => {
      mockRetarget.mockResolvedValue({
        targets: [{ clusterSelector: { matchLabels: { env: 'dev' } } }], removedClusters: ['c-1'], removedClusterGroups: ['group-1']
      });

      const { wrapper, value } = mountGitRepo({ spec: { targets: [{ clusterName: 'c-1' }, { clusterGroup: 'group-1' }, { clusterSelector: { matchLabels: { env: 'dev' } } }] } });

      wrapper.vm.targetsCreated = 'clusters';

      await move(wrapper, value, 'team-a');

      expect(mockRetarget).toHaveBeenCalledWith(expect.anything(), expect.any(Array), 'team-a');
      expect(value.spec.targets).toStrictEqual([{ clusterSelector: { matchLabels: { env: 'dev' } } }]);
      expect(wrapper.vm.targetsCreated).toBe('clusters');
      expect(wrapper.vm.workspaceNotice).toContain('fleet.workspaces.moved.cluster:{\\"name\\":\\"c-1\\"}');
      expect(wrapper.vm.workspaceNotice).toContain('fleet.workspaces.moved.clusterGroup:{\\"name\\":\\"group-1\\"}');
    });

    it('falls back to no target mode once every picked target is removed', async() => {
      mockRetarget.mockResolvedValue({
        targets: undefined, removedClusters: ['c-1'], removedClusterGroups: []
      });

      const { wrapper, value } = mountGitRepo({ spec: { targets: [{ clusterName: 'c-1' }] } });

      wrapper.vm.targetsCreated = 'clusters';

      await move(wrapper, value, 'team-a');

      expect(value.spec.targets).toBeUndefined();
      expect(wrapper.vm.targetsCreated).toBe('none');
    });

    it('lets the change settle before anything is saved', async() => {
      const { wrapper, value } = mountGitRepo();
      let settle: (v: boolean) => void = () => {};

      mockExists.mockReturnValue(new Promise((resolve) => {
        settle = resolve;
      }));
      value.spec.clientSecretName = 'git-creds';

      value.metadata.namespace = 'team-a';
      await wrapper.vm.$nextTick();

      const [first] = sortBy((wrapper.vm as any)[BEFORE_SAVE_HOOKS], ['priority', 'name']);

      expect(first.name).toBe('workspaceChange');

      const waiting = first.fn();

      await Promise.resolve();
      expect(value.spec.clientSecretName).toBe('git-creds');

      settle(false);
      await waiting;

      expect(value.spec.clientSecretName).toBeUndefined();
    });

    it('finishes one change before starting the next, so a slow first one does not undo the second', async() => {
      const { wrapper, value } = mountGitRepo({ spec: { helmSecretName: 'helm-creds' } });
      let release: () => void = () => {};

      mockExists.mockImplementation((store, type, workspace) => Promise.resolve(workspace === 'team-a'));
      mockRetarget.mockImplementationOnce((store, targets) => new Promise((resolve) => {
        release = () => resolve({
          targets, removedClusters: [], removedClusterGroups: []
        });
      }));

      value.metadata.namespace = 'fleet-local';
      await wrapper.vm.$nextTick();
      await flushPromises();
      value.metadata.namespace = 'team-a';
      await wrapper.vm.$nextTick();
      await flushPromises();
      release();
      await (wrapper.vm as any).workspaceChange;
      await flushPromises();

      expect(value.spec.helmSecretName).toBe('helm-creds');
      expect((wrapper.vm as any).workspaceNotice).toBe('');
    });

    it('skips a change whose workspace was changed again before its turn', async() => {
      const { wrapper, value } = mountGitRepo();
      let release: () => void = () => {};

      mockRetarget.mockImplementationOnce((store, targets) => new Promise((resolve) => {
        release = () => resolve({
          targets, removedClusters: [], removedClusterGroups: []
        });
      }));

      for (const workspace of ['fleet-local', 'team-a', 'team-b']) {
        value.metadata.namespace = workspace;
        await wrapper.vm.$nextTick();
        await flushPromises();
      }
      release();
      await (wrapper.vm as any).workspaceChange;
      await flushPromises();

      expect(mockRetarget.mock.calls.map(([, , workspace]) => workspace)).toStrictEqual(['fleet-local', 'team-b']);
      expect((wrapper.vm as any).movingWorkspace).toBe(false);
    });

    it('takes the sections off the page until the move is done, then mounts them on its result', async() => {
      const { wrapper, value } = mountGitRepo({ spec: { clientSecretName: 'git-creds' } });
      let settle: (v: boolean) => void = () => {};

      mockExists.mockReturnValue(new Promise((resolve) => {
        settle = resolve;
      }));

      value.metadata.namespace = 'team-a';
      await wrapper.vm.$nextTick();

      expect(wrapper.find('[data-testid="gitrepo-moving-workspace"]').exists()).toBe(true);
      expect(wrapper.findComponent(FleetTargetSection).exists()).toBe(false);

      settle(true);
      await (wrapper.vm as any).workspaceChange;
      await flushPromises();

      expect(wrapper.find('[data-testid="gitrepo-moving-workspace"]').exists()).toBe(false);
      expect(wrapper.findComponent(FleetTargetSection).exists()).toBe(true);
    });

    // On load the Helm picker sends an empty secret name for a secret still to be created, which must not hide the regex
    it('keeps the Helm repo URL regex of a secret created in the form when the sections come back', async() => {
      const regex = 'https://charts.example.com/.*';
      const store = createStore();
      const { wrapper, value } = mountGitRepo({
        spec:  { helmRepoURLRegex: regex },
        store: { ...store, getters: { ...store.getters, 'management/schemaFor': () => undefined } },
        stubs: {
          GitRepoSourceSection: true, FleetTargetSection: true, RcSection: { template: '<div><slot /></div>' }
        },
      });

      wrapper.vm.updateCachedAuthVal({
        selected: AUTH_TYPE._BASIC, publicKey: 'user', privateKey: 'pass'
      }, 'helmSecretName');
      await move(wrapper, value, 'team-a');
      await flushPromises();

      const picker = wrapper.findAllComponents({ name: 'SelectOrCreateAuthSecret' }).find((c) => c.attributes('data-testid') === 'gitrepo-helm-auth')!;

      await (picker.vm.$options as { fetch: () => Promise<void> }).fetch.call(picker.vm);
      await flushPromises();

      expect(value.spec.helmRepoURLRegex).toBe(regex);
      expect(wrapper.find('[data-testid="gitrepo-helm-repo-url-regex"]').exists()).toBe(true);
    });

    it('keeps the Advanced section open when the sections come back', async() => {
      const { wrapper, value } = mountGitRepo();

      wrapper.findComponent(GitRepoAdvancedSection).vm.$emit('update:expanded', true);
      await move(wrapper, value, 'team-a');
      await flushPromises();

      expect(wrapper.findComponent(GitRepoAdvancedSection).props('expanded')).toBe(true);
    });

    // The pickers reset themselves on a namespace change; mounted during the move, they undid it
    it('shows the targets the move kept, and a change to them keeps a removed cluster out', async() => {
      mockRetarget.mockImplementation((store, targets) => Promise.resolve({
        targets: (targets || []).filter((target: any) => !target.clusterName), removedClusters: ['c-1'], removedClusterGroups: []
      }));
      const { wrapper, value } = mountGitRepo({
        mode:     _CREATE,
        realMode: _CLONE,
        spec:     { targets: [{ clusterName: 'c-1' }, { clusterSelector: { matchLabels: { env: 'dev' } } }] },
        stubs:    {
          GitRepoSourceSection:   true,
          GitRepoAdvancedSection: true,
          RadioGroup:             true,
          ClusterSelectionFields: true,
          TargetsList:            true,
          RcSection:              { template: '<div><slot /></div>' },
        },
      });

      await flushPromises();
      expect((wrapper.findComponent({ name: 'FleetClusterTargets' }).vm as any).selectedClusters).toStrictEqual(['c-1']);

      await move(wrapper, value, 'team-a');
      await flushPromises();

      const picker = wrapper.findComponent({ name: 'FleetClusterTargets' }).vm as any;

      expect(value.spec.targets).toStrictEqual([{ clusterSelector: { matchLabels: { env: 'dev' } } }]);
      expect(picker.selectedClusters).toStrictEqual([]);

      picker.selectClusterGroups(['g-1']);
      await flushPromises();

      expect(value.spec.targets.some((target: any) => target.clusterName === 'c-1')).toBe(false);
    });
  });

  it('keeps Save off while the sections are off the page', async() => {
    const { wrapper, value } = mountGitRepo({ spec: { branch: 'main' } });
    let settle: (v: boolean) => void = () => {};

    await flushPromises();
    mockExists.mockReturnValue(new Promise((resolve) => {
      settle = resolve;
    }));
    value.spec.clientSecretName = 'git-creds';

    value.metadata.namespace = 'team-a';
    await wrapper.vm.$nextTick();
    expect((wrapper.vm as any).validationPassed).toBe(false);

    settle(true);
    await (wrapper.vm as any).workspaceChange;
    await flushPromises();
    expect((wrapper.vm as any).validationPassed).toBe(true);
  });

  it('brings the sections back when the move fails, and the save fails with it', async() => {
    const { wrapper, value } = mountGitRepo();

    mockRetarget.mockRejectedValue(new Error('no clusters'));
    value.metadata.namespace = 'team-a';
    await wrapper.vm.$nextTick();
    await flushPromises();

    expect(wrapper.findComponent(FleetTargetSection).exists()).toBe(true);

    const [first] = sortBy((wrapper.vm as any)[BEFORE_SAVE_HOOKS], ['priority', 'name']);

    await expect(first.fn()).rejects.toThrow('no clusters');
  });

  describe('default OCI storage secret', () => {
    it('drops the one the old workspace filled in without listing it', async() => {
      const { wrapper, value } = mountGitRepo();

      wrapper.findComponent(GitRepoAdvancedSection).vm.$emit('oci-default', 'oci-default');
      value.spec.ociRegistrySecret = 'oci-default';
      mockExists.mockResolvedValue(false);

      await move(wrapper, value, 'team-a');

      expect(value.spec.ociRegistrySecret).toBeUndefined();
      expect((wrapper.vm as any).workspaceNotice).toBe('');
    });

    it('lists one the user picked when the new workspace lacks it', async() => {
      const { wrapper, value } = mountGitRepo({ spec: { ociRegistrySecret: 'my-oci' } });

      mockExists.mockResolvedValue(false);

      await move(wrapper, value, 'team-a');

      expect(value.spec.ociRegistrySecret).toBeUndefined();
      expect((wrapper.vm as any).workspaceNotice).toContain('my-oci');
    });
  });

  it('keeps Save off without a workspace', async() => {
    const { wrapper, value } = mountGitRepo({ spec: { branch: 'main' } });

    await flushPromises();
    expect((wrapper.vm as any).validationPassed).toBe(true);

    value.metadata.namespace = '';
    await wrapper.vm.$nextTick();

    expect((wrapper.vm as any).validationPassed).toBe(false);
  });

  describe('when going back to a workspace', () => {
    // git-creds and helm-creds live in fleet-default only, other-creds everywhere; c-1 is a fleet-default cluster
    const inWorkspace = (workspace: string, name: string) => name === 'other-creds' || workspace === 'fleet-default';

    beforeEach(() => {
      mockExists.mockImplementation((store, type, workspace, name) => Promise.resolve(inWorkspace(workspace, name)));
      mockRetarget.mockImplementation((store, targets, workspace) => {
        const kept = (targets || []).filter((t: any) => !t.clusterName || workspace === 'fleet-default');

        return Promise.resolve({
          targets:              kept.length ? kept : undefined,
          removedClusters:      (targets || []).filter((t: any) => t.clusterName && workspace !== 'fleet-default').map((t: any) => t.clusterName),
          removedClusterGroups: [],
        });
      });
    });

    const spec = {
      clientSecretName: 'git-creds',
      helmSecretName:   'helm-creds',
      helmRepoURLRegex: 'https://charts.example.com/.*',
      targets:          [{ clusterName: 'c-1' }, { clusterSelector: { matchLabels: { env: 'dev' } } }],
    };

    it('brings back what was dropped when the workspace it came from is picked again', async() => {
      const { wrapper, value } = mountGitRepo({ spec: { ...spec, targets: [...spec.targets] } });

      await move(wrapper, value, 'team-a');

      expect(value.spec.clientSecretName).toBeUndefined();
      expect(value.spec.targets).toStrictEqual([{ clusterSelector: { matchLabels: { env: 'dev' } } }]);
      expect(wrapper.vm.workspaceNotice).not.toBe('');

      await move(wrapper, value, 'fleet-default');

      expect(value.spec.clientSecretName).toBe('git-creds');
      expect(value.spec.helmSecretName).toBe('helm-creds');
      expect(value.spec.helmRepoURLRegex).toBe('https://charts.example.com/.*');
      expect(value.spec.targets).toStrictEqual(spec.targets);
      expect(wrapper.vm.workspaceNotice).toBe('');
    });

    it('brings them back after passing through several workspaces', async() => {
      const { wrapper, value } = mountGitRepo({ spec: { ...spec, targets: [...spec.targets] } });

      await move(wrapper, value, 'team-a');
      await move(wrapper, value, 'fleet-local');
      await move(wrapper, value, 'fleet-default');

      expect(value.spec.clientSecretName).toBe('git-creds');
      expect(value.spec.targets).toStrictEqual(spec.targets);
    });

    it('replaces the credential the Policy filled in on the way with the original one', async() => {
      mockPolicyDefaults.mockImplementation((store, namespace) => Promise.resolve({ clientSecretName: namespace === 'team-a' ? 'other-creds' : '', helmSecretName: '' }));

      const { wrapper, value } = mountGitRepo({ spec: { clientSecretName: 'git-creds' } });

      await move(wrapper, value, 'team-a');
      expect(value.spec.clientSecretName).toBe('other-creds');

      await move(wrapper, value, 'fleet-default');
      expect(value.spec.clientSecretName).toBe('git-creds');
    });

    it('keeps what the user picked in between', async() => {
      const { wrapper, value } = mountGitRepo({ spec: { clientSecretName: 'git-creds' } });

      await move(wrapper, value, 'team-a');
      value.spec.clientSecretName = 'other-creds';
      await move(wrapper, value, 'fleet-default');

      expect(value.spec.clientSecretName).toBe('other-creds');
    });

    it('still lists what is missing when the user changed it in between', async() => {
      const { wrapper, value } = mountGitRepo({ spec: { clientSecretName: 'git-creds' } });

      await move(wrapper, value, 'fleet-local');
      value.spec.clientSecretName = 'helm-creds';
      await move(wrapper, value, 'team-a');

      expect(value.spec.clientSecretName).toBeUndefined();
      expect(wrapper.vm.workspaceNotice).toContain('fleet.workspaces.moved.secret:{\\"name\\":\\"helm-creds\\"}');
    });
  });

  it('does not touch the resource when the workspace of an existing one is shown', async() => {
    const { wrapper, value } = mountGitRepo({ mode: _EDIT, spec: { clientSecretName: 'git-creds' } });

    value.metadata.namespace = 'team-a';
    await wrapper.vm.$nextTick();

    expect(wrapper.vm.workspaceChange).toBeNull();
    expect(value.spec.clientSecretName).toBe('git-creds');
  });

  describe('header workspace', () => {
    it('follows the header while the user has not picked another workspace', async() => {
      const { wrapper, value } = mountGitRepo();

      followHeader(wrapper, 'team-a', 'fleet-default');

      expect(value.metadata.namespace).toBe('team-a');
    });

    it('stops following the header once the user picked a workspace in the form', async() => {
      const { wrapper, value } = mountGitRepo({ namespace: 'fleet-local' });

      followHeader(wrapper, 'team-a', 'fleet-default');

      expect(value.metadata.namespace).toBe('fleet-local');
    });

    it('follows the header when the form holds no known workspace', async() => {
      const { wrapper, value } = mountGitRepo({ namespace: 'default' });

      followHeader(wrapper, 'team-a', 'fleet-default');

      expect(value.metadata.namespace).toBe('team-a');
    });

    it('moves to the workspace the new resource was saved in', async() => {
      const { wrapper, value, store } = mountGitRepo();

      value.metadata.namespace = 'team-a';
      await wrapper.vm.applyHooks(AFTER_SAVE_HOOKS);

      expect(store.commit).toHaveBeenCalledWith('updateWorkspace', { value: 'team-a', getters: store.getters });
    });

    it.each([_EDIT, _VIEW])('moves to the workspace of the resource opened in %p mode', (mode) => {
      const store = createStore('fleet-local');

      mountGitRepo({ mode, store });

      expect(store.commit).toHaveBeenCalledWith('updateWorkspace', { value: 'fleet-default', getters: store.getters });
    });

    it('stays where it is when a clone is cancelled', () => {
      const store = createStore('fleet-local');

      mountGitRepo({ realMode: 'clone', store });

      expect(store.commit).not.toHaveBeenCalled();
    });
  });
});

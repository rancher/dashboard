import { shallowMount, RouterLinkStub } from '@vue/test-utils';
import EditWorkspace from '@shell/edit/management.cattle.io.fleetworkspace.vue';
import FleetMigrationGuideLink from '@shell/components/fleet/FleetMigrationGuideLink.vue';
import { NAME as FLEET_NAME } from '@shell/config/product/fleet';
import { WORKSPACES } from '@shell/store/prefs';

describe('edit: management.cattle.io.fleetworkspace', () => {
  const mockValue = {
    metadata:               { name: 'fleet-default', annotations: {} },
    spec:                   {},
    save:                   jest.fn(),
    waitForWorkspaceSchema: jest.fn(() => Promise.resolve()),
  };

  const store = {
    dispatch: jest.fn(() => Promise.resolve([])),
    commit:   jest.fn(),
    getters:  {
      'i18n/t':               (key: string) => key,
      'i18n/exists':          () => true,
      'management/schemaFor': () => null,
      'type-map/optionsFor':  () => ({}),
      'prefs/get':            () => undefined,
      currentProduct:         { name: FLEET_NAME },
    },
    state: { allWorkspaces: [] },
  };

  const createWrapper = () => shallowMount(EditWorkspace, {
    props:  { value: mockValue, mode: 'create' },
    global: {
      mocks: {
        $store: store, $route: { params: {} }, $router: { push: jest.fn() }, $fetchState: { pending: false }
      },
      renderStubDefaultSlot: true,
    },
  });

  beforeEach(() => jest.clearAllMocks());

  it('selects and saves the new workspace in the header once it is created', async() => {
    const wrapper = createWrapper();
    const buttonCb = jest.fn();

    jest.spyOn(wrapper.vm as any, 'done').mockImplementation(() => {});
    await (wrapper.vm as any).saveAll(buttonCb);

    expect(store.commit).toHaveBeenCalledWith('updateWorkspace', { value: ['fleet-default'], getters: store.getters });
    expect(store.dispatch).toHaveBeenCalledWith('prefs/set', { key: WORKSPACES, value: ['fleet-default'] });
    expect(buttonCb).toHaveBeenCalledWith(true);
  });

  it('renders the GitRepoRestriction deprecation banner on the allowed target namespaces tab', () => {
    const wrapper = createWrapper();
    const banner = wrapper.find('[data-testid="fleet-workspace-restriction-deprecation-banner"]');

    expect(banner.exists()).toBe(true);
    // The i18n mock returns the key, so this pins the banner to the target-namespaces specific copy.
    expect(banner.text()).toContain('fleet.restrictions.deprecationWarningTargetNamespaces');
  });

  it('links the migration guide from the deprecation banner', () => {
    const link = createWrapper().findComponent(FleetMigrationGuideLink);

    expect(link.exists()).toBe(true);
    expect(link.attributes('data-testid')).toStrictEqual('fleet-workspace-restriction-migration-guide');
  });

  it('links an existing restriction with a router link that keyboard users can reach', async() => {
    const detailLocation = { name: 'c-cluster-product-resource-id', params: { id: 'fleet-default' } };
    const wrapper = shallowMount(EditWorkspace, {
      props:  { value: mockValue, mode: 'edit' },
      global: {
        mocks: {
          $store: store, $route: { params: {} }, $router: { push: jest.fn() }, $fetchState: { pending: false }
        },
        renderStubDefaultSlot: true,
        stubs:                 { RouterLink: RouterLinkStub },
      },
    });

    await wrapper.setData({ workSpaceRestriction: { allowedTargetNamespaces: ['team-a'], detailLocation } });

    const link = wrapper.find('[data-testid="fleet-workspace-restriction-detail-link"]');

    expect(link.findComponent(RouterLinkStub).props('to')).toStrictEqual(detailLocation);
  });
});

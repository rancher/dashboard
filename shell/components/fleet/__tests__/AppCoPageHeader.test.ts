import { shallowMount } from '@vue/test-utils';
import AppCoPageHeader from '@shell/components/fleet/AppCoPageHeader.vue';
import { RcButton } from '@components/RcButton';

let mockStore: { getters: Record<string, unknown>, dispatch?: jest.Mock };

jest.mock('vuex', () => ({ ...jest.requireActual('vuex'), useStore: () => mockStore }));

const WORKSPACE = '[data-testid="appco-header-workspace"]';

const createWrapper = (props: Record<string, unknown>) => {
  mockStore = { getters: { 'i18n/t': (key: string) => key } };

  return shallowMount(AppCoPageHeader, {
    props,
    global: { stubs: { Masthead: { template: '<div><slot name="createButton" /></div>' } } },
  });
};

describe('component: AppCoPageHeader', () => {
  it('should show the workspace next to the access token', () => {
    const wrapper = createWrapper({
      showSecretInfo: true, secretLabel: 'me@example.com', workspace: 'team-a'
    });

    expect(wrapper.find(`${ WORKSPACE } .secret-value`).text()).toBe('team-a');
    expect(wrapper.find('[data-testid="appco-header-edit-credentials"]').exists()).toBe(true);
  });

  it('should show the workspace when the user of the access token is not known', () => {
    const wrapper = createWrapper({ showSecretInfo: true, workspace: 'team-a' });

    expect(wrapper.find(WORKSPACE).exists()).toBe(true);
  });

  it.each([
    ['no workspace is given', { showSecretInfo: true, secretLabel: 'me@example.com' }],
    ['the page does not show the access token', { workspace: 'team-a' }],
  ])('should not show a workspace when %s', (_, props) => {
    expect(createWrapper(props).find(WORKSPACE).exists()).toBe(false);
  });

  it('should ask to edit the credentials from an outline button', async() => {
    const wrapper = createWrapper({ showSecretInfo: true, secretLabel: 'me@example.com' });
    const button = wrapper.findComponent<typeof RcButton>('[data-testid="appco-header-edit-credentials"]');

    await button.trigger('click');

    expect(button.props('variant')).toBe('outline');
    expect(wrapper.emitted('edit-credentials')).toHaveLength(1);
  });
});

import { shallowMount } from '@vue/test-utils';
import WhatsNewCard from '@shell/components/ReleaseWelcome/WhatsNewCard.vue';

const RELEASE_NOTES_URL = 'https://github.com/rancher/rancher/releases/tag/v2.16.0';

jest.mock('vuex', () => ({ ...jest.requireActual('vuex'), useStore: () => ({ getters: { releaseNotesUrl: 'https://github.com/rancher/rancher/releases/tag/v2.16.0' } }) }));
jest.mock('@shell/composables/useI18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const REMOTE_FEATURES = [
  {
    id: 'remote', title: 'Remote title', description: 'Remote description'
  },
  {
    id: 'second', title: 'Second title', description: 'Second description'
  },
];

const translate = (key: string, args?: any) => (args?.version ? `${ key } ${ args.version }` : key);

const createWrapper = (features?: any[], t = translate) => shallowMount(WhatsNewCard, {
  props:  { version: '2.16', features },
  global: {
    mocks: { t },
    // Render the badge slot, the version sits inside it
    stubs: { RcStatusBadge: { template: '<span><slot /></span>' } },
  },
});

describe('component: WhatsNewCard', () => {
  it('should show the release version', () => {
    const wrapper = createWrapper();

    expect(wrapper.find('[data-testid="release-welcome-version"]').text()).toStrictEqual('releaseWelcome.whatsNew.version 2.16');
  });

  it('should link the release notes', () => {
    const wrapper = createWrapper();

    expect(wrapper.find('[data-testid="release-welcome-release-notes"]').attributes('href')).toStrictEqual(RELEASE_NOTES_URL);
  });

  it('should open the release notes in a new tab', () => {
    const wrapper = createWrapper();
    const link = wrapper.find('[data-testid="release-welcome-release-notes"]');

    expect([link.attributes('target'), link.attributes('rel')]).toStrictEqual(['_blank', 'noopener noreferrer nofollow']);
  });

  it('should name the section after its title', () => {
    const wrapper = createWrapper();

    expect(wrapper.find('section').attributes('aria-labelledby')).toStrictEqual(wrapper.find('h3').attributes('id'));
  });

  describe('without features from dynamic content', () => {
    it('should show the message about the release notes', () => {
      const wrapper = createWrapper();

      expect(wrapper.find('[data-testid="release-welcome-whats-new-message"]').text()).toStrictEqual('releaseWelcome.whatsNew.message');
    });

    it('should not escape the apostrophe of the message', () => {
      const t = jest.fn(translate);

      createWrapper(undefined, t);

      expect(t).toHaveBeenCalledWith('releaseWelcome.whatsNew.message', {}, true);
    });

    it('should not list any features', () => {
      const wrapper = createWrapper();

      expect(wrapper.find('ul').exists()).toStrictEqual(false);
    });
  });

  describe('with features from dynamic content', () => {
    it('should list every feature', () => {
      const wrapper = createWrapper(REMOTE_FEATURES);
      const ids = wrapper.findAll('li').map((li) => li.attributes('data-testid'));

      expect(ids).toStrictEqual(['release-welcome-feature-remote', 'release-welcome-feature-second']);
    });

    it('should not show the message about the release notes', () => {
      const wrapper = createWrapper(REMOTE_FEATURES);

      expect(wrapper.find('[data-testid="release-welcome-whats-new-message"]').exists()).toStrictEqual(false);
    });

    it('should show the title and description of each feature', () => {
      const wrapper = createWrapper(REMOTE_FEATURES);

      expect(wrapper.find('[data-testid="release-welcome-feature-remote"]').text()).toStrictEqual('Remote titleRemote description');
    });

    it('should hide the card when there are no features', () => {
      const wrapper = createWrapper([]);

      expect(wrapper.find('[data-testid="release-welcome-whats-new"]').exists()).toStrictEqual(false);
    });
  });

  it('should mark the release notes as an external link', () => {
    const wrapper = createWrapper();

    expect(wrapper.find('[data-testid="release-welcome-release-notes"] .icon-external-link').attributes('aria-hidden')).toStrictEqual('true');
  });
});

import { flushPromises, shallowMount } from '@vue/test-utils';
import ReleaseWelcomeDialog from '@shell/dialog/ReleaseWelcomeDialog.vue';
import PrimePromoCard from '@shell/components/ReleaseWelcome/PrimePromoCard.vue';
import PrimeRegistrationCard from '@shell/components/ReleaseWelcome/PrimeRegistrationCard.vue';
import WhatsNewCard from '@shell/components/ReleaseWelcome/WhatsNewCard.vue';
import { setVersionData } from '@shell/config/version';
import { REGISTRATION_ROUTE } from '@shell/config/release-welcome';
import { SCC } from '@shell/store/features';
import { fetchFirstRunContent } from '@shell/utils/dynamic-content/first-run';
import { markReleaseNotesRead } from '@shell/utils/release-notes';

let mockStore: any;

jest.mock('vuex', () => ({ ...jest.requireActual('vuex'), useStore: () => mockStore }));
jest.mock('@shell/composables/useI18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('@shell/utils/dynamic-content/first-run', () => ({ fetchFirstRunContent: jest.fn() }));
jest.mock('@shell/utils/release-notes', () => ({ markReleaseNotesRead: jest.fn() }));

const mockFetchFirstRunContent = fetchFirstRunContent as jest.Mock;

const RouterLinkStub = {
  name: 'RouterLink', props: ['to'], template: '<a><slot /></a>'
};

// Renders the title, the body and the actions, its attributes land on the root like on the dialog element
const RcModalStub = {
  name: 'RcModal', props: ['show', 'size'], template: '<div><div class="title"><slot name="title" /></div><slot /><slot name="actions" /></div>'
};

const PROMO = {
  title: 'Go Prime', description: 'Remote promotion', products: ['Remote product'], cta: { action: 'Explore', link: 'https://www.suse.com' }
};
const REGISTRATION = {
  title: 'Register', description: 'Remote card', benefits: [{ text: 'Remote benefit' }], cta: { action: 'Open', link: 'https://scc.suse.com' }
};
const FEATURES = [{
  id: 'remote', title: 'Remote title', description: 'Remote description'
}];

const createStore = ({ admin = true, scc = true } = {}): any => ({
  $axios:   jest.fn(),
  dispatch: jest.fn(),
  getters:  {
    'management/schemaFor': () => ({ resourceMethods: admin ? ['PUT'] : ['GET'] }),
    'features/get':         (feature: string) => (feature === SCC ? scc : false),
  },
});

const mount = ({
  prime = false, admin = true, scc = true, version = 'v2.16.1'
} = {}) => {
  setVersionData({
    Version: version, RancherPrime: prime ? 'true' : 'false', GitCommit: ''
  });
  mockStore = createStore({ admin, scc });

  return shallowMount(ReleaseWelcomeDialog, {
    props:  { modal: { show: true, onClose: jest.fn() } },
    global: {
      mocks: { t: (key: string, args?: any) => (args?.version ? `${ key } ${ args.version }` : key) },
      stubs: { 'router-link': RouterLinkStub, RcModal: RcModalStub }
    }
  });
};

// Mounted, with the dynamic content loaded
const createWrapper = async(options = {}) => {
  const wrapper = mount(options);

  await flushPromises();

  return wrapper;
};

const byTestId = (wrapper: any, id: string) => wrapper.find(`[data-testid="${ id }"]`);

describe('component: ReleaseWelcomeDialog', () => {
  beforeEach(() => {
    mockFetchFirstRunContent.mockReset();
    (markReleaseNotesRead as jest.Mock).mockClear();
    mockFetchFirstRunContent.mockResolvedValue({});
  });

  afterEach(() => {
    setVersionData({
      Version: '', RancherPrime: 'false', GitCommit: ''
    });
  });

  it.each([
    [false],
    [true],
  ])('should welcome the vendor, Prime %p', async(prime) => {
    const wrapper = await createWrapper({ prime });

    expect(byTestId(wrapper, 'release-welcome-title').text()).toStrictEqual('releaseWelcome.title');
  });

  it('should name the modal after its title', async() => {
    const wrapper = await createWrapper();
    const heading = wrapper.find('.title h2');

    expect(heading.text()).toStrictEqual('releaseWelcome.title');
    expect(byTestId(wrapper, 'release-welcome-title').attributes('aria-hidden')).toStrictEqual('true');
  });

  it('should open the modal from the ModalManager state', async() => {
    const wrapper = await createWrapper();

    expect(wrapper.findComponent(RcModalStub).props('show')).toStrictEqual(true);
  });

  it.each([
    [false],
    [true],
  ])('should not name the version in the subtitle, Prime %p', async(prime) => {
    const wrapper = await createWrapper({ prime });

    expect(byTestId(wrapper, 'release-welcome-subtitle').text()).not.toContain('2.16');
  });

  describe('loading', () => {
    it('should show the spinner while the dynamic content loads', () => {
      mockFetchFirstRunContent.mockReturnValue(new Promise(() => {}));
      const wrapper = mount();

      expect(byTestId(wrapper, 'release-welcome-loading').exists()).toStrictEqual(true);
    });

    it.each([
      ['Community', { prime: false }, true],
      ['a Prime admin', { prime: true }, true],
      ['a Prime user who is not admin', { prime: true, admin: false }, false],
    ])('should show a spinner for each card %s gets', (_, options, sideCard) => {
      mockFetchFirstRunContent.mockReturnValue(new Promise(() => {}));
      const wrapper = mount(options);

      expect([
        byTestId(wrapper, 'release-welcome-loading-whats-new').exists(),
        byTestId(wrapper, 'release-welcome-loading-side').exists(),
      ]).toStrictEqual([true, sideCard]);
    });

    it('should not show the cards while the dynamic content loads', () => {
      mockFetchFirstRunContent.mockReturnValue(new Promise(() => {}));
      const wrapper = mount();

      expect(wrapper.findComponent(WhatsNewCard).exists()).toStrictEqual(false);
    });

    it('should show the cards once the dynamic content is loaded', async() => {
      const wrapper = await createWrapper();

      expect(byTestId(wrapper, 'release-welcome-loading').exists()).toStrictEqual(false);
      expect(wrapper.findComponent(WhatsNewCard).exists()).toStrictEqual(true);
    });

    it('should fetch the dynamic content for the running minor version', async() => {
      await createWrapper();

      expect(mockFetchFirstRunContent).toHaveBeenCalledWith(mockStore.getters, mockStore.$axios, '2.16');
    });

    it('should show the built-in content without fetching when the version cannot be parsed', async() => {
      const wrapper = await createWrapper({ version: 'dev' });

      expect(mockFetchFirstRunContent).toHaveBeenCalledTimes(0);
      expect(wrapper.findComponent(WhatsNewCard).exists()).toStrictEqual(true);
    });
  });

  describe('cards height', () => {
    const PLACEHOLDERS = 548;

    const mockHeights = (cards: number) => {
      jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(PLACEHOLDERS);
      jest.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(Math.max(PLACEHOLDERS, cards));
      jest.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function(this: Element) {
        return this.getAttribute('data-testid') === 'release-welcome-cards' ? PLACEHOLDERS : cards;
      });
    };

    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it.each([
      ['shrink', 367],
      ['grow', 640],
    ])('should %s from the placeholders to the cards', async(_, height) => {
      mockHeights(height);
      const wrapper = await createWrapper();
      const cards = byTestId(wrapper, 'release-welcome-cards');

      expect(cards.element.style.height).toStrictEqual(`${ PLACEHOLDERS }px`);

      await nextFrame();

      expect(cards.element.style.height).toStrictEqual(`${ height }px`);
    });

    it('should not set a height when the cards are as tall as the placeholders', async() => {
      mockHeights(PLACEHOLDERS);
      const wrapper = await createWrapper();

      expect(byTestId(wrapper, 'release-welcome-cards').element.style.height).toStrictEqual('');
    });
  });

  it.each([
    ['the minor version on Community', false, '2.16'],
    ['the patch version on Prime', true, '2.16.1'],
  ])('should show %s in the what\'s new badge', async(_, prime, expected) => {
    const wrapper = await createWrapper({ prime });

    expect(wrapper.findComponent(WhatsNewCard).props('version')).toStrictEqual(expected);
  });

  it('should pass the features from dynamic content to the what\'s new card', async() => {
    mockFetchFirstRunContent.mockResolvedValue({ features: FEATURES });
    const wrapper = await createWrapper();

    expect(wrapper.findComponent(WhatsNewCard).props('features')).toStrictEqual(FEATURES);
  });

  it('should not pass features to the what\'s new card without dynamic content', async() => {
    const wrapper = await createWrapper();

    expect(wrapper.findComponent(WhatsNewCard).props('features')).toBeUndefined();
  });

  describe('community', () => {
    it('should promote Prime', async() => {
      const wrapper = await createWrapper();

      expect(wrapper.findComponent(PrimePromoCard).exists()).toStrictEqual(true);
    });

    it('should pass the promotion from dynamic content to the Prime card', async() => {
      mockFetchFirstRunContent.mockResolvedValue({ primePromo: PROMO });
      const wrapper = await createWrapper();

      expect(wrapper.findComponent(PrimePromoCard).props('promo')).toStrictEqual(PROMO);
    });

    it('should leave the built-in promotion to the Prime card without dynamic content', async() => {
      const wrapper = await createWrapper();

      expect(wrapper.findComponent(PrimePromoCard).props('promo')).toBeUndefined();
    });

    it('should not show the registration card', async() => {
      const wrapper = await createWrapper();

      expect(wrapper.findComponent(PrimeRegistrationCard).exists()).toStrictEqual(false);
    });

    it('should not link the registration page', async() => {
      const wrapper = await createWrapper();

      expect(byTestId(wrapper, 'release-welcome-registration-page').exists()).toStrictEqual(false);
    });
  });

  describe('prime', () => {
    it('should not promote Prime', async() => {
      const wrapper = await createWrapper({ prime: true });

      expect(wrapper.findComponent(PrimePromoCard).exists()).toStrictEqual(false);
    });

    it('should show the registration card to admins', async() => {
      const wrapper = await createWrapper({ prime: true });

      expect(wrapper.findComponent(PrimeRegistrationCard).exists()).toStrictEqual(true);
    });

    it('should pass the registration card from dynamic content', async() => {
      mockFetchFirstRunContent.mockResolvedValue({ registration: REGISTRATION });
      const wrapper = await createWrapper({ prime: true });

      expect(wrapper.findComponent(PrimeRegistrationCard).props('registration')).toStrictEqual(REGISTRATION);
    });

    it('should leave the built-in registration card without dynamic content', async() => {
      const wrapper = await createWrapper({ prime: true });

      expect(wrapper.findComponent(PrimeRegistrationCard).props('registration')).toBeUndefined();
    });

    it('should link the registration page for admins', async() => {
      const wrapper = await createWrapper({ prime: true });

      expect(byTestId(wrapper, 'release-welcome-registration-page').exists()).toStrictEqual(true);
    });

    it.each([
      ['a user who is not admin', { admin: false, scc: true }],
      ['the SCC feature disabled', { admin: true, scc: false }],
    ])('should not show the registration card to %s', async(_, access) => {
      const wrapper = await createWrapper({ prime: true, ...access });

      expect(wrapper.findComponent(PrimeRegistrationCard).exists()).toStrictEqual(false);
    });

    it.each([
      ['a user who is not admin', { admin: false, scc: true }],
      ['the SCC feature disabled', { admin: true, scc: false }],
    ])('should not link the registration page for %s', async(_, access) => {
      const wrapper = await createWrapper({ prime: true, ...access });

      expect(byTestId(wrapper, 'release-welcome-registration-page').exists()).toStrictEqual(false);
    });

    it('should link the registration page route', async() => {
      const wrapper = await createWrapper({ prime: true });

      expect(wrapper.findComponent(RouterLinkStub).props('to')).toStrictEqual(REGISTRATION_ROUTE);
    });

    it('should close and mark the release notes as read when the registration page link is followed', async() => {
      const wrapper = await createWrapper({ prime: true });

      await byTestId(wrapper, 'release-welcome-registration-page').trigger('click');

      expect(markReleaseNotesRead).toHaveBeenCalledWith(mockStore.dispatch, mockStore.getters);
      expect(wrapper.props('modal').onClose).toHaveBeenCalledWith();
    });
  });

  it('should close and mark the release notes as read immediately with the close button', async() => {
    const wrapper = await createWrapper();

    await byTestId(wrapper, 'release-welcome-close').trigger('click');

    expect(markReleaseNotesRead).toHaveBeenCalledWith(mockStore.dispatch, mockStore.getters);
    expect(wrapper.props('modal').onClose).toHaveBeenCalledWith();

    wrapper.unmount();

    expect(markReleaseNotesRead).toHaveBeenCalledTimes(1);
  });

  it('should close and mark the release notes as read when the modal emits close', async() => {
    const wrapper = await createWrapper();

    wrapper.findComponent(RcModalStub).vm.$emit('close');

    expect(markReleaseNotesRead).toHaveBeenCalledWith(mockStore.dispatch, mockStore.getters);
    expect(wrapper.props('modal').onClose).toHaveBeenCalledWith();

    wrapper.unmount();

    expect(markReleaseNotesRead).toHaveBeenCalledTimes(1);
  });

  it('should open with the focus on the close button', async() => {
    const wrapper = await createWrapper();

    expect(byTestId(wrapper, 'release-welcome-close').attributes()).toHaveProperty('autofocus');
  });

  it('should mark the release notes as read when it unmounts without an explicit close', async() => {
    const wrapper = await createWrapper();

    expect(markReleaseNotesRead).toHaveBeenCalledTimes(0);

    wrapper.unmount();

    expect(markReleaseNotesRead).toHaveBeenCalledWith(mockStore.dispatch, mockStore.getters);
  });
});

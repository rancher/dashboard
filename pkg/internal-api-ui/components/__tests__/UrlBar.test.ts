import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import ClusterSwitcher from '../ClusterSwitcher.vue';
import UrlBar from '../UrlBar.vue';

// `jest.setup.js` mocks `useI18n`, which translates a key to `%key%`
const store = createStore({ getters: { 'i18n/t': () => (key: string) => `%${ key }%` } });

// Clicks and the attributes (`disabled`, `aria-label`) reach the button
const RcButton = { template: '<button><slot /></button>' };

const mounted: ReturnType<typeof shallowMount>[] = [];

const mountBar = (props: {
  url: string, canGoBack?: boolean, canGoForward?: boolean, history?: string[], at?: number, hideClusterSwitcher?: boolean
}) => {
  // Attached, so `v-show` and the options' ids are in the document
  const wrapper = shallowMount(UrlBar, {
    props,
    attachTo: document.body,
    global:   { plugins: [store], stubs: { RcButton } },
  });

  mounted.push(wrapper);

  return wrapper;
};

const input = (wrapper: ReturnType<typeof mountBar>) => wrapper.find('[data-testid="api-ui-url"]');
const error = (wrapper: ReturnType<typeof mountBar>) => wrapper.find('[data-testid="api-ui-url-error"]');
const list = (wrapper: ReturnType<typeof mountBar>) => wrapper.find('[data-testid="api-ui-url-history"]');
const entries = (wrapper: ReturnType<typeof mountBar>) => wrapper.findAll('[data-testid="api-ui-url-history-entry"]');
const entryUrls = (wrapper: ReturnType<typeof mountBar>) => entries(wrapper).map((entry) => entry.find('.entry-url').text());
const value = (wrapper: ReturnType<typeof mountBar>) => (input(wrapper).element as HTMLInputElement).value;

// Newest first: /v1/b (3, the current one), /v1/c (2), /v1/a (0)
const HISTORY = ['/v1/a', '/v1/b', '/v1/c', '/v1/b'];

describe('component: UrlBar', () => {
  afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount());
  });

  describe('input', () => {
    it('should show the url', () => {
      expect((input(mountBar({ url: '/v1/pods' })).element as HTMLInputElement).value).toStrictEqual('/v1/pods');
    });

    it('should follow a new url, replacing a typed draft', async() => {
      const wrapper = mountBar({ url: '/v1/pods' });

      await input(wrapper).setValue('/typed');
      await wrapper.setProps({ url: '/v3/clusters' });

      expect((input(wrapper).element as HTMLInputElement).value).toStrictEqual('/v3/clusters');
    });

    it('should clear the error on a new url', async() => {
      const wrapper = mountBar({ url: '/v1/pods' });

      await input(wrapper).setValue('/foo');
      await input(wrapper).trigger('keydown.enter');

      expect(error(wrapper).exists()).toStrictEqual(true);

      await wrapper.setProps({ url: '/v3/clusters' });

      expect(error(wrapper).exists()).toStrictEqual(false);
    });
  });

  describe('go', () => {
    it.each([
      ['/v1/pods', '/v1/pods'],
      [' /v3 ', '/v3'],
      ['https://other.example/v1/configmaps?x=1', '/v1/configmaps?x=1'],
      ['/k8s/clusters/c-1/v1/pods', '/k8s/clusters/c-1/v1/pods'],
    ])('should emit go for %s with %s on Enter', async(text, expected) => {
      const wrapper = mountBar({ url: '' });

      await input(wrapper).setValue(text);
      await input(wrapper).trigger('keydown.enter');

      expect(wrapper.emitted('go')).toStrictEqual([[expected]]);
    });

    it.each([
      ['/v1/pods', '/v1/pods'],
      [' /v3 ', '/v3'],
      ['https://other.example/v1/configmaps?x=1', '/v1/configmaps?x=1'],
      ['/k8s/clusters/c-1/v1/pods', '/k8s/clusters/c-1/v1/pods'],
    ])('should emit go for %s with %s on Go', async(text, expected) => {
      const wrapper = mountBar({ url: '' });

      await input(wrapper).setValue(text);
      await wrapper.find('[data-testid="api-ui-go"]').trigger('click');

      expect(wrapper.emitted('go')).toStrictEqual([[expected]]);
    });

    it('should emit go with an empty url for an empty input', async() => {
      const wrapper = mountBar({ url: '/v1/pods' });

      await input(wrapper).setValue('  ');
      await input(wrapper).trigger('keydown.enter');

      expect(wrapper.emitted('go')).toStrictEqual([['']]);
    });
  });

  describe('a refused url', () => {
    it.each([
      ['/foo'],
      ['/apis'],
      ['/v1/subscribe'],
      ['not a url'],
    ])('should emit nothing for %s', async(text) => {
      const wrapper = mountBar({ url: '' });

      await input(wrapper).setValue(text);
      await input(wrapper).trigger('keydown.enter');

      expect(wrapper.emitted('go')).toBeUndefined();
    });

    it('should show the error as an alert with the invalid text', async() => {
      const wrapper = mountBar({ url: '' });

      await input(wrapper).setValue('/foo');
      await input(wrapper).trigger('keydown.enter');

      expect(error(wrapper).attributes().role).toStrictEqual('alert');
      expect(error(wrapper).text()).toStrictEqual('%internalApiUi.urlBar.invalid%');
    });

    it('should mark the input invalid', async() => {
      const wrapper = mountBar({ url: '' });

      await input(wrapper).setValue('/foo');
      await input(wrapper).trigger('keydown.enter');

      expect(input(wrapper).attributes('aria-invalid')).toStrictEqual('true');
    });

    it('should keep the error while typing and clear it on the next good Go', async() => {
      const wrapper = mountBar({ url: '' });

      await input(wrapper).setValue('/foo');
      await input(wrapper).trigger('keydown.enter');
      await input(wrapper).setValue('/v1/pods');

      expect(error(wrapper).exists()).toStrictEqual(true);

      await input(wrapper).trigger('keydown.enter');

      expect(error(wrapper).exists()).toStrictEqual(false);
      expect(input(wrapper).attributes('aria-invalid')).toStrictEqual('false');
      expect(wrapper.emitted('go')).toStrictEqual([['/v1/pods']]);
    });
  });

  describe('escape', () => {
    it('should put the url back', async() => {
      const wrapper = mountBar({ url: '/v1/pods' });

      await input(wrapper).setValue('/typed');
      await input(wrapper).trigger('keydown.esc');

      expect((input(wrapper).element as HTMLInputElement).value).toStrictEqual('/v1/pods');
    });

    it('should clear the error', async() => {
      const wrapper = mountBar({ url: '/v1/pods' });

      await input(wrapper).setValue('/foo');
      await input(wrapper).trigger('keydown.enter');
      await input(wrapper).trigger('keydown.esc');

      expect(error(wrapper).exists()).toStrictEqual(false);
    });
  });

  describe('back and forward', () => {
    it.each([
      [true],
      [false],
    ])('should disable Back by canGoBack %s', (canGoBack) => {
      const wrapper = mountBar({
        url: '/v1/pods', canGoBack, canGoForward: !canGoBack
      });

      expect(wrapper.find('[data-testid="api-ui-back"]').attributes('disabled') !== undefined).toStrictEqual(!canGoBack);
    });

    it.each([
      [true],
      [false],
    ])('should disable Forward by canGoForward %s', (canGoForward) => {
      const wrapper = mountBar({
        url: '/v1/pods', canGoBack: !canGoForward, canGoForward
      });

      expect(wrapper.find('[data-testid="api-ui-forward"]').attributes('disabled') !== undefined).toStrictEqual(!canGoForward);
    });

    it('should label Back', () => {
      expect(mountBar({ url: '/v1/pods' }).find('[data-testid="api-ui-back"]').attributes('aria-label')).toStrictEqual('%internalApiUi.urlBar.back%');
    });

    it('should label Forward', () => {
      expect(mountBar({ url: '/v1/pods' }).find('[data-testid="api-ui-forward"]').attributes('aria-label')).toStrictEqual('%internalApiUi.urlBar.forward%');
    });

    it('should emit back on a Back click', async() => {
      const wrapper = mountBar({ url: '/v1/pods', canGoBack: true });

      await wrapper.find('[data-testid="api-ui-back"]').trigger('click');

      expect(wrapper.emitted('back')).toStrictEqual([[]]);
      expect(wrapper.emitted('forward')).toBeUndefined();
    });

    it('should emit forward on a Forward click', async() => {
      const wrapper = mountBar({ url: '/v1/pods', canGoForward: true });

      await wrapper.find('[data-testid="api-ui-forward"]').trigger('click');

      expect(wrapper.emitted('forward')).toStrictEqual([[]]);
      expect(wrapper.emitted('back')).toBeUndefined();
    });
  });

  describe('cluster switcher', () => {
    it('should give the switcher the url', () => {
      const wrapper = mountBar({ url: '/k8s/clusters/c-1/v1/pods' });

      expect(wrapper.findComponent(ClusterSwitcher).props('url')).toStrictEqual('/k8s/clusters/c-1/v1/pods');
    });

    it('should emit go with the url the switcher picks', () => {
      const wrapper = mountBar({ url: '/v1/pods' });

      wrapper.findComponent(ClusterSwitcher).vm.$emit('go', '/k8s/clusters/c-1/v1/pods');

      expect(wrapper.emitted('go')).toStrictEqual([['/k8s/clusters/c-1/v1/pods']]);
    });

    it('should show the switcher by default', () => {
      expect(mountBar({ url: '/v1/pods' }).findComponent(ClusterSwitcher).exists()).toStrictEqual(true);
    });

    it('should leave out the switcher with hideClusterSwitcher', () => {
      expect(mountBar({ url: '/v1/pods', hideClusterSwitcher: true }).findComponent(ClusterSwitcher).exists()).toStrictEqual(false);
    });
  });

  describe('history list', () => {
    const mountWithHistory = (props: { url?: string, history?: string[], at?: number } = {}) => mountBar({
      url: '/v1/b', history: HISTORY, at: 3, ...props
    });

    describe('combobox', () => {
      it('should make the input a combobox that offers a list', () => {
        const wrapper = mountWithHistory();

        expect(input(wrapper).attributes('role')).toStrictEqual('combobox');
        expect(input(wrapper).attributes('aria-autocomplete')).toStrictEqual('list');
      });

      it('should have the input control the listbox', () => {
        const wrapper = mountWithHistory();

        expect(list(wrapper).attributes('id')).toBeTruthy();
        expect(input(wrapper).attributes('aria-controls')).toStrictEqual(list(wrapper).attributes('id'));
      });

      it('should have the input collapsed, with no active option, while the list is closed', () => {
        const wrapper = mountWithHistory();

        expect(input(wrapper).attributes('aria-expanded')).toStrictEqual('false');
        expect(input(wrapper).attributes('aria-activedescendant')).toBeUndefined();
      });

      it('should have the input expanded, with no active option, once the list opens', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');

        expect(input(wrapper).attributes('aria-expanded')).toStrictEqual('true');
        expect(input(wrapper).attributes('aria-activedescendant')).toBeUndefined();
      });

      it('should point aria-activedescendant at the highlighted option', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');
        await input(wrapper).trigger('keydown.down');

        expect(input(wrapper).attributes('aria-activedescendant')).toStrictEqual(entries(wrapper)[0].attributes('id'));
      });

      it('should drop aria-activedescendant when the list closes', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');
        await input(wrapper).trigger('keydown.down');

        expect(input(wrapper).attributes('aria-activedescendant')).toBeDefined();

        await input(wrapper).trigger('blur');

        expect(input(wrapper).attributes('aria-activedescendant')).toBeUndefined();
      });

      it('should make the list a listbox labelled as the history', () => {
        const wrapper = mountWithHistory();

        expect(list(wrapper).attributes('role')).toStrictEqual('listbox');
        expect(list(wrapper).attributes('aria-label')).toStrictEqual('%internalApiUi.urlBar.history%');
      });

      it('should make each entry an option, selected only when highlighted', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');
        await input(wrapper).trigger('keydown.down');
        await input(wrapper).trigger('keydown.down');

        expect(entries(wrapper).map((entry) => entry.attributes('role'))).toStrictEqual(['option', 'option', 'option']);
        expect(entries(wrapper).map((entry) => entry.attributes('aria-selected'))).toStrictEqual(['false', 'true', 'false']);
      });
    });

    describe('entries', () => {
      it('should list each url once, newest first', () => {
        expect(entryUrls(mountWithHistory())).toStrictEqual(['/v1/b', '/v1/c', '/v1/a']);
      });

      it('should label an empty url as the introduction', () => {
        const wrapper = mountWithHistory({ history: ['', '/v1/a'], at: 1 });

        expect(entryUrls(wrapper)).toStrictEqual(['/v1/a', '%internalApiUi.intro.title%']);
      });

      it('should mark only the entry at the current place as current', () => {
        const wrapper = mountWithHistory();

        expect(entries(wrapper).map((entry) => entry.classes('current'))).toStrictEqual([true, false, false]);
      });

      it('should give only the current entry a checkmark', () => {
        const wrapper = mountWithHistory();
        const checkmarks = wrapper.findAll('rc-icon-stub');

        expect(checkmarks).toHaveLength(1);
        expect(entries(wrapper)[0].find('rc-icon-stub').attributes('type')).toStrictEqual('checkmark');
      });

      it('should name only the current entry as current to assistive tech, as the checkmark is hidden from it', () => {
        const wrapper = mountWithHistory();

        expect(entries(wrapper).map((entry) => entry.find('.sr-only').exists() ? entry.find('.sr-only').text() : null)).toStrictEqual(['%internalApiUi.urlBar.current%', null, null]);
      });

      it('should mark the url shown as current when the place is an earlier copy of it', () => {
        const wrapper = mountWithHistory({ url: '/v1/b', at: 1 });

        expect(entries(wrapper).map((entry) => entry.classes('current'))).toStrictEqual([true, false, false]);
      });

      it('should go nowhere for the url shown when the place is an earlier copy of it', async() => {
        const wrapper = mountWithHistory({ url: '/v1/b', at: 1 });

        await input(wrapper).trigger('click');
        await entries(wrapper)[0].trigger('click');

        expect(wrapper.emitted('goTo')).toBeUndefined();
      });
    });

    describe('opening', () => {
      it('should open on a click with more than one distinct url', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');

        expect(list(wrapper).isVisible()).toStrictEqual(true);
      });

      it('should open on ArrowDown with more than one distinct url, highlighting nothing yet', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('keydown.down');

        expect(list(wrapper).isVisible()).toStrictEqual(true);
        expect(entries(wrapper).map((entry) => entry.attributes('aria-selected'))).toStrictEqual(['false', 'false', 'false']);
      });

      it.each([
        ['click', 'click'],
        ['ArrowDown', 'keydown.down'],
      ])('should not open on %s with only one distinct url', async(_, event) => {
        const wrapper = mountWithHistory({ history: ['/v1/b', '/v1/b'], at: 1 });

        await input(wrapper).trigger(event);

        expect(list(wrapper).isVisible()).toStrictEqual(false);
        expect(input(wrapper).attributes('aria-expanded')).toStrictEqual('false');
      });

      it('should not open with no history', async() => {
        const wrapper = mountBar({ url: '/v1/b' });

        await input(wrapper).trigger('click');

        expect(list(wrapper).isVisible()).toStrictEqual(false);
      });

      it('should show every url when it opens, whatever is in the field', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');

        expect(entryUrls(wrapper)).toStrictEqual(['/v1/b', '/v1/c', '/v1/a']);
      });
    });

    describe('typing', () => {
      it('should narrow the list to the urls containing what is typed, ignoring case', async() => {
        const wrapper = mountWithHistory({ history: ['/v1/pods', '/v1/Nodes', '/v1/secrets'], at: 2 });

        await input(wrapper).setValue('NODE');

        expect(entryUrls(wrapper)).toStrictEqual(['/v1/Nodes']);
        expect(list(wrapper).isVisible()).toStrictEqual(true);
      });

      it('should hide the list when nothing matches', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).setValue('/nothing-like-this');

        expect(list(wrapper).isVisible()).toStrictEqual(false);
        expect(input(wrapper).attributes('aria-expanded')).toStrictEqual('false');
      });

      it('should clear the highlight when typing', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');
        await input(wrapper).trigger('keydown.down');
        await input(wrapper).setValue('/v1');

        expect(entries(wrapper).map((entry) => entry.attributes('aria-selected'))).toStrictEqual(['false', 'false', 'false']);
      });
    });

    describe('arrows', () => {
      const selected = (wrapper: ReturnType<typeof mountBar>) => entries(wrapper).map((entry) => entry.attributes('aria-selected') === 'true');

      it('should move the highlight down the list and stop at the last entry', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');

        for (let i = 0; i < 5; i++) {
          await input(wrapper).trigger('keydown.down');
        }

        expect(selected(wrapper)).toStrictEqual([false, false, true]);
      });

      it('should move the highlight up and stop before the first entry', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');
        await input(wrapper).trigger('keydown.down');
        await input(wrapper).trigger('keydown.down');
        await input(wrapper).trigger('keydown.up');

        expect(selected(wrapper)).toStrictEqual([true, false, false]);

        await input(wrapper).trigger('keydown.up');
        await input(wrapper).trigger('keydown.up');

        expect(selected(wrapper)).toStrictEqual([false, false, false]);
        expect(input(wrapper).attributes('aria-activedescendant')).toBeUndefined();
      });
    });

    describe('picking', () => {
      it('should go to the highlighted entry on Enter, and close the list', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');
        await input(wrapper).trigger('keydown.down');
        await input(wrapper).trigger('keydown.down');
        await input(wrapper).trigger('keydown.enter');

        expect(wrapper.emitted('goTo')).toStrictEqual([[2]]);
        expect(wrapper.emitted('go')).toBeUndefined();
        expect(list(wrapper).isVisible()).toStrictEqual(false);
      });

      it('should go to the typed url on Enter with no entry highlighted', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');
        await input(wrapper).setValue('/v1/c');
        await input(wrapper).trigger('keydown.enter');

        expect(wrapper.emitted('go')).toStrictEqual([['/v1/c']]);
        expect(wrapper.emitted('goTo')).toBeUndefined();
        expect(list(wrapper).isVisible()).toStrictEqual(false);
      });

      it('should go to the typed url on Enter with the list closed', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).setValue('/v1/c');
        await input(wrapper).trigger('blur');
        await input(wrapper).trigger('keydown.enter');

        expect(wrapper.emitted('go')).toStrictEqual([['/v1/c']]);
        expect(wrapper.emitted('goTo')).toBeUndefined();
      });

      it('should go to the typed url with Go while the list is open', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).setValue('/v1/c');
        await wrapper.find('[data-testid="api-ui-go"]').trigger('click');

        expect(wrapper.emitted('go')).toStrictEqual([['/v1/c']]);
        expect(wrapper.emitted('goTo')).toBeUndefined();
      });

      it('should go to the entry that is clicked', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');
        await entries(wrapper)[2].trigger('click');

        expect(wrapper.emitted('goTo')).toStrictEqual([[0]]);
        expect(list(wrapper).isVisible()).toStrictEqual(false);
      });

      it('should go nowhere for the entry at the current place, and put the url back', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).setValue('/v1');
        await entries(wrapper)[0].trigger('click');

        expect(wrapper.emitted('goTo')).toBeUndefined();
        expect(value(wrapper)).toStrictEqual('/v1/b');
        expect(list(wrapper).isVisible()).toStrictEqual(false);
      });

      it('should go nowhere for the current entry picked with Enter, and put the url back', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).setValue('/v1');
        await input(wrapper).trigger('keydown.down');
        await input(wrapper).trigger('keydown.enter');

        expect(wrapper.emitted('goTo')).toBeUndefined();
        expect(value(wrapper)).toStrictEqual('/v1/b');
      });
    });

    describe('closing', () => {
      it('should close the list with Esc, keeping what was typed', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).setValue('/v1');

        expect(list(wrapper).isVisible()).toStrictEqual(true);

        await input(wrapper).trigger('keydown.esc');

        expect(list(wrapper).isVisible()).toStrictEqual(false);
        expect(value(wrapper)).toStrictEqual('/v1');
      });

      it('should put the url back and clear the error with Esc once the list is closed', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).setValue('/foo');
        await input(wrapper).trigger('keydown.enter');

        expect(error(wrapper).exists()).toStrictEqual(true);

        await input(wrapper).trigger('keydown.esc');

        expect(value(wrapper)).toStrictEqual('/v1/b');
        expect(error(wrapper).exists()).toStrictEqual(false);
      });

      it('should close the list on blur', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');
        await input(wrapper).trigger('blur');

        expect(list(wrapper).isVisible()).toStrictEqual(false);
      });
    });

    describe('pointer', () => {
      it('should highlight an entry on mousemove', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');
        await entries(wrapper)[1].trigger('mousemove');

        expect(entries(wrapper).map((entry) => entry.attributes('aria-selected'))).toStrictEqual(['false', 'true', 'false']);
      });

      it('should not highlight an entry on mouseenter', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');
        await entries(wrapper)[1].trigger('mouseenter');

        expect(entries(wrapper).map((entry) => entry.attributes('aria-selected'))).toStrictEqual(['false', 'false', 'false']);
      });

      it('should prevent the default of a press on an entry, so the field keeps focus', async() => {
        const wrapper = mountWithHistory();

        await input(wrapper).trigger('click');

        const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

        entries(wrapper)[1].element.dispatchEvent(press);

        expect(press.defaultPrevented).toStrictEqual(true);
      });
    });

    describe('layout', () => {
      it.each([
        ['api-ui-go'],
        ['api-ui-back'],
        ['api-ui-forward'],
      ])('should put %s in the field\'s end, after the input', (testid) => {
        const wrapper = mountWithHistory();
        const button = wrapper.find(`.url-field > .url-end [data-testid="${ testid }"]`);

        expect(button.exists()).toStrictEqual(true);
        expect(input(wrapper).element.compareDocumentPosition(button.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      });
    });
  });
});

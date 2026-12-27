import { mount, RouterLinkStub } from '@vue/test-utils';
import { RcLink } from '../../index';
import { RC_LINK_SIZES, RC_LINK_TYPES } from '@components/RcLink';

const EXCLUSIVE_WARNING = '[RcLink] "to" and "href" are mutually exclusive. Provide only one.';
const REL = 'noopener noreferrer nofollow';

const mountLink = (options: Record<string, unknown> = {}) => mount(RcLink, {
  global: { stubs: { RouterLink: RouterLinkStub } },
  slots:  { default: 'Clusters' },
  ...options,
});

const mountTemplate = (template: string) => mount({
  components: { RcLink },
  props:      { name: { type: String, default: 'Clusters' } },
  template,
});

describe('component: RcLink', () => {
  describe('element', () => {
    it('renders an anchor with the given href', () => {
      const wrapper = mountLink({ props: { href: '/docs' } });

      expect(wrapper.element.tagName).toStrictEqual('A');
      expect(wrapper.attributes('href')).toStrictEqual('/docs');
      expect(wrapper.findComponent(RouterLinkStub).exists()).toBe(false);
    });

    it('renders a RouterLink to the given route', () => {
      const to = { name: 'clusters' };
      const wrapper = mountLink({ props: { to } });

      expect(wrapper.findComponent(RouterLinkStub).props('to')).toStrictEqual(to);
      expect(wrapper.attributes('rel')).toBeUndefined();
    });

    it('renders an anchor with no href when given neither', () => {
      const wrapper = mountLink();

      expect(wrapper.element.tagName).toStrictEqual('A');
      expect(wrapper.attributes('href')).toBeUndefined();
    });

    it.each(['', null])('uses href when to is %p', (to) => {
      const wrapper = mountLink({ props: { to, href: '/docs' } });

      expect(wrapper.findComponent(RouterLinkStub).exists()).toBe(false);
      expect(wrapper.attributes('href')).toStrictEqual('/docs');
    });

    it('switches element when the destination changes', async() => {
      const wrapper = mountLink({ props: { href: '/docs' } });

      await wrapper.setProps({ to: '/clusters', href: undefined });

      expect(wrapper.findComponent(RouterLinkStub).props('to')).toStrictEqual('/clusters');
    });
  });

  describe('to and href together', () => {
    let warn: jest.SpyInstance;

    beforeEach(() => {
      warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => warn.mockRestore());

    it('warns and uses to', () => {
      const wrapper = mountLink({ props: { to: '/clusters', href: '/docs' } });

      expect(warn).toHaveBeenCalledWith(EXCLUSIVE_WARNING);
      expect(wrapper.findComponent(RouterLinkStub).props('to')).toStrictEqual('/clusters');
      expect(wrapper.attributes('href')).toBeUndefined();
    });

    it('warns when the second one is set later', async() => {
      const wrapper = mountLink({ props: { href: '/docs' } });

      expect(warn).not.toHaveBeenCalledWith(EXCLUSIVE_WARNING);

      await wrapper.setProps({ to: '/clusters' });

      expect(warn).toHaveBeenCalledWith(EXCLUSIVE_WARNING);
    });

    it.each([
      ['only to', { to: '/clusters' }],
      ['only href', { href: '/docs' }],
      ['neither', {}],
    ])('does not warn with %s', (_, props) => {
      mountLink({ props });

      expect(warn).not.toHaveBeenCalledWith(EXCLUSIVE_WARNING);
    });

    it('does not warn in production', () => {
      const env = process.env.NODE_ENV;

      process.env.NODE_ENV = 'production';

      try {
        mountLink({ props: { to: '/clusters', href: '/docs' } });
      } finally {
        process.env.NODE_ENV = env;
      }

      expect(warn).not.toHaveBeenCalledWith(EXCLUSIVE_WARNING);
    });
  });

  describe('target', () => {
    it('protects an href opened in a new tab', () => {
      const wrapper = mountLink({ props: { href: 'https://example.com', target: '_blank' } });

      expect(wrapper.attributes('target')).toStrictEqual('_blank');
      expect(wrapper.attributes('rel')).toStrictEqual(REL);
    });

    it('keeps the rel the caller gives', () => {
      const wrapper = mountLink({ props: { href: 'https://example.com', target: '_blank' }, attrs: { rel: 'noopener' } });

      expect(wrapper.attributes('rel')).toStrictEqual('noopener');
    });

    it('sets neither target nor rel by default', () => {
      const wrapper = mountLink({ props: { href: 'https://example.com' } });

      expect(wrapper.attributes('target')).toBeUndefined();
      expect(wrapper.attributes('rel')).toBeUndefined();
    });

    it('sets no rel for a target that stays in the page', () => {
      const wrapper = mountLink({ props: { href: 'https://example.com', target: '_self' } });

      expect(wrapper.attributes('target')).toStrictEqual('_self');
      expect(wrapper.attributes('rel')).toBeUndefined();
    });

    it('passes target to a RouterLink', () => {
      const wrapper = mountLink({ props: { to: '/clusters', target: '_blank' } });

      expect(wrapper.attributes('target')).toStrictEqual('_blank');
      expect(wrapper.attributes('rel')).toBeUndefined();
    });
  });

  describe('type and size', () => {
    it('is primary at the size of the surrounding text by default', () => {
      const wrapper = mountLink({ props: { href: '/docs' } });

      expect(wrapper.classes()).toStrictEqual(['rc-link', 'type-primary', 'size-inherit']);
    });

    it.each(RC_LINK_TYPES)('applies type="%s"', (type) => {
      expect(mountLink({ props: { href: '/docs', type } }).classes()).toContain(`type-${ type }`);
    });

    it.each(RC_LINK_SIZES)('applies size="%s"', (size) => {
      expect(mountLink({ props: { href: '/docs', size } }).classes()).toContain(`size-${ size }`);
    });

    it('applies the same classes to a RouterLink, along with the caller\'s own', () => {
      const wrapper = mountLink({
        props: {
          to: '/clusters', type: 'secondary', size: 'small'
        },
        attrs: { class: 'mine' }
      });

      expect(wrapper.classes()).toStrictEqual(expect.arrayContaining(['rc-link', 'type-secondary', 'size-small', 'mine']));
    });
  });

  describe('content', () => {
    it('renders only the label when there are no icons', () => {
      const wrapper = mountLink({ props: { href: '/docs' } });

      expect(wrapper.element.textContent).toStrictEqual('Clusters');
      expect(wrapper.find('.rc-icon').exists()).toBe(false);
    });

    it('puts a decorative left icon before the label', () => {
      const wrapper = mountLink({ props: { href: '/docs', leftIcon: 'cluster' } });
      const icon = wrapper.element.firstElementChild;

      expect(icon?.classList).toContain('icon-cluster');
      expect(icon?.getAttribute('aria-hidden')).toStrictEqual('true');
      expect(wrapper.findAll('.rc-icon')).toHaveLength(1);
    });

    it('puts a decorative right icon after the label', () => {
      const wrapper = mountLink({ props: { href: '/docs', rightIcon: 'external-link' } });
      const icon = wrapper.element.lastElementChild;

      expect(icon?.classList).toContain('icon-external-link');
      expect(icon?.getAttribute('aria-hidden')).toStrictEqual('true');
      expect(wrapper.findAll('.rc-icon')).toHaveLength(1);
    });

    it.each([
      ['a label on its own line', '\n  Learn more\n', 'Learn more'],
      ['interpolated text', ' {{ name }} ', 'Clusters'],
      ['elements at the edges', ' <b>Learn</b> <i>more</i> ', '<b>Learn</b> <i>more</i>'],
      ['an element in the middle', ' Learn <b>more</b> now ', 'Learn <b>more</b> now'],
      ['text beside elements that are not shown', '<b v-if="false" /> Learn more <b v-if="false" />', '<!--v-if-->Learn more<!--v-if-->'],
    ])('trims only the edges of %s', (_, label, expected) => {
      const wrapper = mountTemplate(`<RcLink href="/docs">${ label }</RcLink>`);

      expect(wrapper.find('.rc-link-label').element.innerHTML).toStrictEqual(expected);
    });

    it('updates the label', async() => {
      const wrapper = mountTemplate('<RcLink href="/docs"> {{ name }} </RcLink>');

      await wrapper.setProps({ name: 'Nodes' });

      expect(wrapper.element.textContent).toStrictEqual('Nodes');
    });

    it('updates the label of a link in a list', async() => {
      const wrapper = mount({
        components: { RcLink },
        props:      { items: { type: Array, default: () => ['Clusters'] } },
        template:   '<RcLink v-for="(item, i) in items" :key="i" href="/docs">{{ item }}</RcLink>',
      });

      await wrapper.setProps({ items: ['Nodes'] });

      expect(wrapper.text()).toStrictEqual('Nodes');
    });

    it('remounts a component in the label when its key changes', async() => {
      const mounted = jest.fn();
      const wrapper = mount({
        components: { RcLink, Badge: { template: '<b />', mounted } },
        props:      { id: { type: Number, default: 1 } },
        template:   '<RcLink href="/docs"><Badge :key="id" /></RcLink>',
      });

      await wrapper.setProps({ id: 2 });

      expect(mounted).toHaveBeenCalledTimes(2);
    });

    it('keeps a component in the label mounted when the ones beside it go', async() => {
      const mounted = jest.fn();
      const wrapper = mount({
        components: { RcLink, Badge: { template: '<b />', mounted } },
        props:      { shown: { type: Boolean, default: true } },
        template:   '<RcLink href="/docs"><Badge v-if="shown" /><Badge /><Badge v-if="shown" /></RcLink>',
      });

      await wrapper.setProps({ shown: false });

      expect(wrapper.findAll('b')).toHaveLength(1);
      expect(mounted).toHaveBeenCalledTimes(3);
    });

    it('renders without a label', () => {
      const wrapper = mountLink({ props: { href: '/docs', leftIcon: 'cluster' }, slots: {} });

      expect(wrapper.find('.icon-cluster').exists()).toBe(true);
      expect(wrapper.element.textContent).toStrictEqual('');
    });

    it('sizes icons with the text', () => {
      const wrapper = mountLink({
        props: {
          href: '/docs', leftIcon: 'cluster', rightIcon: 'external-link'
        }
      });

      expect(wrapper.findAll('.rc-icon.inherit')).toHaveLength(2);
    });

    it('takes custom content in place of the icons', () => {
      const wrapper = mountLink({
        props: {
          href: '/docs', leftIcon: 'cluster', rightIcon: 'external-link'
        },
        slots: {
          before: '<b>before</b>', default: 'Clusters', after: '<b>after</b>'
        },
      });

      expect(wrapper.element.textContent).toStrictEqual('beforeClustersafter');
      expect(wrapper.find('.rc-icon').exists()).toBe(false);
    });

    it('renders custom content without the icon props', () => {
      const wrapper = mountLink({ props: { href: '/docs' }, slots: { before: '<b>before</b>', after: '<b>after</b>' } });

      expect(wrapper.element.firstElementChild?.textContent).toStrictEqual('before');
      expect(wrapper.element.lastElementChild?.textContent).toStrictEqual('after');
    });
  });
});

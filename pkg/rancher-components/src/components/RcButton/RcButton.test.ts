import { mount, RouterLinkStub } from '@vue/test-utils';
import RcButton from './RcButton.vue';
import { ButtonVariant, DeprecatedButtonVariant } from './types';

describe('rcButton.vue', () => {
  it('renders with default variant', () => {
    const wrapper = mount(RcButton);
    const button = wrapper.find('button');

    expect(button.classes()).toContain('btn');
    expect(button.classes()).toContain('variant-primary');
  });

  it('applies correct variant', () => {
    const wrapper = mount(RcButton, { props: { primary: true } });
    const button = wrapper.find('button');

    expect(button.classes()).toContain('variant-primary');
  });

  it('defaults to primary variant if multiple variants are provided', () => {
    const wrapper = mount(
      RcButton,
      {
        props: {
          primary:   true,
          secondary: true,
          tertiary:  true,
        }
      }
    );
    const button = wrapper.find('button');

    expect(button.classes()).toContain('variant-primary');
  });

  it('defaults to secondary variant if both secondary and tertiary variants are provided', () => {
    const wrapper = mount(
      RcButton,
      {
        props: {
          secondary: true,
          tertiary:  true,
        }
      }
    );
    const button = wrapper.find('button');

    expect(button.classes()).toContain('variant-secondary');
  });

  it('applies correct size class', () => {
    const wrapper = mount(RcButton, { props: { small: true } });
    const button = wrapper.find('button');

    expect(button.classes()).toContain('btn-sm');
  });

  it('renders slots correctly', () => {
    const wrapper = mount(RcButton, {
      slots: {
        default: 'Click Me',
        before:  'Before',
        after:   'After',
      },
    });

    expect(wrapper.text()).toContain('Before');
    expect(wrapper.text()).toContain('Click Me');
    expect(wrapper.text()).toContain('After');
  });

  it('focuses the button when focus method is called', async() => {
    const wrapper = mount(
      RcButton,
      { attachTo: document.body }
    );

    await wrapper.vm.focus();
    const button = wrapper.find('button');

    expect(button.element).toBe(document.activeElement);
  });

  it('applies additional classes from $attrs', () => {
    const wrapper = mount(RcButton, { attrs: { class: 'extra-class' } });
    const button = wrapper.find('button');

    expect(button.classes()).toContain('extra-class');
  });

  it('applies ghost button styles correctly', () => {
    const wrapper = mount(RcButton, { props: { ghost: true } });
    const button = wrapper.find('button');

    expect(button.classes()).toContain('variant-ghost');
  });

  describe('variant prop', () => {
    it('applies variant-primary class when variant="solid"', () => {
      const wrapper = mount(RcButton, { props: { variant: 'solid' } });
      const button = wrapper.find('button');

      expect(button.classes()).toContain('variant-primary');
    });

    it('applies variant-secondary class when variant="outline"', () => {
      const wrapper = mount(RcButton, { props: { variant: 'outline' } });
      const button = wrapper.find('button');

      expect(button.classes()).toContain('variant-secondary');
    });

    it('applies variant-link class when variant="link"', () => {
      const wrapper = mount(RcButton, { props: { variant: 'link' } });
      const button = wrapper.find('button');

      expect(button.classes()).toContain('variant-link');
    });

    it('applies variant-ghost class when variant="ghost"', () => {
      const wrapper = mount(RcButton, { props: { variant: 'ghost' } });
      const button = wrapper.find('button');

      expect(button.classes()).toContain('variant-ghost');
    });

    it('applies color-destructive alongside the variant when color="destructive"', () => {
      const wrapper = mount(RcButton, { props: { variant: 'solid', color: 'destructive' } });
      const button = wrapper.find('button');

      expect(button.classes()).toContain('variant-primary');
      expect(button.classes()).toContain('color-destructive');
    });

    it('defaults to color="primary"', () => {
      const wrapper = mount(RcButton, { props: { variant: 'solid' } });
      const button = wrapper.find('button');

      expect(button.classes()).toContain('color-primary');
    });
  });

  describe('color on a variant that ignores it', () => {
    it('warns that color has no effect on link', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

      mount(RcButton, { props: { variant: 'link', color: 'destructive' } });

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('has no effect on variant="link"'));
      warn.mockRestore();
    });

    it('does not warn when the variant supports color', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

      mount(RcButton, { props: { variant: 'outline', color: 'destructive' } });

      expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('has no effect'));
      warn.mockRestore();
    });
  });

  describe('deprecated variant values', () => {
    it.each([
      ['primary', 'solid', 'variant-primary'],
      ['secondary', 'outline', 'variant-secondary'],
    ] as [DeprecatedButtonVariant, ButtonVariant, string][])('maps variant="%s" to %s and warns', (deprecated, replacement, className) => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      const wrapper = mount(RcButton, { props: { variant: deprecated } });

      expect(wrapper.find('button').classes()).toContain(className);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(`variant="${ deprecated }" is deprecated`));
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(`variant="${ replacement }"`));
      warn.mockRestore();
    });

    it.each([
      ['tertiary', 'variant-tertiary'],
      ['multiAction', 'variant-multi-action'],
    ] as [DeprecatedButtonVariant, string][])('keeps rendering variant="%s" and warns without naming a replacement', (deprecated, className) => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      const wrapper = mount(RcButton, { props: { variant: deprecated } });

      expect(wrapper.find('button').classes()).toContain(className);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(`variant="${ deprecated }" is deprecated`));
      expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('Please use variant='));
      warn.mockRestore();
    });

    it('does not warn for a current variant value', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

      mount(RcButton, { props: { variant: 'outline' } });

      expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('is deprecated'));
      warn.mockRestore();
    });
  });

  describe('inherit size', () => {
    const INHERIT_WARNING = '[RcButton] size="inherit" needs variant="ghost" or variant="link". Using size="medium" instead.';

    it.each(['ghost', 'link'] as const)('applies btn-inherit with variant="%s"', (variant) => {
      const wrapper = mount(RcButton, { props: { variant, size: 'inherit' } });

      expect(wrapper.find('button').classes()).toStrictEqual(expect.arrayContaining(['btn-inherit', `variant-${ variant }`]));
    });

    it.each(['ghost', 'link'] as const)('does not warn with variant="%s"', (variant) => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      mount(RcButton, { props: { variant, size: 'inherit' } });

      expect(warnSpy).not.toHaveBeenCalledWith(INHERIT_WARNING);
      warnSpy.mockRestore();
    });

    it.each([
      ['primary', 'primary'],
      ['secondary', 'secondary'],
      ['tertiary', 'tertiary'],
      ['no', undefined],
    ])('warns with %s variant', (_, variant) => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      mount(RcButton, { props: { variant, size: 'inherit' } as Record<string, unknown> });

      expect(warnSpy).toHaveBeenCalledWith(INHERIT_WARNING);
      warnSpy.mockRestore();
    });

    it.each([
      ['primary', 'primary'],
      ['secondary', 'secondary'],
      ['tertiary', 'tertiary'],
      ['no', undefined],
    ])('falls back to the medium size with %s variant', (_, variant) => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});

      const wrapper = mount(RcButton, { props: { variant, size: 'inherit' } as Record<string, unknown> });
      const classes = wrapper.find('button').classes();

      expect([classes.includes('btn-medium'), classes.includes('btn-inherit')]).toStrictEqual([true, false]);
      jest.restoreAllMocks();
    });

    it.each(['ghost', 'link'] as const)('applies btn-inherit with the deprecated %s prop', (variant) => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      const wrapper = mount(RcButton, { props: { [variant]: true, size: 'inherit' } });

      expect(wrapper.find('button').classes()).toStrictEqual(expect.arrayContaining(['btn-inherit', `variant-${ variant }`]));
      expect(warnSpy).not.toHaveBeenCalledWith(INHERIT_WARNING);
      warnSpy.mockRestore();
    });

    it('applies btn-inherit once the variant changes to one that can inherit', async() => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});

      const wrapper = mount(RcButton, { props: { variant: 'primary', size: 'inherit' } });

      await wrapper.setProps({ variant: 'link' });

      expect(wrapper.find('button').classes()).toStrictEqual(expect.arrayContaining(['btn-inherit', 'variant-link']));
      jest.restoreAllMocks();
    });
  });

  describe('space key navigation', () => {
    it('triggers click when Space is pressed on a link button', async() => {
      const to = { name: 'some-route' };
      const wrapper = mount(RcButton, {
        props:  { to },
        global: { stubs: { RouterLink: RouterLinkStub } },
      });

      const link = wrapper.findComponent(RouterLinkStub);
      const clickSpy = jest.spyOn(link.element, 'click');

      await link.trigger('keyup', { key: ' ' });

      expect(clickSpy).toHaveBeenCalledWith();
    });

    it('does not manually trigger click when Space is pressed on a regular button', async() => {
      const wrapper = mount(RcButton);
      const button = wrapper.find('button');
      const clickSpy = jest.spyOn(button.element, 'click');

      await button.trigger('keyup', { key: ' ' });

      expect(clickSpy).not.toHaveBeenCalled();
    });
  });

  describe('to and href mutual exclusion', () => {
    it('warns when both "to" and "href" props are provided', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      mount(RcButton, {
        props:  { to: '/foo', href: 'https://example.com' },
        global: { stubs: { RouterLink: RouterLinkStub } },
      });

      expect(warnSpy).toHaveBeenCalledWith('[RcButton] "to" and "href" are mutually exclusive. Provide only one.');
      warnSpy.mockRestore();
    });

    it('does not warn when only "to" is provided', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      mount(RcButton, {
        props:  { to: '/foo' },
        global: { stubs: { RouterLink: RouterLinkStub } },
      });

      expect(warnSpy).not.toHaveBeenCalledWith('[RcButton] "to" and "href" are mutually exclusive. Provide only one.');
      warnSpy.mockRestore();
    });

    it('does not warn when only "href" is provided', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      mount(RcButton, { props: { href: 'https://example.com' } });

      expect(warnSpy).not.toHaveBeenCalledWith('[RcButton] "to" and "href" are mutually exclusive. Provide only one.');
      warnSpy.mockRestore();
    });
  });

  describe('href prop', () => {
    it('renders as an <a> element when "href" prop is provided', () => {
      const wrapper = mount(RcButton, { props: { href: 'https://example.com' } });

      expect(wrapper.find('a').exists()).toBe(true);
      expect(wrapper.find('button').exists()).toBe(false);
    });

    it('sets the href attribute on the rendered anchor', () => {
      const href = 'https://example.com';
      const wrapper = mount(RcButton, { props: { href } });

      expect(wrapper.find('a').attributes('href')).toStrictEqual(href);
    });

    it('sets role="link" when rendered as an anchor', () => {
      const wrapper = mount(RcButton, { props: { href: 'https://example.com' } });

      expect(wrapper.find('a').attributes('role')).toStrictEqual('link');
    });

    it('applies button classes when rendered as an anchor', () => {
      const wrapper = mount(RcButton, { props: { href: 'https://example.com', variant: 'outline' } });
      const anchor = wrapper.find('a');

      expect(anchor.classes()).toContain('rc-button');
      expect(anchor.classes()).toContain('btn');
      expect(anchor.classes()).toContain('variant-secondary');
    });

    it('triggers click when Space is pressed on an anchor', async() => {
      const wrapper = mount(RcButton, { props: { href: 'https://example.com' } });
      const anchor = wrapper.find('a');
      const clickSpy = jest.spyOn(anchor.element, 'click');

      await anchor.trigger('keyup', { key: ' ' });

      expect(clickSpy).toHaveBeenCalledWith();
    });
  });

  describe('to prop', () => {
    it('renders as a <button> when no "to" prop is provided', () => {
      const wrapper = mount(RcButton);

      expect(wrapper.find('button').exists()).toBe(true);
      expect(wrapper.findComponent(RouterLinkStub).exists()).toBe(false);
    });

    it('renders as a RouterLink when "to" prop is provided', () => {
      const to = { name: 'some-route' };
      const wrapper = mount(RcButton, {
        props:  { to },
        global: { stubs: { RouterLink: RouterLinkStub } },
      });

      const link = wrapper.findComponent(RouterLinkStub);

      expect(link.exists()).toBe(true);
      expect(wrapper.find('button').exists()).toBe(false);
      expect(link.props('to')).toStrictEqual(to);
    });

    it('applies button classes when rendered as a RouterLink', () => {
      const wrapper = mount(RcButton, {
        props:  { to: '/foo', variant: 'secondary' },
        global: { stubs: { RouterLink: RouterLinkStub } },
      });

      const link = wrapper.findComponent(RouterLinkStub);

      expect(link.classes()).toContain('rc-button');
      expect(link.classes()).toContain('btn');
      expect(link.classes()).toContain('variant-secondary');
    });
  });

  describe('type', () => {
    it.each([
      ['button by default', {}, 'button'],
      ['the type the caller gives', { type: 'submit' }, 'submit'],
    ])('is %s', (_, attrs, expected) => {
      const wrapper = mount(RcButton, { attrs });

      expect(wrapper.find('button').attributes('type')).toStrictEqual(expected);
    });

    it('does not submit an enclosing form', () => {
      const onSubmit = jest.fn((event: Event) => event.preventDefault());
      const wrapper = mount({
        components: { RcButton },
        template:   '<form @submit="onSubmit"><RcButton>Expand</RcButton></form>',
        setup:      () => ({ onSubmit }),
      }, { attachTo: document.body });

      wrapper.find('button').element.click();

      expect(onSubmit).not.toHaveBeenCalled();
      wrapper.unmount();
    });

    it('sets no type on a link made with href', () => {
      const wrapper = mount(RcButton, { props: { href: 'https://example.com' } });

      expect(wrapper.attributes('type')).toBeUndefined();
    });

    it('sets no type on a link made with to', () => {
      const wrapper = mount(RcButton, { props: { to: '/foo' }, global: { stubs: { RouterLink: RouterLinkStub } } });

      expect(wrapper.attributes('type')).toBeUndefined();
    });
  });
});

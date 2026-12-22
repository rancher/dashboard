import { flushPromises, mount } from '@vue/test-utils';
import RcTag from './index';
import { Type } from '@components/Pill/types';
import { RC_TAG_SIZES, type RcTagSize } from './types';

describe('component: RcTag', () => {
  const types: Type[] = ['active', 'inactive'];

  it.each(types)('should apply correct classes for type "%s"', (type) => {
    const wrapper = mount(RcTag, { props: { type } });

    const shapeEl = wrapper.find('.rc-tag');

    expect(shapeEl.classes()).toContain(type);
  });

  it('should apply the correct class for disabled', () => {
    const wrapper = mount(RcTag, { props: { type: 'active', disabled: true } });

    const shapeEl = wrapper.find('.rc-tag');

    expect(shapeEl.classes()).toContain('disabled');
  });

  it('should show the close button if showClose is true', () => {
    const wrapper = mount(RcTag, {
      props: {
        type: 'active', disabled: true, showClose: true
      }
    });

    const shapeEl = wrapper.find('.rc-tag');

    expect(shapeEl.find('.icon-close').exists()).toBeTruthy();
  });

  it('should emit close event when close button is clicked', () => {
    const wrapper = mount(RcTag, { props: { type: 'active', showClose: true } });

    const shapeEl = wrapper.find('.rc-tag');
    const close = shapeEl.find('button');

    close.trigger('click');

    expect(wrapper.emitted('close')).toBeTruthy();
  });

  it('should add the aria-label to the button when specified', () => {
    const closeAria = 'CLOSE_ARIA';
    const wrapper = mount(RcTag, {
      props: {
        type: 'active', disabled: true, showClose: true, closeAriaLabel: closeAria
      }
    });

    const shapeEl = wrapper.find('.rc-tag');
    const close = shapeEl.find('button');

    expect(close.attributes('aria-label')).toBe(closeAria);
  });

  it('should disable the close button when the tag is disabled', () => {
    const wrapper = mount(RcTag, {
      props: {
        type: 'active', disabled: true, showClose: true
      }
    });

    expect(wrapper.find('button').attributes('disabled')).toBeDefined();
  });

  it('should not emit close when a disabled tag\'s close button is clicked', async() => {
    const wrapper = mount(RcTag, {
      props: {
        type: 'active', disabled: true, showClose: true
      }
    });

    await wrapper.find('button').trigger('click');

    expect(wrapper.emitted('close')).toBeUndefined();
  });

  it.each(RC_TAG_SIZES)('should apply the class for size "%s"', (size) => {
    const wrapper = mount(RcTag, { props: { type: 'inactive', size } });

    expect(wrapper.find('.rc-tag').classes()).toContain(`rc-tag-${ size }`);
  });

  it('should apply no size class without a size', () => {
    const wrapper = mount(RcTag, { props: { type: 'inactive' } });

    expect(wrapper.find('.rc-tag').classes().filter((name) => name.startsWith('rc-tag-'))).toStrictEqual([]);
  });

  it('should keep the close button in the Tab order by default', () => {
    const wrapper = mount(RcTag, { props: { type: 'inactive', showClose: true } });

    expect(wrapper.find('button').attributes('tabindex')).toBeUndefined();
  });

  describe('when the close button is not focusable', () => {
    it('should take it out of the Tab order', () => {
      const wrapper = mount(RcTag, {
        props: {
          type: 'inactive', showClose: true, closeFocusable: false
        }
      });

      expect(wrapper.find('button').attributes('tabindex')).toStrictEqual('-1');
    });

    it('should keep the focus where it was when pressed', () => {
      const wrapper = mount(RcTag, {
        props: {
          type: 'inactive', showClose: true, closeFocusable: false
        }
      });
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

      wrapper.find('button').element.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });
  });

  it('should not submit an enclosing form when the close button is pressed', () => {
    const wrapper = mount(RcTag, { props: { type: 'inactive', showClose: true } });

    expect(wrapper.find('button').attributes('type')).toStrictEqual('button');
  });

  it('should let a focusable close button take the focus when pressed', () => {
    const wrapper = mount(RcTag, { props: { type: 'inactive', showClose: true } });
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

    wrapper.find('button').element.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });

  describe('tooltip for a truncated label', () => {
    // jsdom has no layout, so the label's widths are set on every element before mounting
    const setWidths = (scrollWidth: number, clientWidth: number) => {
      jest.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(scrollWidth);
      jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(clientWidth);
    };

    type TooltipTarget = HTMLElement & { __tooltipOptions__?: { content?: string } };

    const tooltipOf = (wrapper: ReturnType<typeof mount>) => (wrapper.find('.rc-tag-label').element as TooltipTarget).__tooltipOptions__?.content;

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it.each<[string, RcTagSize | undefined, number, string | undefined]>([
      ['a cut-off sized label', 'medium', 200, 'a-very-long-namespace-name'],
      ['a sized label that fits', 'medium', 100, undefined],
      ['an unsized tag', undefined, 200, undefined],
    ])('shows the full label for %s', async(_, size, scrollWidth, expected) => {
      setWidths(scrollWidth, 100);
      const wrapper = mount(RcTag, { props: { type: 'inactive', size }, slots: { default: ' a-very-long-namespace-name ' } });

      await flushPromises();

      expect(tooltipOf(wrapper)).toStrictEqual(expected);
    });

    it('updates the tooltip when the label changes', async() => {
      setWidths(200, 100);
      const wrapper = mount(RcTag, { props: { type: 'inactive', size: 'medium' }, slots: { default: 'first-long-name' } });

      await wrapper.setProps({ size: 'small' });
      setWidths(100, 100);
      await wrapper.setProps({ size: 'large' });
      await flushPromises();

      expect(tooltipOf(wrapper)).toBeUndefined();
    });
  });
});

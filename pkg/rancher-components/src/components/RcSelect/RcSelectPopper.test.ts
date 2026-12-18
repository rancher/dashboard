import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';
import RcSelectPopper from './RcSelectPopper.vue';

describe('component: RcSelectPopper', () => {
  const onResize = jest.fn();

  const vDropdownStub = defineComponent({
    setup(_, { slots, expose }) {
      expose({ onResize });

      return () => h('div', slots.popper?.());
    }
  });

  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

  // jsdom has no DOMRect
  const toRect = (y: number, height: number): DOMRect => ({
    x: 0, y, width: 200, height, top: y, left: 0, right: 200, bottom: y + height, toJSON: () => ({})
  });

  const createAnchor = () => {
    const anchor = document.createElement('div');
    let rect = toRect(100, 40);

    jest.spyOn(anchor, 'getBoundingClientRect').mockImplementation(() => rect);

    return {
      anchor,
      moveTo: (y: number) => {
        rect = toRect(y, 40);
      },
      resizeTo: (height: number) => {
        rect = toRect(100, height);
      },
    };
  };

  const mountPopper = (anchor: Element, shown = true) => mount(RcSelectPopper, {
    props:  { shown, referenceNode: () => anchor },
    global: { components: { 'v-dropdown': vDropdownStub } },
  });

  beforeEach(() => {
    onResize.mockClear();
  });

  it('repositions the content when the anchor moves while shown', async() => {
    const { anchor, moveTo } = createAnchor();
    const wrapper = mountPopper(anchor);

    await nextFrame();
    moveTo(160);
    await nextFrame();

    expect(onResize).toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });

  it('repositions the content when the anchor changes size while shown', async() => {
    const { anchor, resizeTo } = createAnchor();
    const wrapper = mountPopper(anchor);

    await nextFrame();
    resizeTo(64);
    await nextFrame();

    expect(onResize).toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });

  it('does not reposition the content while the anchor stays in place', async() => {
    const { anchor } = createAnchor();
    const wrapper = mountPopper(anchor);

    await nextFrame();
    await nextFrame();

    expect(onResize).toHaveBeenCalledTimes(0);

    wrapper.unmount();
  });

  it('stops tracking the anchor once hidden', async() => {
    const { anchor, moveTo } = createAnchor();
    const wrapper = mountPopper(anchor);

    await nextFrame();
    await wrapper.setProps({ shown: false });
    await nextTick();
    moveTo(160);
    await nextFrame();
    await nextFrame();

    expect(onResize).toHaveBeenCalledTimes(0);

    wrapper.unmount();
  });

  it('does not track the anchor while hidden', async() => {
    const { anchor } = createAnchor();
    const wrapper = mountPopper(anchor, false);

    await nextFrame();

    expect(anchor.getBoundingClientRect).toHaveBeenCalledTimes(0);

    wrapper.unmount();
  });
});

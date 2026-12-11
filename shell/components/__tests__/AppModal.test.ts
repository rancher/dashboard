/* eslint-disable jest/no-hooks */
import { h, nextTick, ref } from 'vue';
import { mount, VueWrapper } from '@vue/test-utils';
import AppModal from '@shell/components/AppModal.vue';
import { Card } from '@components/Card';

let wrapper: VueWrapper<InstanceType<typeof AppModal>>;

describe('appModal', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="modals"></div>';
    wrapper = mount(AppModal, {
      attachTo: document.body,
      props:    {
        clickToClose: true,
        width:        600,
      },
      slots: { default: '<div class="content">Modal content</div>' }
    });
  });

  afterEach(() => {
    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it('renders modal content', async() => {
    const modalContainer = document.querySelector('#modals .modal-container');

    expect(modalContainer).toBeTruthy();
    expect(modalContainer?.textContent).toContain('Modal content');
  });

  const clickOverlay = () => {
    const overlay = document.querySelector('.modal-overlay') as HTMLElement;

    expect(overlay).toBeTruthy();

    overlay.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    overlay.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  };

  it('emits close event when clicked outside', async() => {
    clickOverlay();
    expect(wrapper.emitted('close')).toBeTruthy();
  });

  it('does not emit close event when press starts inside the modal and is released on the overlay', () => {
    const overlay = document.querySelector('.modal-overlay') as HTMLElement;
    const content = document.querySelector('.modal-container .content') as HTMLElement;

    content.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    overlay.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(wrapper.emitted('close')).toBeFalsy();
  });

  it('does not emit close event when press starts on the overlay and is released inside the modal', () => {
    const overlay = document.querySelector('.modal-overlay') as HTMLElement;
    const content = document.querySelector('.modal-container .content') as HTMLElement;

    overlay.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    content.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(wrapper.emitted('close')).toBeFalsy();
  });

  it('does not emit close event when a child stops mouseup propagation after an overlay press', () => {
    const overlay = document.querySelector('.modal-overlay') as HTMLElement;
    const content = document.querySelector('.modal-container .content') as HTMLElement;

    content.addEventListener('mouseup', (e) => e.stopPropagation());

    overlay.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    content.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(wrapper.emitted('close')).toBeFalsy();
  });

  it('does not emit close event when a child stops mousedown propagation and release lands on the overlay', () => {
    const overlay = document.querySelector('.modal-overlay') as HTMLElement;
    const content = document.querySelector('.modal-container .content') as HTMLElement;

    content.addEventListener('mousedown', (e) => e.stopPropagation());

    overlay.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    content.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    overlay.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(wrapper.emitted('close')).toBeFalsy();
  });

  it('does not arm close on a non-primary mouse button press on the overlay', () => {
    const overlay = document.querySelector('.modal-overlay') as HTMLElement;

    overlay.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 2 }));
    overlay.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 2 }));
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(wrapper.emitted('close')).toBeFalsy();
  });

  it('does not emit close event on a bare click without a press on the overlay', () => {
    const overlay = document.querySelector('.modal-overlay') as HTMLElement;

    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(wrapper.emitted('close')).toBeFalsy();
  });

  it('still emits close on a background click after a press inside was released outside', () => {
    const overlay = document.querySelector('.modal-overlay') as HTMLElement;
    const content = document.querySelector('.modal-container .content') as HTMLElement;

    content.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    overlay.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(wrapper.emitted('close')).toBeFalsy();

    clickOverlay();
    expect(wrapper.emitted('close')).toHaveLength(1);
  });

  it('resets the overlay press state after a click so a subsequent bare click does not close', () => {
    const overlay = document.querySelector('.modal-overlay') as HTMLElement;

    clickOverlay();
    expect(wrapper.emitted('close')).toHaveLength(1);

    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(wrapper.emitted('close')).toHaveLength(1);
  });

  it('emits close event when escape key is pressed', async() => {
    document.dispatchEvent(new KeyboardEvent('keydown', {
      key:     'Escape',
      keyCode: 27,
    }));
    expect(wrapper.emitted('close')).toBeTruthy();
  });

  it('does not emit close event when clickToClose is false', async() => {
    await wrapper.setProps({ clickToClose: false });

    clickOverlay();
    expect(wrapper.emitted('close')).toBeFalsy();

    document.dispatchEvent(new KeyboardEvent('keydown', {
      key:     'Escape',
      keyCode: 27,
    }));

    expect(wrapper.emitted('close')).toBeFalsy();
  });

  it('sets a width for the modal container', async() => {
    const container = document.querySelector('.modal-container') as HTMLElement;

    expect(container).toBeTruthy();
    expect(container?.style.width).toBe('600px');
  });

  it('sets a percentage width for the modal container', async() => {
    await wrapper.setProps({ width: '50%' });
    const container = document.querySelector('.modal-container') as HTMLElement;

    expect(container).toBeTruthy();
    expect(container?.style.width).toBe('50%');
  });

  it('does not generate validation errors when setting a pixel width', async() => {
    const consoleErrorSpy = jest.spyOn(console, 'warn');

    consoleErrorSpy.mockImplementation(() => {});

    await wrapper.setProps({ width: '200px' });
    const container = document.querySelector('.modal-container') as HTMLElement;

    expect(container).toBeTruthy();
    expect(container?.style.width).toBe('200px');

    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it('generates validation errors with an invalid string for width', async() => {
    const consoleErrorSpy = jest.spyOn(console, 'warn');

    consoleErrorSpy.mockImplementation(() => {});

    await wrapper.setProps({ width: 'FAIL' });
    const container = document.querySelector('.modal-container') as HTMLElement;

    expect(container).toBeTruthy();
    expect(container?.style.width).toBe('600px');

    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
  });
});

describe('appModal accessible name', () => {
  const dialog = () => document.querySelector('.modal-container');

  // the MutationObserver watching the slot content reports asynchronously
  const settle = async() => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
  };

  beforeEach(() => {
    document.body.innerHTML = '<div id="modals"></div>';
  });

  afterEach(() => {
    wrapper?.unmount();
    document.body.innerHTML = '';
  });

  it('is not labelled when no element is marked with data-modal-title', async() => {
    wrapper = mount(AppModal, {
      attachTo: document.body,
      slots:    { default: '<div class="content">Modal content</div>' }
    });

    await settle();

    expect(dialog()?.getAttribute('aria-labelledby')).toBeNull();
  });

  it('is labelled by an element marked with data-modal-title', async() => {
    wrapper = mount(AppModal, {
      attachTo: document.body,
      slots:    { default: () => h('h4', { 'data-modal-title': '' }, 'Slot title') }
    });

    await settle();

    const titleId = dialog()?.getAttribute('aria-labelledby');

    expect(titleId).toBeTruthy();
    expect(document.getElementById(titleId as string)?.textContent).toBe('Slot title');
  });

  it('is labelled by the title of a Card rendered as its content', async() => {
    wrapper = mount(AppModal, {
      attachTo: document.body,
      slots:    { default: () => h(Card, null, { title: () => h('h4', 'Card title') }) }
    });

    await settle();

    const titleId = dialog()?.getAttribute('aria-labelledby');

    expect(titleId).toBeTruthy();
    expect(document.getElementById(titleId as string)?.textContent).toBe('Card title');
  });

  it('is labelled once a title renders after the modal itself', async() => {
    const showTitle = ref(false);

    wrapper = mount(AppModal, {
      attachTo: document.body,
      slots:    { default: () => (showTitle.value ? h('h4', { 'data-modal-title': '' }, 'Late title') : h('div', 'Loading')) }
    });

    await settle();

    expect(dialog()?.getAttribute('aria-labelledby')).toBeNull();

    showTitle.value = true;
    await nextTick();
    await settle();

    expect(dialog()?.getAttribute('aria-labelledby')).toBeTruthy();
  });

  it('keeps an aria-labelledby provided by the caller', async() => {
    document.body.innerHTML = '<div id="modals"></div><h4 id="external-title">External title</h4>';

    wrapper = mount(AppModal, {
      attachTo: document.body,
      attrs:    { 'aria-labelledby': 'external-title' },
      slots:    { default: () => h('h4', { 'data-modal-title': '' }, 'Slot title') }
    });

    await settle();

    expect(dialog()?.getAttribute('aria-labelledby')).toBe('external-title');
  });
});

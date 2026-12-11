/* eslint-disable jest/no-hooks */
import { h, nextTick } from 'vue';
import { mount, VueWrapper } from '@vue/test-utils';
import { createFocusTrap } from 'focus-trap';
import RcModal from '../RcModal.vue';
import { RC_MODAL_WIDTHS, widthFor, type RcModalSize } from '../types';

jest.mock('focus-trap', () => ({
  createFocusTrap: jest.fn((el, opts) => ({
    activate: jest.fn(() => {
      const tabbable = el?.querySelector?.('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');

      if (!tabbable && !opts?.fallbackFocus) {
        throw new Error('Your focus-trap must have at least one container with at least one tabbable node in it at all times');
      }
    }),
    deactivate: jest.fn(),
  })),
}));

type ResizeCallback = ConstructorParameters<typeof ResizeObserver>[0];

const resizeCallbacks: ResizeCallback[] = [];
const resizeObservers: ResizeObserverMock[] = [];

class ResizeObserverMock {
  disconnect = jest.fn();
  unobserve = jest.fn();
  observe = jest.fn();

  constructor(callback: ResizeCallback) {
    resizeCallbacks.push(callback);
    resizeObservers.push(this);
  }
}

global.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;

type MountOptions = Parameters<typeof mount>[1];

const mountModal = (options: MountOptions = {}): VueWrapper => mount(RcModal, {
  attachTo: document.body,
  ...options,
  props:    {
    show: true, title: 'Are you sure?', ...(options?.props || {})
  },
});

const dialog = () => document.querySelector('#modals .rc-modal') as HTMLElement;

const modalBody = () => document.querySelector('[data-testid="rc-modal-body"]') as HTMLElement;

const clickOverlay = () => {
  const overlay = document.querySelector('.rc-modal-overlay') as HTMLElement;

  overlay.dispatchEvent(new MouseEvent('mousedown', {
    bubbles: true, cancelable: true, button: 0
  }));
  overlay.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
  overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
};

const setBodyOverflow = (scrollHeight: number, clientHeight: number) => {
  const el = modalBody();

  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true });

  resizeCallbacks.forEach((callback) => callback([], {} as ResizeObserver));
};

describe('component: RcModal', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="modals"></div>';
    resizeCallbacks.length = 0;
    resizeObservers.length = 0;
    (createFocusTrap as jest.Mock).mockClear();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  describe('layout', () => {
    it('should group the title and the body in the content wrapper, with the actions beside it', () => {
      const wrapper = mountModal({
        slots: {
          default: '<p class="body-content">Body</p>',
          actions: '<button class="action-button">Delete</button>',
        },
      });

      const regions = Array.from(dialog().querySelectorAll(':scope > *')).map((el) => el.className);

      expect(regions).toStrictEqual(['content', 'actions']);

      const content = Array.from(dialog().querySelectorAll(':scope > .content > *')).map((el) => ['title', 'body'].find((region) => el.classList.contains(region)));

      expect(content).toStrictEqual(['title', 'body']);
      expect(dialog().querySelector('[data-testid="rc-modal-title"]')?.textContent?.trim()).toStrictEqual('Are you sure?');
      expect(dialog().querySelector('[data-testid="rc-modal-body"] .body-content')).toBeTruthy();
      expect(dialog().querySelector('[data-testid="rc-modal-actions"] .action-button')).toBeTruthy();

      wrapper.unmount();
    });

    it('should not render the actions row when neither footer slot is given', () => {
      const wrapper = mountModal();

      expect(document.querySelector('[data-testid="rc-modal-actions"]')).toBeNull();

      wrapper.unmount();
    });

    it('should pair the primary-action slot with a cancel button', () => {
      const wrapper = mountModal({ slots: { 'primary-action': '<button class="confirm">Delete</button>' } });

      const actions = document.querySelector('[data-testid="rc-modal-actions"]') as HTMLElement;

      expect(actions.querySelector('[data-testid="rc-modal-cancel"]')).toBeTruthy();
      expect(actions.querySelector('[data-testid="rc-modal-cancel"]')?.textContent?.trim()).toStrictEqual('%generic.cancel%');
      expect(actions.querySelector('.confirm')).toBeTruthy();
      expect(actions.querySelector('[data-testid="rc-modal-cancel"]')?.compareDocumentPosition(actions.querySelector('.confirm') as Node))
        .toBe(Node.DOCUMENT_POSITION_FOLLOWING);

      wrapper.unmount();
    });

    it('should render the supplied cancel button at the size the footer is specced at', () => {
      const wrapper = mountModal({ slots: { 'primary-action': '<button class="confirm">Delete</button>' } });

      const cancel = document.querySelector('[data-testid="rc-modal-cancel"]') as HTMLElement;

      expect(Array.from(cancel.classList)).toContain('btn-large');

      wrapper.unmount();
    });

    it('should let the actions slot replace the whole footer, cancel button included', () => {
      const wrapper = mountModal({ slots: { actions: '<button class="only">Just this</button>' } });

      const actions = document.querySelector('[data-testid="rc-modal-actions"]') as HTMLElement;

      expect(actions.querySelector('.only')).toBeTruthy();
      expect(actions.querySelector('[data-testid="rc-modal-cancel"]')).toBeNull();

      wrapper.unmount();
    });

    it('should let the title slot replace the title prop', () => {
      const wrapper = mountModal({ slots: { title: '<em class="rich-title">Restore <b>snapshot</b></em>' } });

      const title = document.querySelector('[data-testid="rc-modal-title"]');

      expect(title?.querySelector('.rich-title')).toBeTruthy();
      expect(title?.textContent).not.toContain('Are you sure?');

      wrapper.unmount();
    });

    it('should render no heading when neither the title prop nor the title slot is given', () => {
      const wrapper = mount(RcModal, { attachTo: document.body, props: { show: true } });

      expect(document.querySelector('[data-testid="rc-modal-title"]')).toBeNull();
      expect(dialog().getAttribute('aria-labelledby')).toBeNull();

      wrapper.unmount();
    });

    it('should teleport itself into the modals container', () => {
      const wrapper = mountModal();

      expect(dialog()).toBeTruthy();
      expect(document.querySelector('#modals .rc-modal-overlay')).toBeTruthy();

      wrapper.unmount();
    });
  });

  describe('size', () => {
    it.each([
      ['small', '480px'],
      ['medium', '640px'],
      ['large', '960px'],
    ])('should size a %s modal to %s', (size, expected) => {
      expect(widthFor(size as RcModalSize)).toStrictEqual(expected);
    });

    it.each([
      [undefined],
      [null],
      ['enormous'],
    ])('should fall back to medium for %s', (size) => {
      expect(widthFor(size as RcModalSize)).toStrictEqual('640px');
    });

    it('should hold the widths the design system specs, so a size means the same thing everywhere', () => {
      expect(RC_MODAL_WIDTHS).toStrictEqual({
        small: 480, medium: 640, large: 960
      });
    });

    it('should set no inline width on the dialog, since the custom property carries it', () => {
      const wrapper = mountModal();

      expect(dialog().style.width).toStrictEqual('');

      wrapper.unmount();
    });
  });

  describe('accessibility', () => {
    it('should name the dialog with its own title', () => {
      const wrapper = mountModal();
      const el = dialog();

      expect(el.getAttribute('role')).toStrictEqual('dialog');
      expect(el.getAttribute('aria-modal')).toStrictEqual('true');
      expect(document.getElementById(el.getAttribute('aria-labelledby') as string)?.textContent?.trim()).toStrictEqual('Are you sure?');

      wrapper.unmount();
    });

    it('should give each modal a distinct title id', () => {
      const first = mountModal();
      const second = mountModal({ props: { title: 'Move to a new project?' } });

      const ids = Array.from(document.querySelectorAll('#modals .rc-modal'))
        .map((el) => el.getAttribute('aria-labelledby'));

      expect(ids).toHaveLength(2);
      expect(ids[0]).not.toStrictEqual(ids[1]);

      first.unmount();
      second.unmount();
    });

    it('should make the dialog focusable without adding it to the tab order', () => {
      const wrapper = mountModal();

      expect(dialog().getAttribute('tabindex')).toStrictEqual('-1');

      wrapper.unmount();
    });

    it('should hold the trap until the modal is gone, rather than let focus-trap release it', () => {
      const wrapper = mountModal({ props: { clickToClose: false } });

      const opts = (createFocusTrap as jest.Mock).mock.calls[0][1];

      expect(opts.escapeDeactivates).toBe(false);

      wrapper.unmount();
    });

    it.each([true, false])('should let the trap pass clicks outside the dialog when clickToClose is %s, so a menu appended to the body still works', (clickToClose) => {
      const wrapper = mountModal({ props: { clickToClose } });

      const opts = (createFocusTrap as jest.Mock).mock.calls[0][1];

      expect(opts.allowOutsideClick).toBe(true);

      wrapper.unmount();
    });

    it.each([true, false])('should keep focus in the dialog when the background is pressed and clickToClose is %s', (clickToClose) => {
      const wrapper = mountModal({ props: { clickToClose } });
      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

      (document.querySelector('.rc-modal-overlay') as HTMLElement).dispatchEvent(press);

      expect(press.defaultPrevented).toBe(true);

      wrapper.unmount();
    });

    it('should leave a press inside the dialog alone, so fields still take focus and text can be selected', () => {
      const wrapper = mountModal();
      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

      dialog().dispatchEvent(press);

      expect(press.defaultPrevented).toBe(false);

      wrapper.unmount();
    });

    it('should deactivate the trap when it closes, so focus returns to the trigger', async() => {
      const wrapper = mountModal();

      await nextTick();
      await nextTick();

      const trap = (createFocusTrap as jest.Mock).mock.results[0].value;

      await wrapper.setProps({ show: false });

      expect(trap.deactivate).toHaveBeenCalledWith();

      wrapper.unmount();
    });

    it('should still activate the focus trap when the modal holds nothing tabbable', async() => {
      const wrapper = mountModal({ slots: { default: '<p>Restoring the snapshot, this may take a while.</p>' } });

      await nextTick();
      await nextTick();

      const trap = (createFocusTrap as jest.Mock).mock.results[0].value;

      expect(createFocusTrap).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ fallbackFocus: expect.stringContaining('#rc-modal-') })
      );
      expect(trap.activate.mock.results[0].type).toStrictEqual('return');

      wrapper.unmount();
    });
  });

  describe('show prop', () => {
    it('should render nothing while closed', () => {
      const wrapper = mountModal({ props: { show: false } });

      expect(document.querySelector('.rc-modal')).toBeNull();
      expect(document.querySelector('.rc-modal-overlay')).toBeNull();

      wrapper.unmount();
    });

    it('should render once shown, and tear down again when hidden', async() => {
      const wrapper = mountModal({ props: { show: false } });

      await wrapper.setProps({ show: true });
      expect(document.querySelector('.rc-modal')).toBeTruthy();

      await wrapper.setProps({ show: false });
      expect(document.querySelector('.rc-modal')).toBeNull();

      wrapper.unmount();
    });

    it('should arm the focus trap again when reopened', async() => {
      const wrapper = mountModal({ props: { show: false } });

      await wrapper.setProps({ show: true });
      await wrapper.setProps({ show: false });
      await wrapper.setProps({ show: true });
      await nextTick();

      expect((createFocusTrap as jest.Mock)).toHaveBeenCalledTimes(2);

      wrapper.unmount();
    });
  });

  describe('closing', () => {
    it('should emit close when the background is clicked', () => {
      const wrapper = mountModal();

      clickOverlay();

      expect(wrapper.emitted('close')).toHaveLength(1);

      wrapper.unmount();
    });

    it('should not emit close when a press starts inside the dialog and is released on the background', () => {
      const wrapper = mountModal();
      const overlay = document.querySelector('.rc-modal-overlay') as HTMLElement;

      dialog().dispatchEvent(new MouseEvent('mousedown', {
        bubbles: true, cancelable: true, button: 0
      }));
      overlay.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
      overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(wrapper.emitted('close')).toBeUndefined();
      expect(wrapper.emitted('cancel')).toBeUndefined();

      wrapper.unmount();
    });

    it('should not emit close when a press starts on the background and is released inside the dialog', () => {
      const wrapper = mountModal();
      const overlay = document.querySelector('.rc-modal-overlay') as HTMLElement;

      overlay.dispatchEvent(new MouseEvent('mousedown', {
        bubbles: true, cancelable: true, button: 0
      }));
      dialog().dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
      overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(wrapper.emitted('close')).toBeUndefined();
      expect(wrapper.emitted('cancel')).toBeUndefined();

      wrapper.unmount();
    });

    it('should not emit close when a child stops mouseup propagation after a background press', () => {
      const wrapper = mountModal();
      const overlay = document.querySelector('.rc-modal-overlay') as HTMLElement;
      const body = document.querySelector('[data-testid="rc-modal-body"]') as HTMLElement;

      body.addEventListener('mouseup', (e) => e.stopPropagation());

      overlay.dispatchEvent(new MouseEvent('mousedown', {
        bubbles: true, cancelable: true, button: 0
      }));
      body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
      overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(wrapper.emitted('close')).toBeUndefined();
      expect(wrapper.emitted('cancel')).toBeUndefined();

      wrapper.unmount();
    });

    it('should not emit close when a child stops mousedown propagation and release lands on the background', () => {
      const wrapper = mountModal();
      const overlay = document.querySelector('.rc-modal-overlay') as HTMLElement;
      const body = document.querySelector('[data-testid="rc-modal-body"]') as HTMLElement;

      body.addEventListener('mousedown', (e) => e.stopPropagation());

      overlay.dispatchEvent(new MouseEvent('mousedown', {
        bubbles: true, cancelable: true, button: 0
      }));
      body.dispatchEvent(new MouseEvent('mousedown', {
        bubbles: true, cancelable: true, button: 0
      }));
      overlay.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
      overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(wrapper.emitted('close')).toBeUndefined();
      expect(wrapper.emitted('cancel')).toBeUndefined();

      wrapper.unmount();
    });

    it('should not arm close on a non-primary mouse button press while still preventing default focus loss', () => {
      const wrapper = mountModal();
      const overlay = document.querySelector('.rc-modal-overlay') as HTMLElement;
      const press = new MouseEvent('mousedown', {
        bubbles: true, cancelable: true, button: 2
      });

      overlay.dispatchEvent(press);
      overlay.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 2 }));
      overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(press.defaultPrevented).toBe(true);
      expect(wrapper.emitted('close')).toBeUndefined();
      expect(wrapper.emitted('cancel')).toBeUndefined();

      wrapper.unmount();
    });

    it('should not emit close on a bare background click without a press on the background', () => {
      const wrapper = mountModal();

      (document.querySelector('.rc-modal-overlay') as HTMLElement).dispatchEvent(new MouseEvent('click'));

      expect(wrapper.emitted('close')).toBeUndefined();
      expect(wrapper.emitted('cancel')).toBeUndefined();

      wrapper.unmount();
    });

    it('should still emit cancel then close on a background click after a press inside was released outside', () => {
      const wrapper = mountModal();
      const overlay = document.querySelector('.rc-modal-overlay') as HTMLElement;

      dialog().dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(wrapper.emitted('close')).toBeUndefined();

      clickOverlay();
      expect(wrapper.emitted('cancel')).toHaveLength(1);
      expect(wrapper.emitted('close')).toHaveLength(1);

      wrapper.unmount();
    });

    it('should reset the overlay press state after a click so a subsequent bare click does not close', () => {
      const wrapper = mountModal();
      const overlay = document.querySelector('.rc-modal-overlay') as HTMLElement;

      clickOverlay();
      expect(wrapper.emitted('close')).toHaveLength(1);

      overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(wrapper.emitted('close')).toHaveLength(1);

      wrapper.unmount();
    });

    it('should not emit close when the dialog itself is clicked', () => {
      const wrapper = mountModal();

      dialog().dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(wrapper.emitted('close')).toBeUndefined();

      wrapper.unmount();
    });

    it('should emit cancel then close when Escape is pressed, and nothing else', () => {
      const wrapper = mountModal();

      dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      expect(Object.keys(wrapper.emitted())).toStrictEqual(['open', 'cancel', 'close']);
      expect(wrapper.emitted('cancel')).toHaveLength(1);
      expect(wrapper.emitted('close')).toHaveLength(1);

      wrapper.unmount();
    });

    it('should stay open after emitting close, since the consumer owns the show prop', async() => {
      const wrapper = mountModal();

      dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await nextTick();

      expect(wrapper.emitted('close')).toHaveLength(1);
      expect(dialog()).toBeTruthy();

      await wrapper.setProps({ show: false });

      expect(dialog()).toBeNull();

      wrapper.unmount();
    });

    it('should ignore keys that are not Escape', () => {
      const wrapper = mountModal();

      for (const key of ['Enter', ' ', 'a', 'Tab']) {
        dialog().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      }

      expect(wrapper.emitted('close')).toBeUndefined();
      expect(wrapper.emitted('cancel')).toBeUndefined();

      wrapper.unmount();
    });

    it('should not close on a background click when clickToClose is false', () => {
      const wrapper = mountModal({ props: { clickToClose: false } });

      clickOverlay();

      expect(wrapper.emitted('close')).toBeUndefined();

      wrapper.unmount();
    });

    it('should still close on Escape when clickToClose is false, so no modal is a keyboard trap', () => {
      const wrapper = mountModal({ props: { clickToClose: false } });

      dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      expect(wrapper.emitted('cancel')).toHaveLength(1);
      expect(wrapper.emitted('close')).toHaveLength(1);

      wrapper.unmount();
    });

    it('should close on Escape from a modal built with no cancel button', () => {
      const wrapper = mountModal({
        props: { clickToClose: false },
        slots: { actions: '<button class="only">Just this</button>' },
      });

      expect(document.querySelector('[data-testid="rc-modal-cancel"]')).toBeNull();

      dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      expect(wrapper.emitted('close')).toHaveLength(1);

      wrapper.unmount();
    });

    it.each([
      ['primary-action'],
      ['actions'],
    ])('should hand close to the %s slot', (slotName) => {
      const wrapper = mountModal({
        slots: {
          [slotName]: (context: { close: () => void }) => [
            h('button', { class: 'slot-close', onClick: context.close }, 'Confirm'),
          ],
        },
      });

      (document.querySelector('.slot-close') as HTMLElement).click();

      expect(wrapper.emitted('close')).toHaveLength(1);

      wrapper.unmount();
    });

    it('should close from the default cancel button', async() => {
      const wrapper = mountModal({ slots: { 'primary-action': '<button class="confirm">Delete</button>' } });

      await (document.querySelector('[data-testid="rc-modal-cancel"]') as HTMLElement).click();

      expect(wrapper.emitted('close')).toHaveLength(1);

      wrapper.unmount();
    });

    it('should leave no document-level Escape listener behind once unmounted', () => {
      const wrapper = mountModal();

      wrapper.unmount();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

      expect(wrapper.emitted('close')).toBeUndefined();
    });
  });

  describe('events', () => {
    it('should emit open when it appears, and again when it is reopened', async() => {
      const wrapper = mountModal({ props: { show: false } });

      expect(wrapper.emitted('open')).toBeUndefined();

      await wrapper.setProps({ show: true });

      expect(wrapper.emitted('open')).toHaveLength(1);

      await wrapper.setProps({ show: false });
      await wrapper.setProps({ show: true });

      expect(wrapper.emitted('open')).toHaveLength(2);

      wrapper.unmount();
    });

    it('should emit cancel then close from the supplied cancel button', async() => {
      const wrapper = mountModal({ slots: { 'primary-action': '<button class="confirm">Delete</button>' } });

      await (document.querySelector('[data-testid="rc-modal-cancel"]') as HTMLElement).click();

      expect(wrapper.emitted('cancel')).toHaveLength(1);
      expect(wrapper.emitted('close')).toHaveLength(1);
      expect(wrapper.emitted('primary-action')).toBeUndefined();

      wrapper.unmount();
    });

    it('should emit cancel then close from a background click', () => {
      const wrapper = mountModal();

      clickOverlay();

      expect(wrapper.emitted('cancel')).toHaveLength(1);
      expect(wrapper.emitted('close')).toHaveLength(1);

      wrapper.unmount();
    });

    it.each([
      ['primary-action'],
      ['actions'],
    ])('should hand close, cancel and primaryAction to the %s slot', (slotName) => {
      const wrapper = mountModal({
        slots: {
          [slotName]: (context: { close: () => void; cancel: () => void; primaryAction: () => void }) => [
            h('button', { class: 'slot-close', onClick: context.close }, 'Close'),
            h('button', { class: 'slot-cancel', onClick: context.cancel }, 'Cancel'),
            h('button', { class: 'slot-primary', onClick: context.primaryAction }, 'Confirm'),
          ],
        },
      });

      (document.querySelector('.slot-primary') as HTMLElement).click();

      expect(wrapper.emitted('primary-action')).toHaveLength(1);
      expect(wrapper.emitted('close')).toBeUndefined();

      (document.querySelector('.slot-close') as HTMLElement).click();

      expect(wrapper.emitted('close')).toHaveLength(1);
      expect(wrapper.emitted('cancel')).toBeUndefined();

      (document.querySelector('.slot-cancel') as HTMLElement).click();

      expect(wrapper.emitted('cancel')).toHaveLength(1);
      expect(wrapper.emitted('close')).toHaveLength(2);

      wrapper.unmount();
    });
  });

  describe('slot forwarding', () => {
    it.each([
      ['title'],
      ['default'],
      ['actions'],
      ['primary-action'],
    ])('should forward the %s slot through to the dialog', (slotName) => {
      const wrapper = mountModal({ slots: { [slotName]: '<i class="forwarded">forwarded</i>' } });

      expect(dialog().querySelector('.forwarded')).toBeTruthy();

      wrapper.unmount();
    });

    it('should forward only the slots the consumer gave, so the dialog keeps its own defaults', () => {
      const wrapper = mountModal({ slots: { 'primary-action': '<button class="confirm">Delete</button>' } });

      expect(document.querySelector('[data-testid="rc-modal-cancel"]')).toBeTruthy();
      expect(document.querySelector('.confirm')).toBeTruthy();

      wrapper.unmount();
    });
  });


  describe('teleport target', () => {
    it('should fall back to the body when the modals container is missing, rather than render nothing', () => {
      document.body.innerHTML = '';

      const wrapper = mountModal();

      expect(document.body.querySelector('.rc-modal-overlay .rc-modal')).toBeTruthy();

      wrapper.unmount();
    });

    it('should use the modals container once it is there, even if it arrived after the consumer mounted', async() => {
      document.body.innerHTML = '';

      const wrapper = mountModal({ props: { show: false } });

      document.body.insertAdjacentHTML('beforeend', '<div id="modals"></div>');
      await wrapper.setProps({ show: true });

      expect(dialog()).toBeTruthy();

      wrapper.unmount();
    });

    // It fades out where it faded in, rather than jumping to the body mid-transition
    it('should keep the modals container while it closes', async() => {
      const wrapper = mountModal({ global: { stubs: { teleport: true } } });

      await wrapper.setProps({ show: false });

      expect(wrapper.find('teleport-stub').attributes('to')).toBe('#modals');

      wrapper.unmount();
    });
  });

  describe('scrolling body', () => {
    it('should keep a body that fits out of the tab order, so short modals gain no empty stop', () => {
      const wrapper = mountModal({ slots: { default: '<p>Short.</p>' } });

      expect(modalBody().getAttribute('tabindex')).toBeNull();

      wrapper.unmount();
    });

    it('should make the body a tab stop while it scrolls, so its content is reachable by keyboard', async() => {
      const wrapper = mountModal({ slots: { default: '<p>Tall.</p>' } });

      setBodyOverflow(900, 300);
      await nextTick();

      expect(modalBody().getAttribute('tabindex')).toStrictEqual('0');

      wrapper.unmount();
    });

    it('should take the body back out of the tab order when it stops scrolling', async() => {
      const wrapper = mountModal({ slots: { default: '<p>Tall.</p>' } });

      setBodyOverflow(900, 300);
      await nextTick();
      setBodyOverflow(300, 300);
      await nextTick();

      expect(modalBody().getAttribute('tabindex')).toBeNull();

      wrapper.unmount();
    });

    it('should open focus on the first control rather than on the scrolling body', async() => {
      const wrapper = mountModal({
        slots: {
          default:          '<input class="in-body">',
          'primary-action': '<button class="confirm">Delete</button>',
        },
      });

      setBodyOverflow(900, 300);
      await nextTick();

      const opts = (createFocusTrap as jest.Mock).mock.calls[0][1];

      expect(modalBody().getAttribute('tabindex')).toStrictEqual('0');
      expect(opts.initialFocus()).toStrictEqual(document.querySelector('.in-body'));

      wrapper.unmount();
    });

    it('should open focus on the scrolling body ahead of the footer when the body holds nothing to focus', async() => {
      const wrapper = mountModal({ slots: { 'primary-action': '<button class="confirm">Delete</button>' } });

      setBodyOverflow(900, 300);
      await nextTick();

      const opts = (createFocusTrap as jest.Mock).mock.calls[0][1];

      expect(opts.initialFocus()).toStrictEqual(modalBody());

      wrapper.unmount();
    });

    it('should open focus on the element marked autofocus ahead of the first control', () => {
      const wrapper = mountModal({ slots: { default: '<input class="first"><input class="marked" autofocus>' } });

      const opts = (createFocusTrap as jest.Mock).mock.calls[0][1];

      expect(opts.initialFocus()).toStrictEqual(document.querySelector('.marked'));

      wrapper.unmount();
    });

    it('should open focus on the first control inside an autofocus wrapper that cannot take focus itself', () => {
      const wrapper = mountModal({ slots: { default: '<input class="first"><div autofocus><input class="inner"></div>' } });

      const opts = (createFocusTrap as jest.Mock).mock.calls[0][1];

      expect(opts.initialFocus()).toStrictEqual(document.querySelector('.inner'));

      wrapper.unmount();
    });

    it('should open focus on the footer when the body fits and holds nothing to focus', () => {
      const wrapper = mountModal({ slots: { 'primary-action': '<button class="confirm">Delete</button>' } });

      const opts = (createFocusTrap as jest.Mock).mock.calls[0][1];

      expect(opts.initialFocus()).toStrictEqual(document.querySelector('[data-testid="rc-modal-cancel"]'));

      wrapper.unmount();
    });

    it('should fall back to the scrolling body when the modal holds nothing else to focus', async() => {
      const wrapper = mountModal({ slots: { default: '<p>Nothing to focus in here.</p>' } });

      setBodyOverflow(900, 300);
      await nextTick();

      const opts = (createFocusTrap as jest.Mock).mock.calls[0][1];

      expect(opts.initialFocus()).toStrictEqual(modalBody());

      wrapper.unmount();
    });

    it('should name the scrolling body with the modal title, so it is not announced by its whole content', async() => {
      const wrapper = mountModal();

      setBodyOverflow(900, 300);
      await nextTick();

      expect(modalBody().getAttribute('role')).toStrictEqual('region');
      expect(document.getElementById(modalBody().getAttribute('aria-labelledby') as string)?.textContent?.trim())
        .toStrictEqual('Are you sure?');

      wrapper.unmount();
    });

    it('should leave a body that fits without a region role', () => {
      const wrapper = mountModal();

      expect(modalBody().getAttribute('role')).toBeNull();
      expect(modalBody().getAttribute('aria-labelledby')).toBeNull();

      wrapper.unmount();
    });

    it('should not claim to be a region when the modal has no title to name it with', async() => {
      const wrapper = mount(RcModal, { attachTo: document.body, props: { show: true } });

      setBodyOverflow(900, 300);
      await nextTick();

      expect(modalBody().getAttribute('tabindex')).toStrictEqual('0');
      expect(modalBody().getAttribute('role')).toBeNull();

      wrapper.unmount();
    });

    it('should stop watching the body once the modal is gone', () => {
      const wrapper = mountModal();

      expect(resizeObservers).toHaveLength(1);

      wrapper.unmount();

      expect(resizeObservers[0].disconnect).toHaveBeenCalledWith();
    });
  });

  // A disabled or hidden control keeps focus in Firefox (and jsdom), while Chrome drops it to
  // <body>; `blur()` stands in for Chrome. jsdom ignores blur() on a disabled control, so the
  // blur comes first, and the modal sees both changes together.
  describe('focus lost inside the modal', () => {
    const flushMutations = () => new Promise((resolve) => setTimeout(resolve));

    const mountWithActions = () => mountModal({ slots: { actions: '<button class="cancel">Cancel</button><button class="confirm">Delete</button>' } });

    const confirm = () => document.querySelector('.confirm') as HTMLButtonElement;

    const disableFocusedConfirm = async(focusDropsToBody = true) => {
      confirm().focus();
      if (focusDropsToBody) {
        confirm().blur();
      }
      confirm().disabled = true;
      await flushMutations();
    };

    it.each([
      ['drops focus to <body>', true],
      ['leaves focus on the control', false],
    ])('should move focus onto the dialog when the focused control is disabled and the browser %s', async(_, focusDropsToBody) => {
      const wrapper = mountWithActions();

      await disableFocusedConfirm(focusDropsToBody);

      expect(document.activeElement).toStrictEqual(dialog());

      wrapper.unmount();
    });

    it('should still close on Escape after the focused control is disabled', async() => {
      const wrapper = mountWithActions();

      await disableFocusedConfirm();
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      expect(wrapper.emitted('close')).toHaveLength(1);

      wrapper.unmount();
    });

    it('should hand focus back to the control once it is enabled again', async() => {
      const wrapper = mountWithActions();

      await disableFocusedConfirm();
      confirm().disabled = false;
      await flushMutations();

      expect(document.activeElement).toStrictEqual(confirm());

      wrapper.unmount();
    });

    it('should leave focus where the user moved it while the control was disabled', async() => {
      const wrapper = mountWithActions();
      const cancel = document.querySelector('.cancel') as HTMLButtonElement;

      await disableFocusedConfirm();
      cancel.focus();
      confirm().disabled = false;
      await flushMutations();

      expect(document.activeElement).toStrictEqual(cancel);

      wrapper.unmount();
    });

    it('should move focus onto the dialog when the focused control is hidden', async() => {
      const wrapper = mountWithActions();

      confirm().focus();
      confirm().hidden = true;
      await flushMutations();

      expect(document.activeElement).toStrictEqual(dialog());

      wrapper.unmount();
    });

    it('should not take focus back from a control outside the modal', async() => {
      const wrapper = mountWithActions();
      const outside = document.createElement('button');

      document.body.appendChild(outside);
      confirm().focus();
      outside.focus();
      await flushMutations();

      expect(document.activeElement).toStrictEqual(outside);

      wrapper.unmount();
    });
  });

  describe('attributes', () => {
    it('should merge a fallthrough class onto the dialog, so consumers can still be selected', () => {
      const wrapper = mountModal({ attrs: { class: 'prompt-remove' } });

      expect(dialog().classList).toContain('rc-modal');
      expect(dialog().classList).toContain('prompt-remove');

      wrapper.unmount();
    });

    it('should pass fallthrough attributes down to the dialog element', () => {
      const wrapper = mountModal({ attrs: { 'data-testid': 'my-modal' } });

      expect(dialog().getAttribute('data-testid')).toStrictEqual('my-modal');

      wrapper.unmount();
    });
  });
});

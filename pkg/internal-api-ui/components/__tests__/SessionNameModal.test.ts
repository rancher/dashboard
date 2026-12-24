import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import { LabeledInput } from '@components/Form/LabeledInput';
import SessionNameModal from '../SessionNameModal.vue';

const store = createStore({ getters: { 'i18n/t': () => (key: string) => `%${ key }%` } });

const RcModal = {
  name:     'RcModal',
  props:    ['show', 'title'],
  emits:    ['close'],
  template: '<div><slot /><slot name="actions" /></div>',
};
const RcButton = { template: '<button><slot /></button>' };

const mountModal = (props: { initialName?: string, taken?: string[] } = {}) => {
  const calls: string[] = [];
  const onClose = jest.fn(() => calls.push('close'));
  const onConfirm = jest.fn((name: string) => calls.push(`confirm ${ name }`));
  const wrapper = shallowMount(SessionNameModal, {
    props: {
      modal:        { show: true, onClose },
      title:        'Save as new session',
      confirmLabel: 'Save',
      initialName:  'Session 1',
      taken:        [],
      onConfirm,
      ...props,
    },
    global: {
      plugins: [store],
      stubs:   { RcModal, RcButton },
    },
  });

  return {
    wrapper, onClose, onConfirm, calls
  };
};

type Mounted = ReturnType<typeof mountModal>['wrapper'];

// The name field is `LabeledInput`, stubbed by `shallowMount`: its value and what it emits as typed into
const nameInput = (wrapper: Mounted) => ({
  value:    () => wrapper.findComponent(LabeledInput).props('value'),
  testid:   () => wrapper.findComponent(LabeledInput).attributes('data-testid'),
  setValue: (name: string) => {
    wrapper.findComponent(LabeledInput).vm.$emit('update:value', name);

    return wrapper.vm.$nextTick();
  },
});
const confirmButton = (wrapper: Mounted) => wrapper.find('[data-testid="api-ui-session-name-confirm"]');
const cancelButton = (wrapper: Mounted) => wrapper.find('[data-testid="api-ui-session-name-cancel"]');
const duplicate = (wrapper: Mounted) => wrapper.find('[data-testid="api-ui-session-name-duplicate"]');
const isDisabled = (wrapper: Mounted) => confirmButton(wrapper).attributes('disabled') !== undefined;

describe('component: SessionNameModal', () => {
  describe('the form', () => {
    it('should start the name at the initial name', () => {
      const { wrapper } = mountModal({ initialName: 'Session 3' });

      expect(nameInput(wrapper).testid()).toStrictEqual('api-ui-session-name-input');
      expect(nameInput(wrapper).value()).toStrictEqual('Session 3');
    });

    it('should take its title from its prop', () => {
      const { wrapper } = mountModal();

      expect(wrapper.findComponent(RcModal).props('title')).toStrictEqual('Save as new session');
    });

    it('should show the modal', () => {
      const { wrapper } = mountModal();

      expect(wrapper.findComponent(RcModal).props('show')).toStrictEqual(true);
    });

    it('should take the confirm label from its prop', () => {
      const { wrapper } = mountModal();

      expect(confirmButton(wrapper).text()).toStrictEqual('Save');
    });

    it('should enable Confirm for a name', () => {
      const { wrapper } = mountModal();

      expect(isDisabled(wrapper)).toStrictEqual(false);
    });
  });

  describe('an empty name', () => {
    it.each([
      [''],
      ['   '],
    ])('should disable Confirm for "%s"', async(name) => {
      const { wrapper } = mountModal();

      await nameInput(wrapper).setValue(name);

      expect(isDisabled(wrapper)).toStrictEqual(true);
    });

    it.each([
      [''],
      ['   '],
    ])('should call neither callback on submit for "%s"', async(name) => {
      const { wrapper, onClose, onConfirm } = mountModal();

      await nameInput(wrapper).setValue(name);
      await wrapper.find('form').trigger('submit');

      expect(onConfirm).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('should show no duplicate message', async() => {
      const { wrapper } = mountModal();

      await nameInput(wrapper).setValue('');

      expect(duplicate(wrapper).exists()).toStrictEqual(false);
    });
  });

  describe('a name already taken', () => {
    const taken = ['Work', 'Home'];

    it('should show the duplicate message', async() => {
      const { wrapper } = mountModal({ taken });

      await nameInput(wrapper).setValue('Work');

      expect(duplicate(wrapper).exists()).toStrictEqual(true);
      expect(duplicate(wrapper).text()).toStrictEqual('%internalApiUi.sessions.duplicate%');
    });

    it('should show it for the trimmed name', async() => {
      const { wrapper } = mountModal({ taken });

      await nameInput(wrapper).setValue('  Home ');

      expect(duplicate(wrapper).exists()).toStrictEqual(true);
    });

    it('should disable Confirm', async() => {
      const { wrapper } = mountModal({ taken });

      await nameInput(wrapper).setValue('Work');

      expect(isDisabled(wrapper)).toStrictEqual(true);
    });

    it('should do nothing on submit', async() => {
      const { wrapper, onClose, onConfirm } = mountModal({ taken });

      await nameInput(wrapper).setValue(' Work ');
      await wrapper.find('form').trigger('submit');

      expect(onConfirm).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('should not show it for a name that is not taken', async() => {
      const { wrapper } = mountModal({ taken });

      await nameInput(wrapper).setValue('Other');

      expect(duplicate(wrapper).exists()).toStrictEqual(false);
    });
  });

  describe('a valid name', () => {
    it('should confirm the trimmed name, then close, on submit', async() => {
      const {
        wrapper, onConfirm, onClose, calls
      } = mountModal();

      await nameInput(wrapper).setValue('  My session ');
      await wrapper.find('form').trigger('submit');

      expect(onConfirm).toHaveBeenCalledWith('My session');
      expect(onClose).toHaveBeenCalledWith();
      expect(calls).toStrictEqual(['confirm My session', 'close']);
    });

    it('should confirm the initial name when it is left alone', async() => {
      const { wrapper, onConfirm } = mountModal({ initialName: 'Session 2' });

      await wrapper.find('form').trigger('submit');

      expect(onConfirm).toHaveBeenCalledWith('Session 2');
    });

    it('should confirm, then close, on a Confirm click', async() => {
      const { wrapper, calls } = mountModal();

      await confirmButton(wrapper).trigger('click');

      expect(calls).toStrictEqual(['confirm Session 1', 'close']);
    });
  });

  describe('cancelling', () => {
    it('should close on Cancel, confirming nothing', async() => {
      const { wrapper, onClose, onConfirm } = mountModal();

      await cancelButton(wrapper).trigger('click');

      expect(onClose).toHaveBeenCalledWith(expect.anything());
      expect(onConfirm).not.toHaveBeenCalled();
    });

    it('should close when the modal asks to, confirming nothing', async() => {
      const { wrapper, onClose, onConfirm } = mountModal();

      wrapper.findComponent(RcModal).vm.$emit('close');
      await wrapper.vm.$nextTick();

      expect(onClose).toHaveBeenCalledWith();
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onConfirm).not.toHaveBeenCalled();
    });
  });

  describe('for assistive tech', () => {
    const field = (wrapper: Mounted) => wrapper.findComponent(LabeledInput);

    it('should mark the name as required', () => {
      const { wrapper } = mountModal();

      expect(field(wrapper).attributes('aria-required')).toStrictEqual('true');
    });

    it('should not mark a free name invalid or describe it', () => {
      const { wrapper } = mountModal({ taken: ['Other'] });

      expect(field(wrapper).attributes('aria-invalid')).toBeUndefined();
      expect(field(wrapper).attributes('aria-describedby')).toBeUndefined();
    });

    it('should mark a taken name invalid, described by the message', async() => {
      const { wrapper } = mountModal({ taken: ['Taken'] });

      await nameInput(wrapper).setValue('Taken');

      expect(field(wrapper).attributes('aria-invalid')).toStrictEqual('true');
      expect(field(wrapper).attributes('aria-describedby')).toStrictEqual(duplicate(wrapper).attributes('id'));
    });

    it('should announce the taken name message as an alert', async() => {
      const { wrapper } = mountModal({ taken: ['Taken'] });

      await nameInput(wrapper).setValue('Taken');

      expect(duplicate(wrapper).attributes('role')).toStrictEqual('alert');
    });
  });
});

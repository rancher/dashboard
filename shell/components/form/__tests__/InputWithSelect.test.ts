import { shallowMount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import InputWithSelect from '@shell/components/form/InputWithSelect.vue';

const InputWithSelectComponent = InputWithSelect as ReturnType<typeof defineComponent>;

describe('inputWithSelect.vue', () => {
  let consoleWarn: any;

  // eslint-disable-next-line jest/no-hooks
  beforeAll(() => {
    // eslint-disable-next-line no-console
    consoleWarn = console.warn;
  });

  // eslint-disable-next-line jest/no-hooks
  afterAll(() => {
    // eslint-disable-next-line no-console
    console.warn = consoleWarn;
  });

  it('does not throw a warning in the console', () => {
    jest.spyOn(console, 'warn').mockImplementation();

    shallowMount(
      InputWithSelectComponent,
      {
        props: {
          options: [
            {
              label: 'label1',
              value: 'val1',
            },
          ]
        }
      }
    );

    // eslint-disable-next-line no-console
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('applies joined-right class to the input container only when joinedRight is true', () => {
    const defaultWrapper = shallowMount(InputWithSelectComponent, { props: { options: [{ label: 'a', value: 'a' }] } });

    expect(defaultWrapper.find('.input-container').classes()).not.toContain('joined-right');
    defaultWrapper.unmount();

    const joinedWrapper = shallowMount(InputWithSelectComponent, {
      props: {
        options:     [{ label: 'a', value: 'a' }],
        joinedRight: true,
      }
    });

    expect(joinedWrapper.find('.input-container').classes()).toContain('joined-right');
    joinedWrapper.unmount();
  });
});

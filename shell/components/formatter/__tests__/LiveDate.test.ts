import { mount } from '@vue/test-utils';
import LiveDate from '@shell/components/formatter/LiveDate.vue';
import dayjs from 'dayjs';

const defaultMock = {
  $store: {
    getters: {
      'prefs/get':   jest.fn(),
      'i18n/t':      ( unitKey: string, { count }: any) => unitKey.split('.')[1] + (count > 1 ? 's' : ''),
      'i18n/exists': () => false,

    }
  },
};

describe('component: LiveDate', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2025-07-10T10:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should show a dash if no date is provided', () => {
    const wrapper = mount(LiveDate, { global: { mocks: defaultMock } });
    const element = wrapper.find('span');

    expect(element.text()).toBe('-');
  });

  it('should say just now when the time provided is the current time', async() => {
    const wrapper = await mount(LiveDate, {
      props:  { value: dayjs().toString() },
      global: { mocks: defaultMock }
    });

    const element = wrapper.find('span');

    expect(element.text()).toContain('Just now');
  });

  it('should translate just now when the translation exists', async() => {
    const wrapper = await mount(LiveDate, {
      props:  { value: Date.now(), addSuffix: true },
      global: { mocks: { $store: { getters: { ...defaultMock.$store.getters, 'i18n/exists': (key: string) => key === 'generic.justNow' } } } }
    });

    expect(wrapper.find('span').text()).toBe('%generic.justNow%');
  });

  it('should display difference between value and current time', async() => {
    const wrapper = await mount(LiveDate, {
      props:  { value: Date.now() - 5000 },
      global: { mocks: defaultMock }
    });

    const element = wrapper.find('span');

    expect(element.text()).toContain('5 %unit.sec%');
  });

  // this test calls a component method directly: we're testing this because it's how 'live' formatters are used in sortabletable
  it('should recompute and update the displayed value when prompted', async() => {
    const wrapper = await mount(LiveDate, {
      props:  { value: dayjs().toString() },
      global: { mocks: defaultMock }
    });

    let element = wrapper.find('span');

    expect(element.text()).toContain('Just now');
    await wrapper.vm.liveUpdate(Date.now() + 1000);

    element = wrapper.find('span');
    expect(element.text()).toContain('1 %unit.sec%');
  });

  it('should include ago suffix if enabled', async() => {
    const wrapper = await mount(LiveDate, {
      props:  { value: Date.now() - 5000, addSuffix: true },
      global: { mocks: defaultMock }
    });

    const element = wrapper.find('span');

    expect(element.text()).toContain('5 %unit.sec% ago');
  });

  it('should not add a suffix unless enabled', async() => {
    const wrapper = await mount(LiveDate, {
      props:  { value: Date.now() - 5000 },
      global: { mocks: defaultMock }
    });

    expect(wrapper.find('span').text()).toBe('5 %unit.sec%');
  });

  it('should not add a suffix to just now', async() => {
    const wrapper = await mount(LiveDate, {
      props:  { value: Date.now(), addSuffix: true },
      global: { mocks: defaultMock }
    });

    expect(wrapper.find('span').text()).toBe('Just now');
  });

  it('should add the suffix once the date is no longer just now', async() => {
    const wrapper = await mount(LiveDate, {
      props:  { value: Date.now(), addSuffix: true },
      global: { mocks: defaultMock }
    });

    await wrapper.vm.liveUpdate(Date.now() + 1000);

    expect(wrapper.find('span').text()).toBe('1 %unit.sec% ago');
  });

  it('should not say just now for a date in the future', async() => {
    const value = Date.now();
    const wrapper = await mount(LiveDate, {
      props:  { value },
      global: { mocks: defaultMock }
    });

    await wrapper.vm.liveUpdate(value - 5000);

    expect(wrapper.find('span').text()).toBe('5 %unit.sec%');
  });

  it('should drop the suffix when the value changes to the current time', async() => {
    const wrapper = await mount(LiveDate, {
      props:  { value: Date.now() - 5000, addSuffix: true },
      global: { mocks: defaultMock }
    });

    await wrapper.setProps({ value: Date.now() });

    expect(wrapper.find('span').text()).toBe('Just now');
  });

  it.each([
    [86400000, '1 %unit.day%'],
    [82800000, '23 %unit.hour%'],
    [3540000, '59 %unit.min%']
  ])('should use the largest sensible time unit', async(msAgo, displayValue) => {
    const wrapper = await mount(LiveDate, {
      props:  { value: Date.now() - msAgo },
      global: { mocks: defaultMock }
    });

    const element = wrapper.find('span');

    expect(element.text()).toContain(displayValue);
  });
});

import { mount } from '@vue/test-utils';
import Checked from '@shell/components/formatter/Checked.vue';

describe('component: Checked', () => {
  it.each([true, 'true'])('should display a checkmark when the value is true or "true"', (value: any) => {
    const wrapper = mount(Checked, { props: { value } });
    const checkmark = wrapper.find('.icon-checkmark');

    expect(checkmark.exists()).toBe(true);
  });

  it.each([false, '', 'abc'])('should not display a checkmark when the value is anything other than true or "true"', (value: any) => {
    const wrapper = mount(Checked, { props: { value } });

    const checkmark = wrapper.find('.icon-checkmark');

    expect(checkmark.exists()).toBe(false);
  });

  it.each([
    [true, '%generic.yes%'],
    ['true', '%generic.yes%'],
    [false, '%generic.no%'],
    ['', '%generic.no%'],
  ])('given %p should give screen readers the text %p', (value: any, expected: string) => {
    const wrapper = mount(Checked, { props: { value } });

    expect(wrapper.find('.sr-only').text()).toStrictEqual(expected);
  });

  it.each([true, false])('given %p should hide the visible mark from screen readers', (value: boolean) => {
    const wrapper = mount(Checked, { props: { value } });

    expect(wrapper.find('[aria-hidden="true"]').exists()).toStrictEqual(true);
  });

  it('should not mute the dash, which then lacks contrast on selected and hovered rows', () => {
    const wrapper = mount(Checked, { props: { value: false } });

    expect(wrapper.find('.text-muted').exists()).toStrictEqual(false);
  });
});

import { mount } from '@vue/test-utils';
import RcButton from './RcButton.vue';
import { DEPRECATED_API_WARNING } from './deprecation';

// Its own file so the module that remembers what has been reported starts
// empty, and ordered because that module is shared by every test in it.
describe('rcButton.vue deprecation warnings', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => warn.mockRestore());

  const deprecations = () => warn.mock.calls.filter(([message]) => message === DEPRECATED_API_WARNING);

  it('logs one summary warning covering the replacement api', () => {
    mount(RcButton, { props: { tertiary: true } });

    expect(warn).toHaveBeenCalledWith(DEPRECATED_API_WARNING);
  });

  it('says nothing more for any other deprecated prop or variant', () => {
    mount(RcButton, { props: { variant: 'primary' } });
    mount(RcButton, { props: { variant: 'secondary' } });
    mount(RcButton, { props: { variant: 'tertiary' } });
    mount(RcButton, { props: { variant: 'multiAction' } });
    mount(RcButton, { props: { multiAction: true } });
    mount(RcButton, { props: { small: true } });

    expect(deprecations()).toHaveLength(0);
  });

  it('says nothing for a current variant value', () => {
    mount(RcButton, { props: { variant: 'outline' } });

    expect(deprecations()).toHaveLength(0);
  });
});

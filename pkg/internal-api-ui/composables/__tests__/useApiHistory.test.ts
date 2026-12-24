import { ref } from 'vue';
import { ApiHistory, HISTORY_LIMIT, useApiHistory } from '../useApiHistory';

/** A history at its only url, `/v1/a` */
function withHistory(start: ApiHistory = { history: ['/v1/a'], at: 0 }) {
  const target = ref<ApiHistory>(start);

  return { target, ...useApiHistory(target) };
}

describe('composable: useApiHistory', () => {
  describe('navigate', () => {
    it('should add the url after the one shown and show it', () => {
      const { target, url, navigate } = withHistory();

      expect(navigate('/v1/b')).toStrictEqual(true);
      expect(target.value.history).toStrictEqual(['/v1/a', '/v1/b']);
      expect(url.value).toStrictEqual('/v1/b');
    });

    it('should drop what was gone forward to', () => {
      const { target, navigate } = withHistory({ history: ['/v1/a', '/v1/b', '/v1/c'], at: 0 });

      navigate('/v1/d');

      expect(target.value.history).toStrictEqual(['/v1/a', '/v1/d']);
      expect(target.value.at).toStrictEqual(1);
    });

    it('should add nothing for the url shown', () => {
      const { target, navigate } = withHistory();

      expect(navigate('/v1/a')).toStrictEqual(false);
      expect(target.value.history).toStrictEqual(['/v1/a']);
    });

    it('should add nothing for the url shown exactly, and change nothing', () => {
      const { target, navigate, replace } = withHistory();

      replace('/v1/a?pagesize=100');

      expect(navigate('/v1/a?pagesize=100')).toStrictEqual(false);
      expect(target.value.history).toStrictEqual(['/v1/a?pagesize=100']);
      expect(target.value.at).toStrictEqual(0);
      expect(target.value.asked).toStrictEqual({ '/v1/a?pagesize=100': '/v1/a' });
    });

    it('should put the url shown as it was asked for in the entry\'s place, adding no entry', () => {
      const { target, navigate, replace } = withHistory({ history: ['/v1/z', '/v1/a'], at: 1 });

      replace('/v1/a?pagesize=100');

      expect(navigate('/v1/a')).toStrictEqual(true);
      expect(target.value.history).toStrictEqual(['/v1/z', '/v1/a']);
      expect(target.value.at).toStrictEqual(1);
      expect(target.value.asked).toStrictEqual({});
    });

    it('should keep the last HISTORY_LIMIT urls', () => {
      const { target, navigate } = withHistory();

      for (let i = 0; i < HISTORY_LIMIT; i++) {
        navigate(`/v1/n${ i }`);
      }

      expect(target.value.history).toHaveLength(HISTORY_LIMIT);
      expect(target.value.history[0]).toStrictEqual('/v1/n0');
      expect(target.value.at).toStrictEqual(HISTORY_LIMIT - 1);
    });

    it('should forget what a url was asked for once it leaves the history', () => {
      const { target, navigate, replace } = withHistory();

      replace('/v1/a?pagesize=100');
      navigate('/v1/b');

      expect(target.value.asked).toStrictEqual({ '/v1/a?pagesize=100': '/v1/a' });

      for (let i = 0; i < HISTORY_LIMIT; i++) {
        navigate(`/v1/n${ i }`);
      }

      expect(target.value.asked).toStrictEqual({});
    });
  });

  describe('replace', () => {
    it('should reword the url shown, adding no entry', () => {
      const { target, url, replace } = withHistory();

      replace('/v1/a?pagesize=100');

      expect(target.value.history).toStrictEqual(['/v1/a?pagesize=100']);
      expect(url.value).toStrictEqual('/v1/a?pagesize=100');
    });

    it('should remember the url first asked for through several rewordings', () => {
      const { target, replace } = withHistory();

      replace('/v1/a?pagesize=100');
      replace('/v1/a?pagesize=100&exclude=x');

      expect(target.value.asked?.['/v1/a?pagesize=100&exclude=x']).toStrictEqual('/v1/a');
    });
  });

  describe('shows', () => {
    it.each([
      ['as reworded', '/v1/a?pagesize=100', true],
      ['as asked for', '/v1/a', true],
      ['another url', '/v1/b', false],
    ])('should say whether it shows the url %s', (_, url, expected) => {
      const { replace, shows } = withHistory();

      replace('/v1/a?pagesize=100');

      expect(shows(url)).toStrictEqual(expected);
    });

    it('should not show a url asked for at another entry', () => {
      const { navigate, replace, shows } = withHistory();

      replace('/v1/a?pagesize=100');
      navigate('/v1/b');

      expect(shows('/v1/a')).toStrictEqual(false);
    });
  });

  describe('back, forward and goTo', () => {
    it('should move through the history, and say where it can go', () => {
      const {
        url, back, forward, canGoBack, canGoForward
      } = withHistory({ history: ['/v1/a', '/v1/b'], at: 1 });

      back();

      expect([url.value, canGoBack.value, canGoForward.value]).toStrictEqual(['/v1/a', false, true]);

      forward();

      expect([url.value, canGoBack.value, canGoForward.value]).toStrictEqual(['/v1/b', true, false]);
    });

    it('should not move past either end', () => {
      const { target, back, forward } = withHistory();

      back();
      forward();

      expect(target.value.at).toStrictEqual(0);
    });

    it.each([
      [1, 1],
      [-1, 2],
      [3, 2],
      [1.5, 2],
    ])('goTo %s should leave it at %s, keeping the history', (index, expected) => {
      const { target, goTo } = withHistory({ history: ['/v1/a', '/v1/b', '/v1/c'], at: 2 });

      goTo(index);

      expect(target.value.at).toStrictEqual(expected);
      expect(target.value.history).toStrictEqual(['/v1/a', '/v1/b', '/v1/c']);
    });
  });
});

import { Plugin } from '@shell/core/plugin';

describe('Plugin route parent resolution', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uses the legacy layout declared by EmptyProductPage without logging a warning', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const plugin = new Plugin('test-pkg');

    plugin.addProduct('my-product');

    expect(plugin.routes).toHaveLength(1);
    expect(plugin.routes[0].parent).toStrictEqual('plain');
    expect(warnSpy).toHaveBeenCalledTimes(0);
  });

  it('uses a lowercased legacy layout declared by a custom page component without logging a warning', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const plugin = new Plugin('test-pkg');

    plugin.addProduct({ name: 'my-product', label: 'My Product' }, [
      {
        name:      'blank-page',
        label:     'Blank Page',
        component: { name: 'BlankPage', layout: 'Blank' },
      },
    ]);

    expect(plugin.routes).toHaveLength(1);
    expect(plugin.routes[0].parent).toStrictEqual('blank');
    expect(warnSpy).toHaveBeenCalledTimes(0);
  });

  it('defaults to the default parent when a custom page component declares no layout', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const plugin = new Plugin('test-pkg');

    plugin.addProduct({ name: 'my-product', label: 'My Product' }, [
      {
        name:      'overview',
        label:     'Overview',
        component: { name: 'OverviewPage' },
      },
    ]);

    expect(plugin.routes).toHaveLength(1);
    expect(plugin.routes[0].parent).toStrictEqual('default');
    expect(warnSpy).toHaveBeenCalledTimes(0);
  });

  it('includes plugin and route names when addRoute warns about a missing parent with no layout', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const plugin = new Plugin('my-ext');

    plugin.addRoute({
      name:      'ext-route',
      path:      '/ext-route',
      component: { name: 'ExtPage' },
    });

    expect(plugin.routes[0].parent).toStrictEqual('default');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[Extensions] "my-ext": route "ext-route" did not specify a parent route.')
    );
  });

  it('includes plugin and route names when addRoute warns about a legacy component layout', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const plugin = new Plugin('my-ext');

    plugin.addRoute({
      name:      'ext-plain-route',
      path:      '/ext-plain-route',
      component: { name: 'ExtPlainPage', layout: 'Plain' },
    });

    expect(plugin.routes[0].parent).toStrictEqual('plain');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[Extensions] "my-ext": route "ext-plain-route" did not specify a parent route.')
    );
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("using 'Plain' from component ExtPlainPage")
    );
  });
});

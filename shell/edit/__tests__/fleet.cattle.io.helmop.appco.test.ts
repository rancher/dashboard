import HelmOpComponent from '@shell/edit/fleet.cattle.io.helmop.vue';
import { _CREATE, _EDIT } from '@shell/config/query-params';
import { SUSE_APP_COLLECTION_REPO_URL } from '@shell/utils/fleet-appco';

/**
 * Unit tests for the App Collection deprecated-chart handling in `fetchAppCoCharts`.
 *
 * The method is exercised in isolation (invoked with a mocked `this`) rather than by mounting the
 * whole Options-API component, to keep the test focused on the two-call `catalog/chart` fallback and
 * the `appCoChartDeprecated` sourcing.
 */
describe('fleet.cattle.io.helmop: fetchAppCoCharts', () => {
  const REPO_NAME = 'fleet-appco-repo-2n9px';
  const fetchAppCoCharts = (HelmOpComponent as any).methods.fetchAppCoCharts;

  const makeContext = (catalogChartGetter: jest.Mock, chart = 'apache-apisix-dashboard') => ({
    appCoChartsLoading:   false,
    appCoChartEntries:    {},
    appCoChartDeprecated: false,
    value:                { spec: { helm: { chart } } },
    $store:               {
      dispatch: jest.fn().mockResolvedValue(undefined),
      getters:  { 'catalog/chart': catalogChartGetter },
    },
  });

  it('should fall back to including deprecated charts and flag the chart as deprecated', async() => {
    const catalogChartGetter = jest.fn()
      .mockReturnValueOnce(undefined)
      .mockReturnValueOnce({ versions: [{ version: '0.8.3' }], deprecated: true });
    const ctx = makeContext(catalogChartGetter);

    await fetchAppCoCharts.call(ctx, REPO_NAME);

    expect(catalogChartGetter).toHaveBeenNthCalledWith(1, {
      repoType: 'cluster', repoName: REPO_NAME, chartName: 'apache-apisix-dashboard', includeHidden: true
    });
    expect(catalogChartGetter).toHaveBeenNthCalledWith(2, {
      repoType: 'cluster', repoName: REPO_NAME, chartName: 'apache-apisix-dashboard', includeHidden: true, showDeprecated: true
    });
    expect(ctx.appCoChartDeprecated).toBe(true);
    expect(ctx.appCoChartEntries).toStrictEqual({ 'apache-apisix-dashboard': [{ version: '0.8.3' }] });
  });

  it('should resolve a non-deprecated chart on the first call without the fallback', async() => {
    const catalogChartGetter = jest.fn()
      .mockReturnValueOnce({ versions: [{ version: '1.41.0' }], deprecated: false });
    const ctx = makeContext(catalogChartGetter, 'alertmanager');

    await fetchAppCoCharts.call(ctx, REPO_NAME);

    expect(catalogChartGetter).toHaveBeenCalledTimes(1);
    expect(catalogChartGetter).toHaveBeenCalledWith({
      repoType: 'cluster', repoName: REPO_NAME, chartName: 'alertmanager', includeHidden: true
    });
    expect(ctx.appCoChartDeprecated).toBe(false);
    expect(ctx.appCoChartEntries).toStrictEqual({ alertmanager: [{ version: '1.41.0' }] });
  });

  it('should leave state unchanged when the chart is not found in either lookup', async() => {
    const catalogChartGetter = jest.fn().mockReturnValue(undefined);
    const ctx = makeContext(catalogChartGetter);

    await fetchAppCoCharts.call(ctx, REPO_NAME);

    expect(catalogChartGetter).toHaveBeenCalledTimes(2);
    expect(ctx.appCoChartEntries).toStrictEqual({});
    expect(ctx.appCoChartDeprecated).toBe(false);
  });

  it('should do nothing when no repo name is provided', async() => {
    const catalogChartGetter = jest.fn();
    const ctx = makeContext(catalogChartGetter);

    await fetchAppCoCharts.call(ctx, '');

    expect(ctx.$store.dispatch).not.toHaveBeenCalled();
    expect(catalogChartGetter).not.toHaveBeenCalled();
  });
});

describe('fleet.cattle.io.helmop: App Collection workspace', () => {
  const component = HelmOpComponent as any;
  const followHeader = component.watch.workspace;

  const makeContext = (query: Record<string, string>, realMode = _CREATE) => {
    const ctx: any = {
      realMode,
      isCreate:            realMode === _CREATE,
      isSuseAppCollection: true,
      sourceType:          'chart',
      $route:              { query },
      workspaceOptions:    ['fleet-default', 'team-a', 'team-b'],
      value:               {
        metadata:      { namespace: 'fleet-default' },
        spec:          { helm: { repo: SUSE_APP_COLLECTION_REPO_URL } },
        applyDefaults: jest.fn(),
      },
      updateValidationRules:         jest.fn(),
      updateAuth:                    jest.fn(),
      addAppCoImagePullSecretToSpec: jest.fn(),
      fetchAppCoCharts:              jest.fn(),
      fetchChartDefaults:            jest.fn(),
    };

    ctx.appCoWorkspace = component.computed.appCoWorkspace.call(ctx);

    return ctx;
  };

  it('should create the bundle in the workspace picked for the access token', () => {
    const ctx = makeContext({
      chart: 'redis', secret: 'appco-auth-abc', workspace: 'team-a'
    });

    component.mounted.call(ctx);

    expect(ctx.value.metadata.namespace).toBe('team-a');
    expect(ctx.updateAuth).toHaveBeenCalledWith('team-a/appco-auth-abc', 'helmSecretName');
  });

  it.each([
    ['it is the one the header showed before', 'fleet-default', ['fleet-default', 'team-a', 'team-b']],
    ['the form does not know the workspaces', 'team-a', []],
  ])('should keep the picked workspace when the header workspace changes and %s', (_, picked, workspaceOptions) => {
    const ctx = makeContext({ secret: 'appco-auth-abc', workspace: picked });

    ctx.workspaceOptions = workspaceOptions;
    component.mounted.call(ctx);
    followHeader.call(ctx, 'team-b', 'fleet-default');

    expect(ctx.value.metadata.namespace).toBe(picked);
  });

  it('should follow the header when no workspace was picked', () => {
    const ctx = makeContext({ secret: 'appco-auth-abc' });

    component.mounted.call(ctx);

    expect(ctx.updateAuth).toHaveBeenCalledWith('fleet-default/appco-auth-abc', 'helmSecretName');

    followHeader.call(ctx, 'team-b', 'fleet-default');

    expect(ctx.value.metadata.namespace).toBe('team-b');
  });

  it('should go back to the chart in the picked workspace on cancel', () => {
    const ctx = makeContext({
      chart: 'redis', version: '1.0.0', secret: 'fleet-appco-auth-abc', workspace: 'team-a'
    });

    ctx.$route.params = { cluster: '_' };
    ctx.$router = { push: jest.fn() };
    component.methods.onCancel.call(ctx);

    expect(ctx.$router.push).toHaveBeenCalledWith({
      name:   'c-cluster-fleet-application-appco-chart',
      params: { cluster: '_' },
      query:  {
        'repo-type': 'cluster', repo: 'fleet-appco-repo-abc', chart: 'redis', version: '1.0.0', secret: 'fleet-appco-auth-abc', workspace: 'team-a'
      },
    });
  });

  it('should not take a workspace from the URL when editing', () => {
    expect(makeContext({ workspace: 'team-a' }, _EDIT).appCoWorkspace).toBeUndefined();
  });
});

import { shallowMount } from '@vue/test-utils';
import Chart from '@shell/pages/c/_cluster/apps/charts/chart.vue';
import FailWhale from '@shell/components/FailWhale.vue';
import { APP_UPGRADE_STATUS } from '@shell/store/catalog';
import {
  CHART, REPO, REPO_TYPE, VERSION, DEPRECATED
} from '@shell/config/query-params';

jest.mock('clipboard-polyfill', () => ({ writeText: () => {} }));

describe('page: Chart Detail', () => {
  describe('computed: maintainers', () => {
    it('should return an empty array if no maintainers are provided', () => {
      const thisContext = {
        version:     {},
        versionInfo: null,
      };
      const result = (Chart.computed!.maintainers as () => any[]).call(thisContext);

      expect(result).toStrictEqual([]);
    });

    it('should return an empty array for empty maintainers arrays', () => {
      const thisContext = {
        version:     { maintainers: [] },
        versionInfo: { chart: { maintainers: [] } },
      };
      const result = (Chart.computed!.maintainers as () => any[]).call(thisContext);

      expect(result).toStrictEqual([]);
    });

    it('should prioritize maintainers from "version"', () => {
      const thisContext = {
        version: {
          maintainers: [
            { name: 'Version Maintainer', email: 'version@test.com' }
          ]
        },
        versionInfo: {
          chart: {
            maintainers: [
              { name: 'VersionInfo Maintainer', email: 'versioninfo@test.com' }
            ]
          }
        },
      };
      const result = (Chart.computed!.maintainers as () => any[]).call(thisContext);

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Version Maintainer');
    });

    it('should fall back to maintainers from "versionInfo"', () => {
      const thisContext = {
        version:     {},
        versionInfo: {
          chart: {
            maintainers: [
              { name: 'VersionInfo Maintainer', email: 'versioninfo@test.com' }
            ]
          }
        },
      };
      const result = (Chart.computed!.maintainers as () => any[]).call(thisContext);

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('VersionInfo Maintainer');
    });

    it('should correctly map all maintainer fields', () => {
      const thisContext = {
        version: {
          maintainers: [
            {
              name: 'Full Maintainer', email: 'full@test.com', url: 'http://full.com'
            }
          ]
        },
        versionInfo: null,
      };
      const result = (Chart.computed!.maintainers as () => any[]).call(thisContext);
      const expected = {
        id:    'Full Maintainer-0',
        name:  'Full Maintainer',
        href:  'http://full.com',
        label: 'Full Maintainer'
      };

      expect(result[0]).toStrictEqual(expected);
    });

    it('should handle maintainers with missing optional fields', () => {
      const thisContext = {
        version: {
          maintainers: [
            { name: 'No Email Maintainer', url: 'http://noemail.com' },
            { name: 'No URL Maintainer', email: 'nourl@test.com' },
            { name: 'Name Only Maintainer' },
            { url: 'http://noname.com' },
            { email: 'noname@test.com' }
          ]
        },
        versionInfo: null,
      };
      const result = (Chart.computed!.maintainers as () => any[]).call(thisContext);

      expect(result).toHaveLength(5);
      expect(result[0]).toStrictEqual({
        id:    'No Email Maintainer-0',
        name:  'No Email Maintainer',
        href:  'http://noemail.com',
        label: 'No Email Maintainer'
      });
      expect(result[1]).toStrictEqual({
        id:    'No URL Maintainer-1',
        name:  'No URL Maintainer',
        href:  'mailto:nourl@test.com',
        label: 'No URL Maintainer'
      });
      expect(result[2]).toStrictEqual({
        id:    'Name Only Maintainer-2',
        name:  'Name Only Maintainer',
        href:  null,
        label: 'Name Only Maintainer'
      });
      expect(result[3]).toStrictEqual({
        id:    'undefined-3',
        name:  undefined,
        href:  'http://noname.com',
        label: 'http://noname.com'
      });
      expect(result[4]).toStrictEqual({
        id:    'undefined-4',
        name:  undefined,
        href:  'mailto:noname@test.com',
        label: 'noname@test.com'
      });
    });
  });

  describe('methods: computeSelectedAppStatuses', () => {
    const defaultStatuses = [
      {
        icon: 'icon-alert-alt', color: 'error', tooltip: { key: 'generic.deprecated' }
      },
      {
        icon: 'icon-upgrade-alt', color: 'info', tooltip: { key: 'generic.upgradeable' }
      },
      {
        icon: 'icon-confirmation-alt', color: 'success', tooltip: { text: 'generic.installed (1.0.0)' }
      }
    ];

    it('returns only deprecated status when no app is selected', () => {
      const thisContext = {
        selectedInstalledApp: null,
        t:                    (key: string) => key
      };

      const result = (Chart.methods!.computeSelectedAppStatuses as (statuses: any[]) => any[]).call(thisContext, defaultStatuses);

      expect(result).toHaveLength(1);
      expect(result[0].icon).toBe('icon-alert-alt');
    });

    it('returns empty array when no app is selected and chart is not deprecated', () => {
      const thisContext = {
        selectedInstalledApp: null,
        t:                    (key: string) => key
      };

      const statusesWithoutDeprecated = [
        {
          icon: 'icon-upgrade-alt', color: 'info', tooltip: { key: 'generic.upgradeable' }
        },
        {
          icon: 'icon-confirmation-alt', color: 'success', tooltip: { text: 'generic.installed (1.0.0)' }
        }
      ];

      const result = (Chart.methods!.computeSelectedAppStatuses as (statuses: any[]) => any[]).call(thisContext, statusesWithoutDeprecated);

      expect(result).toHaveLength(0);
    });

    it('returns installed status with version for selected app', () => {
      const thisContext = {
        selectedInstalledApp: {
          upgradeAvailable: APP_UPGRADE_STATUS.NO_UPGRADE,
          spec:             { chart: { metadata: { version: '2.0.0' } } }
        },
        t: (key: string) => key
      };

      const result = (Chart.methods!.computeSelectedAppStatuses as (statuses: any[]) => any[]).call(thisContext, defaultStatuses);

      const installedStatus = result.find((s: any) => s.icon === 'icon-confirmation-alt');

      expect(installedStatus).toBeDefined();
      expect(installedStatus.tooltip.text).toContain('2.0.0');
    });

    it('returns upgradeable status when selected app is upgradeable', () => {
      const thisContext = {
        selectedInstalledApp: {
          upgradeAvailable: APP_UPGRADE_STATUS.SINGLE_UPGRADE,
          spec:             { chart: { metadata: { version: '1.5.0' } } }
        },
        t: (key: string) => key
      };

      const result = (Chart.methods!.computeSelectedAppStatuses as (statuses: any[]) => any[]).call(thisContext, defaultStatuses);

      const upgradeableStatus = result.find((s: any) => s.icon === 'icon-upgrade-alt');

      expect(upgradeableStatus).toBeDefined();
    });

    it('does not include upgradeable status when selected app is not upgradeable', () => {
      const thisContext = {
        selectedInstalledApp: {
          upgradeAvailable: APP_UPGRADE_STATUS.NO_UPGRADE,
          spec:             { chart: { metadata: { version: '1.5.0' } } }
        },
        t: (key: string) => key
      };

      const result = (Chart.methods!.computeSelectedAppStatuses as (statuses: any[]) => any[]).call(thisContext, defaultStatuses);

      const upgradeableStatus = result.find((s: any) => s.icon === 'icon-upgrade-alt');

      expect(upgradeableStatus).toBeUndefined();
    });

    it('includes all relevant statuses: deprecated, upgradeable, and installed', () => {
      const thisContext = {
        selectedInstalledApp: {
          upgradeAvailable: APP_UPGRADE_STATUS.SINGLE_UPGRADE,
          spec:             { chart: { metadata: { version: '1.5.0' } } }
        },
        t: (key: string) => key
      };

      const result = (Chart.methods!.computeSelectedAppStatuses as (statuses: any[]) => any[]).call(thisContext, defaultStatuses);

      expect(result).toHaveLength(3);

      const hasDeprecated = result.some((s: any) => s.icon === 'icon-alert-alt');
      const hasUpgradeable = result.some((s: any) => s.icon === 'icon-upgrade-alt');
      const hasInstalled = result.some((s: any) => s.icon === 'icon-confirmation-alt');

      expect(hasDeprecated).toBe(true);
      expect(hasUpgradeable).toBe(true);
      expect(hasInstalled).toBe(true);
    });
  });

  describe('computed: installedAppOptions', () => {
    const makeApp = (namespace: string, name: string, upgradeStatus: string) => ({
      id:               `${ namespace }/${ name }`,
      metadata:         { namespace, name },
      upgradeAvailable: upgradeStatus
    });

    it('returns empty array when no installed instances', () => {
      const thisContext = {
        installedInstances: [],
        t:                  (key: string) => key
      };

      const result = (Chart.computed!.installedAppOptions as () => any[]).call(thisContext);

      expect(result).toStrictEqual([]);
    });

    it('returns options without upgradeable suffix for non-upgradeable apps', () => {
      const thisContext = {
        installedInstances: [
          makeApp('default', 'my-app', APP_UPGRADE_STATUS.NO_UPGRADE)
        ],
        t: (key: string) => key
      };

      const result = (Chart.computed!.installedAppOptions as () => any[]).call(thisContext);

      expect(result).toHaveLength(1);
      expect(result[0]).toStrictEqual({
        value: 'default/my-app',
        label: 'default/my-app'
      });
    });

    it('adds upgradeable suffix for apps with available upgrade', () => {
      const thisContext = {
        installedInstances: [
          makeApp('cattle-system', 'rancher-app', APP_UPGRADE_STATUS.SINGLE_UPGRADE)
        ],
        t: (key: string) => key
      };

      const result = (Chart.computed!.installedAppOptions as () => any[]).call(thisContext);

      expect(result).toHaveLength(1);
      expect(result[0]).toStrictEqual({
        value: 'cattle-system/rancher-app',
        label: 'cattle-system/rancher-app (generic.upgradeable)'
      });
    });

    it('correctly labels mixed upgradeable and non-upgradeable apps', () => {
      const thisContext = {
        installedInstances: [
          makeApp('default', 'app-one', APP_UPGRADE_STATUS.NO_UPGRADE),
          makeApp('kube-system', 'app-two', APP_UPGRADE_STATUS.SINGLE_UPGRADE),
          makeApp('monitoring', 'app-three', APP_UPGRADE_STATUS.NOT_APPLICABLE)
        ],
        t: (key: string) => key
      };

      const result = (Chart.computed!.installedAppOptions as () => any[]).call(thisContext);

      expect(result).toHaveLength(3);
      expect(result[0].label).toBe('default/app-one');
      expect(result[1].label).toBe('kube-system/app-two (generic.upgradeable)');
      expect(result[2].label).toBe('monitoring/app-three');
    });
  });

  describe('methods: openReadme', () => {
    it('opens standalone readme URL with chart context and without theme query', () => {
      const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
      const resolve = jest.fn(() => ({ href: '/c/local/readme?x=y' }));
      const thisContext = {
        $router: { resolve },
        $route:  { params: { cluster: 'local' } },
        query:   {
          repoType:    'cluster',
          repoName:    'rancher-charts',
          chartName:   'test-chart',
          versionName: '',
          deprecated:  'false',
        },
        targetVersion: '1.2.3'
      };

      (Chart.methods!.openReadme as () => void).call(thisContext);

      expect(resolve).toHaveBeenCalledWith({
        name:   'readme',
        params: { cluster: 'local' },
        query:  {
          [REPO_TYPE]:          'cluster',
          [REPO]:               'rancher-charts',
          [CHART]:              'test-chart',
          [VERSION]:            '1.2.3',
          [DEPRECATED]:         'false',
          showAppReadme:        'false',
          hideReadmeFirstTitle: 'false',
        }
      });
      expect(openSpy).toHaveBeenCalledWith('/c/local/readme?x=y', '_blank');
      openSpy.mockRestore();
    });
  });

  describe('methods: installNewInstance', () => {
    it('should navigate to install page with correct query parameters', () => {
      const mockRouterPush = jest.fn();
      const thisContext = {
        $router: { push: mockRouterPush },
        $route:  { params: { cluster: 'local' } },
        $store:  { getters: { productId: 'explorer' } },
        query:   {
          repoType:    'cluster',
          repoName:    'rancher-charts',
          chartName:   'my-chart',
          versionName: '1.2.3',
          deprecated:  'false'
        }
      };

      (Chart.methods!.installNewInstance as () => void).call(thisContext);

      expect(mockRouterPush).toHaveBeenCalledWith({
        name:   'c-cluster-apps-charts-install',
        params: {
          cluster: 'local',
          product: 'explorer',
        },
        query: {
          'repo-type':    'cluster',
          repo:           'rancher-charts',
          chart:          'my-chart',
          version:        '1.2.3',
          deprecated:     'false',
          'new-instance': null
        }
      });
    });
  });

  describe('template', () => {
    const mountChart = (data = {}) => {
      return shallowMount(Chart as any, {
        data: () => ({
          chart: {
            deprecated: false, experimental: false, chartName: 'my-chart', chartNameDisplay: 'My Chart', icon: '', featured: false, versions: [], cardContent: { statuses: [], subHeaderItems: [{}] }
          },
          version:            null,
          versionInfo:        null,
          versionInfoError:   null,
          existing:           null,
          installedInstances: [],
          ...data,
        }),
        global: {
          mocks: {
            $fetchState: { pending: false },
            $store:      {
              getters: {
                currentCluster:    { workerOSs: ['linux'] },
                isRancher:         false,
                'cluster/canList': () => true,
                'prefs/get':       () => false,
                'i18n/t':          (key: string) => key,
              },
              dispatch: () => Promise.resolve(),
            },
            $route:  { query: {}, params: { cluster: 'local' } },
            $router: { resolve: () => ({ href: '' }) },
            t:       (key: string) => key,
          },
          stubs: {
            Loading: true, Banner: true, LazyImage: true, RcButton: true, RcButtonSplit: true, RcDropdownItem: true, RcHeading: true, LabeledSelect: true, ChartReadme: true, AppChartCardSubHeader: true, AppChartCardFooter: true
          },
        },
      });
    };

    it('should not render a nested main landmark inside the layout main', () => {
      const wrapper = mountChart();

      expect(wrapper.element.tagName).not.toBe('MAIN');
      expect(wrapper.find('main').exists()).toBe(false);
    });

    it('should outline the button that opens the readme separately', () => {
      const wrapper = mountChart({ versionInfo: { readme: '# My Chart' } });

      expect(wrapper.find('[data-testid="chart-open-readme"]').attributes('variant')).toBe('outline');
    });

    it('should show the error instead of the chart when the user cannot list apps', () => {
      const wrapper = shallowMount(Chart as any, {
        data:   () => ({ chart: null }),
        global: {
          mocks: {
            $fetchState: { pending: false },
            $store:      {
              getters: {
                currentCluster:    { workerOSs: ['linux'] },
                isRancher:         false,
                'cluster/canList': () => false,
                'prefs/get':       () => false,
                'i18n/t':          (key: string) => key,
              },
              dispatch: () => Promise.resolve(),
            },
            $route: { query: {}, params: { cluster: 'local' } },
            t:      (key: string) => key,
          },
        },
      });

      const failWhale = wrapper.findComponent(FailWhale);

      expect(failWhale.exists()).toBe(true);
      expect(failWhale.props('error')).toStrictEqual(new Error('catalog.charts.cannotListApps'));
      expect(wrapper.find('.chart-header').exists()).toBe(false);
    });
  });
});

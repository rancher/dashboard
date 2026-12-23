import { WorkloadsPodsListPagePo } from '@/cypress/e2e/po/pages/explorer/workloads-pods.po';
import TabbedPo from '@/cypress/e2e/po/components/tabbed.po';
import { SMALL_CONTAINER } from '@/cypress/e2e/tests/pages/explorer2/workloads/workload.utils';

describe('Tabbed extension tabs', { tags: ['@components', '@adminUser'] }, () => {
  const podsListPage = new WorkloadsPodsListPagePo('local');
  const tabbed = new TabbedPo();
  const namespace = 'default';
  let podName = '';

  beforeEach(() => {
    cy.login();

    cy.createPod(namespace, 'tabbed-ext', SMALL_CONTAINER.image).then((resp: any) => {
      podName = resp.body.metadata.name;
    });
  });

  afterEach(() => {
    if (podName) {
      cy.deleteRancherResource('v1', 'pods', `${ namespace }/${ podName }`, false);
    }
  });

  it('renders legacy RESOURCE_DETAIL tabs alongside RESOURCE_DETAIL_PAGE tabs and deduplicates shared names', () => {
    podsListPage.goTo();
    podsListPage.waitForPage();
    podsListPage.list().rowWithName(podName).self().should('be.visible');

    cy.window().then((win: any) => {
      const ext = win.document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$extension;

      expect(ext, '$extension manager').to.exist;

      ext.initBuiltinExtension('e2e-probe-ext-a', {
        default(plugin: any) {
          plugin.addTab('resource-detail-page', { resource: ['pod'] }, {
            name:      'ext-a-new-tab',
            label:     'Ext A New',
            component: () => Promise.resolve({ render: () => 'Ext A New Content' }),
          });
        },
      });

      ext.initBuiltinExtension('e2e-probe-ext-b', {
        default(plugin: any) {
          plugin.addTab('tab', { resource: ['pod'] }, {
            name:      'ext-b-legacy-tab',
            label:     'Ext B Legacy',
            component: () => Promise.resolve({ render: () => 'Ext B Legacy Content' }),
          });
        },
      });

      ext.initBuiltinExtension('e2e-probe-ext-c', {
        default(plugin: any) {
          plugin.addTab('resource-detail-page', { resource: ['pod'] }, {
            name:      'ext-c-shared-tab',
            label:     'Ext C Detail Page',
            component: () => Promise.resolve({ render: () => 'Ext C Detail Page Content' }),
          });
          plugin.addTab('tab', { resource: ['pod'] }, {
            name:      'ext-c-shared-tab',
            label:     'Ext C Legacy',
            component: () => Promise.resolve({ render: () => 'Ext C Legacy Content' }),
          });
        },
      });

      ext.initBuiltinExtension('e2e-probe-ext-d', {
        default(plugin: any) {
          plugin.addTab('tab', { resource: ['pod'] }, {
            name:      'ext-c-shared-tab',
            label:     'Ext D Clashing Legacy',
            component: () => Promise.resolve({ render: () => 'Ext D Clashing Content' }),
          });
        },
      });
    });

    podsListPage.list().rowWithName(podName).column(2).contains(podName)
      .click();

    tabbed.getTab('ext-a-new-tab').checkVisible();
    tabbed.getTab('ext-b-legacy-tab').checkVisible();

    tabbed.getTab('ext-c-shared-tab').self()
      .should('have.length', 1)
      .and('contain.text', 'Ext C Detail Page');
    tabbed.tabPanel('ext-c-shared-tab').should('have.length', 1);

    tabbed.getTab('e2e-probe-ext-d-ext-c-shared-tab').self()
      .should('have.length', 1)
      .and('contain.text', 'Ext D Clashing Legacy');

    tabbed.clickTabWithName('ext-b-legacy-tab');
    tabbed.tabPanel('ext-b-legacy-tab')
      .should('be.visible')
      .and('contain.text', 'Ext B Legacy Content');

    tabbed.clickTabWithName('e2e-probe-ext-d-ext-c-shared-tab');
    tabbed.tabPanel('e2e-probe-ext-d-ext-c-shared-tab')
      .should('be.visible')
      .and('contain.text', 'Ext D Clashing Content');
  });
});

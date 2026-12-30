import ClusterDashboardPagePo from '@/cypress/e2e/po/pages/explorer/cluster-dashboard.po';
import HomePagePo from '@/cypress/e2e/po/pages/home.po';

const PROBE_PLUGIN_ID = 'probe-invalid-location-config-0.1.0';
const PROBE_SCRIPT_PATH = `/${ PROBE_PLUGIN_ID }.js`;

describe('Extension with missing locationConfig', { tags: ['@extensions', '@adminUser'] }, () => {
  beforeEach(() => {
    cy.login();
  });

  it('skips the invalid registration and still renders the cluster dashboard and valid extension cards', () => {
    cy.intercept('GET', PROBE_SCRIPT_PATH, {
      statusCode: 200,
      headers:    { 'content-type': 'application/javascript' },
      body:       `window['${ PROBE_PLUGIN_ID }'] = {
        default(plugin) {
          plugin.addCard('cluster-dashboard-card', undefined, {
            label: 'Invalid Location Card',
            component: () => Promise.resolve({ render() { return null; } })
          });
          plugin.addCard('cluster-dashboard-card', {}, {
            label: 'Valid Location Card',
            component: () => Promise.resolve({ render() { return null; } })
          });
        }
      };`,
    }).as('probeExtensionScript');

    HomePagePo.goToAndWaitForGet();

    cy.window()
      .should((win: any) => {
        expect(
          win.document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$extension,
          '$extension manager is mounted'
        ).to.not.be.undefined;
      })
      .then(async(win: any) => {
        const ext = win.document.querySelector('#app').__vue_app__.config.globalProperties.$extension;

        await ext.loadAsync(PROBE_PLUGIN_ID, PROBE_SCRIPT_PATH);
      });

    cy.wait('@probeExtensionScript');

    const clusterDashboard = new ClusterDashboardPagePo('local');

    ClusterDashboardPagePo.navTo('local');
    clusterDashboard.waitForPage();
    clusterDashboard.resourceStatusCards().should('be.visible');

    cy.get('.extension-card-container .extension-card h3')
      .should('have.length', 1)
      .and('contain.text', 'Valid Location Card')
      .and('not.contain.text', 'Invalid Location Card');
  });
});

import { ChartsPage } from '@/cypress/e2e/po/pages/explorer/charts/charts.po';
import { ChartPage } from '@/cypress/e2e/po/pages/explorer/charts/chart.po';
import { InstallChartPage } from '@/cypress/e2e/po/pages/explorer/charts/install-charts.po';
import { CLUSTER_REPOS_BASE_URL } from '@/cypress/support/utils/api-endpoints';
import { MEDIUM_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';
import { runTestWhenChartAvailable } from '@/cypress/support/commands/rancher-api-commands';

const chartsPage = new ChartsPage();
const chartPage = new ChartPage();
const installChartPage = new InstallChartPage();

describe('Apps/Charts Helm operation tolerations', { tags: ['@explorer', '@adminUser'] }, () => {
  beforeEach(() => {
    cy.login();
    chartsPage.goTo();
    chartsPage.waitForPage();
  });

  it('sends automaticCPTolerations and operationTolerations on chart install', function() {
    runTestWhenChartAvailable('rancher-charts', 'rancher-logging', this, () => {
      ChartPage.navTo(null, 'Logging');
      chartPage.waitForChartHeader('Logging');
      chartPage.goToInstall();
      installChartPage.waitForChartPage('rancher-charts', 'rancher-logging');

      installChartPage.tolerationsCheckbox().checkVisible();
      installChartPage.tolerationsCheckbox().set();
      installChartPage.nextPage();
      installChartPage.nextPage();

      installChartPage.automaticCPTolerationsCheckbox().checkVisible();
      installChartPage.automaticCPTolerationsCheckbox().set();
      installChartPage.addTolerationButton().click();
      installChartPage.tolerationKeyInput(0).clear().type('dedicated');
      installChartPage.tolerationValueInput(0).clear().type('ops');

      cy.intercept('POST', `${ CLUSTER_REPOS_BASE_URL }/rancher-charts?action=install`, (req) => {
        req.reply({
          statusCode: 201,
          body:       {
            operationName:      'helm-operation-test',
            operationNamespace: 'cattle-logging-system',
          },
        });
      }).as('installChartWithTolerations');

      installChartPage.installChart();

      cy.wait('@installChartWithTolerations', MEDIUM_TIMEOUT_OPT).then(({ request }) => {
        expect(request.body.automaticCPTolerations).to.eq(true);
        expect(request.body.operationTolerations).to.deep.equal([
          {
            key:   'dedicated',
            value: 'ops',
          },
        ]);
      });
    });
  });
});

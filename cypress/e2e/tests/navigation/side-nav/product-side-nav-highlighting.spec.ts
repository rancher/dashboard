import HomePagePo from '@/cypress/e2e/po/pages/home.po';
import ProductNavPo from '@/cypress/e2e/po/side-bars/product-side-nav.po';
import { ChartsPage } from '@/cypress/e2e/po/pages/explorer/charts/charts.po';
import { ChartPage } from '@/cypress/e2e/po/pages/explorer/charts/chart.po';
import UsersPo from '@/cypress/e2e/po/pages/users-and-auth/users.po';
import RolesPo from '@/cypress/e2e/po/pages/users-and-auth/roles.po';
import ClusterProjectMembersPo from '@/cypress/e2e/po/pages/explorer/cluster-project-members.po';
import { BLANK_CLUSTER } from '@/cypress/support/utils/shell';
import { runTestWhenChartAvailable } from '@/cypress/support/commands/rancher-api-commands';
import { LONG_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';

Cypress.config();
describe('Side navigation: Highlighting ', { tags: ['@navigation', '@adminUser'] }, () => {
  const chartsPage = new ChartsPage();
  const chartPage = new ChartPage();
  const CHART = {
    name: 'Alerting Drivers',
    id:   'rancher-alerting-drivers',
    repo: 'rancher-charts'
  };

  beforeEach(() => {
    cy.login();
    cy.setUserPreference({ 'show-pre-release': true }, true); // Show pre-release versions so charts with only -rc versions appear on Charts page
    HomePagePo.goTo();
  });

  it('Cluster and Project members is highlighted correctly', () => {
    HomePagePo.goTo();

    const productNavPo = new ProductNavPo();
    const clusterMembership = new ClusterProjectMembersPo('local', 'cluster-membership');

    clusterMembership.navToClusterMenuEntry('local');
    // if we do not wait for the cluster page to load, then we get the old side nav from Users & Authentication
    clusterMembership.waitForPageWithSpecificUrl('/c/local/explorer');
    clusterMembership.navToSideMenuEntryByLabel('Cluster and Project Members');
    clusterMembership.waitForPage();
    productNavPo.activeNavItem().should('equal', 'Cluster and Project Members');
  });

  it('Chart and sub-pages are highlighted correctly', function() {
    runTestWhenChartAvailable(CHART.repo, CHART.id, this, () => {
      HomePagePo.goTo();
      chartsPage.goTo();
      chartsPage.waitForPage();

      const productNavPo = new ProductNavPo();

      productNavPo.visibleNavTypes().eq(0).should('be.visible').click()
        .then((link) => {
          cy.url().should('equal', link.prop('href'));
        });
      productNavPo.activeNavItem().should('equal', 'Charts');

      // Wait for charts page to load - check for chart container to appear
      chartsPage.chartCards().should('be.visible');

      // Search for the chart to ensure it's available
      chartsPage.chartsSearchFilterInput().type(CHART.name);
      // Wait for search results to filter
      chartsPage.chartsSearchFilterInput().should('have.value', CHART.name);
      // Wait for the URL to update and then assert the 'q' parameter's value.
      cy.location().should((loc) => {
        const params = new URLSearchParams(loc.search);

        expect(params.get('q')).to.eq(CHART.name);
      });
      // Ensure the specific chart exists before trying to click it
      chartsPage.getChartByName(CHART.name).self().should('be.visible');

      // Go to install page
      chartsPage.clickChart(CHART.name);

      // Wait for navigation to the chart page to complete
      chartPage.waitForPageWithSpecificUrl(undefined, `repo-type=cluster&repo=${ CHART.repo }&chart=${ CHART.id }`);
      productNavPo.activeNavItem().should('equal', 'Charts');

      chartPage.goToInstall();
      productNavPo.activeNavItem().should('equal', 'Charts');
    });
  });

  it('User Retention highlighting', () => {
    const usersPo = new UsersPo();
    const productNavPo = new ProductNavPo();

    usersPo.goTo();
    usersPo.waitForPage();
    productNavPo.activeNavItem().should('equal', 'Users');

    usersPo.userRetentionLink().click();
    productNavPo.activeNavItem().should('equal', 'Users');
  });

  it('Roles Template checks handling of hash in URL', () => {
    const productNavPo = new ProductNavPo();
    const roles = new RolesPo(BLANK_CLUSTER);
    const GLOBAL = 'GLOBAL';
    const CLUSTER = 'CLUSTER';

    roles.goTo(undefined, GLOBAL);
    roles.waitForPage(undefined, GLOBAL);
    // Wait for the tab's list container to actually render before looking for a row: the tab content
    // (scoped to #GLOBAL/#CLUSTER) can lag behind waitForPage, and rowWithName then times out because
    // the sortable-table-list-container is not there yet.
    roles.list(GLOBAL).checkVisible(LONG_TIMEOUT_OPT);
    roles.list(GLOBAL).rowWithName('Administrator').checkExists();
    productNavPo.activeNavItem().should('equal', 'Role Templates');

    roles.tabs().clickTabWithName(CLUSTER);
    roles.list(CLUSTER).checkVisible(LONG_TIMEOUT_OPT);
    roles.list(CLUSTER).rowWithName('Cluster Owner').checkExists();
    productNavPo.activeNavItem().should('equal', 'Role Templates');
  });

  it('Collapsed parent group retains group-highlight when a child item is selected', () => {
    const homePage = new HomePagePo();
    const productNavPo = new ProductNavPo();

    homePage.navToClusterMenuEntry('local');
    homePage.waitForPageWithSpecificUrl('/c/local/explorer', undefined, 'cluster-events');

    productNavPo.navToSideMenuGroupByLabel('Workloads');
    productNavPo.navToSideMenuEntryByLabel('DaemonSets');
    productNavPo.activeNavItem().should('contain', 'DaemonSets');

    productNavPo.groupByLabel('Workloads')
      .should('have.class', 'expanded')
      .and('have.class', 'group-highlight');

    productNavPo.groupByLabel('Workloads').find('i.toggle-accordion').first().click();

    productNavPo.groupByLabel('Workloads')
      .should('not.have.class', 'expanded')
      .and('have.class', 'group-highlight')
      .and('not.have.css', 'background-color', 'rgba(0, 0, 0, 0)');

    productNavPo.groupByLabel('More Resources')
      .should('not.have.class', 'group-highlight');

    productNavPo.navToSideMenuGroupByLabel('Storage');
    productNavPo.groupByLabel('Workloads').should('not.have.class', 'group-highlight');
    productNavPo.groupByLabel('Storage').should('have.class', 'group-highlight');

    productNavPo.groupByLabel('More Resources').find('i.toggle-accordion').first().click();
    productNavPo.groupByLabel('More Resources').contains('.accordion.has-children > .accordion-item > .header', 'Core').click();
    productNavPo.navToSideMenuEntryByLabel('ServiceAccounts');
    productNavPo.groupByLabel('More Resources').find('i.toggle-accordion').first().click();
    productNavPo.groupByLabel('More Resources')
      .should('not.have.class', 'expanded')
      .and('have.class', 'group-highlight');
  });

  after(() => {
    cy.setUserPreference({ 'show-pre-release': false });
  });
});

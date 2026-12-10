import { FleetDashboardListPagePo } from '@/cypress/e2e/po/pages/fleet/fleet-dashboard.po';
import ProductNavPo from '@/cypress/e2e/po/side-bars/product-side-nav.po';
import AssignToDialogPo from '@/cypress/e2e/po/components/assign-to-dialog.po';
import { BaseDetailPagePo } from '@/cypress/e2e/po/pages/base/base-detail-page.po';
import TabbedPo from '@/cypress/e2e/po/components/tabbed.po';
import { BaseListPagePo } from '@/cypress/e2e/po/pages/base/base-list-page.po';
import ResourceTablePo from '@/cypress/e2e/po/components/resource-table.po';

export class FleetClusterListPagePo extends BaseListPagePo {
  static url = `/c/_/fleet/fleet.cattle.io.cluster`;

  constructor() {
    super(FleetClusterListPagePo.url);
  }

  goTo() {
    return cy.visit(FleetClusterListPagePo.url);
  }

  static navTo() {
    const fleetDashboardPage = new FleetDashboardListPagePo('_');

    FleetDashboardListPagePo.navTo();
    fleetDashboardPage.waitForPage();

    const sideNav = new ProductNavPo();

    sideNav.navToSideMenuEntryByLabel('Clusters');
  }

  selectWorkspace(workspaceName = 'fleet-local') {
    return this.header().selectWorkspace(workspaceName);
  }

  unreadyReposCount(clusterName: string, options?: Partial<Cypress.Timeoutable>): Cypress.Chainable {
    return this.baseResourceList().rowWithName(clusterName).self().find('[data-testid="fleet-clusters-repos-unready"]', options);
  }

  resourcesSummary(index = 0): Cypress.Chainable {
    return this.self().find('[data-testid="fleet-summary-graph-trigger"]').eq(index);
  }

  resourcesSummaryPopover(): Cypress.Chainable {
    return cy.get('[data-testid="fleet-summary-graph-details"]');
  }

  editFleetCluster(workspace: string, clusterName: string): FleetClusterEditPo {
    return new FleetClusterEditPo(workspace, clusterName);
  }

  changeWorkspaceForm(): AssignToDialogPo {
    return new AssignToDialogPo();
  }
}

export class FleetClusterDetailsPo extends BaseDetailPagePo {
  private static createPath(fleetWorkspace: string, clusterName: string) {
    return `/c/_/fleet/fleet.cattle.io.cluster/${ fleetWorkspace }/${ clusterName }`;
  }

  static goTo(path: string): Cypress.Chainable<Cypress.AUTWindow> {
    throw new Error('invalid');
  }

  constructor(fleetWorkspace: string, clusterName: string) {
    super(FleetClusterDetailsPo.createPath(fleetWorkspace, clusterName));
  }

  clusterTabs(): TabbedPo {
    return new TabbedPo();
  }

  appBundlesList() {
    return new ResourceTablePo('[data-testid="tab-panel-applications"] [data-testid="sortable-table-list-container"]');
  }

  addAppButton() {
    return this.self().get('.btn').contains('Create App Bundle');
  }

  clusterLabels(): Cypress.Chainable {
    return this.self().find('.tag-data');
  }
}

export class FleetClusterEditPo extends BaseDetailPagePo {
  private static createPath(fleetWorkspace: string, clusterName: string) {
    return `/c/_/fleet/fleet.cattle.io.cluster/${ fleetWorkspace }/${ clusterName }`;
  }

  static goTo(path: string): Cypress.Chainable<Cypress.AUTWindow> {
    throw new Error('invalid');
  }

  constructor(fleetWorkspace = 'fleet-default', clusterName: string) {
    super(FleetClusterEditPo.createPath(fleetWorkspace, clusterName));
  }
}

import { BaseListPagePo } from '@/cypress/e2e/po/pages/base/base-list-page.po';
import FleetDashboardWorkspacePo from '@/cypress/e2e/po/components/fleet/fleet-dashboard-workspace.po';
import BurgerMenuPo from '@/cypress/e2e/po/side-bars/burger-side-menu.po';
import { LONG_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';

export class FleetDashboardListPagePo extends BaseListPagePo {
  static url: string;

  private static createPath(
    clusterId: string,
    queryParams?: Record<string, string>
  ) {
    const urlStr = `/c/${ clusterId }/fleet`;

    if (!queryParams) {
      return urlStr;
    }

    const params = new URLSearchParams(queryParams);

    return `${ urlStr }?${ params.toString() }`;
  }

  static goTo(clusterId = 'local'): Cypress.Chainable<Cypress.AUTWindow> {
    return super.goTo(FleetDashboardListPagePo.createPath(clusterId));
  }

  static navTo() {
    BurgerMenuPo.toggle();
    // Give extra time to ensure fleet comes up
    BurgerMenuPo.burgerMenuNavToMenubyLabel('Continuous Delivery', LONG_TIMEOUT_OPT);
  }

  constructor(clusterId: string) {
    super(FleetDashboardListPagePo.createPath(clusterId));
  }

  workspace(name: string) {
    return new FleetDashboardWorkspacePo(name);
  }

  emptyState() {
    return cy.get('[data-testid="fleet-dashboard-empty"]');
  }

  emptyStateCreateButton() {
    return cy.get('[data-testid="fleet-dashboard-empty-create"]');
  }

  noMatches() {
    return cy.get('[data-testid="fleet-dashboard-no-matches"]');
  }

  clearFilterButton() {
    return cy.get('[data-testid="fleet-dashboard-clear-filter"]');
  }

  query() {
    return cy.get('[data-testid="fleet-dashboard"] [data-testid="table-views-query"]');
  }

  /** Types a query, then leaves the box so its suggestions don't cover the page */
  filter(text: string) {
    this.query().focus().clear();

    return this.query().type(text).blur();
  }

  viewMenuButton() {
    return cy.get('[data-testid="fleet-dashboard"] [data-testid="table-views-view-menu"]');
  }

  /** Picks Cards or List under "View as" in the View menu. The menu stays open on a pick, so it is closed after */
  setLayout(layout: 'cards' | 'list') {
    this.viewMenuButton().click();
    cy.get(`[data-testid="table-views-layout-${ layout }"]`).click();

    return this.viewMenuButton().click();
  }

  /** The app bundle's details, in the slide-in panel */
  details() {
    return cy.get('[data-testid="fleet-dashboard-details"]');
  }

  /** Opens an app bundle's details from its name, then takes the pointer off the name so its tooltip closes */
  openDetails(workspace: string, appBundleId: string) {
    this.workspace(workspace).cardTitle(appBundleId).click();
    this.details().should('be.visible');
    this.workspace(workspace).cardTitle(appBundleId).trigger('mouseleave', { force: true });
    cy.get('.v-popper--theme-tooltip.v-popper__popper--shown').should('not.exist');

    return this.details();
  }

  /** Closes the details. Opening the dashboard again doesn't, as the route stays the same */
  closeDetails() {
    cy.get('[data-testid="rc-drawer-close"]').click();

    return this.details().should('not.exist');
  }

  detailsLink() {
    return cy.get('[data-testid="fleet-dashboard-details-link"]');
  }

  detailsClusters() {
    return cy.get('[data-testid="fleet-dashboard-details-clusters"]');
  }
}

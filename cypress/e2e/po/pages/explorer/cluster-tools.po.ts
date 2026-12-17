import PagePo from '@/cypress/e2e/po/pages/page.po';
import ProductNavPo from '@/cypress/e2e/po/side-bars/product-side-nav.po';
import RcItemCardPo from '@/cypress/e2e/po/components/rc-item-card.po';

export default class ClusterToolsPagePo extends PagePo {
  private static createPath(clusterId: string) {
    return `/c/${ clusterId }/explorer/tools`;
  }

  static goTo(clusterId: string): Cypress.Chainable<Cypress.AUTWindow> {
    return super.goTo(ClusterToolsPagePo.createPath(clusterId));
  }

  constructor(clusterId: string) {
    super(ClusterToolsPagePo.createPath(clusterId));
  }

  static navTo() {
    const sideNav = new ProductNavPo();

    sideNav.navToSideMenuEntryByLabel('Tools');
  }

  private clickAction(card: RcItemCardPo, actionLabel: string) {
    return card.openActionMenu().getMenuItem(actionLabel).click();
  }

  featureChartCards() {
    return cy.get('[data-testid="tools-app-chart-cards"]').find('[data-testid*="item-card-cluster"]');
  }

  getCardByName(name: string): RcItemCardPo {
    return RcItemCardPo.getCardByTitle(name);
  }

  /**
   * @param repo cluster repo name, e.g. `rancher-charts`
   * @param chartName chart name in the repo index, e.g. `rancher-supportability-review`
   */
  getCardByChart(repo: string, chartName: string): RcItemCardPo {
    return RcItemCardPo.getCardById(`cluster/${ repo }/${ chartName }`);
  }

  goToInstall(name: string) {
    return this.clickAction(this.getCardByName(name), 'Install');
  }

  deleteChart(name: string) {
    return this.clickAction(this.getCardByName(name), 'Remove');
  }

  deleteChartById(repo: string, chartName: string) {
    return this.clickAction(this.getCardByChart(repo, chartName), 'Remove');
  }

  editChart(name: string) {
    return this.clickAction(this.getCardByName(name), 'Edit current version');
  }

  getChartVersion(name: string) {
    return this.getCardByName(name).self().find('[data-testid="app-chart-card-sub-header-item"]').first();
  }
}

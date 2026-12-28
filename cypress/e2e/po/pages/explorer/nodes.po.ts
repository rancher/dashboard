import PagePo from '@/cypress/e2e/po/pages/page.po';
import NodesListPo from '@/cypress/e2e/po/lists/nodes-list.po';
import ResourceTablePo from '@/cypress/e2e/po/components/resource-table.po';
import BurgerMenuPo from '@/cypress/e2e/po/side-bars/burger-side-menu.po';
import ProductNavPo from '@/cypress/e2e/po/side-bars/product-side-nav.po';
import { nodesListResponse, StubNode } from '@/cypress/e2e/blueprints/explorer/nodes-roles-get';

export class NodesPagePo extends PagePo {
  private static createPath(clusterId: string) {
    return `/c/${ clusterId }/explorer/node`;
  }

  static goTo(clusterId: string): Cypress.Chainable<Cypress.AUTWindow> {
    return super.goTo(NodesPagePo.createPath(clusterId));
  }

  static navTo(clusterId = 'local') {
    const burgerMenu = new BurgerMenuPo();
    const sideNav = new ProductNavPo();

    burgerMenu.goToCluster(clusterId);
    sideNav.navToSideMenuEntryByLabel('Nodes');
  }

  /**
   * Serve the Nodes list's paginated requests from `nodes`. A page of the list is aliased `nodesPage`, a count (page size 1,
   * eg the check for etcd or worker labels, or a table views value's count) `nodesCount`
   */
  static stubNodes(nodes: StubNode[], clusterId = 'local') {
    const pathname = clusterId === 'local' ? '/v1/nodes' : `/k8s/clusters/${ clusterId }/v1/nodes`;
    const reply = (req: any) => {
      try {
        req.reply({ statusCode: 200, body: nodesListResponse(nodes, req.url) });
      } catch (e) {
        // Fails the request with why, rather than the stub, whose error wouldn't say which request it was
        req.reply({ statusCode: 400, body: { message: `${ e }`, url: req.url } });
      }
    };

    // Only the list's own paginated requests: others, eg the cluster dashboard's, go to the cluster. The later intercept is
    // matched first
    cy.intercept({
      method: 'GET', pathname, query: { page: '1' }
    }, reply).as('nodesPage');

    return cy.intercept({
      method: 'GET', pathname, query: { page: '1', pagesize: '1' }
    }, reply).as('nodesCount');
  }

  /**
   * Assert the latest request for a page of the list asked for `expected` in its `param`, all of its values for a repeated one
   */
  static checkLastPageRequest(param: 'sort' | 'filter', expected: string | string[]) {
    return cy.get('@nodesPage.all').should((calls: any) => {
      const params = new URL(calls[calls.length - 1].request.url).searchParams;

      expect(Array.isArray(expected) ? params.getAll(param) : params.get(param)).to.deep.equal(expected);
    });
  }

  /**
   * Assert a count request asked for `filters`, its `filter` params
   */
  static checkCountRequested(filters: string[]) {
    return cy.get('@nodesCount.all').should((calls: any) => {
      const asked = calls.map((call: any) => new URL(call.request.url).searchParams.getAll('filter'));

      expect(asked).to.deep.include(filters);
    });
  }

  constructor(clusterId: string) {
    super(NodesPagePo.createPath(clusterId));
  }

  nodesList(): NodesListPo {
    return new NodesListPo('[data-testid="cluster-node-list"]');
  }

  goToDetailsPage(elemName: string) {
    const resourceTable = new ResourceTablePo(this.self());

    return resourceTable.sortableTable().detailsPageLinkWithName(elemName).click();
  }
}

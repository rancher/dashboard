import { Interception, RouteHandler } from 'cypress/types/net-stubbing';
import LabeledSelectPo from '@/cypress/e2e/po/components/labeled-select.po';

const PAGE_ALIAS = 'resourceLabeledSelectPage';

/**
 * A ResourceLabeledSelect: a LabeledSelect of one resource type, fetched from the API. With server-side pagination it
 * requests a page at a time (`<resource path>?page=..&pagesize=..&sort=..`)
 */
export default class ResourceLabeledSelectPo extends LabeledSelectPo {
  /**
   * @param selector - the select
   * @param resourcePath - the path of the API requests for its resource type, e.g. `/v1/secrets`
   */
  constructor(selector: string, private resourcePath: string) {
    super(selector);
  }

  /**
   * Answer the select's page requests with the given handler, instead of the API
   */
  stubPages(handler: RouteHandler): Cypress.Chainable<null> {
    return cy.intercept({
      method: 'GET', pathname: this.resourcePath, query: { page: /^\d+$/ }
    }, handler).as(PAGE_ALIAS);
  }

  /**
   * Wait for the select's next page request (after `stubPages`)
   */
  waitForPage(): Cypress.Chainable {
    return cy.wait(`@${ PAGE_ALIAS }`);
  }

  /**
   * Every page request the select has made so far (after `stubPages`)
   */
  pageRequests(): Cypress.Chainable<Interception[]> {
    return cy.get(`@${ PAGE_ALIAS }.all`);
  }
}

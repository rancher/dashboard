import { CyHttpMessages, Interception } from 'cypress/types/net-stubbing';
import LabeledSelectPo from '@/cypress/e2e/po/components/labeled-select.po';
import { PagedResource } from '@/cypress/e2e/blueprints/components/labeled-select-pages';

const PAGE_ALIAS = 'resourceLabeledSelectPage';

/**
 * Delay for every page after the first, so a test can read the list while a page is in flight
 */
const NEXT_PAGE_DELAY_MS = 500;

/**
 * A ResourceLabeledSelect: a LabeledSelect of one resource type, fetched from the API. With server-side pagination it
 * requests a page at a time (`<resource path>?page=..&pagesize=..&sort=..`)
 */
export default class ResourceLabeledSelectPo extends LabeledSelectPo {
  /**
   * The text of a page request's `filter=metadata.name~"<text>"`, if it has one among its filters. Read from the url,
   * as a request can repeat `filter`
   */
  static nameFilter(url: string): string | undefined {
    return new URL(url).searchParams.getAll('filter')
      .find((f) => f.startsWith('metadata.name~'))
      ?.slice('metadata.name~'.length)
      .replace(/^"(.*)"$/, '$1');
  }

  /**
   * @param selector - the select
   * @param resourcePath - the path of the API requests for its resource type, e.g. `/v1/secrets`
   */
  constructor(selector: string, private resourcePath: string) {
    super(selector);
  }

  /**
   * Open or close the select, once it's enabled. It's disabled while ResourceLabeledSelect fetches, which can still be
   * the case after its first page has landed, and a click on it then is dropped
   */
  toggle() {
    this.self().should('not.have.class', 'vs--disabled');

    return super.toggle();
  }

  /**
   * Answer the select's page requests from the given resources instead of the API: the page each asks for (`page`,
   * `pagesize`), keeping only those whose name contains its `metadata.name~` filter. Other filters are ignored
   */
  stubPages(resources: PagedResource[], resourceType: string): Cypress.Chainable<null> {
    return cy.intercept({
      method: 'GET', pathname: this.resourcePath, query: { page: /^\d+$/ }
    }, (req: CyHttpMessages.IncomingHttpRequest) => {
      const page = Number(req.query.page) || 1;
      const nameFilter = ResourceLabeledSelectPo.nameFilter(req.url);
      const matching = nameFilter ? resources.filter((r) => r.metadata.name.includes(nameFilter)) : resources;
      const pageSize = Number(req.query.pagesize) || matching.length;

      req.reply({
        statusCode: 200,
        delay:      page > 1 ? NEXT_PAGE_DELAY_MS : 0,
        body:       {
          type:  'collection',
          resourceType,
          count: matching.length,
          pages: Math.ceil(matching.length / pageSize),
          data:  matching.slice((page - 1) * pageSize, page * pageSize),
        }
      });
    }).as(PAGE_ALIAS);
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

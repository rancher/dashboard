import PagePo from '@/cypress/e2e/po/pages/page.po';
import ComponentPo from '@/cypress/e2e/po/components/component.po';
import ListRowPo from '@/cypress/e2e/po/components/list-row.po';
import SortableTablePo from '@/cypress/e2e/po/components/sortable-table.po';
import ResourceListMastheadPo from '@/cypress/e2e/po/components/ResourceList/resource-list-masthead.po';
import { LONG_TIMEOUT_OPT, MEDIUM_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';

/**
 * Page objects for the probes the extension compatibility suite's test extension
 * (`rancher/elemental-ui` @ `compatibility-tests-version`) renders. Each probe writes a fixed
 * string, so a test asserts the string rather than how the extension got there.
 */

/** Panel on the repositories list whose `setup()` calls `useRoute()` (rancher/dashboard#18635) */
export class UseRouteProbePo extends ComponentPo {
  constructor() {
    super('[data-testid="extension-use-route-probe"]');
  }
}

/** The extension's own list of machine inventories, rendered by its bundled `ResourceList` */
export class MachineInventoryListPagePo extends PagePo {
  static readonly TYPE = 'elemental.cattle.io.machineinventory';

  // The real cluster id, not `_`: before 2.14 the `c/_` form renders the product but never
  // resolves a cluster to list against, so the table stays empty
  constructor(clusterId = 'local') {
    super(`/elemental/c/${ clusterId }/${ MachineInventoryListPagePo.TYPE }`);
  }

  /** Full page load straight onto the list: the "hard refresh" case */
  coldLoad(options?: Partial<Cypress.VisitOptions>) {
    return cy.visit(this.path, options);
  }

  masthead() {
    return new ResourceListMastheadPo(this.self());
  }

  list() {
    // Built from a selector so each call queries the DOM again
    return new SortableTablePo('[data-testid="sortable-table-list-container"]');
  }

  /** A resource row by name, queried again on each use. The list groups rows under namespace headers */
  row(name: string) {
    return new ListRowPo(() => this.list().rowElementWithName(name, LONG_TIMEOUT_OPT, true));
  }

  /** The link the Name cell renders when the row's `detailLocation` resolves */
  detailLink(row: ListRowPo) {
    return row.self().find('td.col-link-detail a');
  }
}

/** The extension's Resources API demo page, one button per API method */
export class ResourcesApiProbePo extends ComponentPo {
  constructor() {
    super('.dashboard-root');
  }

  availability() {
    return this.self().find('[data-testid="resources-api-availability"]', MEDIUM_TIMEOUT_OPT);
  }

  result() {
    return this.self().find('[data-testid="resources-api-result"]', MEDIUM_TIMEOUT_OPT);
  }

  /** Click a probe's button. Its outcome is written to `result()` */
  run(id: string) {
    return this.self().find(`[data-testid="resources-api-${ id }"]`, MEDIUM_TIMEOUT_OPT).scrollIntoView().click();
  }
}

/** The marker every Product Registration API probe page renders */
export class ProdRegProbePo extends ComponentPo {
  constructor() {
    super('[data-testid="prod-reg-probe"]');
  }
}

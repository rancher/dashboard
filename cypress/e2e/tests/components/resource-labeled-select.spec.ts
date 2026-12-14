import HomePagePo from '@/cypress/e2e/po/pages/home.po';
import { ChartPage } from '@/cypress/e2e/po/pages/explorer/charts/chart.po';
import { InstallChartPage } from '@/cypress/e2e/po/pages/explorer/charts/install-charts.po';
import RadioGroupInputPo from '@/cypress/e2e/po/components/radio-group-input.po';
import ResourceLabeledSelectPo from '@/cypress/e2e/po/components/resource-labeled-select.po';
import NodeSchedulingPo from '@/cypress/e2e/po/components/workloads/node-scheduling.po';
import { WorkloadsDeploymentsListPagePo, WorkloadsDeploymentsCreatePagePo } from '@/cypress/e2e/po/pages/explorer/workloads/workloads-deployments.po';
import { runTestWhenChartAvailable } from '@/cypress/support/commands/rancher-api-commands';
import { generateNodes, generateSecrets, replyWithPage, PagedResource } from '@/cypress/e2e/blueprints/components/labeled-select-pages';

/**
 * Fewer entries than the smallest page, so the list never scrolls
 */
const FEW = 5;

/**
 * Enough entries for several pages, whatever page size the window gives
 */
const MANY = 120;

/**
 * A page with a ResourceLabeledSelect that paginates server-side
 */
interface SelectHost {
  name: string;
  tags: string[];
  resourceType: string;
  /** The `sort` the select's requests use */
  sort: string;
  generate: (count: number) => PagedResource[];
  before?: () => void;
  after?: () => void;
  /** Run a test, or skip it when the page can't be shown here */
  run: (mochaContext: { skip: () => void }, test: () => void) => void;
  /** Go to the page and return the select */
  open: () => ResourceLabeledSelectPo;
}

const namespacedHost: SelectHost = {
  name:         'namespaced resources, grouped by namespace (Rancher Backups S3 credential secret)',
  tags:         ['@charts'],
  resourceType: 'secret',
  sort:         'metadata.namespace,metadata.name',
  generate:     generateSecrets,
  // Show pre-release versions so charts with only -rc versions appear
  before:       () => cy.setUserPreference({ 'show-pre-release': true }, true),
  after:        () => cy.setUserPreference({ 'show-pre-release': false }),
  run:          (mochaContext, test) => runTestWhenChartAvailable('rancher-charts', 'rancher-backup', mochaContext, test),
  open:         () => {
    const chartPage = new ChartPage();
    const installPage = new InstallChartPage();

    ChartPage.navTo(undefined, 'Rancher Backups');
    chartPage.waitForChartPage('rancher-charts', 'rancher-backup');
    chartPage.goToInstall();
    installPage.nextPage();
    installPage.waitForChartPage('rancher-charts', 'rancher-backup');

    // Use an S3-compatible object store
    new RadioGroupInputPo('[chart="[chart: cluster/rancher-charts/rancher-backup]"]').set(1);

    return new ResourceLabeledSelectPo('[data-testid="S3-credentialSecret"]', '/v1/secrets');
  }
};

const notNamespacedHost: SelectHost = {
  name:         'resources that are not namespaced (Deployment node scheduling node)',
  tags:         [],
  resourceType: 'node',
  sort:         'metadata.name',
  generate:     generateNodes,
  run:          (_, test) => test(),
  open:         () => {
    const listPage = new WorkloadsDeploymentsListPagePo('local');
    const createPage = new WorkloadsDeploymentsCreatePagePo('local');
    const nodeScheduling = new NodeSchedulingPo();

    WorkloadsDeploymentsListPagePo.navTo();
    listPage.waitForPage();
    listPage.navigateToCreatePage();
    createPage.waitForPage();
    createPage.horizontalTabs().clickTabWithSelector('[data-testid="btn-pod"]');
    createPage.podTabs().clickTabWithSelector('[data-testid="btn-nodeScheduling-pod"]');
    nodeScheduling.selectSpecificNode();

    return nodeScheduling.nodeSelect();
  }
};

describe('ResourceLabeledSelect', { tags: ['@components', '@adminUser'] }, () => {
  describe('server-side pagination', () => {
    [namespacedHost, notNamespacedHost].forEach((host) => {
      describe(host.name, { tags: host.tags }, () => {
        /**
         * Go to the select and serve `count` generated resources a page at a time. Returns the select and the
         * resources' names in list order
         */
        const openWithPages = (count: number): { select: ResourceLabeledSelectPo, names: string[] } => {
          const resources = host.generate(count);
          const select = host.open();

          select.stubPages(replyWithPage(resources, host.resourceType));

          return { select, names: resources.map((r) => r.metadata.name) };
        };

        /**
         * Open the select and check its first request. Yields the page size it asked for
         */
        const openFirstPage = (select: ResourceLabeledSelectPo): Cypress.Chainable<number> => {
          select.toggle();

          return select.waitForPage().then(({ request }) => {
            expect(request.query).to.include({ page: '1', sort: host.sort });

            return Number(request.query.pagesize);
          });
        };

        before(() => {
          cy.login();
          host.before?.();
        });

        beforeEach(() => {
          cy.login();
          HomePagePo.goTo();
        });

        after(() => {
          host.after?.();
        });

        describe('fewer entries than a page', () => {
          it('shows every entry without the list scrolling or loading more', function() {
            host.run(this, () => {
              const { select } = openWithPages(FEW);

              openFirstPage(select);
              select.selectableOptions().should('have.length', FEW);
              select.checkListScrolls(false);
              select.paginationCount().should('not.exist');

              select.scrollListToBottom();
              select.selectableOptions().should('have.length', FEW);
              select.pageRequests().should('have.length', 1);
            });
          });

          it('moves through every entry with the keyboard, without loading more, and picks one', function() {
            host.run(this, () => {
              const { select, names } = openWithPages(FEW);

              openFirstPage(select);
              select.highlightedOption().should('contain.text', names[0]);

              // Past the last entry
              select.pressKey('{downArrow}'.repeat(FEW));
              select.highlightedOption().should('contain.text', names[FEW - 1]);
              select.pageRequests().should('have.length', 1);

              select.pressKey('{enter}');
              select.checkContainsOptionSelected(names[FEW - 1]);
            });
          });
        });

        describe('more entries than a page', () => {
          it('loads the next page at the end of the list, keeping the entries in view still', function() {
            host.run(this, () => {
              const { select } = openWithPages(MANY);

              openFirstPage(select).then((pageSize) => {
                select.selectableOptions().should('have.length', pageSize);
                select.checkListScrolls(true);
                select.paginationCount().should('contain.text', `${ pageSize } / ${ MANY }`);

                // Move the highlight off the first entry: vue-select moves it back there, and scrolls to it, when its options change
                select.pressKey('{downArrow}'.repeat(3));
                select.scrollListToBottom();

                select.topVisibleOption().then((before) => {
                  select.highlightedOption().invoke('text').then((highlighted) => {
                    select.waitForPage().its('request.query').should('include', { page: '2', pagesize: `${ pageSize }` });
                    select.selectableOptions().should('have.length', pageSize * 2);
                    select.paginationCount().should('contain.text', `${ pageSize * 2 } / ${ MANY }`);
                    select.dropdownList().should('be.visible');

                    select.topVisibleOption().then((after) => {
                      expect(after).to.deep.equal(before);
                    });
                    select.highlightedOption().invoke('text').should('equal', highlighted);
                  });
                });
              });
            });
          });

          it('loads every page as the list is scrolled, then no more', function() {
            host.run(this, () => {
              const { select } = openWithPages(MANY);

              openFirstPage(select).then((pageSize) => {
                const pageCount = Math.ceil(MANY / pageSize);

                for (let page = 2; page <= pageCount; page++) {
                  select.scrollListToBottom();
                  select.waitForPage().its('request.query').should('include', { page: `${ page }`, pagesize: `${ pageSize }` });
                  select.selectableOptions().should('have.length', Math.min(page * pageSize, MANY));
                }

                select.scrollListToBottom();
                select.selectableOptions().should('have.length', MANY);
                select.paginationCount().invoke('text').invoke('trim').should('equal', '');
                select.pageRequests().should('have.length', pageCount);
              });
            });
          });

          it('loads the next page with the keyboard and carries on from the same entry', function() {
            host.run(this, () => {
              const { select, names } = openWithPages(MANY);

              openFirstPage(select).then((pageSize) => {
                // From the first entry to the last loaded one, then once more past it
                select.pressKey('{downArrow}'.repeat(pageSize));
                select.waitForPage().its('request.query').should('include', { page: '2' });
                select.selectableOptions().should('have.length', pageSize * 2);
                select.highlightedOption().should('contain.text', names[pageSize - 1]);

                select.pressKey('{downArrow}');
                select.highlightedOption().should('contain.text', names[pageSize]);
                select.pageRequests().should('have.length', 2);
              });
            });
          });

          it('shows every loaded entry, from the top, when reopened', function() {
            host.run(this, () => {
              const { select } = openWithPages(MANY);

              openFirstPage(select).then((pageSize) => {
                select.scrollListToBottom();
                select.waitForPage();
                select.selectableOptions().should('have.length', pageSize * 2);

                select.pressKey('{esc}');
                select.isClosed();

                select.toggle();
                select.selectableOptions().should('have.length', pageSize * 2);
                select.listScrollTop().should('equal', 0);
                select.pageRequests().should('have.length', 2);
              });
            });
          });
        });
      });
    });
  });
});

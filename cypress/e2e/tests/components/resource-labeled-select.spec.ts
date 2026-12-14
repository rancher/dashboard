import { InstallChartPage } from '@/cypress/e2e/po/pages/explorer/charts/install-charts.po';
import RadioGroupInputPo from '@/cypress/e2e/po/components/radio-group-input.po';
import ResourceLabeledSelectPo from '@/cypress/e2e/po/components/resource-labeled-select.po';
import AriaAnnouncerPo from '@/cypress/e2e/po/components/aria-announcer.po';
import NodeSchedulingPo from '@/cypress/e2e/po/components/workloads/node-scheduling.po';
import { WorkloadsDeploymentsCreatePagePo } from '@/cypress/e2e/po/pages/explorer/workloads/workloads-deployments.po';
import { runTestWhenChartAvailable } from '@/cypress/support/commands/rancher-api-commands';
import {
  generateNodes, generateSecrets, nameFilterOf, replyWithPage, PagedResource
} from '@/cypress/e2e/blueprints/components/labeled-select-pages';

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
  /** The select */
  select: () => ResourceLabeledSelectPo;
  /** Go to the page and show the select, which fetches its first page as it mounts. Getting there isn't under test, so it goes straight to the page */
  open: () => void;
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
  select:       () => new ResourceLabeledSelectPo('[data-testid="S3-credentialSecret"]', '/v1/secrets'),
  open:         () => {
    const installPage = new InstallChartPage();

    installPage.goTo('repo-type=cluster&repo=rancher-charts&chart=rancher-backup');
    installPage.waitForChartPage('rancher-charts', 'rancher-backup');
    installPage.nextPage();

    // Use an S3-compatible object store
    new RadioGroupInputPo('[chart="[chart: cluster/rancher-charts/rancher-backup]"]').set(1);
  }
};

const notNamespacedHost: SelectHost = {
  name:         'resources that are not namespaced (Deployment node scheduling node)',
  tags:         [],
  resourceType: 'node',
  sort:         'metadata.name',
  generate:     generateNodes,
  run:          (_, test) => test(),
  select:       () => new NodeSchedulingPo().nodeSelect(),
  open:         () => {
    const createPage = new WorkloadsDeploymentsCreatePagePo('local');

    createPage.goTo();
    createPage.waitForPage();
    createPage.horizontalTabs().clickTabWithSelector('[data-testid="btn-pod"]');
    createPage.podTabs().clickTabWithSelector('[data-testid="btn-nodeScheduling-pod"]');
    new NodeSchedulingPo().selectSpecificNode();
  }
};

describe('ResourceLabeledSelect', { tags: ['@components', '@adminUser'] }, () => {
  describe('server-side pagination', () => {
    [namespacedHost, notNamespacedHost].forEach((host) => {
      describe(host.name, { tags: host.tags }, () => {
        const announcer = new AriaAnnouncerPo();

        /**
         * Serve `count` generated resources a page at a time, then show the select. Returns the select and the
         * resources' names in list order
         */
        const showWithPages = (count: number): { select: ResourceLabeledSelectPo, names: string[] } => {
          const resources = host.generate(count);
          const select = host.select();

          select.stubPages(replyWithPage(resources, host.resourceType));
          host.open();

          return { select, names: resources.map((r) => r.metadata.name) };
        };

        /**
         * Check the first page is fetched as the select mounts, then open it without fetching that page again (the next
         * one may follow, if the open list has more room than was measured on mount). Yields the page size it asked for
         */
        const openFirstPage = (select: ResourceLabeledSelectPo): Cypress.Chainable<number> => {
          return select.waitForPage().then(({ request }) => {
            expect(request.query).to.include({ page: '1', sort: host.sort });

            select.toggle();
            select.selectableOptions().should('have.length.at.least', 1);
            select.pageRequests().should((requests) => {
              expect(requests.filter(({ request }) => request.query.page === '1')).to.have.length(1);
            });

            return cy.wrap(Number(request.query.pagesize));
          });
        };

        before(() => {
          cy.login();
          host.before?.();
        });

        beforeEach(() => {
          cy.login();
        });

        after(() => {
          host.after?.();
        });

        it('shows fewer entries than a page without scrolling or loading more, and moves through them with the keyboard', function() {
          host.run(this, () => {
            const { select, names } = showWithPages(FEW);

            openFirstPage(select);
            select.selectableOptions().should('have.length', FEW);
            select.checkListScrolls(false);
            select.paginationCount().should('not.exist');

            // Scrolling loads nothing more
            select.scrollListToBottom();
            select.selectableOptions().should('have.length', FEW);

            // The keyboard goes into the list, through every entry, past the last, without loading more, and picks one
            select.pressKey('{downArrow}');
            select.highlightedOption().should('contain.text', names[0]);
            select.pressKey('{downArrow}'.repeat(FEW));
            select.highlightedOption().should('contain.text', names[FEW - 1]);
            select.pageRequests().should('have.length', 1);

            select.pressKey('{enter}');
            select.checkContainsOptionSelected(names[FEW - 1]);
          });
        });

        it('loads more entries as the list is scrolled, keeping the entries in view still, and shows them all when reopened', function() {
          host.run(this, () => {
            const { select } = showWithPages(MANY);

            openFirstPage(select).then((pageSize) => {
              const pageCount = Math.ceil(MANY / pageSize);

              select.selectableOptions().should('have.length', pageSize);
              select.checkListScrolls(true);
              select.checkListInsideWindow();
              select.paginationCount().should('contain.text', `${ pageSize } / ${ MANY }`);

              // Page 2 lands without moving the list. Move the highlight off the first entry first: vue-select moves it
              // back there, and scrolls to it, when its options change
              select.pressKey('{downArrow}'.repeat(3));
              select.scrollListToBottom();
              announcer.checkAnnounced('Loading more items');

              select.topVisibleOption().then((before) => {
                select.highlightedOption().invoke('text').then((highlighted) => {
                  select.waitForPage().its('request.query').should('include', { page: '2', pagesize: `${ pageSize }` });
                  select.selectableOptions().should('have.length', pageSize * 2);
                  select.paginationCount().should('contain.text', `${ pageSize * 2 } / ${ MANY }`);
                  announcer.checkAnnounced(`${ pageSize * 2 } / ${ MANY } items`);

                  select.topVisibleOption().then((after) => {
                    expect(after).to.deep.equal(before);
                  });
                  select.highlightedOption().invoke('text').should('equal', highlighted);
                });
              });

              // The rest load as the list is scrolled, then no more
              for (let page = 3; page <= pageCount; page++) {
                select.scrollListToBottom();
                select.waitForPage().its('request.query').should('include', { page: `${ page }`, pagesize: `${ pageSize }` });
                select.selectableOptions().should('have.length', Math.min(page * pageSize, MANY));
              }

              announcer.checkAnnounced(`All ${ MANY } items loaded`);
              select.scrollListToBottom();
              select.selectableOptions().should('have.length', MANY);
              select.paginationCount().invoke('text').invoke('trim').should('equal', '');
              select.pageRequests().should('have.length', pageCount);

              // Reopened, every loaded entry is there from the top, without another request
              select.pressKey('{esc}');
              select.isClosed();

              select.toggle();
              select.selectableOptions().should('have.length', MANY);
              select.listScrollTop().should('equal', 0);
              select.pageRequests().should('have.length', pageCount);
            });
          });
        });

        it('loads the next page with the keyboard, carries on from the same entry, and stays open when clicked inside', function() {
          host.run(this, () => {
            const { select, names } = showWithPages(MANY);

            openFirstPage(select).then((pageSize) => {
              // Into the list, to the last loaded entry, then once more past it
              select.pressKey('{downArrow}'.repeat(pageSize + 1));
              select.waitForPage().its('request.query').should('include', { page: '2' });
              select.selectableOptions().should('have.length', pageSize * 2);
              select.highlightedOption().should('contain.text', names[pageSize - 1]);

              select.pressKey('{downArrow}');
              select.highlightedOption().should('contain.text', names[pageSize]);
              select.pageRequests().should('have.length', 2);

              // A click in the list that isn't on an option leaves it open; one outside closes it; picking closes it
              select.paginationCount().click();
              select.isOpened();
              select.clickOutside();
              select.isClosed();

              select.toggle();
              select.selectableOptions().first().click();
              select.isClosed();
              select.checkContainsOptionSelected(names[0]);
            });
          });
        });

        it('searches from the first page and pages through the matches as the list is scrolled', function() {
          host.run(this, () => {
            const { select, names } = showWithPages(MANY);
            // Matches the first 99 names (001 to 099)
            const search = names[0].slice(0, -2);
            const matches = names.filter((n) => n.includes(search)).length;

            openFirstPage(select);
            select.pressKey(search);

            select.waitForPage().then(({ request }) => {
              const pageSize = Number(request.query.pagesize);

              expect(request.query).to.include({ page: '1' });
              expect(nameFilterOf(request.url)).to.equal(search);
              select.selectableOptions().should('have.length', pageSize);
              select.paginationCount().should('contain.text', `${ pageSize } / ${ matches }`);

              select.scrollListToBottom();
              select.waitForPage().its('request').should(({ query, url }) => {
                expect(query).to.include({ page: '2', pagesize: `${ pageSize }` });
                expect(nameFilterOf(url)).to.equal(search);
              });
              select.selectableOptions().should('have.length', pageSize * 2);
            });
          });
        });

        it('keeps the list inside a short window', function() {
          cy.viewport(1000, 480);

          host.run(this, () => {
            const { select } = showWithPages(MANY);

            openFirstPage(select).then((pageSize) => {
              expect(pageSize).to.be.at.least(10);
              select.checkListInsideWindow();
              select.checkListScrolls(true);
            });
          });
        });
      });
    });
  });
});

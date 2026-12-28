import ExtensionsPagePo from '@/cypress/e2e/po/pages/extensions.po';
import DeveloperLoadDialogPo from '@/cypress/e2e/po/pages/extensions/developer-load.po';
import ActionMenuPo from '@/cypress/e2e/po/components/action-menu.po';
import CheckboxInputPo from '@/cypress/e2e/po/components/checkbox-input.po';
import { ServicesPagePo } from '@/cypress/e2e/po/pages/explorer/services.po';
import { SecretsListPagePo } from '@/cypress/e2e/po/pages/explorer/secrets.po';
import { ConfigMapListPagePo } from '@/cypress/e2e/po/pages/explorer/config-map.po';
import ChartRepositoriesPagePo from '@/cypress/e2e/po/pages/chart-repositories.po';
import SortableTablePo from '@/cypress/e2e/po/components/sortable-table.po';
import { LoginPagePo } from '@/cypress/e2e/po/pages/login-page.po';
import { createPodBlueprint } from '@/cypress/e2e/blueprints/explorer/workload-pods';
import { LONG_TIMEOUT_OPT, MEDIUM_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';
import { qase } from '@/cypress/support/qase';
import CodeMirrorPo from '@/cypress/e2e/po/components/code-mirror.po';
import ProductNavPo from '@/cypress/e2e/po/side-bars/product-side-nav.po';
import { HeaderPo } from '@/cypress/e2e/po/components/header.po';
import { MachineInventoryListPagePo, ProdRegProbePo, ResourcesApiProbePo, UseRouteProbePo } from '@/cypress/e2e/po/pages/extensions/extension-compat-probes.po';

// Cypress coerces numeric-looking `--expose` values (e.g. "2.13") to numbers, so stringify it.
const RANCHER_VERSION = String(Cypress.expose('rancher_version') ?? '');

// Older dashboard runtimes (2.10-2.13) render the elemental machineregistration create form with a
// different (tabbed) layout.
const LEGACY_DASHBOARD = ['2.10', '2.11', '2.12', '2.13'].includes(RANCHER_VERSION);

// The oldest dashboards (2.10 / 2.11) don't surface the reload banner after a developer load and
// don't navigate to the #installed tab, so the dev-load setup needs an idempotent, banner-tolerant
// path there. 2.12+ show the banner and navigate normally.
const OLD_DEV_LOAD = ['2.10', '2.11'].includes(RANCHER_VERSION);

// 2.10's sortable-table row action menu is a structurally different (older) component: the trigger
// button reports as covered and the menu doesn't use the [dropdown-menu-collection]/[dropdown-menu-item]
// DOM the helpers rely on. The row-action-menu tests (3.1, 4.3) are skipped there; ActionLocation.TABLE
// is still covered by the bulk action (3.2) and the masthead/detail-top panel by the details view (4.2).
const OLD_ACTION_MENU = RANCHER_VERSION === '2.10';

// The Resources API (`$resources`) and the Product Registration API (`addProduct` / `extendProduct`)
// arrived in 2.15. Every release line from 2.15 on has them, so the generated 2.17+ rows need no flag.
const NO_2_15_EXTENSION_APIS = ['2.10', '2.11', '2.12', '2.13', '2.14'].includes(RANCHER_VERSION);

// 2.10's plugin has no `addModelExtension` (added in 2.11), and the workflow turns the extension's
// call into a no-op there, so its model extension never registers.
const NO_MODEL_EXTENSION = RANCHER_VERSION === '2.10';

// On 2.11 the extension's machine inventory list never shows its rows, so group 9 can't find one.
// 2.11 is close to end of life, so the group isn't run there.
const NO_EXTENSION_LIST_ROWS = RANCHER_VERSION === '2.11';

/**
 * Log in through the form, tolerating Rancher version differences in the login request.
 *
 * cy.login() asserts the exact POST /v1-public/login body that a dashboard built from *this* branch
 * sends, so it only holds when the UI under test is this branch's. This suite drives the stock UI
 * shipped with each Rancher version, where that request differs: 2.10-2.13 post to
 * /v3-public/localProviders/local?action=login instead, and 2.14 / 2.15 post to /v1-public/login
 * without the `configName` added in #19495. Rather than track every shape, submit the form and
 * validate by reaching an authenticated page.
 */
const loginCompat = () => {
  const username = Cypress.expose('username');

  cy.env(['password']).then(({ password }) => {
    cy.session(['compat', username, password], () => {
      const loginPage = new LoginPagePo();

      LoginPagePo.goTo();
      // Guard against the login page hanging on its loading spinner (see LoginPagePo.ensureFormReady -
      // rancher/dashboard#19320), as cy.login() does. No-op on the happy path.
      loginPage.ensureFormReady();
      loginPage.switchToLocal();
      loginPage.username().set(username);
      loginPage.password().set(password);
      loginPage.submit();
      // Success is detected by navigating away from /auth/login, not by asserting on the login
      // request, whose shape varies across the versions under test.
      cy.location('pathname', { timeout: 120000 }).should('not.contain', '/auth/login');
    });
  });

  // The api-request commands rely on a CSRF token that cy.login() normally caches; set it here
  // since this path bypasses cy.login().
  cy.refreshCsrfToken();
};

// Build the sortable table from a string selector so its `self()` re-queries the DOM on every
// call. Constructing a SortableTablePo from a chainable (e.g. list().resourceTable()...) reuses a
// single consumed chainable, so calls after `filter()` resolve to the search box instead of the table.
const STANDARD_LIST = '[data-testid="sortable-table-list-container"]';
const REPO_LIST = '[data-testid="app-cluster-repo-list"]';

/**
 * Extension compatibility test suite.
 *
 * Developer-loads a stable "compatibility-tests-version" of the elemental-ui extension into a
 * freshly booted Rancher and asserts every extension point / Shell API documented in
 * `.github/prompts/extension-test.pdf`.
 *
 * Version differences are handled via the `skip_*` `--expose` flags wired from the workflow
 * matrix - extension points that don't exist on a given Rancher version are skipped there.
 */

const EXTENSION_SERVER_URL = Cypress.expose('extension_server_url') || 'http://127.0.0.1:80';

// Cypress coerces `--expose` values of "true"/"false" into real booleans, so compare against both.
const isSkip = (key: string): boolean => {
  const v = Cypress.expose(key);

  return v === true || v === 'true';
};

const skipShellApi = isSkip('skip_shell_api_tests');
const skipTabDetailPage = isSkip('skip_tab_resource_detail_page');
const skipTableHook = isSkip('skip_table_hook');
const skipAboutTop = isSkip('skip_about_top');
const skipClusterRke2 = isSkip('skip_cluster_create_rke2');
// The legacy RESOURCE_DETAIL extension point only exists up until Rancher v2.14.0 (per the PDF).
const skipResourceDetailLegacy = isSkip('skip_resource_detail_legacy');
// Unlike the other flags this is not about a missing extension point. On Rancher 2.15 an extension
// that registers a product through the Product Registration API blanks the Name column on explorer
// lists, so a row can be found and acted on but never matches its own name. Set on 2.15 only; drop
// it (and assertFilteredRow) once the fix is backported to release-2.15.
const noRowNameAssert = isSkip('skip_row_name_assert');

/**
 * Assert the list filter left exactly the one row we created.
 *
 * Matches on the name where the host renders it, and falls back to a row count where it doesn't -
 * see `noRowNameAssert`. Every caller filters on a unique name first, so one row means the right row.
 */
const assertFilteredRow = (table: SortableTablePo, name: string) => (
  noRowNameAssert ? table.rowElements().should('have.length', 1) : table.rowElementWithName(name).should('be.visible')
);

// On Linux/Windows CI the header-action shortcut combos use 'ctrl', on macOS they use 'meta'
// (see shell/core/plugin-helpers.ts -> shortcutKey { windows: ['ctrl', x], mac: ['meta', x] }).
const MOD_KEY = Cypress.platform === 'darwin' ? '{meta}' : '{ctrl}';

const CLUSTER_ID = 'local';
const NS = 'default';

// Deterministic resources created via API so list pages are never empty regardless of the
// namespace filter (kube-system/cattle-system pods are hidden by default).
const svcName = 'ext-compat-svc';
const podName = 'ext-compat-pod';
const secretName = 'ext-compat-secret';
const cmName = 'ext-compat-cm';
// Created by group 9 for the extension's own list
const machineInventoryNs = 'fleet-default';
const machineInventoryName = 'ext-compat-mach-inv';
// Created and removed by the Resources API probes. Named here so `after` can clear them up when a
// probe fails part way.
const resourcesApiCmName = 'ext-compat-resources-api-cm';
const resourcesApiSecretName = 'ext-compat-probe-secret';

let extensionUrl = '';
let moduleName = '';

// Tagged `@extensionsCompatibility` (NOT `@extensions`) on purpose: this suite needs a
// developer-loaded extension server and a matrix of Rancher versions that only the dedicated
// "Extension Compatibility Test" workflow (.github/workflows/extension-compatibility-test.yml,
// which selects it by --spec) sets up. Keeping it off `@extensions` stops the normal e2e
// GREP_TAGS=@adminUser+@extensions jobs from running it, where it would always fail.
describe('Extension Compatibility', { tags: ['@extensionsCompatibility', '@adminUser'], retries: { runMode: 3, openMode: 0 } }, () => {
  // One-time suite setup (developer-load the extension + create test data). This runs from
  // beforeEach guarded by `setupComplete` rather than a `before` hook: a `before all` hook is
  // never retried, so a single fresh-cluster flake (slow login / side-nav) would fail the whole
  // job. A guarded beforeEach is covered by Cypress test retries. The dev-load is persisted in the
  // cluster and the resources are delete-then-create, so re-running on a retry is safe.
  let setupComplete = false;

  /**
   * Rancher head opens a "what's new" modal after a minor upgrade, which covers the page and makes
   * the extensions menu unclickable. Setting the gating `read-whatsnew` preference does not
   * reliably prevent it - the dialog is decided before preferences have loaded, so it reappears on
   * a retry even once the preference is stored - so dismiss it when it is on screen. Older
   * dashboards have no such dialog and this is a no-op there.
   */
  const dismissReleaseWelcome = () => {
    cy.get('body').then(($body) => {
      if ($body.find('[data-testid="release-welcome"]').length) {
        cy.get('[data-testid="release-welcome-close"]').click({ force: true });
        cy.get('[data-testid="release-welcome"]').should('not.exist');
      }
    });
  };

  const runSetup = () => {
    loginCompat();

    // Discover extension details from the locally-served catalog (serve-pkgs output)
    cy.request(`${ EXTENSION_SERVER_URL }/`).then((resp) => {
      const ext = resp.body[0];

      moduleName = `${ ext.name }-${ ext.version }`;
      extensionUrl = `${ EXTENSION_SERVER_URL }/${ moduleName }/${ ext.main }`;
    });

    // Enable extension developer features. `read-whatsnew` marks the release-welcome modal as seen
    // (see dismissReleaseWelcome) - it does not reliably suppress it, but it costs nothing here.
    cy.setUserPreference({ 'plugin-developer': true, 'read-whatsnew': '99.99.99' });

    if (OLD_DEV_LOAD) {
      // The oldest dashboards don't surface the reload banner after a developer load, so setup can
      // retry; ensure a clean dev-load by removing any plugin left from a previous attempt (the
      // install POST 409s if it already exists).
      cy.then(() => {
        cy.deleteRancherResource('v1', 'catalog.cattle.io.uiplugins', `cattle-ui-plugin-system/${ moduleName }`, false);
      });
    }

    // Warm up the local cluster first - on a freshly booted Rancher the explorer/uiplugins
    // pages can race the cluster becoming ready. Wait on the product side-nav (renders as soon as
    // the cluster route loads) rather than the dashboard glance card, which is metrics-driven and
    // itself slow/flaky on a fresh cluster.
    cy.visit(`/c/${ CLUSTER_ID }/explorer`);
    cy.get('.side-nav', { timeout: 120000 }).should('be.visible');
    dismissReleaseWelcome();

    // Developer-load the extension
    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();
    // Long timeout - the uiplugins page can take a while to render right after boot.
    cy.get('[data-testid="extensions-page-title"]', { timeout: 120000 }).should('contain', 'Extensions');
    dismissReleaseWelcome();
    extensionsPo.extensionMenuToggle();
    if (RANCHER_VERSION === '2.10') {
      // 2.10's older menu doesn't tag items with [dropdown-menu-item]; click the visible entry.
      cy.contains('Developer Load').should('be.visible').click();
    } else {
      new ActionMenuPo(extensionsPo.self()).getMenuItem('Developer Load').click();
    }

    const devLoadDialog = new DeveloperLoadDialogPo();

    cy.then(() => {
      devLoadDialog.fillAndLoad(extensionUrl, moduleName, true);
    });

    // After a developer load, Rancher surfaces a reload banner to apply the extension. On a freshly
    // booted cluster that banner can be slow or transient, so hard-requiring it (as the 2.12+ path
    // used to, via `extensionReloadBanner().should('be.visible')`) flaked the whole suite - it was the
    // top failure in a 4-run flake gate (2.12/2.13). Click it only if present; the extension is picked
    // up by the subsequent full-page cy.visit() navigations regardless. This is exactly the tolerant
    // path the 2.10/2.11 branch has always used without flaking - now applied to every version.
    cy.get('body', LONG_TIMEOUT_OPT).then(($body) => {
      if ($body.find('[data-testid="extension-reload-banner-reload-btn"]').length) {
        extensionsPo.extensionReloadClick();
      }
    });

    // A reload (if it happened) can leave the URL on #available, so switch to the Installed tab
    // explicitly rather than waiting for a reload-driven navigation.
    extensionsPo.extensionTabInstalledClick();

    // Deterministic test data - recreate from scratch each run
    cy.deleteRancherResource('v1', 'services', `${ NS }/${ svcName }`, false);
    cy.deleteRancherResource('v1', 'pods', `${ NS }/${ podName }`, false);
    cy.deleteRancherResource('v1', 'secrets', `${ NS }/${ secretName }`, false);
    cy.deleteRancherResource('v1', 'configmaps', `${ NS }/${ cmName }`, false);

    cy.createService(NS, svcName);
    cy.createSecret(NS, secretName);
    cy.createConfigMap(NS, cmName);

    const podBlueprint: any = structuredClone(createPodBlueprint);

    podBlueprint.metadata.name = podName;
    podBlueprint.metadata.namespace = NS;
    cy.createRancherResource('v1', 'pods', JSON.stringify(podBlueprint));
    cy.waitForRancherResource('v1', 'pods', `${ NS }/${ podName }`, (resp: any) => resp.status === 200);

    cy.then(() => {
      setupComplete = true;
    });
  };

  beforeEach(() => {
    if (setupComplete) {
      loginCompat();
    } else {
      runSetup();
    }
  });

  /**
   * Navigate into the elemental extension product and click one of its side-nav sub-entries.
   * Loading the product root first ensures the product nav is registered before we click.
   */
  const navToElementalEntry = (label: string, visitOptions?: Partial<Cypress.VisitOptions>) => {
    cy.visit(`/c/${ CLUSTER_ID }/elemental`, visitOptions);
    cy.get('.side-nav', LONG_TIMEOUT_OPT).should('exist');
    cy.get('.side-nav').contains('a', label, LONG_TIMEOUT_OPT).click();
  };

  /**
   * Click an extension-injected tab by its registered name and assert the demo content in its
   * (now active/visible) panel. The tab button is `btn-<name>` (or `tab-<name>` for RKE2) and the
   * content section has `id="<name>"`. Scoping to the panel avoids matching the same
   * "THIS IS A DEMO TAB" text in other (hidden) demo-tab panels.
   */
  const clickDemoTabAndAssert = (tabName: string) => {
    // force-click: some tab bars (e.g. RKE2 cluster create) clip overflowing tabs, so the tab can
    // exist but report as not visible. The section assertion below confirms it actually activated.
    cy.get(`[data-testid="btn-${ tabName }"], [data-testid="tab-${ tabName }"]`, LONG_TIMEOUT_OPT)
      .should('exist')
      .scrollIntoView()
      .click({ force: true });
    // New dashboard: tab panels carry data-testid="tab-panel-<name>"; old dashboard: <section id="<name>">.
    cy.get(`[data-testid="tab-panel-${ tabName }"], section#${ tabName }`, MEDIUM_TIMEOUT_OPT).should('be.visible').and('contain', 'THIS IS A DEMO TAB');
  };

  /**
   * Open a table row's action menu, self-healing against the occasional click that doesn't open the
   * dropdown on a janky runner (the first action button click can be swallowed during a re-render).
   */
  const openRowActionMenu = (table: SortableTablePo, idx = 0) => {
    const actionBtn = () => table.rowElements().eq(idx).find('[data-testid*="action-button"]');

    actionBtn().scrollIntoView().click();
    cy.get('body').then(($b) => {
      if (!$b.find('[dropdown-menu-collection]:visible').length) {
        actionBtn().click();
      }
    });
    cy.get('[dropdown-menu-collection]:visible', MEDIUM_TIMEOUT_OPT).should('exist');

    const actionMenu = table.rowActionMenu();

    // The dropdown container appears before its items do. Without these waits a click can land on a
    // menu that is still rendering and be silently dropped. Same waits `rowActionMenuOpen` does for
    // by-name lookups (see sortable-table.po.ts).
    actionMenu.checkNoActionsAvailable(false);
    actionMenu.atLeastOneActiveMenuItem();

    return actionMenu;
  };

  /** Navigate to the Apps > Repositories list and return its (string-backed) table */
  const goToReposTable = (): SortableTablePo => {
    const repos = new ChartRepositoriesPagePo(CLUSTER_ID, 'apps');

    repos.goTo(CLUSTER_ID, 'apps');
    repos.waitForPage();

    const table = new SortableTablePo(REPO_LIST);

    table.noRowsShouldNotExist();
    table.checkLoadingIndicatorNotVisible();

    return table;
  };

  // ── Test Group 1: ActionLocation.HEADER ──

  describe('Test Group 1: ActionLocation.HEADER', () => {
    qase(50499, it('1.1 Header Action Button 1 (click + CMD+M shortcut)', () => {
      cy.visit('/home');
      cy.window().then((win) => cy.spy(win.console, 'log').as('consoleLog'));

      // click
      cy.getId('extension-header-action-action-one').should('exist').click();
      cy.get('@consoleLog').should('be.calledWithMatch', /action executed 1/);

      // keyboard shortcut
      cy.get('@consoleLog').then((spy: any) => spy.resetHistory());
      cy.get('body').type(`${ MOD_KEY }m`);
      cy.get('@consoleLog').should('be.calledWithMatch', /action executed 1/);
    }));

    qase(50500, it('1.2 Header Action Button 2 (click + CMD+B shortcut)', () => {
      cy.visit(`/c/${ CLUSTER_ID }/explorer`);
      cy.window().then((win) => cy.spy(win.console, 'log').as('consoleLog'));

      // click
      cy.getId('extension-header-action-action-two').should('exist').click();
      cy.get('@consoleLog').should('be.calledWithMatch', /action executed 2/);

      // keyboard shortcut
      cy.get('@consoleLog').then((spy: any) => spy.resetHistory());
      cy.get('body').type(`${ MOD_KEY }b`);
      cy.get('@consoleLog').should('be.calledWithMatch', /action executed 2/);
    }));
  });

  // ── Test Group 2: Tab Extension Points ──

  describe('Test Group 2: Tab Extension Points', () => {
    const conditionalIt = skipTabDetailPage ? it.skip : it;

    qase(50501, conditionalIt('2.1 Tab RESOURCE_DETAIL_PAGE', () => {
      // Visit the service detail (view) page directly - clicking the name link can land on edit.
      cy.visit(`/c/${ CLUSTER_ID }/explorer/service/${ NS }/${ svcName }`);
      clickDemoTabAndAssert('detail-page-id');
    }));

    qase(50502, conditionalIt('2.2 Tab RESOURCE_CREATE_PAGE', () => {
      const services = new ServicesPagePo(CLUSTER_ID);

      services.goTo();
      services.waitForPage();
      services.clickCreate();

      cy.contains('Cluster IP', MEDIUM_TIMEOUT_OPT).click();
      clickDemoTabAndAssert('create-page-id');
    }));

    qase(50503, conditionalIt('2.3 Tab RESOURCE_EDIT_PAGE', () => {
      // Visit the edit page directly, as 2.1 and 2.6 do for the detail page. Reaching it from the
      // list via the row action does not work on Rancher 2.15, where a resource's detailLocation
      // resolves to a route that does not exist (see `noRowNameAssert`). The tab is what this test
      // asserts, and 4.3 still covers "Edit Config" from a list.
      cy.visit(`/c/${ CLUSTER_ID }/explorer/service/${ NS }/${ svcName }?mode=edit`);
      clickDemoTabAndAssert('edit-page-id');
    }));

    qase(50504, conditionalIt('2.4 Tab RESOURCE_SHOW_CONFIGURATION', () => {
      cy.visit(`/c/${ CLUSTER_ID }/explorer/service/${ NS }/${ svcName }`);
      cy.contains('Show Configuration', MEDIUM_TIMEOUT_OPT).click();
      clickDemoTabAndAssert('show-configuration-id');
    }));

    qase(50505, (skipClusterRke2 ? it.skip : it)('2.5 Tab CLUSTER_CREATE_RKE2', () => {
      cy.visit(`/c/${ CLUSTER_ID }/manager/provisioning.cattle.io.cluster/create?type=custom#basic`);
      // Wait for the RKE2 config form's tab bar to render before looking for the extension tab.
      cy.get('[data-testid="tabbed"], .tabbed', LONG_TIMEOUT_OPT).should('exist');
      clickDemoTabAndAssert('cluster-create-rke2-id');
    }));

    // Version conditional: the legacy RESOURCE_DETAIL TabLocation is the one extension point that
    // differs between the tested versions. It is native to 2.14 (skip_resource_detail_legacy=false)
    // and skipped on 2.15/latest (skip_resource_detail_legacy=true) per the test spec's
    // "legacy - up until rancher v2.14.0" note. All other tests run identically on both versions.
    qase(50506, (skipResourceDetailLegacy ? it.skip : it)('2.6 Tab RESOURCE_DETAIL (legacy, up to v2.14)', () => {
      // Visit the pod detail page directly (as 2.1 does for services). Navigating via the pods list
      // raced the post-filter table re-render: the row-link click was intermittently swallowed, so we
      // never left the list and the extension's detail tab never rendered ("btn-pod-detail-id" not
      // found). Direct navigation removes that race - the tab is still what the test asserts.
      cy.visit(`/c/${ CLUSTER_ID }/explorer/pod/${ NS }/${ podName }`);
      clickDemoTabAndAssert('pod-detail-id');
    }));
  });

  // ── Test Group 3: ActionLocation.TABLE ──

  describe('Test Group 3: ActionLocation.TABLE', () => {
    qase(50507, (OLD_ACTION_MENU ? it.skip : it)('3.1 Table Action (row actions, non-bulkable + bulkable)', () => {
      const table = goToReposTable();

      cy.window().then((win) => cy.spy(win.console, 'log').as('consoleLog'));

      // "Demo table action" - scoped to the open row action menu (avoids the hidden bulk button)
      openRowActionMenu(table).getMenuItem('Demo table action').click({ force: true });
      cy.get('@consoleLog').should('be.calledWithMatch', /table action executed 1/);

      // "Demo bulkable action" as a row action
      openRowActionMenu(table).getMenuItem('Demo bulkable action').click({ force: true });
      cy.get('@consoleLog').should('be.calledWithMatch', /table action executed 2/);
    }));

    qase(50508, it('3.2 Table Action (bulkable, via selection + bulk bar)', () => {
      // Wide viewport so the bulk action button renders inline (it collapses into a dropdown otherwise)
      cy.viewport(1920, 1080);

      const table = goToReposTable();

      cy.window().then((win) => cy.spy(win.console, 'log').as('consoleLog'));

      new CheckboxInputPo(table.row(0).column(0)).check();
      new CheckboxInputPo(table.row(1).column(0)).check();

      table.bulkActionButton('Demo bulkable action').should('be.visible').and('not.be.disabled').click();
      cy.get('@consoleLog').should('be.calledWithMatch', /table action executed 2/);
    }));
  });

  // ── Test Group 4: PanelLocation Extension Points ──

  describe('Test Group 4: PanelLocation Extension Points', () => {
    qase(50509, it('4.1 PanelLocation.RESOURCE_LIST', () => {
      goToReposTable();
      cy.contains('Just a sample banner to show that we can render anything here', LONG_TIMEOUT_OPT).should('be.visible');

      // A second panel calls `useRoute()` from the extension's bundle (rancher/dashboard#18635). 2.10
      // and 2.11 have no `window.__vueRouter`, so there it runs the compat stub's fallback.
      // `contain` because the template pads the text. The only other value is `USE ROUTE MISSING`.
      new UseRouteProbePo().self().should('contain', 'USE ROUTE OK');
    }));

    qase(50510, it('4.2 PanelLocation.DETAILS_MASTHEAD & DETAILS_TOP (details)', () => {
      const table = goToReposTable();

      table.row(0).self().find('a')
        .first()
        .click();
      cy.contains('This is a generic masthead component example', MEDIUM_TIMEOUT_OPT).should('be.visible');
      cy.contains('This is an example on DetailTop').should('be.visible');
    }));

    qase(50511, (OLD_ACTION_MENU ? it.skip : it)('4.3 PanelLocation.DETAILS_MASTHEAD & DETAILS_TOP (edit)', () => {
      const table = goToReposTable();

      openRowActionMenu(table).getMenuItem('Edit Config').click({ force: true });
      cy.contains('This is a generic masthead component example', MEDIUM_TIMEOUT_OPT).should('be.visible');
      cy.contains('This is another component example for masthead details - edit view').should('be.visible');
    }));

    qase(50512, (skipAboutTop ? it.skip : it)('4.4 PanelLocation.ABOUT_TOP', () => {
      cy.visit('/about');
      cy.contains('Just a sample banner to show that we can render anything here', LONG_TIMEOUT_OPT).should('be.visible');
    }));
  });

  // ── Test Group 5: CLUSTER_DASHBOARD_CARD ──

  describe('Test Group 5: CLUSTER_DASHBOARD_CARD', () => {
    qase(50513, it('5.1 Dashboard Card', () => {
      cy.visit(`/c/${ CLUSTER_ID }/explorer`);
      cy.contains('Demo card title 1', LONG_TIMEOUT_OPT).should('be.visible');
    }));
  });

  // ── Test Group 6: Table Hook & Table Columns ──

  describe('Test Group 6: Table Hook & Table Columns', () => {
    qase(50514, (skipTableHook ? it.skip : it)('6.1 Table Hook (load, filter, sort)', () => {
      // The extension's table hook logs via console.error (see elemental index.ts).
      // The spy must be attached before the table renders so the initial hook call is captured.
      cy.visit(`/c/${ CLUSTER_ID }/explorer/pod`, {
        onBeforeLoad: (win) => {
          cy.spy(win.console, 'error').as('consoleError');
        }
      });

      const table = new SortableTablePo(STANDARD_LIST);

      table.checkLoadingIndicatorNotVisible();
      table.filter(podName);
      assertFilteredRow(table, podName);

      // on initial load
      cy.get('@consoleError').should('be.calledWithMatch', /TABLE HOOK TRIGGERED/);

      // on filter
      cy.get('@consoleError').then((spy: any) => spy.resetHistory());
      table.resetFilter();
      table.filter(podName);
      cy.get('@consoleError').should('be.calledWithMatch', /TABLE HOOK TRIGGERED/);

      // on sort
      cy.get('@consoleError').then((spy: any) => spy.resetHistory());
      table.self().find('thead tr th').contains('Name').click();
      cy.get('@consoleError').should('be.calledWithMatch', /TABLE HOOK TRIGGERED/);
    }));

    qase(50515, it('6.2 Add Table Column 1 - Custom Formatter', () => {
      const secrets = new SecretsListPagePo(CLUSTER_ID);

      secrets.goTo();
      secrets.waitForPage();

      const table = new SortableTablePo(STANDARD_LIST);

      table.checkLoadingIndicatorNotVisible();
      table.filter(secretName);
      assertFilteredRow(table, secretName);

      cy.contains('Extension Col - Example 1', MEDIUM_TIMEOUT_OPT).should('be.visible');
      cy.contains('Formatter: Custom Cell Value 1').should('be.visible');
    }));

    qase(50516, it('6.3 Add Table Column 2 - Pagination', () => {
      const configMaps = new ConfigMapListPagePo(CLUSTER_ID);

      configMaps.goTo();
      configMaps.waitForPage();

      const table = new SortableTablePo(STANDARD_LIST);

      table.checkLoadingIndicatorNotVisible();
      table.filter(cmName);
      table.rowElementWithName(cmName).should('be.visible');

      cy.contains('Extension Col - Example 2', MEDIUM_TIMEOUT_OPT).should('be.visible');
    }));
  });

  // ── Test Group 7: Shell API Tests ──

  describe('Test Group 7: Shell API Tests', () => {
    const conditionalIt = skipShellApi ? it.skip : it;

    qase(50517, conditionalIt('7.1 Slide-in API', () => {
      navToElementalEntry('shell-api-demo');
      cy.contains('Test Slide-in API', MEDIUM_TIMEOUT_OPT).click();
      cy.contains('Hello from SlideIn panel!').should('be.visible');
    }));

    qase(50518, conditionalIt('7.2 Modal API', () => {
      navToElementalEntry('shell-api-demo');
      cy.contains('Test Modal API', MEDIUM_TIMEOUT_OPT).click();
      cy.contains('Sample general title').should('be.visible');
      cy.contains('Cancel').should('be.visible');
      cy.contains('Add').should('be.visible');
    }));

    qase(50519, conditionalIt('7.3 Notification API', () => {
      navToElementalEntry('shell-api-demo');
      cy.contains('Test Notification API', MEDIUM_TIMEOUT_OPT).click();
      cy.contains('Some notification title').should('be.visible');
      cy.contains('Hello world! Success!').should('be.visible');
    }));

    qase(50520, conditionalIt('7.4 System API', () => {
      navToElementalEntry('shell-api-demo');
      cy.contains('Test System API', MEDIUM_TIMEOUT_OPT).click();
      cy.contains('gitCommit').should('be.visible');
      cy.contains('isDevBuild').should('be.visible');
      cy.contains('isPrereleaseVersion').should('be.visible');
      cy.contains('isRancherPrime').should('be.visible');
      cy.contains('kubernetesVersion').should('be.visible');
      cy.contains('rancherVersion').should('be.visible');
    }));
  });

  // ── Test Group 8: Elemental Extension Tests ──

  describe('Test Group 8: Elemental Extension Tests', () => {
    qase(50521, it('8.1 Elemental Extension Setup', () => {
      navToElementalEntry('Dashboard');
      cy.contains('Install Elemental Operator', MEDIUM_TIMEOUT_OPT).click();
      cy.contains('button', 'Next').click();
      cy.contains('button', 'Install').click();

      // Wait for the helm install to complete (operator install pulls a chart - allow plenty of time)
      cy.contains('SUCCESS: helm upgrade', { timeout: 240000 }).should('exist');

      // Close the terminal and verify the dashboard renders
      cy.get('.closer').click();
      navToElementalEntry('Dashboard');
      cy.contains('OS Management Dashboard', LONG_TIMEOUT_OPT).should('be.visible');
    }));

    // Version conditional: on the older dashboard runtimes (2.12 / 2.13) the machineregistration
    // create form renders with a different (tabbed) layout, so the standard name + save create flow
    // doesn't navigate to the resource. The create-via-YAML path (8.3) still covers create there.
    qase(50522, (LEGACY_DASHBOARD ? it.skip : it)('8.2 Elemental EDIT/CREATE Interface', () => {
      navToElementalEntry('Registration Endpoint');
      // Exact match so we don't accidentally hit "Create from YAML"
      cy.contains(/^Create$/, MEDIUM_TIMEOUT_OPT).click();

      // Stable testids work across versions: NameNsDescription's name input and CruResource's
      // save button ('form' is the default componentTestid). A text-based "Create" button match
      // can hit the wrong button (e.g. on 2.14), leaving the resource uncreated.
      cy.get('[data-testid="NameNsDescriptionNameInput"], [data-testid="name-ns-description-name"] input', MEDIUM_TIMEOUT_OPT)
        .first()
        .clear()
        .type('demo-reg-endpoint-1');
      cy.getId('form-save').click();

      // Created resource detail page. The extension's custom detail view doesn't render the name
      // as text on all versions (2.14 shows the registration URL only), so confirm via the URL.
      cy.url(LONG_TIMEOUT_OPT).should('include', 'demo-reg-endpoint-1');

      // Name is reliably visible as a row in the list view
      navToElementalEntry('Registration Endpoint');
      cy.contains('demo-reg-endpoint-1', LONG_TIMEOUT_OPT).should('be.visible');
    }));

    qase(50523, it('8.3 Elemental EDIT/CREATE YAML Interface', () => {
      navToElementalEntry('Inventory of Machines');
      cy.contains('Create from YAML', MEDIUM_TIMEOUT_OPT).click();

      const codeMirror = CodeMirrorPo.first(LONG_TIMEOUT_OPT);

      codeMirror.value().then((value: string) => codeMirror.set(value.replace('#string', 'demo-mach-inv-1')));

      cy.contains('button', 'Create').click();
      cy.contains('demo-mach-inv-1', LONG_TIMEOUT_OPT).should('be.visible');
    }));
  });

  // ── Test Group 9: Cross-version host/shell contract ──

  /**
   * An extension carries a copy of the shell it was built against, and that copy runs inside the
   * host it's loaded into. These cover three bugs that only show up when the host is older, so only
   * this matrix can see them:
   * - #18633: models reach the extension manager through the Vuex root state, which hosts before
   *   2.14 set as `$plugin` only. Covered by the compat shim in `shell/pkg/auto-import.js`
   * - #18634: `ResourceList/Masthead.vue` reads the manager in `data()`, before that shim can run, so
   *   a cold load of an extension list white-screened
   * - #18635: extension-bundled `useRoute()`, here through `ActionMenuShell` (see also 4.1)
   *
   * They need a list owned by the extension with a row in it. The CRD comes from the operator 8.1
   * installs; the row is created here rather than taken from 8.3, so a flaky 8.3 can't take this
   * group down with it.
   */
  (NO_EXTENSION_LIST_ROWS ? describe.skip : describe)('Test Group 9: Cross-version host/shell contract', () => {
    const MACHINE_INVENTORIES = 'elemental.cattle.io.machineinventories';
    const machineInventoryId = `${ machineInventoryNs }/${ machineInventoryName }`;
    const listPage = new MachineInventoryListPagePo(CLUSTER_ID);
    let machineInventoryCreated = false;

    // A guarded beforeEach rather than `before`, for the same reason as runSetup: it's retried
    beforeEach(() => {
      if (machineInventoryCreated) {
        return;
      }

      cy.deleteRancherResource('v1', MACHINE_INVENTORIES, machineInventoryId, false);
      cy.waitForRancherResource('v1', MACHINE_INVENTORIES, machineInventoryId, (resp: any) => resp.status === 404, 20, { failOnStatusCode: false });
      cy.createRancherResource('v1', MACHINE_INVENTORIES, {
        apiVersion: 'elemental.cattle.io/v1beta1',
        kind:       'MachineInventory',
        metadata:   { name: machineInventoryName, namespace: machineInventoryNs },
        spec:       {}
      });

      cy.then(() => {
        machineInventoryCreated = true;
      });
    });

    // Vue reports errors thrown in `data()`, `setup()` and computed getters through console.error
    // rather than as uncaught exceptions, so a spy in place before the app boots is where they show
    const spyConsoleError: Partial<Cypress.VisitOptions> = {
      onBeforeLoad: (win) => {
        cy.spy(win.console, 'error').as('consoleError');
      }
    };

    const expectNoConsoleError = (pattern: RegExp) => {
      cy.get('@consoleError').then((spy: any) => {
        // Errors come from the app's window, so `instanceof Error` would be false for them
        const matched = spy.getCalls()
          .flatMap((call: any) => call.args)
          .map((arg: any) => (arg?.stack ? `${ arg.message } ${ arg.stack }` : String(arg)))
          .filter((text: string) => pattern.test(text));

        expect(matched, `console.error calls matching ${ pattern }`).to.have.length(0);
      });
    };

    // Found by name on every row, 2.15 included: the blank Name column (`noRowNameAssert`) only hits
    // explorer lists, not this one. Not filtered: this list has advanced filtering, whose hidden
    // input is the one `SortableTablePo.filter` finds.
    const machineInventoryRow = () => listPage.row(machineInventoryName);

    it('9.1 Extension model reaches the extension manager through the root state', () => {
      navToElementalEntry('Inventory of Machines', spyConsoleError);

      const row = machineInventoryRow();

      // The Name cell only renders a link when `detailLocation` resolves. When the getter behind it
      // threw, the cell fell back to plain text.
      listPage.detailLink(row)
        .should('have.attr', 'href')
        .and('include', `/${ MachineInventoryListPagePo.TYPE }/${ machineInventoryId }`);

      // The extension's other two routes to the manager, shown as columns. The validator lookup is
      // optional chained, so it fails silently: asserting its message is what makes that visible.
      // Reading the model extension must not throw on 2.10 either, where none is registered.
      row.self().should('contain', NO_MODEL_EXTENSION ? 'MODEL EXTENSION MISSING' : 'MODEL EXTENSION OK');
      row.self().should('contain', 'PLUGIN VALIDATOR OK');

      expectNoConsoleError(/getPlugins|getDynamic|getValidator/);
    });

    it('9.2 Extension list route renders on a cold load (hard refresh)', () => {
      listPage.coldLoad(spyConsoleError);

      // Masthead and table both come from the extension's bundled ResourceList. When the masthead's
      // `data()` threw, the whole route was a blank page.
      machineInventoryRow().self().should('be.visible');
      listPage.masthead().title().should('not.be.empty');

      expectNoConsoleError(/getPlugins/);
    });

    // Skipped on 2.10 for the same reason as 3.1 and 4.3. With 2.11 skipped too, the hosts without
    // `window.__vueRouter` keep #18635 covered through the 4.1 probe only.
    (OLD_ACTION_MENU ? it.skip : it)('9.3 Row action menu renders on an extension list', () => {
      navToElementalEntry('Inventory of Machines', spyConsoleError);
      machineInventoryRow().self().should('be.visible');

      // The 3-dot button is `ActionMenuShell`. When `useRoute()` threw in its `setup()` it never
      // mounted, so the column was missing rather than broken.
      openRowActionMenu(listPage.list());

      expectNoConsoleError(/useRoute|__vueRouter/);
    });
  });

  // ── Test Group 10: Resources API ──

  /**
   * The extension's demo page calls each Resources API method and writes one result line, so each
   * check is "click the probe, read the line". The calls run through the extension's own bundle,
   * which is what the matrix is for. The API is 2.15+; on older hosts 10.1 checks the page degrades.
   */
  describe('Test Group 10: Resources API', () => {
    const probes = new ResourcesApiProbePo();
    const apiIt = NO_2_15_EXTENSION_APIS ? it.skip : it;

    const expectProbe = (id: string, expected: string) => {
      probes.run(id);
      probes.result().should('have.text', expected);
    };

    it('10.1 Resources API availability', () => {
      navToElementalEntry('Resources API Demo');

      if (NO_2_15_EXTENSION_APIS) {
        // The page still loads, says the host has no API, and a probe reports the same rather than
        // throwing
        probes.availability().should(($el) => expect($el.text()).to.match(/^RESOURCES API UNAVAILABLE \(host .+\)$/));
        probes.run('cluster-find');
        probes.availability().then(($availability) => probes.result().should('have.text', $availability.text()));
      } else {
        // `MISSING ON SUPPORTED HOST` here would mean a 2.15+ host stopped providing `$resources`
        probes.availability().should(($el) => expect($el.text()).to.match(/^RESOURCES API AVAILABLE \(host .+\)$/));
      }
    });

    // The label selector probes match nothing on purpose, and the extension only reports whether a
    // list came back, so they prove the call resolves without an error rather than what it returns
    apiIt('10.2 ClusterApi reads (find, findAll, findFiltered)', () => {
      navToElementalEntry('Resources API Demo');

      expectProbe('cluster-find', `CLUSTER FIND OK: ${ cmName }`);
      expectProbe('cluster-find-all', 'CLUSTER FINDALL OK: true');
      expectProbe('cluster-find-all-opts', 'CLUSTER FINDALL OPTS OK: true');
      // pageSize is 1 and setup always creates a pod, so the page always holds one
      expectProbe('cluster-find-filtered-transient', 'CLUSTER FINDFILTERED TRANSIENT OK: 1');
      expectProbe('cluster-find-filtered-page', 'CLUSTER FINDFILTERED PAGE OK: true');
      expectProbe('cluster-find-filtered-label', 'CLUSTER FINDFILTERED LABEL OK: true');
    });

    apiIt('10.3 ClusterApi writes (create, update, replace, delete)', () => {
      navToElementalEntry('Resources API Demo');

      // In order: update, replace and delete act on the configmap create makes
      expectProbe('cluster-create', `CLUSTER CREATE OK: ${ resourcesApiCmName }`);
      expectProbe('cluster-update', 'CLUSTER UPDATE OK: v2');
      expectProbe('cluster-replace', 'CLUSTER REPLACE OK: v3');
      expectProbe('cluster-delete', 'CLUSTER DELETE OK: true');
    });

    apiIt('10.4 MgmtApi reads (find, findAll, findFiltered)', () => {
      navToElementalEntry('Resources API Demo');

      expectProbe('mgmt-find', 'MGMT FIND OK: server-url');
      expectProbe('mgmt-find-all', 'MGMT FINDALL OK: true');
      // pageSize is 1 and there's always the `local` cluster
      expectProbe('mgmt-find-filtered-transient', 'MGMT FINDFILTERED TRANSIENT OK: 1');
      expectProbe('mgmt-find-filtered-page', 'MGMT FINDFILTERED PAGE OK: true');
      expectProbe('mgmt-find-filtered-label', 'MGMT FINDFILTERED LABEL OK: true');
    });

    apiIt('10.5 Full CRUD lifecycles (cluster and management scoped)', () => {
      navToElementalEntry('Resources API Demo');

      // Each runs create, update, replace and delete behind one click
      expectProbe('cluster-crud', 'CLUSTER CRUD OK: v3');
      expectProbe('mgmt-crud', 'MGMT CRUD OK: v3');
    });
  });

  // ── Test Group 11: Product Registration API ──

  /**
   * The extension only registers these products when the host has `extendProduct` (2.15+), so on
   * older hosts there's nothing to assert. Product names lose their dashes and new products route
   * with the product first, so `elemental-compat` is `/elementalcompat/c/_/<page>`. Each test enters
   * a product by URL, as the rest of the suite does, and moves around it through the side nav.
   */
  describe('Test Group 11: Product Registration API', () => {
    const nav = new ProductNavPo();
    const probe = new ProdRegProbePo();
    const apiIt = NO_2_15_EXTENSION_APIS ? it.skip : it;
    const COMPAT_PRODUCT_URL = '/elementalcompat/c/_/compat-overview';

    // Exact text: some markers start with others (`COMPAT GROUP DEFAULT`, `... SIBLING`)
    const expectProbePage = (marker: string) => probe.self(MEDIUM_TIMEOUT_OPT).should('have.text', `PRODREG PAGE OK: ${ marker }`);

    // Wait for the landing page before clicking the nav: a click while the product is still
    // registering its routes lands back on the overview
    const visitCompatProduct = () => {
      cy.visit(COMPAT_PRODUCT_URL);
      expectProbePage('COMPAT OVERVIEW');
    };

    apiIt('11.1 New top-level product: landing page, nav and enable gating', () => {
      // The landing route is the highest weighted page, the custom overview
      visitCompatProduct();

      ['Compat Overview', 'Compat Node Drivers', 'Compat Group Plain', 'Compat Group Overview', 'Compat Group Default', 'Compat Gated Visible']
        .forEach((label) => nav.self().should('contain', label));

      // `enable: { ifHaveType: <a type that doesn't exist> }`: the entry must not render at all
      nav.self().should('not.contain', 'Compat Gated Hidden');
    });

    apiIt('11.2 Resource page with a custom list config', () => {
      visitCompatProduct();
      nav.navToSideMenuEntryByLabel('Compat Node Drivers');

      const table = new SortableTablePo(STANDARD_LIST);

      table.checkLoadingIndicatorNotVisible();
      // The built-in node drivers mean the list is never empty. Every row gets the probe column, so
      // the first will do.
      table.rowElements(LONG_TIMEOUT_OPT).should('have.length.greaterThan', 0);

      // `listConfig.localHeaders` replaced the default columns
      table.self().find('thead').should('contain', 'ProdReg Probe');
      table.rowElements().first().should('contain', 'PRODREG COLUMN OK');
    });

    apiIt('11.3 Groups: plain, with an overview page, with a default child', () => {
      visitCompatProduct();

      // No component: the header isn't a route, it opens the group on its first child
      nav.navToSideMenuGroupByLabel('Compat Group Plain');
      expectProbePage('COMPAT CHILD A');
      nav.navToSideMenuEntryByLabel('Compat Child B');
      expectProbePage('COMPAT CHILD B');

      // A component and `enableOverviewPage`: the header is a route of its own
      nav.navToSideMenuGroupByLabel('Compat Group Overview');
      expectProbePage('COMPAT GROUP OVERVIEW');

      // The extension picks this group's default by listing it first, since `sideMenu.default` isn't
      // implemented. The sibling's marker would show if the header opened the wrong child.
      nav.navToSideMenuGroupByLabel('Compat Group Default');
      expectProbePage('COMPAT GROUP DEFAULT');
    });

    apiIt('11.4 Gated page, single page product and name only product', () => {
      visitCompatProduct();

      // `enable: { ifHaveType: 'provisioning.cattle.io.cluster' }` holds on the test host
      nav.navToSideMenuEntryByLabel('Compat Gated Visible');
      expectProbePage('COMPAT GATED VISIBLE');

      // `component` on the product and no pages: the route is the product name
      cy.visit('/elementalcompatsingle');
      expectProbePage('COMPAT SINGLE PAGE');

      // `addProduct('elemental-compat-minimal')` registers a product with no page or nav, so the
      // host renders its own placeholder under the product's header
      cy.visit('/elementalcompatminimal/c/_/main');
      new HeaderPo().self(LONG_TIMEOUT_OPT).should('contain', 'elemental-compat-minimal');
    });

    apiIt('11.5 Extending built-in products (explorer and manager)', () => {
      // The pages join the host's own side nav rather than a new product's
      cy.visit(`/c/${ CLUSTER_ID }/explorer`);
      nav.navToSideMenuEntryByLabel('Elemental Compat Explorer Page');
      expectProbePage('EXTEND EXPLORER OK');

      cy.visit(`/c/${ CLUSTER_ID }/manager`);
      nav.navToSideMenuEntryByLabel('Elemental Compat Manager Page');
      expectProbePage('EXTEND MANAGER OK');
    });
  });

  after(() => {
    // Best-effort cleanup. If setup never completed (e.g. the cluster never became login-ready)
    // there is nothing to clean up, and attempting to log in here would just fail the after-all
    // hook on top of the real failure. The Docker container is torn down after the job regardless.
    if (!moduleName) {
      return;
    }

    loginCompat();

    // Clean up test data
    cy.deleteRancherResource('v1', 'services', `${ NS }/${ svcName }`, false);
    cy.deleteRancherResource('v1', 'pods', `${ NS }/${ podName }`, false);
    cy.deleteRancherResource('v1', 'secrets', `${ NS }/${ secretName }`, false);
    cy.deleteRancherResource('v1', 'configmaps', `${ NS }/${ cmName }`, false);
    cy.deleteRancherResource('v1', 'elemental.cattle.io.machineinventories', `${ machineInventoryNs }/${ machineInventoryName }`, false);
    // The Resources API probes remove these themselves, unless one failed part way
    cy.deleteRancherResource('v1', 'configmaps', `${ NS }/${ resourcesApiCmName }`, false);
    cy.deleteRancherResource('v1', 'secrets', `${ NS }/${ resourcesApiSecretName }`, false);

    // Disable developer features and remove the developer-loaded extension
    cy.setUserPreference({ 'plugin-developer': false });
    cy.request({
      method:           'DELETE',
      url:              `/v1/catalog.cattle.io.uiplugins/cattle-ui-plugin-system/${ moduleName }`,
      failOnStatusCode: false,
    });
  });
});

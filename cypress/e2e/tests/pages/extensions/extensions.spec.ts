import ExtensionsPagePo from '@/cypress/e2e/po/pages/extensions.po';
import RepositoriesPagePo from '@/cypress/e2e/po/pages/chart-repositories.po';
import PromptRemove from '@/cypress/e2e/po/prompts/promptRemove.po';
import BurgerMenuPo from '@/cypress/e2e/po/side-bars/burger-side-menu.po';
import { LoginPagePo } from '@/cypress/e2e/po/pages/login-page.po';
import UiPluginsPagePo from '@/cypress/e2e/po/pages/explorer/uiplugins.po';
import { NamespaceFilterPo } from '@/cypress/e2e/po/components/namespace-filter.po';
import { CLUSTER_REPOS_BASE_URL } from '@/cypress/support/utils/api-endpoints';
import { LONG_TIMEOUT_OPT, MEDIUM_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';
import { catchTargetPageException } from '@/cypress/support/utils/exception-utils';
import { qase } from '@/cypress/support/qase';

const namespaceFilter = new NamespaceFilterPo();
const cluster = 'local';
let removeExtensions = false;
let extensionDowngraded = false;

const DISABLED_CACHE_EXTENSION_NAME = 'large-extension';
// const DISABLED_CACHE_EXTENSION_MENU_LABEL = 'Large-extension';
// const DISABLED_CACHE_EXTENSION_TITLE = 'Large extension demo (> 20mb) - cache testing';
const UNAUTHENTICATED_EXTENSION_NAME = 'uk-locale';
const EXTENSION_NAME = 'clock';
const UI_PLUGINS_PARTNERS_REPO_URL = 'https://github.com/rancher/partner-extensions';
const UI_PLUGINS_PARTNERS_REPO_NAME = 'partner-extensions';
// What the Repositories list shows for the repo, from `catalog.repo.name."partner-extensions"`.
// The list is matched on the display name, the API on the resource name.
const UI_PLUGINS_PARTNERS_REPO_DISPLAY_NAME = 'Partner Extensions';
const GIT_REPO_NAME = 'rancher-plugin-examples';
// Namespace the ui-plugin-operator installs extension helm apps into - used to check/clean install
// state via the API rather than relying on the UI alone.
const UI_PLUGIN_NAMESPACE = 'cattle-ui-plugin-system';

describe('Extensions page', { tags: ['@extensions', '@adminUser'] }, () => {
  beforeEach(() => {
    cy.login();
    // Tolerate the transient app-side "Failed call" unhandled rejection from the
    // Steve request layer (it retries internally). It surfaces intermittently while
    // the extensions views load/reload - e.g. after a successful upgrade the reload
    // would throw and fail the test even though the extension was already upgraded,
    // leaving no Upgrade action for the retry.
    catchTargetPageException(['Failed call', 'Network Error']);
  });

  qase(14839, it('should go to the available tab by default and preserve active tab on reload', () => {
    const extensionsPo = new ExtensionsPagePo();

    // The tab fragment in the URL is written by the tabs component once it mounts, and after a fresh
    // load that can take longer than waitForPage allows - the URL then still has no fragment. Wait for
    // the tabs before reading it each time the page is (re)loaded.

    // With no extensions installed, should default to "Available"
    extensionsPo.goTo();
    extensionsPo.waitForTabs();
    extensionsPo.waitForPage(undefined, 'available');

    // Preserve active tab on reload
    cy.setUserPreference({ 'plugin-developer': true });
    extensionsPo.goTo(); // reload to get pref
    extensionsPo.waitForTabs();
    extensionsPo.waitForPage(undefined, 'available');
    extensionsPo.extensionTabBuiltinClick();
    extensionsPo.waitForPage(undefined, 'builtin');
    cy.reload();
    extensionsPo.waitForTabs();
    extensionsPo.waitForPage(undefined, 'builtin');
    cy.setUserPreference({ 'plugin-developer': false });
  }));

  qase(7277, it('should show built-in extensions only when configured', () => {
    const extensionsPo = new ExtensionsPagePo();
    const pluginVersion = '1.0.0';

    cy.setUserPreference({ 'plugin-developer': false });
    extensionsPo.goTo();
    extensionsPo.waitForPage(undefined, 'available');

    // Should not be able to see the built-in tab
    extensionsPo.extensionTabBuiltin().checkNotExists();

    // Set the preference
    cy.setUserPreference({ 'plugin-developer': true });
    extensionsPo.goTo();
    extensionsPo.waitForPage(undefined, 'available');

    // Reload
    extensionsPo.extensionTabBuiltin().checkExists();
    extensionsPo.waitForPage(undefined, 'available');
    extensionsPo.extensionTabBuiltinClick();
    extensionsPo.waitForPage(undefined, 'builtin');

    // AKS Provisioning
    extensionsPo.extensionCardVersion('AKS Provisioning').should('contain', pluginVersion);
    extensionsPo.extensionCardClick('AKS Provisioning');
    extensionsPo.extensionDetailsTitle().should('contain', 'AKS Provisioning');
    extensionsPo.extensionDetailsVersion().should('contain', pluginVersion);
    extensionsPo.extensionDetailsCloseClick();

    // EKS Provisioning
    extensionsPo.extensionCardVersion('EKS Provisioning').should('contain', pluginVersion);
    extensionsPo.extensionCardClick('EKS Provisioning');
    extensionsPo.extensionDetailsTitle().should('contain', 'EKS Provisioning');
    extensionsPo.extensionDetailsVersion().should('contain', pluginVersion);
    extensionsPo.extensionDetailsCloseClick();

    // GKE Provisioning
    extensionsPo.extensionCardVersion('GKE Provisioning').should('contain', pluginVersion);
    extensionsPo.extensionCardClick('GKE Provisioning');
    extensionsPo.extensionDetailsTitle().should('contain', 'GKE Provisioning');
    extensionsPo.extensionDetailsVersion().should('contain', pluginVersion);
    extensionsPo.extensionDetailsCloseClick();

    // Virtualization Manager
    extensionsPo.extensionCardVersion('Virtualization Manager').should('contain', pluginVersion);
    extensionsPo.extensionCardClick('Virtualization Manager');
    extensionsPo.extensionDetailsTitle().should('contain', 'Virtualization Manager');
    extensionsPo.extensionDetailsVersion().should('contain', pluginVersion);
    extensionsPo.extensionDetailsCloseClick();

    cy.setUserPreference({ 'plugin-developer': false });
  }));

  qase(3800, it('add repository', () => {
    // This should be in a `before` however is flaky. Move it to an `it` to let cypress retry
    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();
    extensionsPo.waitForPage();
    extensionsPo.extensionTabAvailableClick(); // Avoid nav guard failures that probably auto move user to this tab

    // install the rancher plugin examples
    extensionsPo.addExtensionsRepository('https://github.com/rancher/ui-plugin-examples', 'main', GIT_REPO_NAME).then(() => {
      removeExtensions = true;
    });
  }));

  qase(5814, it('has the correct title for Prime users and should display banner on main extensions screen EVEN IF setting is empty string', { tags: '@prime' }, () => {
    cy.getRancherResource('v3', 'setting', 'display-add-extension-repos-banner', undefined).then((resp: Cypress.Response<any>) => {
      const notFound = resp.status === 404;
      const requiredValue = resp.body?.value === '';

      if (notFound || requiredValue) {
        cy.log('Good test state', '/v3/setting/display-add-extension-repos-banner', resp.status, JSON.stringify(resp?.body || {}));
      } else {
        cy.log('Bad test state', '/v3/setting/display-add-extension-repos-banner', resp.status, JSON.stringify(resp?.body || {}));

        return cy.setRancherResource('v3', 'setting', 'display-add-extension-repos-banner', {
          ...resp.body,
          value: ''
        });
      }
    });

    // Set the version to Prime
    cy.intercept('GET', '/rancherversion', {
      statusCode: 200,
      body:       {
        Version:      '9bf6631da',
        GitCommit:    '9bf6631da',
        RancherPrime: 'true'
      }
    });

    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();
    extensionsPo.waitForTitle();

    cy.title().should('eq', 'Rancher Prime - Extensions');

    extensionsPo.repoBanner().checkVisible();
  }));

  qase(3554, it('Should check the feature flag', () => {
    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();

    cy.intercept('GET', '/v1/management.cattle.io.features?*', {
      type:         'collection',
      resourceType: 'management.cattle.io.feature',
      data:         [
        {
          id:     'uiextension',
          type:   'management.cattle.io.feature',
          kind:   'Feature',
          spec:   { value: true },
          status: {
            default:     true,
            description: 'Enable UI Extensions when starting Rancher',
            dynamic:     false,
            lockedValue: null
          }
        }
      ]
    }).as('getFeatureFlag');

    extensionsPo.waitForPage();
    extensionsPo.waitForTitle();

    cy.wait('@getFeatureFlag').then(() => {
      extensionsPo.extensionTabs.checkVisible();
    });
  }));

  qase(1498, it('using "Add Rancher Repositories" should add a new repository (Partners repo)', () => {
    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();

    // check if burger menu nav is highlighted correctly for extensions
    // https://github.com/rancher/dashboard/issues/10010
    BurgerMenuPo.checkIfMenuItemLinkIsHighlighted('Extensions');

    // catching regression https://github.com/rancher/dashboard/issues/10576
    BurgerMenuPo.checkIfClusterMenuLinkIsHighlighted(cluster, false);

    // go to "add rancher repositories"
    // Wait for the tabs AND the card content to finish loading before opening the menu: tab/card
    // content rendering resizes the window, which closes the actions menu between opening it and
    // clicking the item (the observed flake where the Add flow silently never ran). Settling the
    // layout first keeps the menu open through the item click.
    extensionsPo.waitForTabs();
    extensionsPo.loading().should('not.exist');
    extensionsPo.extensionMenuToggle();
    extensionsPo.addRepositoriesClick();

    // add the partners repo - confirm the modal actually opened before clicking Add, otherwise a
    // missed menu interaction would no-op the Add click and leave the repo unadded (row-not-found).
    extensionsPo.addReposModal().should('be.visible');
    // Known issue rancher/dashboard#19326: the dialog decides which repos to add in an async fetch,
    // and until that returns every option is unticked - but Add is not disabled while it runs. A click
    // in that window adds nothing and the dialog closes as if it had worked, so the repo is never
    // created ("expected false to equal true" below). Wait until the partners option is resolved:
    // ticked when the repo is missing, or marked as already installed when a previous attempt added it.
    extensionsPo.addReposModal().should(($modal) => {
      const option = Cypress.$($modal).find('[data-testid="add-extensions-repos-modal-add-partners-repo"]');
      const ticked = option.find('[aria-checked="true"]').length > 0;
      const installed = option.parent().find('.checkbox-info').length > 0;

      expect(ticked || installed, 'partners repo option resolved by the dialog').to.eq(true);
    });
    extensionsPo.addReposModalAddClick();
    extensionsPo.addReposModal().should('not.exist');

    // Confirm the repo really exists before asserting on the list. The modal closing only means the
    // request was sent; navigating straight to the list races the create and the row is reported
    // missing. Idempotent - it also passes when a previous attempt already added the repo.
    cy.waitForRancherResource('v1', 'catalog.cattle.io.clusterrepos', UI_PLUGINS_PARTNERS_REPO_NAME, (resp: any) => resp?.status === 200, 20, { failOnStatusCode: false })
      .should('eq', true);

    // go to repos list page
    const appRepoList = new RepositoriesPagePo(cluster, 'apps');

    appRepoList.goTo(cluster, 'apps');
    appRepoList.waitForPage();
    appRepoList.sortableTable().checkLoadingIndicatorNotVisible();
    appRepoList.sortableTable().noRowsShouldNotExist();
    appRepoList.sortableTable().rowElementWithName(UI_PLUGINS_PARTNERS_REPO_URL).should('exist');
  }));

  qase(1494, it('New repos banner should stay after the add repositories dialog is cancelled, and NOT appear again once dismissed', () => {
    cy.getRancherResource('v3', 'setting', 'display-add-extension-repos-banner').then((resp: Cypress.Response<any>) => {
      const notFound = resp.status === 404;
      const requiredValue = resp.body?.value === 'true';

      if (notFound || requiredValue) {
        cy.log('Good test state', '/v3/setting/display-add-extension-repos-banner', resp.status, JSON.stringify(resp?.body || {}));
      } else {
        cy.log('Bad test state', '/v3/setting/display-add-extension-repos-banner', resp.status, JSON.stringify(resp?.body || {}));

        return cy.setRancherResource('v3', 'setting', 'display-add-extension-repos-banner', {
          ...resp.body,
          value: 'true'
        });
      }
    });

    const appRepoList = new RepositoriesPagePo(cluster, 'apps');

    // Ensure that the banner should be shown (by confirming that a required repo isn't there)
    appRepoList.goTo(cluster, 'apps');
    appRepoList.waitForPage();
    appRepoList.sortableTable().checkLoadingIndicatorNotVisible();
    appRepoList.sortableTable().noRowsShouldNotExist();
    appRepoList.sortableTable().rowNames().then((names: any) => {
      if (names.includes(UI_PLUGINS_PARTNERS_REPO_DISPLAY_NAME)) {
        // Ensure the row exists before opening action menu
        appRepoList.sortableTable().rowElementWithName(UI_PLUGINS_PARTNERS_REPO_DISPLAY_NAME).should('be.visible');

        const actionMenu = appRepoList.list().actionMenu(UI_PLUGINS_PARTNERS_REPO_DISPLAY_NAME);

        actionMenu.getMenuItem('Delete').click();
        const promptRemove = new PromptRemove();

        return promptRemove.remove();
      }
    });

    // The banner under test only appears while the partners repository is missing, so assert the
    // precondition here. The lookup above is by display name and silently does nothing when it
    // does not match, which otherwise surfaces much later as "the banner never appeared".
    appRepoList.sortableTable().rowElementWithName(UI_PLUGINS_PARTNERS_REPO_DISPLAY_NAME).should('not.exist');

    // Now go to extensions (by nav, not page load....)
    appRepoList.navToMenuEntry('Extensions');

    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.waitForPage();
    extensionsPo.loading().should('not.exist');

    extensionsPo.repoBanner().checkVisible();

    // opening the dialog and cancelling it is not a dismissal (https://github.com/rancher/dashboard/issues/20025)
    extensionsPo.repoBannerAddReposClick();
    extensionsPo.addReposModal().should('be.visible');
    extensionsPo.addReposModalCancelClick();
    extensionsPo.addReposModal().should('not.exist');
    extensionsPo.repoBanner().checkVisible();

    extensionsPo.goTo();
    extensionsPo.waitForPage();
    extensionsPo.waitForTitle();
    extensionsPo.loading().should('not.exist');
    extensionsPo.repoBanner().checkVisible();

    extensionsPo.repoBanner().closeButton();
    extensionsPo.repoBanner().checkNotExists();

    // let's refresh the page to make sure it doesn't appear again...
    extensionsPo.goTo();
    extensionsPo.waitForPage();
    extensionsPo.waitForTitle();
    extensionsPo.loading().should('not.exist');
    extensionsPo.repoBanner().checkNotExists();
  }));

  qase(1495, it('Should toggle the extension details', () => {
    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();

    extensionsPo.extensionTabAvailableClick();
    extensionsPo.waitForPage(undefined, 'available');

    // we should be on the extensions page
    extensionsPo.waitForTitle();

    // show extension details
    extensionsPo.extensionCardClick(EXTENSION_NAME);

    // after card click, we should get the info slide in panel
    extensionsPo.extensionDetails().should('be.visible');
    extensionsPo.extensionDetailsTitle().should('contain', EXTENSION_NAME);

    // close the details on the cross icon X
    extensionsPo.extensionDetailsCloseClick();
    extensionsPo.extensionDetails().should('not.exist');

    // show extension details again...
    extensionsPo.extensionCardClick(EXTENSION_NAME);
    extensionsPo.extensionDetails().should('be.visible');

    // clicking outside the details tab should also close it
    extensionsPo.extensionDetailsBgClick();
    extensionsPo.extensionDetails().should('not.exist');
  }));

  qase(1502, it('Should install an extension', () => {
    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();
    extensionsPo.waitForPage();
    extensionsPo.waitForTabs();

    const install = () => {
      cy.intercept('POST', `${ CLUSTER_REPOS_BASE_URL }/${ GIT_REPO_NAME }?action=install`).as('installExtension');

      extensionsPo.extensionTabAvailableClick();
      extensionsPo.waitForPage(undefined, 'available');

      // click on install button on card
      extensionsPo.extensionCardInstallClick(EXTENSION_NAME);
      extensionsPo.installModal().checkVisible();

      // select version and click install
      extensionsPo.installModal().selectVersionClick(2);
      extensionsPo.installModal().installButton().click();
      cy.wait('@installExtension').its('response.statusCode').should('eq', 201);

      // let's check the extension reload banner and reload the page
      extensionsPo.extensionReloadBanner().should('be.visible');
      extensionsPo.extensionReloadClick();
    };

    // Idempotent across retries: the install succeeds but the test can still fail
    // afterwards (e.g. the post-install reload lands on the Available tab instead of
    // Installed), and on the retry the extension is already installed so it is no
    // longer on the Available tab. Only install when it is not already installed.
    extensionsPo.checkForExtensionTab('installed').then((installedTabRendered) => {
      if (!installedTabRendered) {
        install();

        return;
      }

      extensionsPo.extensionTabInstalledClick();
      extensionsPo.waitForPage(undefined, 'installed');
      extensionsPo.checkForExtensionCardWithName(EXTENSION_NAME).then((alreadyInstalled) => {
        if (!alreadyInstalled) {
          install();
        }
      });
    });

    // make sure extension card is in the installed tab (end state, whether this
    // attempt installed it or a previous one did)
    extensionsPo.extensionTabInstalledClick();
    extensionsPo.waitForPage(undefined, 'installed');
    extensionsPo.extensionCardClick(EXTENSION_NAME);
    extensionsPo.extensionDetailsTitle().should('contain', EXTENSION_NAME);
    extensionsPo.extensionDetailsCloseClick();
  }));

  qase(1497, it('Should not display installed extensions within the available tab', () => {
    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();

    // check for installed extension in "installed" tab
    extensionsPo.extensionTabInstalledClick();
    extensionsPo.waitForPage(undefined, 'installed');
    extensionsPo.extensionCard(EXTENSION_NAME).checkVisible();

    // check for installed extension in "available" tab
    extensionsPo.extensionTabAvailableClick();
    extensionsPo.waitForPage(undefined, 'available');
    cy.contains(`[data-testid="extension-card-${ EXTENSION_NAME }"]`).should('not.exist');
  }));

  qase(14840, it('Should upgrade an extension version', () => {
    cy.intercept('POST', `${ CLUSTER_REPOS_BASE_URL }/${ GIT_REPO_NAME }?action=upgrade`).as('upgradeExtension');
    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();
    extensionsPo.waitForPage();

    extensionsPo.extensionTabInstalledClick();
    extensionsPo.waitForPage(undefined, 'installed');
    extensionsPo.loading().should('not.exist');

    // Ensure the extension card is visible and loaded before trying to upgrade
    extensionsPo.extensionCard(EXTENSION_NAME).checkVisible();

    // Idempotent across retries (testIsolation is off): attempt 1 can upgrade the extension to the
    // latest version - the @upgradeExtension 201 already fires - and then still fail afterwards on the
    // post-reload tab check. On the retry the extension is already at latest, so the card no longer
    // offers an "Upgrade" action and a plain retry can NEVER pass (it hard-fails looking for it). Only
    // drive the upgrade when it is actually available; the end-state assertions below then hold whether
    // this attempt upgraded it or a previous one did.
    extensionsPo.clickActionIfPresent(EXTENSION_NAME, 'Upgrade').then((upgrading: boolean) => {
      if (!upgrading) {
        return;
      }

      extensionsPo.installModal().installButton().click();
      cy.wait('@upgradeExtension').its('response.statusCode').should('eq', 201);

      // let's check the extension reload banner and reload the page
      extensionsPo.extensionReloadBanner().should('be.visible');
      extensionsPo.extensionReloadClick();

      // The reload re-initialises the app, so wait for the tabs to mount again before using them.
      extensionsPo.waitForTabs();
    });

    // make sure extension card is still on the installed tab
    // since we installed the latest version
    extensionsPo.extensionTabInstalledClick();
    extensionsPo.waitForPage(undefined, 'installed');
    extensionsPo.extensionCard(EXTENSION_NAME).checkVisible();
  }));

  qase(14841, it('Should downgrade an extension version', () => {
    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();
    extensionsPo.waitForPage();

    extensionsPo.extensionTabInstalledClick();
    extensionsPo.waitForPage(undefined, 'installed');

    // Retry-safe: an attempt can send the downgrade and still fail afterwards. Downgrading again on the
    // retry takes the extension two versions back, and the script-import test below then never sees its
    // script load. Only downgrade once per run.
    if (!extensionDowngraded) {
      cy.intercept('POST', `${ CLUSTER_REPOS_BASE_URL }/${ GIT_REPO_NAME }?action=upgrade`).as('downgradeExtension');

      // click on the downgrade button on card
      // this will downgrade to the immediate previous version
      extensionsPo.extensionCardDowngradeClick(EXTENSION_NAME);
      extensionsPo.installModal().installButton().click();
      cy.wait('@downgradeExtension', MEDIUM_TIMEOUT_OPT).its('response.statusCode').should('eq', 201)
        .then(() => {
          extensionDowngraded = true;
        });

      // The reload banner follows the helm app settling, so wait for that first, then reload the page
      // through the banner.
      cy.waitForRancherResource(
        'v1',
        'catalog.cattle.io.apps',
        `${ UI_PLUGIN_NAMESPACE }/${ EXTENSION_NAME }`,
        (resp: any) => resp?.status === 200 && resp?.body?.metadata?.state?.transitioning === false,
        40,
        { failOnStatusCode: false }
      );
      extensionsPo.extensionReloadBanner().should('be.visible');
      extensionsPo.extensionReloadClick();
    }

    // make sure extension card is on the installed tab and is visible
    extensionsPo.extensionTabInstalledClick();
    extensionsPo.waitForPage(undefined, 'installed');
    extensionsPo.extensionCard(EXTENSION_NAME).checkVisible();

    // The upgrade test left the extension on the latest version, so only the downgrade makes the card
    // offer Upgrade again. A retry skips the downgrade above, and this still checks it took effect.
    extensionsPo.checkActionOffered(EXTENSION_NAME, 'Upgrade');
  }));

  // ui-plugin-operator updated cache disabled threshold to 30mb as per https://github.com/rancher/rancher/pull/47565
  qase(6584, it('An extension larger than 30mb, which will trigger cacheState disabled, should install and work fine', () => {
    const extensionsPo = new ExtensionsPagePo();

    // Retry-safe start (testIsolation is off, so a failed attempt LEAKS the install): an attempt can
    // complete the install server-side and still fail afterwards on the UI (e.g. the reload banner
    // never renders). On the retry the card has moved from Available to Installed, so the install flow
    // can never find it again and every further attempt fails the same way. Uninstall the app via the
    // API first (a no-op when it isn't installed) so each attempt starts from the same state.
    cy.createRancherResource('v1', `catalog.cattle.io.apps/${ UI_PLUGIN_NAMESPACE }/${ DISABLED_CACHE_EXTENSION_NAME }?action=uninstall`, {}, false);
    cy.waitForRancherResource('v1', 'catalog.cattle.io.apps', `${ UI_PLUGIN_NAMESPACE }/${ DISABLED_CACHE_EXTENSION_NAME }`, (resp: any) => resp?.status === 404, 15, { failOnStatusCode: false });

    extensionsPo.goTo();
    extensionsPo.waitForPage();
    extensionsPo.waitForTabs();

    const install = () => {
      cy.intercept('POST', `${ CLUSTER_REPOS_BASE_URL }/${ GIT_REPO_NAME }?action=install`).as('installLargeExtension');

      extensionsPo.extensionTabAvailableClick();
      extensionsPo.waitForPage(undefined, 'available');
      extensionsPo.loading().should('not.exist');

      // click on install button on card
      // (clickAction waits for the card to render before interacting)
      extensionsPo.extensionCardInstallClick(DISABLED_CACHE_EXTENSION_NAME);
      // Fixed-position modal: assert visibility without scrolling (checkVisible()'s scrollIntoView
      // detaches the subject while the dialog animates in).
      extensionsPo.installModal().checkVisible(undefined, { scrollIntoView: false });

      // click install
      extensionsPo.installModal().installButton().click();

      // Gate on the install actually completing rather than only on the UI: this >30mb chart is slow
      // and the reload banner is only rendered once the plugin has been deployed. Wait for the request
      // to be accepted, then for the helm app to settle, so a slow install is not read as "no banner".
      cy.wait('@installLargeExtension', MEDIUM_TIMEOUT_OPT).its('response.statusCode').should('be.oneOf', [200, 201]);
      cy.waitForRancherResource(
        'v1',
        'catalog.cattle.io.apps',
        `${ UI_PLUGIN_NAMESPACE }/${ DISABLED_CACHE_EXTENSION_NAME }`,
        (resp: any) => resp?.status === 200 && resp?.body?.metadata?.state?.transitioning === false,
        40,
        { failOnStatusCode: false }
      );

      // let's check the extension reload banner and reload the page
      extensionsPo.extensionReloadBanner().should('be.visible');
      extensionsPo.extensionReloadClick();
    };

    // Idempotent across retries: installing this large extension can fail late with
    // a transient app-side error (SURE-9177) after the extension is already
    // installed. On the retry its card has moved from Available to Installed, so
    // blindly re-running the install flow times out looking for it in Available.
    // Only install when it is not already installed; either way verify the end state.
    extensionsPo.checkForExtensionTab('installed').then((installedTabRendered) => {
      if (!installedTabRendered) {
        install();

        return;
      }

      extensionsPo.extensionTabInstalledClick();
      extensionsPo.waitForPage(undefined, 'installed');
      extensionsPo.checkForExtensionCardWithName(DISABLED_CACHE_EXTENSION_NAME).then((alreadyInstalled) => {
        if (!alreadyInstalled) {
          install();
        }
      });
    });

    // make sure extension card is in the installed tab
    extensionsPo.extensionTabInstalledClick();
    extensionsPo.waitForPage(undefined, 'installed');
    // The >30mb extension installs/renders slowly (cacheState disabled), so its card can take
    // well over the default window to appear under CI load; wait longer before clicking it.
    extensionsPo.loading().should('not.exist');
    extensionsPo.extensionCardClick(DISABLED_CACHE_EXTENSION_NAME, LONG_TIMEOUT_OPT);
    extensionsPo.extensionDetailsTitle().should('contain', DISABLED_CACHE_EXTENSION_NAME);
    extensionsPo.extensionDetailsCloseClick();

    // installing an extension with cache state = "disabled" may result in intermittence on installation SURE-9177
    // reported but not yet addressed 100%
    // // check if extension is working fine
    // BurgerMenuPo.burgerMenuNavToMenubyLabel(DISABLED_CACHE_EXTENSION_MENU_LABEL);
    // cy.get('h1').should('have.text', DISABLED_CACHE_EXTENSION_TITLE);

    // check if cache state is disabled
    const uiPluginsPo = new UiPluginsPagePo(cluster);

    uiPluginsPo.goTo();
    uiPluginsPo.waitForPage();

    // toggle namespace to all
    namespaceFilter.toggle();
    namespaceFilter.clickOptionByLabel('All Namespaces');
    namespaceFilter.closeDropdown();

    uiPluginsPo.resourceTable().sortableTable().groupBy('Namespace');
    uiPluginsPo.cacheState(DISABLED_CACHE_EXTENSION_NAME).should('contain.text', 'disabled');
  }));

  qase(3194, it('Should respect authentication when importing extension scripts', () => {
    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();
    extensionsPo.waitForPage();

    // Retry-independence: a prior attempt can install uk-locale and then fail later, leaving it on
    // the Installed tab so this attempt can no longer find it on Available to install. Uninstall it
    // first (idempotent - a no-op when it is not installed), then re-open a clean Extensions page
    // (the helper leaves the extension details view open).
    uninstallExtensionIdempotently(extensionsPo, UNAUTHENTICATED_EXTENSION_NAME);
    extensionsPo.goTo();
    extensionsPo.waitForPage();

    // This test asserts that the authenticated extension's script is imported, but that extension
    // is installed by an earlier test in this file - make sure it is actually installed rather than
    // assuming the earlier test's state survived.
    ensureExtensionInstalled(extensionsPo, EXTENSION_NAME);
    extensionsPo.goTo();
    extensionsPo.waitForPage();

    extensionsPo.extensionTabAvailableClick();
    extensionsPo.waitForPage(undefined, 'available');
    extensionsPo.loading().should('not.exist');

    // Install unauthenticated extension
    cy.intercept('POST', `${ CLUSTER_REPOS_BASE_URL }/${ GIT_REPO_NAME }?action=install`).as('installUnauthenticated');
    extensionsPo.extensionCardInstallClick(UNAUTHENTICATED_EXTENSION_NAME);
    // Fixed-position modal: assert visibility without scrolling (scrollIntoView detaches it mid-animation,
    // which can leave the install interaction flaky and the reload banner/script import never appearing).
    extensionsPo.installModal().checkVisible(undefined, { scrollIntoView: false });
    extensionsPo.installModal().installButton().click();
    // Wait for the install request to be accepted before reloading. Reloading while the install is
    // still in flight leaves the Extensions page stuck on "Loading..." - the other install tests in
    // this spec all wait here too.
    cy.wait('@installUnauthenticated', MEDIUM_TIMEOUT_OPT).its('response.statusCode').should('be.oneOf', [200, 201]);
    // A 2xx only means the install was accepted. Wait for the helm app to settle before reloading,
    // otherwise the reload can happen before the plugin is served and its script is never imported.
    cy.waitForRancherResource(
      'v1',
      'catalog.cattle.io.apps',
      `${ UI_PLUGIN_NAMESPACE }/${ UNAUTHENTICATED_EXTENSION_NAME }`,
      (resp: any) => resp?.status === 200 && resp?.body?.metadata?.state?.transitioning === false,
      40,
      { failOnStatusCode: false }
    );

    // The authenticated extension must be settled too, not just the one installed above: the earlier
    // upgrade/downgrade tests in this file re-install it, and if its helm app is still transitioning
    // when the page reloads, its plugin is not served yet and its script is never imported - the
    // uk-locale script then loads while the clock one never appears ("[id*=\"clock\"]" never found).
    cy.waitForRancherResource(
      'v1',
      'catalog.cattle.io.apps',
      `${ UI_PLUGIN_NAMESPACE }/${ EXTENSION_NAME }`,
      (resp: any) => resp?.status === 200 && resp?.body?.metadata?.state?.transitioning === false,
      40,
      { failOnStatusCode: false }
    );

    // let's check the extension reload banner and reload the page
    extensionsPo.extensionReloadBanner().should('be.visible');
    extensionsPo.extensionReloadClick();
    // The reloaded page can take longer than the default timeout to leave "Loading...", so wait for the
    // tabs, which only render once it has loaded, rather than the indicator.
    extensionsPo.waitForTabs();
    extensionsPo.waitForPage(undefined, 'installed');

    // make sure both extensions have been imported. The reload re-initialises the app and each
    // plugin's script is fetched asynchronously afterwards, so allow the long timeout.
    extensionsPo.extensionScriptImport(UNAUTHENTICATED_EXTENSION_NAME, LONG_TIMEOUT_OPT).should('exist');
    extensionsPo.extensionScriptImport(EXTENSION_NAME, LONG_TIMEOUT_OPT).should('exist');

    cy.logout();

    // make sure only the unauthenticated extension has been imported after logout
    const loginPage = new LoginPagePo();

    loginPage.goTo();
    loginPage.waitForPage();
    loginPage.extensionScriptImport(UNAUTHENTICATED_EXTENSION_NAME).should('exist');
    cy.contains(`[id*="${ EXTENSION_NAME }"]`).should('not.exist');

    // make sure both extensions have been imported after logging in again
    cy.login(undefined, undefined, false);
    extensionsPo.goTo();
    extensionsPo.waitForPage(undefined, 'installed', MEDIUM_TIMEOUT_OPT);
    extensionsPo.loading().should('not.exist');
    extensionsPo.waitForTitle();
    extensionsPo.extensionScriptImport(UNAUTHENTICATED_EXTENSION_NAME).should('exist');
    extensionsPo.extensionScriptImport(EXTENSION_NAME).should('exist');
  }));

  const ensureExtensionInstalled = (extensionsPo: ExtensionsPagePo, extensionName: string) => {
    // Idempotent across retries and across earlier tests in this file. This spec runs with
    // testIsolation off, so an extension installed by an earlier test can be gone by the time a
    // later test asserts on its imported script - an earlier failure, or a retry that ran an
    // uninstall, both leave it uninstalled and the assertion then fails on a script that was never
    // imported. Install it only when it is not already there.
    const installIt = () => {
      extensionsPo.installExtensionFromCatalog(extensionName, GIT_REPO_NAME, `ensureInstall-${ extensionName }`);
      extensionsPo.goTo();
      extensionsPo.waitForPage();
    };

    extensionsPo.checkForExtensionTab('installed').then((installedTabRendered) => {
      if (!installedTabRendered) {
        installIt();

        return;
      }

      extensionsPo.extensionTabInstalledClick();
      extensionsPo.waitForPage(undefined, 'installed');
      extensionsPo.checkForExtensionCardWithName(extensionName).then((isInstalled) => {
        if (!isInstalled) {
          installIt();
        }
      });
    });
  };

  const uninstallExtensionIdempotently = (extensionsPo: ExtensionsPagePo, extensionName: string) => {
    // Idempotent across retries: an attempt can uninstall the extension and then fail
    // later (e.g. a transient app error during reload), and on the retry the extension
    // is no longer on the Installed tab, so blindly clicking uninstall times out
    // looking for its card. Only run the uninstall flow when it is still installed, and
    // verify the end state (card back on the Available tab) either way.
    extensionsPo.checkForExtensionTab('installed').then((installedTabRendered) => {
      if (!installedTabRendered) {
        return;
      }

      extensionsPo.extensionTabInstalledClick();
      extensionsPo.waitForPage(undefined, 'installed');
      extensionsPo.checkForExtensionCardWithName(extensionName).then((isInstalled) => {
        if (!isInstalled) {
          return;
        }

        extensionsPo.extensionCardUninstallClick(extensionName);
        extensionsPo.extensionUninstallModal().should('be.visible');
        extensionsPo.uninstallModalUninstallClick();
        // The reload banner only follows once the extension's app has really been removed, and the
        // dialog closes the same way whether or not it removed anything - so a banner that never
        // comes says nothing about why. Wait for the app to be gone at the API level first: that is
        // the real precondition, and if it never happens the log shows the uninstall did not take.
        cy.waitForRancherResource(
          'v1',
          'catalog.cattle.io.apps',
          `${ UI_PLUGIN_NAMESPACE }/${ extensionName }`,
          (resp: any) => resp?.status === 404,
          40,
          { failOnStatusCode: false }
        );
        extensionsPo.extensionReloadBanner().should('be.visible');
        extensionsPo.extensionReloadClick();
      });
    });

    // make sure extension card is in the available tab (end state)
    extensionsPo.extensionTabAvailableClick();
    extensionsPo.waitForPage(undefined, 'available');
    extensionsPo.extensionCardClick(extensionName);
    extensionsPo.extensionDetailsTitle().should('contain', extensionName);
  };

  qase(3195, it('Should uninstall extensions', () => {
    // Because we logged out in the previous test this one will also have to use an uncached login
    cy.login(undefined, undefined, false);
    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();
    extensionsPo.waitForPage();
    extensionsPo.waitForTabs();

    uninstallExtensionIdempotently(extensionsPo, EXTENSION_NAME);
  }));

  qase(6585, it('Should uninstall unauthenticated extensions', () => {
    // Because we logged out in the previous test this one will also have to use an uncached login
    cy.login(undefined, undefined, false);
    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();
    extensionsPo.waitForPage();
    extensionsPo.waitForTabs();

    uninstallExtensionIdempotently(extensionsPo, UNAUTHENTICATED_EXTENSION_NAME);
  }));

  qase(3931, it('Should uninstall un-cached extensions', () => {
    // Because we logged out in the previous test this one will also have to use an uncached login
    cy.login(undefined, undefined, false);
    const extensionsPo = new ExtensionsPagePo();

    extensionsPo.goTo();
    extensionsPo.waitForPage();
    extensionsPo.waitForTabs();

    // Idempotent across retries: large-extension is the last installed extension by
    // this point (clock and uk-locale were uninstalled by the previous tests), so once
    // an attempt uninstalls it the Installed tab disappears and a retry can never
    // re-open it. Only run the uninstall flow when it is still installed.
    extensionsPo.checkForExtensionTab('installed').then((installedTabRendered) => {
      if (!installedTabRendered) {
        return;
      }

      extensionsPo.extensionTabInstalledClick();
      extensionsPo.waitForPage(undefined, 'installed');
      extensionsPo.checkForExtensionCardWithName(DISABLED_CACHE_EXTENSION_NAME).then((isInstalled) => {
        if (!isInstalled) {
          return;
        }

        // click on uninstall button on card
        extensionsPo.extensionCardUninstallClick(DISABLED_CACHE_EXTENSION_NAME);
        extensionsPo.extensionUninstallModal().should('be.visible');
        extensionsPo.uninstallModalUninstallClick();

        // let's check the extension reload banner and reload the page
        extensionsPo.extensionReloadBanner().should('be.visible');
        extensionsPo.extensionReloadClick();
      });
    });

    // make sure extension card is in the available tab (end state, whether this attempt
    // performed the uninstall or a previous one already did)
    extensionsPo.extensionTabAvailableClick();
    extensionsPo.waitForPage(undefined, 'available');
    // The >30mb extension installs/renders slowly (cacheState disabled), so its card can take
    // well over the default window to appear under CI load; wait longer before clicking it.
    extensionsPo.extensionCardClick(DISABLED_CACHE_EXTENSION_NAME, LONG_TIMEOUT_OPT);
    extensionsPo.extensionDetailsTitle().should('contain', DISABLED_CACHE_EXTENSION_NAME);
  }));

  after(() => {
    // An installed extension whose script did not download breaks every page, for the specs after this one as well
    [EXTENSION_NAME, UNAUTHENTICATED_EXTENSION_NAME, DISABLED_CACHE_EXTENSION_NAME].forEach((name) => {
      cy.createRancherResource('v1', `catalog.cattle.io.apps/${ UI_PLUGIN_NAMESPACE }/${ name }?action=uninstall`, {}, false);
      cy.waitForRancherResource('v1', 'catalog.cattle.io.apps', `${ UI_PLUGIN_NAMESPACE }/${ name }`, (resp: any) => resp?.status === 404, 15, { failOnStatusCode: false });
    });

    if ( removeExtensions ) {
      cy.deleteRancherResource('v1', 'catalog.cattle.io.clusterrepos', GIT_REPO_NAME);
    }
  });
});

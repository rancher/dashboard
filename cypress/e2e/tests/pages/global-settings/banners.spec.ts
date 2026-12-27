import { BannersPagePo } from '@/cypress/e2e/po/pages/global-settings/banners.po';
import { SettingsPagePo } from '@/cypress/e2e/po/pages/global-settings/settings.po';
import HomePagePo from '@/cypress/e2e/po/pages/home.po';
import BurgerMenuPo from '@/cypress/e2e/po/side-bars/burger-side-menu.po';
import ProductNavPo from '@/cypress/e2e/po/side-bars/product-side-nav.po';
import { LoginPagePo } from '@/cypress/e2e/po/pages/login-page.po';
import FixedBannerPo from '~/cypress/e2e/po/components/fixed-banner.po';

const bannersPage = new BannersPagePo();
const burgerMenu = new BurgerMenuPo();
const loginPage = new LoginPagePo();
const bannersSettingsOriginal = [];

const settings = {
  bannerLabel:          'Rancher e2e',
  bannerLabelMultiline: 'Rancher e2e\nTwo',
  textAlignment:        {
    original: 'Center',
    new:      'Right'
  },
  fontSize: {
    original: '14px',
    new:      '20px'
  },
  fontWeight:     '700',
  fontStyle:      'italic',
  textDecoration: 'Underline',
  height:         {
    single:    '40px',
    multiline: '80px'
  },
  bannerTextColor: {
    original: '#141419',
    new:      '#f80dd8',
    newRGB:   'rgb(248, 13, 216)',
  },
  bannerBackgroundColor: {
    original: '#EEEFF4',
    new:      '#ddd603',
    newRGB:   'rgb(221, 214, 3)'
  }
};

const bannerHtml = `<div style="display: flex; align-items: center; padding: 0 10px"><img onload="alert('hello');" src="https://www.rancher.com/assets/img/logos/rancher-logo-horiz-color.svg" height="24" style="margin-right: 10px; padding: 4px 0"/><p>Use of this system implies acceptance of <a target="_blank" href="https://www.suse.com">SUSE's Terms and Conditions</a></p></div>`;
const bannerHtmlSanitized = `<div style="display: flex; align-items: center; padding: 0 10px"><img src="https://www.rancher.com/assets/img/logos/rancher-logo-horiz-color.svg" height="24" style="margin-right: 10px; padding: 4px 0"><p>Use of this system implies acceptance of <a target="_blank" href="https://www.suse.com" rel="noopener noreferrer nofollow">SUSE\'s Terms and Conditions</a></p></div>`;

const acceptButtonText = 'Got it!';

/**
 * Per-banner settings, which take precedence over `ui-banners` and disable the matching fields on the
 * Banners page while set. Cleared before and after the suite so a dead run can't break the next one.
 */
const INDIVIDUAL_BANNER_SETTINGS = ['ui-banner-header', 'ui-banner-footer', 'ui-banner-login-consent'];

describe('Banners', { testIsolation: false }, () => {
  before(() => {
    cy.login();
    HomePagePo.goTo();

    cy.getRancherResource('v1', 'management.cattle.io.settings', 'ui-banners', null).then((resp: Cypress.Response<any>) => {
      const body = resp.body;

      bannersSettingsOriginal.push(body);
    });

    // Don't assume a clean server; a dead run leaves settings behind.
    resetBannerSettings();
  });

  after('restore banner settings', () => {
    // Tests can finish on the login screen, so sign back in to reach the API.
    cy.login();

    resetBannerSettings(bannersSettingsOriginal[0]?.value ?? '');
  });

  describe('Standard Banner Configuration', () => {
    after('set default banners settings', () => {
      if (restoreSettings) {
        cy.login();

        resetBannerSettings(bannersSettingsOriginal[0]?.value ?? '');
      }
    });

    it('can navigate to Banners Page', { tags: ['@globalSettings', '@adminUser', '@standardUser'] }, () => {
      const productMenu = new ProductNavPo();

      BurgerMenuPo.toggle();

      burgerMenu.categories().contains(` Configuration `).should('exist');
      const globalSettingsNavItem = burgerMenu.links().contains(`Global Settings`);

      globalSettingsNavItem.should('exist');
      globalSettingsNavItem.click();
      const settingsPage = new SettingsPagePo('_');

      settingsPage.waitForPageWithClusterId();

      const bannersNavItem = productMenu.visibleNavTypes().contains('Banners');

      bannersNavItem.should('exist');
      bannersNavItem.click();

      bannersPage.waitForPageWithClusterId();
    });

    let restoreSettings = false;

    it('can show and hide Header Banner', { tags: ['@globalSettings', '@adminUser'] }, () => {
      BannersPagePo.navTo();

      // Show Banner
      bannersPage.headerBannerCheckbox().set();
      // to check custom box element width and height in order to prevent regression
      // https://github.com/rancher/dashboard/issues/10000
      bannersPage.headerBannerCheckbox().hasAppropriateWidth();
      bannersPage.headerBannerCheckbox().hasAppropriateHeight();
      bannersPage.headerInput().set(settings.bannerLabelMultiline);
      bannersPage.textAlignmentRadioGroup('bannerHeader').set(2);
      bannersPage.textDecorationCheckboxes('bannerHeader', 'Bold').set();
      bannersPage.textDecorationCheckboxes('bannerHeader', 'Italic').set();
      bannersPage.textDecorationCheckboxes('bannerHeader', 'Underline').set();
      bannersPage.selectFontSizeByValue('bannerHeader', settings.fontSize.new);
      bannersPage.textColorPicker(0).value().should('not.eq', settings.bannerTextColor.new);
      bannersPage.textColorPicker(0).set(settings.bannerTextColor.new);
      bannersPage.textColorPicker(1).value().should('not.eq', settings.bannerBackgroundColor.new);
      bannersPage.textColorPicker(1).set(settings.bannerBackgroundColor.new);
      bannersPage.applyAndWait('**/ui-banners').then(({ response }) => {
        expect(response?.statusCode).to.eq(200);
        restoreSettings = true;
      });

      // Check in session
      bannersPage.banner().should('be.visible').then((el) => {
        expect(el).to.have.attr('style').contains(`background-color: ${ settings.bannerBackgroundColor.newRGB }`);
        expect(el).to.have.attr('style').contains(`text-align: ${ settings.textAlignment.new.toLowerCase() }`);
        expect(el).to.have.attr('style').contains(`text-decoration: ${ settings.textDecoration.toLowerCase() }`);
      });
      bannersPage.banner().find('div').then((el) => {
        const win = cy.state('window');
        const styles = win.getComputedStyle(el[0]);

        expect(styles.getPropertyValue('color')).to.equal(settings.bannerTextColor.newRGB);
        expect(styles.getPropertyValue('font-weight')).to.equal(settings.fontWeight);
        expect(styles.getPropertyValue('font-style')).to.equal(settings.fontStyle);
        expect(styles.getPropertyValue('font-size')).to.equal(settings.fontSize.new);

        // Verify that multiline text affects the height of the banner
        expect(styles.getPropertyValue('height')).to.equal(settings.height.multiline);
      });

      bannersPage.headerBannerCheckbox().isChecked();
      bannersPage.textAlignmentRadioGroup('bannerHeader').isChecked(2);
      bannersPage.textColorPicker(0).previewColor().should('eq', settings.bannerTextColor.newRGB);
      bannersPage.textColorPicker(1).previewColor().should('eq', settings.bannerBackgroundColor.newRGB);

      // Check over reload
      cy.reload();
      bannersPage.banner().should('be.visible').then((el) => {
        expect(el).to.have.attr('style').contains(`background-color: ${ settings.bannerBackgroundColor.newRGB }`);
        expect(el).to.have.attr('style').contains(`text-align: ${ settings.textAlignment.new.toLowerCase() }`);
        expect(el).to.have.attr('style').contains(`text-decoration: ${ settings.textDecoration.toLowerCase() }`);
      });

      bannersPage.banner().find('div').then((el) => {
        const win = cy.state('window');
        const styles = win.getComputedStyle(el[0]);

        expect(styles.getPropertyValue('color')).to.equal(settings.bannerTextColor.newRGB);
        expect(styles.getPropertyValue('font-weight')).to.equal(settings.fontWeight);
        expect(styles.getPropertyValue('font-style')).to.equal(settings.fontStyle);
        expect(styles.getPropertyValue('font-size')).to.equal(settings.fontSize.new);

        // Verify that multiline text affects the height of the banner
        expect(styles.getPropertyValue('height')).to.equal(settings.height.multiline);
      });

      bannersPage.headerBannerCheckbox().isChecked();
      bannersPage.textAlignmentRadioGroup('bannerHeader').isChecked(2);
      bannersPage.textColorPicker(0).previewColor().should('eq', settings.bannerTextColor.newRGB);
      bannersPage.textColorPicker(1).previewColor().should('eq', settings.bannerBackgroundColor.newRGB);

      // Hide Banner
      bannersPage.headerBannerCheckbox().set();
      bannersPage.applyAndWait('**/ui-banners', 200);
      bannersPage.banner().should('not.exist');
    });

    it('can show and hide Footer Banner', { tags: ['@globalSettings', '@adminUser'] }, () => {
      bannersPage.goTo();

      // Show Banner
      bannersPage.footerBannerCheckbox().set();
      bannersPage.footerInput().set(settings.bannerLabel);
      bannersPage.textAlignmentRadioGroup('bannerFooter').set(2);
      bannersPage.textDecorationCheckboxes('bannerFooter', 'Bold').set();
      bannersPage.textDecorationCheckboxes('bannerFooter', 'Italic').set();
      bannersPage.textDecorationCheckboxes('bannerFooter', 'Underline').set();
      bannersPage.selectFontSizeByValue('bannerFooter', settings.fontSize.new);
      bannersPage.textColorPicker(2).value().should('not.eq', settings.bannerTextColor.new);
      bannersPage.textColorPicker(2).set(settings.bannerTextColor.new);
      bannersPage.textColorPicker(3).value().should('not.eq', settings.bannerBackgroundColor.new);
      bannersPage.textColorPicker(3).set(settings.bannerBackgroundColor.new);
      bannersPage.applyAndWait('**/ui-banners').then(({ response }) => {
        expect(response?.statusCode).to.eq(200);
        restoreSettings = true;
      });

      // Check in session
      bannersPage.banner().should('be.visible').then((el) => {
        expect(el).to.have.attr('style').contains(`background-color: ${ settings.bannerBackgroundColor.newRGB }`);
        expect(el).to.have.attr('style').contains(`text-align: ${ settings.textAlignment.new.toLowerCase() }`);
        expect(el).to.have.attr('style').contains(`text-decoration: ${ settings.textDecoration.toLowerCase() }`);
      });
      bannersPage.banner().find('div').then((el) => {
        const win = cy.state('window');
        const styles = win.getComputedStyle(el[0]);

        expect(styles.getPropertyValue('color')).to.equal(settings.bannerTextColor.newRGB);
        expect(styles.getPropertyValue('font-weight')).to.equal(settings.fontWeight);
        expect(styles.getPropertyValue('font-style')).to.equal(settings.fontStyle);
        expect(styles.getPropertyValue('font-size')).to.equal(settings.fontSize.new);

        // Verify that single line text affects the height of the banner
        expect(styles.getPropertyValue('height')).to.equal(settings.height.single);
      });
      bannersPage.footerBannerCheckbox().isChecked();
      bannersPage.textAlignmentRadioGroup('bannerFooter').isChecked(2);
      bannersPage.textColorPicker(2).previewColor().should('eq', settings.bannerTextColor.newRGB);
      bannersPage.textColorPicker(3).previewColor().should('eq', settings.bannerBackgroundColor.newRGB);

      // Check over reload
      cy.reload();
      bannersPage.banner().should('be.visible').then((el) => {
        expect(el).to.have.attr('style').contains(`background-color: ${ settings.bannerBackgroundColor.newRGB }`);
        expect(el).to.have.attr('style').contains(`text-align: ${ settings.textAlignment.new.toLowerCase() }`);
        expect(el).to.have.attr('style').contains(`text-decoration: ${ settings.textDecoration.toLowerCase() }`);
      });
      bannersPage.banner().find('div').then((el) => {
        const win = cy.state('window');
        const styles = win.getComputedStyle(el[0]);

        expect(styles.getPropertyValue('color')).to.equal(settings.bannerTextColor.newRGB);
        expect(styles.getPropertyValue('font-weight')).to.equal(settings.fontWeight);
        expect(styles.getPropertyValue('font-style')).to.equal(settings.fontStyle);
        expect(styles.getPropertyValue('font-size')).to.equal(settings.fontSize.new);

        // Verify that single line text affects the height of the banner
        expect(styles.getPropertyValue('height')).to.equal(settings.height.single);
      });
      bannersPage.footerBannerCheckbox().isChecked();
      bannersPage.textAlignmentRadioGroup('bannerFooter').isChecked(2);
      bannersPage.textColorPicker(2).previewColor().should('eq', settings.bannerTextColor.newRGB);
      bannersPage.textColorPicker(3).previewColor().should('eq', settings.bannerBackgroundColor.newRGB);

      // Hide Banner
      bannersPage.footerBannerCheckbox().set();
      bannersPage.applyAndWait('**/ui-banners', 200);
      bannersPage.banner().should('not.exist');
    });

    it('can show and hide Login Screen Banner', { tags: ['@globalSettings', '@adminUser'] }, () => {
      cy.login(undefined, undefined, false);
      BannersPagePo.navTo();

      // Show Banner
      bannersPage.loginScreenBannerCheckbox().checkVisible();
      bannersPage.loginScreenBannerCheckbox().set();
      bannersPage.loginScreenInput().set(settings.bannerLabel);
      bannersPage.textAlignmentRadioGroup('bannerConsent').set(2);
      bannersPage.textDecorationCheckboxes('bannerConsent', 'Bold').set();
      bannersPage.textDecorationCheckboxes('bannerConsent', 'Italic').set();
      bannersPage.textDecorationCheckboxes('bannerConsent', 'Underline').set();
      bannersPage.selectFontSizeByValue('bannerConsent', settings.fontSize.new);
      bannersPage.textColorPicker(4).value().should('not.eq', settings.bannerTextColor.new);
      bannersPage.textColorPicker(4).set(settings.bannerTextColor.new);
      bannersPage.textColorPicker(5).value().should('not.eq', settings.bannerBackgroundColor.new);
      bannersPage.textColorPicker(5).set(settings.bannerBackgroundColor.new);
      bannersPage.applyAndWait('**/ui-banners').then(({ response }) => {
        expect(response?.statusCode).to.eq(200);
        restoreSettings = true;
      });

      // Check login screen
      cy.logout();
      loginPage.waitForPage();
      loginPage.loginPageMessage().contains('You have been logged out.').should('be.visible');
      bannersPage.banner().should('be.visible').then((el) => {
        expect(el).to.have.attr('style').contains(`background-color: ${ settings.bannerBackgroundColor.newRGB }`);
        expect(el).to.have.attr('style').contains(`text-align: ${ settings.textAlignment.new.toLowerCase() }`);
        expect(el).to.have.attr('style').contains(`text-decoration: ${ settings.textDecoration.toLowerCase() }`);
      });
      bannersPage.banner().find('div').then((el) => {
        const win = cy.state('window');
        const styles = win.getComputedStyle(el[0]);

        expect(styles.getPropertyValue('color')).to.equal(settings.bannerTextColor.newRGB);
        expect(styles.getPropertyValue('font-weight')).to.equal(settings.fontWeight);
        expect(styles.getPropertyValue('font-style')).to.equal(settings.fontStyle);
        expect(styles.getPropertyValue('font-size')).to.equal(settings.fontSize.new);

        // Verify that single line text affects the height of the banner
        expect(styles.getPropertyValue('height')).to.equal(settings.height.single);
      });

      // Check after login
      cy.login(undefined, undefined, false);
      BannersPagePo.navTo();
      bannersPage.loginScreenBannerCheckbox().isChecked();
      bannersPage.textAlignmentRadioGroup('bannerConsent').isChecked(2);
      bannersPage.textColorPicker(4).previewColor().should('eq', settings.bannerTextColor.newRGB);
      bannersPage.textColorPicker(5).previewColor().should('eq', settings.bannerBackgroundColor.newRGB);
      // Hide banner
      bannersPage.loginScreenBannerCheckbox().set();
      bannersPage.applyAndWait('**/ui-banners', 200);

      // Check login screen
      cy.logout();
      loginPage.waitForPage();
      loginPage.loginPageMessage().contains('You have been logged out.').should('be.visible');
      bannersPage.banner().should('not.exist');
    });

    // Note: This test needs to be in its own `describe` with two `it` blocks for Show and Hide scenarios.
    // 401 error is throw when the user attempts to login with valid credentials the second time
    // which unexpectedly fails the test. This an automation specific issue it seems
    describe('Login Failed Banner', { tags: ['@globalSettings', '@adminUser'] }, () => {
      it('Show Banner', () => {
        cy.login(undefined, undefined, false);
        BannersPagePo.navTo();

        // Show Banner
        bannersPage.loginErrorCheckbox().checkVisible();
        bannersPage.loginErrorCheckbox().set();
        bannersPage.loginErrorInput().set(settings.bannerLabel);
        bannersPage.applyAndWait('**/ui-banners').then(({ response }) => {
          expect(response?.statusCode).to.eq(200);
          restoreSettings = true;
        });

        // Check login screen
        cy.logout();
        loginPage.waitForPage();
        loginPage.loginPageMessage().contains('You have been logged out.').should('be.visible');
        loginPage.submit();
        loginPage.waitForPage();
        cy.contains(settings.bannerLabel).should('be.visible');
      });

      it('Hide banner', () => {
        cy.login(undefined, undefined, false);
        BannersPagePo.navTo();

        // Hide banner
        bannersPage.loginErrorCheckbox().checkVisible();
        bannersPage.loginErrorCheckbox().set();
        bannersPage.applyAndWait('**/ui-banners').then(({ response }) => {
          expect(response?.statusCode).to.eq(200);
          restoreSettings = true;
        });

        // Check login screen
        cy.logout();
        loginPage.waitForPage();
        loginPage.loginPageMessage().contains('You have been logged out.').should('be.visible');
        cy.contains(settings.bannerLabel).should('not.exist');
      });
    });

    it('standard user has only read access to Banner page', { tags: ['@globalSettings', '@standardUser'] }, () => {
      // verify action buttons/checkboxes etc. are disabled/hidden for standard user
      BannersPagePo.navTo();
      bannersPage.headerBannerCheckbox().isDisabled();
      bannersPage.footerBannerCheckbox().isDisabled();
      bannersPage.loginScreenBannerCheckbox().isDisabled();
      bannersPage.loginErrorCheckbox().isDisabled();
      bannersPage.applyButton().checkNotExists();
    });

    describe('HTML Banners', { tags: ['@globalSettings', '@adminUser'] }, () => {
      before(() => {
        cy.login();
        HomePagePo.goTo();
      });

      it('can show and hide an HTML Header Banner', () => {
        BannersPagePo.navTo();

        // Show Banner
        bannersPage.headerBannerCheckbox().check();
        // to check custom box element width and height in order to prevent regression
        // https://github.com/rancher/dashboard/issues/10000
        bannersPage.headerBannerCheckbox().hasAppropriateWidth();
        bannersPage.headerBannerCheckbox().hasAppropriateHeight();
        bannersPage.contentTypeToggle('bannerHeader').set('HTML'); // Set content type as HTML
        bannersPage.htmlTextArea('bannerHeader').set(bannerHtml);
        bannersPage.textColorPicker(0).set(settings.bannerTextColor.new);
        bannersPage.textColorPicker(1).set(settings.bannerBackgroundColor.new);
        bannersPage.applyAndWait('**/ui-banners').then(({ response }) => {
          expect(response?.statusCode).to.eq(200);
          restoreSettings = true;
        });

        // Check the colors on the banner div
        bannersPage.banner().should('be.visible').then((el) => {
          expect(el).to.have.attr('style').contains(`background-color: ${ settings.bannerBackgroundColor.newRGB }`);
          expect(el).to.have.attr('style').contains(`color: ${ settings.bannerTextColor.newRGB }`);
        });

        // Check the content of the inner div
        bannersPage.banner().find('div').then((el) => {
          expect(el).to.have.html(bannerHtmlSanitized);
        });

        bannersPage.headerBannerCheckbox().isChecked();
        bannersPage.textColorPicker(1).previewColor().should('eq', settings.bannerBackgroundColor.newRGB);
        bannersPage.contentTypeToggle('bannerHeader').shouldContainText('HTML');
        bannersPage.htmlTextArea('bannerHeader').shouldHaveValue(bannerHtml);

        // Check over reload
        cy.reload();
        bannersPage.banner().should('be.visible').then((el) => {
          expect(el).to.have.attr('style').contains(`background-color: ${ settings.bannerBackgroundColor.newRGB }`);
        });

        bannersPage.headerBannerCheckbox().isChecked();
        // bannersPage.textAlignmentRadioGroup('bannerHeader').isChecked(2);
        bannersPage.textColorPicker(0).previewColor().should('eq', settings.bannerTextColor.newRGB);
        bannersPage.textColorPicker(1).previewColor().should('eq', settings.bannerBackgroundColor.newRGB);

        // Hide Banner
        bannersPage.headerBannerCheckbox().set();
        bannersPage.applyAndWait('**/ui-banners', 200);
        bannersPage.banner().should('not.exist');
      });

      it('can show HTML banner in the login confirmation dialog', () => {
        cy.login(undefined, undefined, false);
        BannersPagePo.navTo();

        // Show Banner
        bannersPage.loginScreenBannerCheckbox().checkVisible();
        bannersPage.loginScreenBannerCheckbox().check();
        bannersPage.consentBannerShowAsDialogCheckbox().set();
        bannersPage.contentTypeToggle('bannerConsent').set('HTML'); // Set content type as HTML
        bannersPage.htmlTextArea('bannerConsent').set(bannerHtml);
        bannersPage.acceptButtonInput('bannerConsent').set(acceptButtonText);
        bannersPage.textColorPicker(4).set(settings.bannerTextColor.new);
        bannersPage.textColorPicker(5).set(settings.bannerBackgroundColor.new);
        bannersPage.applyAndWait('**/ui-banners').then(({ response }) => {
          expect(response?.statusCode).to.eq(200);
          restoreSettings = true;
        });

        // Check login screen
        cy.logout();
        loginPage.waitForPage();
        loginPage.loginPageMessage().contains('You have been logged out.').should('be.visible');
        bannersPage.loadingConfirmationDialog().should('be.visible').then((el) => {
          expect(el).to.have.attr('style').contains(`background-color: ${ settings.bannerBackgroundColor.newRGB }`);
          expect(el).to.have.attr('style').contains(`color: ${ settings.bannerTextColor.newRGB }`);
        });

        bannersPage.loadingConfirmationDialog().find('div > div').then((el) => {
          expect(el).to.have.html(bannerHtmlSanitized);
        });

        // Check after login - need to accept login confirmation dialog
        cy.login(undefined, undefined, false, false, acceptButtonText);

        BannersPagePo.navTo();
        bannersPage.loginScreenBannerCheckbox().isChecked();
        bannersPage.textColorPicker(4).previewColor().should('eq', settings.bannerTextColor.newRGB);
        bannersPage.textColorPicker(5).previewColor().should('eq', settings.bannerBackgroundColor.newRGB);
        bannersPage.consentBannerShowAsDialogCheckbox().isChecked();
        bannersPage.contentTypeToggle('bannerConsent').shouldContainText('HTML');
        bannersPage.htmlTextArea('bannerConsent').shouldHaveValue(bannerHtml);
        bannersPage.acceptButtonInput('bannerConsent').shouldHaveValue(acceptButtonText);

        // Hide banner
        bannersPage.loginScreenBannerCheckbox().set();
        bannersPage.applyAndWait('**/ui-banners', 200);

        // Check login screen
        cy.logout();
        loginPage.waitForPage();
        loginPage.loginPageMessage().contains('You have been logged out.').should('be.visible');
        bannersPage.banner().should('not.exist');
      });
    });
  });

  // Tests for the individual banner settings behavior

  /**
   * Log in with a new session. Leaves the open page first: it would go on making requests while there is no session, and
   * the 401 they get fails the test.
   */
  function loginAgain() {
    cy.window().then((win) => win.location.replace('about:blank'));
    cy.location('href').should('eq', 'about:blank');
    cy.then(() => Cypress.session.clearAllSavedSessions());
    cy.login();
  }

  function updateBannersSetting(fn) {
    cy.getRancherResource('v1', 'management.cattle.io.settings').then((data: any) => {
      const banners = data.body.data.find((setting) => setting.id === 'ui-banners');
      // An unset setting holds an empty string, which `JSON.parse` won't take.
      const value = JSON.parse(banners.value || '{}');

      fn(value);

      banners.value = JSON.stringify(value);

      cy.setRancherResource('v1', 'management.cattle.io.settings', 'ui-banners', banners);
    });
  }

  function updateIndividualBannersSetting(id, value = null) {
    cy.getRancherResource('v1', 'management.cattle.io.settings').then((data: any) => {
      const banner = data.body.data.find((setting) => setting.id === id);

      // Update the banner value to be the stringified JSON of the value
      banner.value = value === null ? '' : JSON.stringify(value);

      cy.setRancherResource('v1', 'management.cattle.io.settings', id, banner);
    });
  }

  /**
   * Clear every individual banner setting, and restore `ui-banners` when given a value.
   *
   * Safe to call at any point: settings are re-read first, and anything already correct or missing
   * is left alone. Does nothing for a user who can't update settings, since this suite also runs as
   * a standard user, who has read only access to the Banners page and changes nothing.
   */
  function resetBannerSettings(bannersValue?: string) {
    cy.getRancherResource('v1', 'schemas', 'management.cattle.io.setting').then((schema: any) => {
      if (!(schema.body?.resourceMethods || []).includes('PUT')) {
        return;
      }

      cy.getRancherResource('v1', 'management.cattle.io.settings').then((data: any) => {
        const targets = INDIVIDUAL_BANNER_SETTINGS.map((id) => ({ id, value: '' }));

        if (bannersValue !== undefined) {
          targets.push({ id: 'ui-banners', value: bannersValue });
        }

        targets.forEach(({ id, value }) => {
          const setting = data.body.data.find((s: any) => s.id === id);

          if (!setting || (setting.value || '') === value) {
            return;
          }

          setting.value = value;

          cy.setRancherResource('v1', 'management.cattle.io.settings', id, setting);
        });
      });
    });
  }

  // Common tests for Header and Footer banners
  function bannerTests(bannerName: string) {
    before(() => {
      loginAgain();

      // Make sure banner is not shown from the ui-banners setting for this banner
      updateBannersSetting((value) => {
        value[`show${ bannerName }`] = 'false';
      });

      HomePagePo.goTo();
    });

    it('Should not have banner', { tags: ['@globalSettings', '@adminUser'] }, () => {
      const banner = new FixedBannerPo(`#banner-${ bannerName.toLowerCase() }`);

      HomePagePo.goToAndWaitForGet();

      banner.checkNotExists();
    });

    it('Should use banner from ui-banners setting', { tags: ['@globalSettings', '@adminUser'] }, () => {
      const banner = new FixedBannerPo(`#banner-${ bannerName.toLowerCase() }`);

      HomePagePo.goToAndWaitForGet();

      banner.checkNotExists();

      // Update the ui-banners setting to enable the banner
      updateBannersSetting((value) => {
        value[`show${ bannerName }`] = 'true';
        value[`banner${ bannerName }`] = value[`banner${ bannerName }`] || {};
        value[`banner${ bannerName }`].text = 'TEST Banner (ui-banners)';
        value[`banner${ bannerName }`].background = '#00ff00';
      });

      HomePagePo.goToAndWaitForGet();

      banner.checkExists();

      banner.text().should('eq', 'TEST Banner (ui-banners)');
      banner.backgroundColor().should('eq', 'rgb(0, 255, 0)');

      // Turn off the banner
      updateBannersSetting((value) => {
        value[`show${ bannerName }`] = 'false';
      });

      HomePagePo.goToAndWaitForGet();

      banner.checkNotExists();
    });

    it('Should use banner from individual setting', { tags: ['@globalSettings', '@adminUser'] }, () => {
      const banner = new FixedBannerPo(`#banner-${ bannerName.toLowerCase() }`);

      HomePagePo.goToAndWaitForGet();

      banner.checkNotExists();

      // Set the banner via the individual setting
      updateIndividualBannersSetting(`ui-banner-${ bannerName.toLowerCase() }`, {
        text:       'Test Banner (individual setting)',
        background: '#ff0000'
      });

      HomePagePo.goToAndWaitForGet();

      banner.checkExists();

      banner.text().should('eq', 'Test Banner (individual setting)');
      banner.backgroundColor().should('eq', 'rgb(255, 0, 0)');

      // Unset the individual banner
      updateIndividualBannersSetting(`ui-banner-${ bannerName.toLowerCase() }`);

      HomePagePo.goToAndWaitForGet();

      banner.checkNotExists();
    });

    it('Should prefer setting from individual setting', { tags: ['@globalSettings', '@adminUser'] }, () => {
      const banner = new FixedBannerPo(`#banner-${ bannerName.toLowerCase() }`);

      HomePagePo.goToAndWaitForGet();

      banner.checkNotExists();

      // Update the ui-banners setting to enable the banner
      updateBannersSetting((value) => {
        value[`show${ bannerName }`] = 'true';
        value[`banner${ bannerName }`] = value[`banner${ bannerName }`] || {};
        value[`banner${ bannerName }`].text = 'TEST Banner (ui-banners)';
        value[`banner${ bannerName }`].background = '#00ff00';
      });

      HomePagePo.goToAndWaitForGet();

      banner.checkExists();

      banner.text().should('eq', 'TEST Banner (ui-banners)');
      banner.backgroundColor().should('eq', 'rgb(0, 255, 0)');

      // Set the banner via the individual setting
      updateIndividualBannersSetting(`ui-banner-${ bannerName.toLowerCase() }`, {
        text:       'Test Banner (individual setting)',
        background: '#ff0000'
      });

      HomePagePo.goToAndWaitForGet();

      banner.checkExists();

      banner.text().should('eq', 'Test Banner (individual setting)');
      banner.backgroundColor().should('eq', 'rgb(255, 0, 0)');

      // Turn off the banner via the banners setting
      updateBannersSetting((value) => {
        value[`show${ bannerName }`] = 'false';
      });

      HomePagePo.goToAndWaitForGet();

      // Banner should still exist from the individual setting
      banner.checkExists();

      banner.text().should('eq', 'Test Banner (individual setting)');
      banner.backgroundColor().should('eq', 'rgb(255, 0, 0)');

      // Unset the individual banner
      updateIndividualBannersSetting(`ui-banner-${ bannerName.toLowerCase() }`);

      HomePagePo.goToAndWaitForGet();

      banner.checkNotExists();
    });
  }

  describe('Header Banner (Individual Setting)', () => {
    bannerTests('Header');
  });

  describe('Footer Banner (Individual Setting)', () => {
    bannerTests('Footer');
  });

  describe('Login Consent Banner (Individual Setting)', () => {
    before(() => {
      loginAgain();

      // Make sure banner is not shown from the ui-banners setting for this banner
      updateBannersSetting((value) => {
        value.showConsent = 'false';
      });

      HomePagePo.goTo();
    });

    it('Should not have banner', { tags: ['@globalSettings', '@adminUser'] }, () => {
      const banner = new FixedBannerPo('#banner-consent');

      cy.logout();
      cy.then(() => Cypress.session.clearAllSavedSessions());

      const loginPage = new LoginPagePo();

      loginPage.goTo();
      loginPage.waitForPage();
      loginPage.submitButton().checkVisible();

      banner.checkNotExists();
    });

    it('Should use banner from individual setting', { tags: ['@globalSettings', '@adminUser'] }, () => {
      loginAgain();
      HomePagePo.goTo();

      // Set the banner via the individual setting
      updateIndividualBannersSetting('ui-banner-login-consent', {
        text:       'Test Banner (individual setting)',
        background: '#ff0000'
      });

      cy.logout();
      cy.then(() => Cypress.session.clearAllSavedSessions());

      const loginPage = new LoginPagePo();

      loginPage.goTo();
      loginPage.waitForPage();

      const banner = new FixedBannerPo('#banner-consent');

      banner.checkExists();
      banner.text().should('eq', 'Test Banner (individual setting)');
      banner.backgroundColor().should('eq', 'rgb(255, 0, 0)');

      // Login again, so that we are authenticated to make API requests
      loginAgain();
      HomePagePo.goTo();

      // Unset the individual setting
      updateIndividualBannersSetting('ui-banner-login-consent');
    });

    it('Should prefer banner from individual setting ', { tags: ['@globalSettings', '@adminUser'] }, () => {
      loginAgain();
      HomePagePo.goTo();

      // Set the banner via the individual setting
      updateIndividualBannersSetting('ui-banner-login-consent', {
        text:       'Test Banner (individual setting)',
        background: '#ff0000'
      });

      const bannerName = 'Consent';

      // Update the ui-banners setting to enable the banner
      updateBannersSetting((value) => {
        value[`show${ bannerName }`] = 'true';
        value[`banner${ bannerName }`] = value[`banner${ bannerName }`] || {};
        value[`banner${ bannerName }`].text = 'TEST Banner (ui-banners)';
        value[`banner${ bannerName }`].background = '#00ff00';
      });

      // Back to the login screen - check the banner is using the individual setting
      cy.logout();
      cy.then(() => Cypress.session.clearAllSavedSessions());

      const loginPage = new LoginPagePo();

      loginPage.goTo();
      loginPage.waitForPage();
      loginPage.submitButton().checkVisible();

      const banner = new FixedBannerPo('#banner-consent');

      banner.checkExists();
      banner.text().should('eq', 'Test Banner (individual setting)');
      banner.backgroundColor().should('eq', 'rgb(255, 0, 0)');

      // Login again, so that we are authenticated to make API requests
      loginAgain();
      HomePagePo.goToAndWaitForGet();

      // Unset the individual setting
      updateIndividualBannersSetting('ui-banner-login-consent');

      // Turn off the banner via the banners setting
      updateBannersSetting((value) => {
        value[`show${ bannerName }`] = 'false';
      });

      // Back to the login screen - there should be no banners displayed
      cy.logout();
      cy.then(() => Cypress.session.clearAllSavedSessions());

      loginPage.goTo();
      loginPage.waitForPage();
      loginPage.submitButton().checkVisible();

      banner.checkNotExists();
    });
  });
});

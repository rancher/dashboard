import HomePagePo from '@/cypress/e2e/po/pages/home.po';
import ProductNavPo from '@/cypress/e2e/po/side-bars/product-side-nav.po';
import { qase } from '@/cypress/support/qase';
import { PAGINATION_UTILS } from '@/cypress/support/utils/shell';
import { continueWithResponse } from '@/cypress/support/utils/intercept';

function interceptAndChangeVersion(version: string) {
  return cy.intercept('GET', `/v1/management.cattle.io.settings?pagesize=${ PAGINATION_UTILS.defaultPageSize }&exclude=metadata.managedFields`, (req) => {
    continueWithResponse(req, (res) => {
      const serverVersion = res.body.data.find((setting: { id: string }) => setting.id === 'server-version');

      serverVersion.value = version;
    });
  });
}

describe('App Bar Version Number', { testIsolation: false, tags: ['@generic', '@adminUser', '@standardUser'] }, () => {
  const nav = new ProductNavPo();

  before(() => {
    cy.login();
  });

  qase(3579, it('app bar shows version number', () => {
    HomePagePo.goTo();

    nav.version().checkExists();
    nav.version().checkVisible();
  }));

  qase(3578, it('app bar shows short version number', () => {
    interceptAndChangeVersion('v2.9.0');
    HomePagePo.goTo();

    nav.version().checkExists();
    nav.version().checkVisible();
    nav.version().checkVersion('v2.9');
    nav.version().checkNormalText();
  }));

  it('app bar shows full version number', () => {
    interceptAndChangeVersion('v2.9.1');
    HomePagePo.goTo();

    nav.version().checkExists();
    nav.version().checkVisible();
    nav.version().checkVersion('v2.9.1');
    nav.version().checkNormalText();
  });

  it('app bar shows "About" for dev version', () => {
    interceptAndChangeVersion('12345678');
    HomePagePo.goTo();

    nav.version().checkExists();
    nav.version().checkVisible();
    nav.version().checkVersion('About');
    nav.version().checkNormalText();
  });

  it('app bar uses smaller text for a longer version', () => {
    interceptAndChangeVersion('v2.10.1');
    HomePagePo.goTo();

    nav.version().checkExists();
    nav.version().checkVisible();
    nav.version().checkVersion('v2.10.1');
    nav.version().checkSmallText();
  });

  it('app bar uses the smallest text for the longest version', () => {
    interceptAndChangeVersion('v2.10.11');
    HomePagePo.goTo();

    nav.version().checkExists();
    nav.version().checkVisible();
    nav.version().checkVersion('v2.10.11');
    nav.version().checkSmallerText();
  });

  it('app bar shows the release number of a head build', () => {
    interceptAndChangeVersion('v2.10.1-abcd123-head');
    HomePagePo.goTo();

    nav.version().checkExists();
    nav.version().checkVisible();
    nav.version().checkVersion('v2.10.1');
    nav.version().checkSmallText();
  });
});

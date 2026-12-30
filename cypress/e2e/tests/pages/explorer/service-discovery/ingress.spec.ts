import { IngressListPagePo, IngressCreateEditPo } from '@/cypress/e2e/po/pages/explorer/ingress.po';
import { generateIngressesDataSmall, ingressesNoData } from '@/cypress/e2e/blueprints/explorer/workloads/service-discovery/ingresses-get';
import ClusterDashboardPagePo from '@/cypress/e2e/po/pages/explorer/cluster-dashboard.po';
import { LONG_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';

const cluster = 'local';
const ingressListPagePo = new IngressListPagePo();
let ingressName = '';
let secretsNamesList: string[] = [];
let servicesNamesList: string[] = [];
const secretsCount = 4;
const servicesCount = 4;
let namespace: string;
// Matches the debounce RulePath.vue wraps its rule updates in, plus a small margin
const RULE_UPDATE_DEBOUNCE = 750;

describe('Ingresses', { testIsolation: false, tags: ['@explorer', '@adminUser'] }, () => {
  before(() => {
    cy.login();
  });

  it('does not show console warning due to lack of secondary schemas needed to load data on list view', () => {
    // pattern as per https://docs.cypress.io/faq/questions/using-cypress-faq#How-do-I-spy-on-consolelog
    cy.visit(ingressListPagePo.urlPath(), {
      onBeforeLoad(win) {
        cy.stub(win.console, 'warn').as('consoleWarn');
      },
    });

    const warnMsg = "pathExistsInSchema requires schema networking.k8s.io.ingress to have resources fields via schema definition but none were found. has the schema 'fetchResourceFields' been called?";

    // testing https://github.com/rancher/dashboard/issues/11086
    cy.get('@consoleWarn').should('not.be.calledWith', warnMsg);

    cy.getRancherVersion().then((version) => {
      const expectedTitle = version.RancherPrime === 'true' ? 'Rancher Prime - local - Ingresses' : 'Rancher Community - local - Ingresses';

      cy.log(`Expected title is: ${ expectedTitle }`);
      cy.title().should('eq', expectedTitle);
    });
  });

  it('can open "Edit as YAML"', () => {
    ingressListPagePo.goTo();
    ingressListPagePo.baseResourceList().masthead().create();

    const ingressCreatePagePo = new IngressCreateEditPo();

    ingressCreatePagePo.resourceDetail().createEditView().editAsYaml();
    ingressCreatePagePo.resourceDetail().resourceYaml().codeMirror().checkExists();
  });

  it('keeps the rule path when Enter is pressed in Request Host', () => {
    cy.viewport(1440, 900);
    ingressListPagePo.goTo();
    ingressListPagePo.baseResourceList().masthead().create();

    const ingressCreatePagePo = new IngressCreateEditPo();

    ingressCreatePagePo.waitForPage(null, 'rules');
    ingressCreatePagePo.rulePaths(0).should('have.length', 1);

    ingressCreatePagePo.setRuleRequestHostValue(0, 'example.com{enter}');
    ingressCreatePagePo.rulePaths(0).should('have.length', 1);
  });

  it('does not add a rule path when Enter is pressed in Request Host after the path is removed', () => {
    cy.viewport(1440, 900);
    ingressListPagePo.goTo();
    ingressListPagePo.baseResourceList().masthead().create();

    const ingressCreatePagePo = new IngressCreateEditPo();

    ingressCreatePagePo.waitForPage(null, 'rules');
    ingressCreatePagePo.removeRulePath(0, 0);
    ingressCreatePagePo.rulePaths(0).should('have.length', 0);

    ingressCreatePagePo.setRuleRequestHostValue(0, 'example.com{enter}');
    ingressCreatePagePo.rulePaths(0).should('have.length', 0);
  });

  describe('Create/Edit', { tags: ['@adminUser'] }, () => {
    before('set up', () => {
      cy.createE2EResourceName('ingress').then((name) => {
        ingressName = name;
      });

      cy.createManyNamespacedResources({
        context:        'ingress',
        createResource: ({ ns, i }: {ns: string, i: number}) => {
          const name = Cypress._.uniqueId(`secret-${ Date.now().toString() }-${ i }`);

          return cy.createSecret(ns, name).then((n) => ({ body: { metadata: { name: n } } }));
        },
        count: secretsCount
      }).then(({ ns, workloadNames }) => {
        secretsNamesList = workloadNames;
        namespace = ns;
      }).then(() => cy.createManyNamespacedResources({
        namespace,
        createResource: ({ ns, i }: {ns: string, i: number}) => {
          const name = Cypress._.uniqueId(`service-${ Date.now().toString() }-${ i }`);

          return cy.createService(ns, name).then((n) => ({ body: { metadata: { name: n } } }));
        },
        count: servicesCount
      })).then(({ workloadNames }) => {
        servicesNamesList = workloadNames;
      });
    });

    it('can select rules and certificates in Create mode', () => {
      cy.viewport(1440, 900);

      ingressListPagePo.goTo();
      ingressListPagePo.waitForPage();
      ingressListPagePo.list().resourceTable().sortableTable().checkVisible();
      ingressListPagePo.list().resourceTable().sortableTable().checkLoadingIndicatorNotVisible();

      ingressListPagePo.baseResourceList().masthead().create();

      const ingressCreatePagePo = new IngressCreateEditPo();

      cy.intercept('GET', `/v1/secrets/${ namespace }?*`).as('getsSecrets');
      cy.intercept('GET', `/v1/services/${ namespace }?*`).as('getsServices');

      ingressCreatePagePo.waitForPage(null, 'rules');
      ingressCreatePagePo.resourceDetail().createEditView().nameNsDescription().name()
        .set(ingressName);
      ingressCreatePagePo.resourceDetail().createEditView().nameNsDescription().namespace()
        .select()
        .toggle();
      ingressCreatePagePo.resourceDetail().createEditView().nameNsDescription().namespace()
        .select()
        .clickOptionWithLabel(namespace);
      ingressCreatePagePo.resourceDetail().createEditView().nameNsDescription().description()
        .set(`${ ingressName } description`);

      cy.wait('@getsServices').its('response.statusCode').should('eq', 200);
      cy.wait('@getsSecrets').its('response.statusCode').should('eq', 200);

      // Add two rules
      ingressCreatePagePo.setRuleRequestHostValue(0, 'example1.com');
      ingressCreatePagePo.setPathTypeByLabel(0, 'ImplementationSpecific');
      ingressCreatePagePo.setTargetServiceValueByLabel(0, servicesNamesList[0]);
      ingressCreatePagePo.setPortValueByLabel(0, '8080');
      ingressCreatePagePo.rulesList().clickAdd('Add Rule');
      ingressCreatePagePo.setRuleRequestHostValue(1, 'example2.com');
      ingressCreatePagePo.setPathTypeByLabel(1, 'ImplementationSpecific');
      ingressCreatePagePo.setTargetServiceValueByLabel(1, servicesNamesList[1]);
      ingressCreatePagePo.setPortValueByLabel(1, '8080');

      // Add two certificates
      ingressCreatePagePo.resourceDetail().tabs().clickTabWithName('certificates');
      ingressCreatePagePo.waitForPage(null, 'certificates');
      ingressCreatePagePo.certificatesList().clickAdd('Add Certificate');
      ingressCreatePagePo.setSecretNameValueByLabel(0, secretsNamesList[0]);
      ingressCreatePagePo.setHostValueByIndex(0, 'bar0');
      ingressCreatePagePo.certificatesList().clickAdd('Add Certificate');
      ingressCreatePagePo.setSecretNameValueByLabel(1, secretsNamesList[1]);
      ingressCreatePagePo.setHostValueByIndex(1, 'bar1');

      ingressCreatePagePo.resourceDetail().createEditView().saveAndWaitForRequests('POST', 'v1/networking.k8s.io.ingresses')
        .then(({ response }) => {
          expect(response?.statusCode).to.eq(201);
          expect(response?.body.metadata).to.have.property('name', ingressName);

          // Validate rules
          expect(response?.body.spec).to.have.property('rules').that.is.an('array').with.length(2);
          expect(response?.body.spec.rules[0]).to.have.property('host', 'example1.com');
          expect(response?.body.spec.rules[1]).to.have.property('host', 'example2.com');

          // Validate TLS certificates
          expect(response?.body.spec).to.have.property('tls').that.is.an('array').with.length(2);
          expect(response?.body.spec.tls[0]).to.have.property('secretName', secretsNamesList[0]);
          expect(response?.body.spec.tls[1]).to.have.property('secretName', secretsNamesList[1]);
        });
      ingressListPagePo.waitForPage();
      ingressListPagePo.list().resourceTable().sortableTable().rowWithName(ingressName, true)
        .checkVisible();
    });

    it('can select rules and certificates in Edit mode', () => {
      cy.viewport(1440, 900);
      cy.intercept('GET', `/v1/secrets/${ namespace }?*`).as('getsSecrets');
      cy.intercept('GET', `/v1/services/${ namespace }?*`).as('getsServices');

      ingressListPagePo.goTo();
      ingressListPagePo.waitForPage();
      // These ingresses live in a namespace created with the same generated name as the ingress
      // itself, and grouping the list by namespace is a persisted user preference - so whether this
      // list renders grouped depends on what ran before it. When it is grouped, the
      // `Namespace: <name>` header row matches the plain row lookup before the ingress's own row
      // does, and a group header has no action button, so opening the row's action menu can never
      // succeed ([data-testid*="action-button"] never found). Scope the lookups to real resource
      // rows so this test is unaffected by the grouping state.
      // Wait for the ingress created by the previous test to render in the list before acting on it.
      ingressListPagePo.list().resourceTable().sortableTable().rowWithName(ingressName, true)
        .checkVisible();
      // Confirm the list has finished loading before opening the row action menu: the row can
      // render before its action button, so a still-loading list makes actionMenu miss it.
      ingressListPagePo.list().resourceTable().sortableTable().checkLoadingIndicatorNotVisible();
      // The row's per-resource action button hydrates after its cells (available actions load
      // separately), so the table load-gate above is not always enough - wait for the button
      // itself, with a longer timeout, before opening the menu.
      ingressListPagePo.list().resourceTable().sortableTable().rowWithName(ingressName, true)
        .actionBtn(LONG_TIMEOUT_OPT)
        .should('be.visible');
      ingressListPagePo.list().actionMenu(ingressName, true).getMenuItem('Edit Config').click();

      const ingressEditPage = new IngressCreateEditPo('local', namespace, ingressName);

      cy.wait('@getsServices').its('response.statusCode').should('eq', 200);
      cy.wait('@getsSecrets').its('response.statusCode').should('eq', 200);

      // Add two more rules
      ingressEditPage.waitForPage('mode=edit', 'rules');
      ingressEditPage.rulesList().clickAdd('Add Rule');
      ingressEditPage.setRuleRequestHostValue(2, 'example3.com');
      ingressEditPage.setPathTypeByLabel(2, 'ImplementationSpecific');
      ingressEditPage.setTargetServiceValueByLabel(2, servicesNamesList[2]);
      ingressEditPage.setPortValueByLabel(2, '8080');
      ingressEditPage.rulesList().clickAdd('Add Rule');
      ingressEditPage.setRuleRequestHostValue(3, 'example4.com');
      ingressEditPage.setPathTypeByLabel(3, 'ImplementationSpecific');
      ingressEditPage.setTargetServiceValueByLabel(3, servicesNamesList[3]);
      ingressEditPage.setPortValueByLabel(3, '8080');

      // Add two more certificates
      ingressEditPage.resourceDetail().tabs().clickTabWithName('certificates');
      ingressEditPage.waitForPage('mode=edit', 'certificates');
      ingressEditPage.certificatesList().clickAdd('Add Certificate');
      ingressEditPage.setSecretNameValueByLabel(2, secretsNamesList[2]);
      ingressEditPage.setHostValueByIndex(2, 'bar2');
      ingressEditPage.certificatesList().clickAdd('Add Certificate');
      ingressEditPage.setSecretNameValueByLabel(3, secretsNamesList[3]);
      ingressEditPage.setHostValueByIndex(3, 'bar3');

      ingressEditPage.resourceDetail().createEditView().saveAndWaitForRequests('PUT', `/v1/networking.k8s.io.ingresses/${ namespace }/${ ingressName }`)
        .then(({ response }) => {
          expect(response?.statusCode).to.eq(200);
          expect(response?.body.metadata).to.have.property('name', ingressName);

          // Validate all four rules
          expect(response?.body.spec).to.have.property('rules').that.is.an('array').with.length(4);
          response?.body.spec.rules.forEach((rule, index) => {
            expect(rule).to.have.property('host', `example${ index + 1 }.com`);
            expect(rule).to.have.property('http').that.has.property('paths').that.is.an('array').with.length(1);
            const path = rule.http.paths[0];

            expect(path).to.have.property('pathType', 'ImplementationSpecific');
            expect(path.backend.service).to.deep.include({
              name: servicesNamesList[index],
              port: { number: 8080 }
            });
          });

          // Validate all four certificates
          expect(response?.body.spec).to.have.property('tls').that.is.an('array').with.length(4);
          response?.body.spec.tls.forEach((tlsEntry, index) => {
            expect(tlsEntry).to.have.property('hosts').that.is.an('array').with.length(1);
            expect(tlsEntry.hosts[0]).to.equal(`bar${ index }`);
            expect(tlsEntry).to.have.property('secretName', secretsNamesList[index]);
          });
        });
      ingressListPagePo.waitForPage();
      ingressListPagePo.list().resourceTable().sortableTable().rowWithName(ingressName, true)
        .checkVisible();
    });

    it('can create an Ingress targeting a headless service and wait for Active state', () => {
      cy.viewport(1440, 900);
      const headlessServiceName = Cypress._.uniqueId(`headless-svc-${ Date.now().toString() }`);
      const ingressHeadlessName = Cypress._.uniqueId(`ingress-headless-${ Date.now().toString() }`);

      cy.createService(namespace, headlessServiceName, {
        spec: {
          clusterIP: 'None',
          ports:     [{
            name:       'myport',
            port:       8080,
            protocol:   'TCP',
            targetPort: 80
          }],
          type: 'ClusterIP'
        }
      });
      // Ensure the service is queryable before the ingress form loads, so its target-service
      // dropdown lists it. Otherwise the selection silently no-ops and the submitted rule comes
      // back with no http backend/paths (spec.rules[0].http missing).
      cy.waitForRancherResource('v1', 'services', `${ namespace }/${ headlessServiceName }`, (resp: any) => resp?.status === 200, 20, { failOnStatusCode: false });

      ingressListPagePo.goTo();
      ingressListPagePo.waitForPage();
      ingressListPagePo.list().resourceTable().sortableTable().checkVisible();

      ingressListPagePo.baseResourceList().masthead().create();

      const ingressCreatePagePo = new IngressCreateEditPo();

      ingressCreatePagePo.waitForPage(null, 'rules');
      // Known issue rancher/dashboard#18845: the ingress create form's target-service dropdown is
      // populated from the persisted services store rather than a fresh fetch on open, so a service
      // created after the store was last populated is missing from the options - and selecting a
      // missing option silently no-ops, producing a saved rule with no http backend. This e2e test
      // depends on that fix; the reload below is the workaround until it lands.
      //
      // With testIsolation off, the target-service dropdown is populated from the persisted services
      // store, which earlier Create/Edit tests filled before this test created its headless service.
      // The list-page full visit + waitForRancherResource guard are NOT sufficient: the create form is
      // reached by an in-app navigation (masthead().create()) that reuses the already-populated store,
      // so the new headless service can be absent from the options and the selection silently no-ops -
      // the submitted rule then comes back with no http backend ("{ host } to have property http").
      // Reload the freshly-opened form (nothing entered yet) to force a fresh services fetch that
      // includes the new service. (A prior commit removed this reload assuming goTo alone sufficed;
      // that regressed this test, so it is restored.)
      cy.reload();
      ingressCreatePagePo.waitForPage(null, 'rules');
      ingressCreatePagePo.resourceDetail().createEditView().nameNsDescription().name()
        .set(ingressHeadlessName);
      ingressCreatePagePo.resourceDetail().createEditView().nameNsDescription().namespace()
        .select()
        .toggle();
      ingressCreatePagePo.resourceDetail().createEditView().nameNsDescription().namespace()
        .select()
        .clickOptionWithLabel(namespace);

      ingressCreatePagePo.setRuleRequestHostValue(0, 'example-headless.com');
      ingressCreatePagePo.setPathTypeByLabel(0, 'ImplementationSpecific');
      ingressCreatePagePo.setTargetServiceValueByLabel(0, headlessServiceName);
      ingressCreatePagePo.setPortValueByLabel(0, '8080');

      // RulePath.vue emits its rule updates behind a 500ms debounce (`debounce(this.update, 500)`), so
      // saving straight after the last rule input races it and posts a rule whose path object is still
      // untouched. Nothing in the dom marks the flush - the inputs render their own local state, so the
      // page looks identical before and after, and further interaction only restarts the (trailing)
      // debounce - so wait it out before saving.
      cy.wait(RULE_UPDATE_DEBOUNCE); // eslint-disable-line cypress/no-unnecessary-waiting

      ingressCreatePagePo.resourceDetail().createEditView().saveAndWaitForRequests('POST', '/v1/networking.k8s.io.ingresses')
        .then(({ request, response }) => {
          // Assert the payload too: if the debounce is ever raced again, this fails at the save with a
          // rule that has no backend, instead of further down on the fetched object.
          expect(request?.body?.spec?.rules?.[0], 'saved rule').to.have.property('http');

          expect(response?.statusCode).to.eq(201);
          expect(response?.body.metadata).to.have.property('name', ingressHeadlessName);

          const rule = response?.body?.spec?.rules?.[0];

          expect(rule).to.have.property('host', 'example-headless.com');
          expect(rule).to.have.property('http');
          expect(rule.http.paths).to.be.an('array').with.length.greaterThan(0);

          const path = rule.http.paths[0];

          expect(path).to.have.property('pathType', 'ImplementationSpecific');
          expect(path.backend.service).to.deep.include({
            name: headlessServiceName,
            port: { number: 8080 }
          });
        });

      ingressListPagePo.waitForPage();
      ingressListPagePo.list().resourceTable().sortableTable().rowWithName(ingressHeadlessName)
        .checkVisible();
      ingressListPagePo.list().resourceTable().sortableTable().rowWithName(ingressHeadlessName)
        .column(1)
        .should('contain.text', 'Active');
    });

    it('requires a path for Prefix rules and persists the rule path when provided', () => {
      cy.viewport(1440, 900);
      const prefixIngressName = Cypress._.uniqueId(`ingress-prefix-${ Date.now().toString() }`);

      ingressListPagePo.goTo();
      ingressListPagePo.waitForPage();
      ingressListPagePo.baseResourceList().masthead().create();

      const ingressCreatePagePo = new IngressCreateEditPo();

      cy.intercept('GET', `/v1/services/${ namespace }?*`).as('getsServices');
      ingressCreatePagePo.waitForPage(null, 'rules');

      ingressCreatePagePo.resourceDetail().createEditView().nameNsDescription().name()
        .set(prefixIngressName);
      ingressCreatePagePo.resourceDetail().createEditView().nameNsDescription().namespace()
        .select()
        .toggle();
      ingressCreatePagePo.resourceDetail().createEditView().nameNsDescription().namespace()
        .select()
        .clickOptionWithLabel(namespace);

      cy.wait('@getsServices').its('response.statusCode').should('eq', 200);

      ingressCreatePagePo.setRuleRequestHostValue(0, 'prefix-example.com');
      ingressCreatePagePo.setTargetServiceValueByLabel(0, servicesNamesList[0]);
      ingressCreatePagePo.setPortValueByLabel(0, '8080');

      ingressCreatePagePo.pathValidationTooltip(0).should('be.visible');
      ingressCreatePagePo.resourceDetail().createEditView().createButton().expectToBeDisabled();

      ingressCreatePagePo.setPathTypeByLabel(0, 'Exact');
      ingressCreatePagePo.pathValidationTooltip(0).should('be.visible');
      ingressCreatePagePo.resourceDetail().createEditView().createButton().expectToBeDisabled();

      ingressCreatePagePo.setPathTypeByLabel(0, 'ImplementationSpecific');
      ingressCreatePagePo.pathValidationTooltip(0).should('not.exist');
      ingressCreatePagePo.resourceDetail().createEditView().createButton().expectToBeEnabled();

      ingressCreatePagePo.setPathTypeByLabel(0, 'Prefix');
      ingressCreatePagePo.pathValidationTooltip(0).should('be.visible');
      ingressCreatePagePo.resourceDetail().createEditView().createButton().expectToBeDisabled();

      ingressCreatePagePo.setPathValue(0, '/app');
      ingressCreatePagePo.pathValidationTooltip(0).should('not.exist');
      ingressCreatePagePo.resourceDetail().createEditView().createButton().expectToBeEnabled();

      ingressCreatePagePo.resourceDetail().createEditView().saveAndWaitForRequests('POST', '/v1/networking.k8s.io.ingresses')
        .then(({ request, response }) => {
          expect(response?.statusCode).to.eq(201);

          for (const rule of [request?.body?.spec?.rules?.[0], response?.body?.spec?.rules?.[0]]) {
            expect(rule).to.have.property('host', 'prefix-example.com');
            expect(rule).to.have.property('http');
            expect(rule.http.paths).to.have.length(1);
            expect(rule.http.paths[0]).to.deep.include({
              path:     '/app',
              pathType: 'Prefix',
            });
            expect(rule.http.paths[0].backend.service).to.deep.include({
              name: servicesNamesList[0],
              port: { number: 8080 }
            });
          }
        });

      ingressListPagePo.waitForPage();
      ingressListPagePo.list().resourceTable().sortableTable().rowWithName(prefixIngressName, true)
        .checkVisible();
      ingressListPagePo.list().resourceTable().sortableTable().rowWithName(prefixIngressName, true)
        .self()
        .should('contain.text', 'prefix-example.com/app');
    });

    after('clean up namespaced resources', () => {
      if (namespace) {
        cy.deleteNamespace([namespace]);
      }
    });
  });

  describe('List', { tags: ['@adminUser'] }, () => {
    before('set up', () => {
      cy.updateNamespaceFilter(cluster, 'none', '{\"local\":[]}');
    });

    it('validate services table in empty state', () => {
      ClusterDashboardPagePo.goToAndConfirmNsValues(cluster, { all: { is: true } });

      ingressesNoData();
      IngressListPagePo.navTo();
      ingressListPagePo.waitForPage();
      cy.wait('@ingressesNoData');

      const expectedHeaders = ['State', 'Name', 'Namespace', 'Target', 'Default', 'Ingress Class', 'Age'];

      ingressListPagePo.list().resourceTable().sortableTable().tableHeaderRow()
        .get('.table-header-container .content')
        .each((el, i) => {
          expect(el.text().trim()).to.eq(expectedHeaders[i]);
        });

      ingressListPagePo.list().resourceTable().sortableTable().checkRowCount(true, 1);
    });

    it('flat list: validate ingresses table', () => {
      generateIngressesDataSmall();
      ingressListPagePo.goTo();
      ingressListPagePo.waitForPage();
      cy.wait('@ingressesDataSmall');

      // check table headers are visible
      const expectedHeaders = ['State', 'Name', 'Namespace', 'Target', 'Default', 'Ingress Class', 'Age'];

      ingressListPagePo.list().resourceTable().sortableTable().tableHeaderRow()
        .get('.table-header-container .content')
        .each((el, i) => {
          expect(el.text().trim()).to.eq(expectedHeaders[i]);
        });

      ingressListPagePo.list().resourceTable().sortableTable().checkVisible();
      ingressListPagePo.list().resourceTable().sortableTable().checkLoadingIndicatorNotVisible();
      ingressListPagePo.list().resourceTable().sortableTable().noRowsShouldNotExist();
      ingressListPagePo.list().resourceTable().sortableTable().checkRowCount(false, 2);
    });

    it('group by namespace: validate ingresses table', () => {
      generateIngressesDataSmall();
      ingressListPagePo.goTo();
      ingressListPagePo.waitForPage();
      cy.wait('@ingressesDataSmall');

      // group by namespace
      ingressListPagePo.list().resourceTable().sortableTable().groupBy('Namespace');

      // Grouping moves the Namespace column out of the header row and into the group headers, but
      // the table only re-renders once the click has been applied. Reading the headers straight
      // after the click can still see the flat set ("expected 'Namespace' to equal 'Target'"), so
      // wait for a group row to appear first.
      //
      // The grouping is stored as a user preference and the table only regroups once that save has
      // round-tripped, which under load outlasts the default timeout (the table still flat, the PUT to
      // /v1/userpreferences arriving after the check gave up). Allow the long timeout. Waiting on the
      // PUT itself would hang when the list is already grouped by an earlier test, since the grouping
      // is persisted and an unchanged preference is not saved again.
      ingressListPagePo.list().resourceTable().sortableTable().self()
        .contains('tr.group-row', 'Namespace: cattle-system', LONG_TIMEOUT_OPT)
        .should('exist');

      //  check table headers are visible
      const expectedHeaders = ['State', 'Name', 'Namespace', 'Target', 'Default', 'Ingress Class', 'Age'];

      ingressListPagePo.list().resourceTable().sortableTable().tableHeaderRow()
        .get('.table-header-container .content')
        .each((el, i) => {
          expect(el.text().trim()).to.eq(expectedHeaders[i]);
        });

      ingressListPagePo.list().resourceTable().sortableTable().checkVisible();
      ingressListPagePo.list().resourceTable().sortableTable().checkLoadingIndicatorNotVisible();
      ingressListPagePo.list().resourceTable().sortableTable().noRowsShouldNotExist();
      ingressListPagePo.list().resourceTable().sortableTable().groupElementWithName('Namespace: cattle-system')
        .should('be.visible');
      ingressListPagePo.list().resourceTable().sortableTable().checkRowCount(false, 2);
    });
  });

  after('clean up', () => {
    cy.updateNamespaceFilter(cluster, 'none', '{"local":["all://user"]}');
  });
});

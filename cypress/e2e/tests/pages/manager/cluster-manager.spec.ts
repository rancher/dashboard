import { ExecResult } from '@/cypress/globals';
import { qase } from '@/cypress/support/qase';
import { isMatch } from 'lodash';

import ClusterManagerCreatePagePo from '@/cypress/e2e/po/edit/provisioning.cattle.io.cluster/create/cluster-create.po';
import { providersList } from '@/cypress/e2e/blueprints/manager/clusterProviderUrlCheck';
import ClusterManagerListPagePo from '@/cypress/e2e/po/pages/cluster-manager/cluster-manager-list.po';
import ClusterDashboardPagePo from '@/cypress/e2e/po/pages/explorer/cluster-dashboard.po';
import ClusterManagerDetailRke2CustomPagePo from '@/cypress/e2e/po/detail/provisioning.cattle.io.cluster/cluster-detail-rke2-custom.po';
import ClusterManagerDetailImportedGenericPagePo from '@/cypress/e2e/po/detail/provisioning.cattle.io.cluster/cluster-detail-import-generic.po';
import ClusterManagerCreateRke2CustomPagePo from '@/cypress/e2e/po/edit/provisioning.cattle.io.cluster/create/cluster-create-rke2-custom.po';
import ClusterManagerEditRke2CustomPagePo from '@/cypress/e2e/po/edit/provisioning.cattle.io.cluster/edit/cluster-edit-rke2-custom.po';
import ClusterManagerImportGenericPagePo from '@/cypress/e2e/po/extensions/imported/cluster-import-generic.po';
import ClusterManagerEditImportedPagePo from '@/cypress/e2e/po/extensions/imported/cluster-edit.po';
import ClusterManagerNamespacePagePo from '@/cypress/e2e/po/pages/cluster-manager/namespace.po';
import PromptRemove from '@/cypress/e2e/po/prompts/promptRemove.po';
import * as path from 'path';
import * as jsyaml from 'js-yaml';
import Shell from '@/cypress/e2e/po/components/shell.po';
import BurgerMenuPo from '@/cypress/e2e/po/side-bars/burger-side-menu.po';
import HomePagePo from '@/cypress/e2e/po/pages/home.po';
import { nodeDriveResponse } from '@/cypress/e2e/tests/pages/manager/mock-responses';
import TabbedPo from '@/cypress/e2e/po/components/tabbed.po';
import LoadingPo from '@/cypress/e2e/po/components/loading.po';
import {
  VERY_LONG_TIMEOUT_OPT,
  EXTRA_LONG_TIMEOUT_OPT,
  LONG_TIMEOUT_OPT,
  MEDIUM_TIMEOUT_OPT,
  RESTART_TIMEOUT_OPT,
  GROWL_DISMISS_TIMEOUT_OPT
} from '@/cypress/support/utils/timeouts';
import HostedProvidersPagePo from '@/cypress/e2e/po/pages/cluster-manager/hosted-providers.po';
import { USERS_BASE_URL } from '@/cypress/support/utils/api-endpoints';
import ExportModalPo from '@/cypress/e2e/po/prompts/exportModal.po';
import { continueWithResponse } from '@/cypress/support/utils/intercept';

// At some point these will come from somewhere central, then we can make tools to remove resources from this or all runs
const createClusterTestName = (suffix: string) => `e2e-test-${ +new Date() }-create-${ suffix }`;

// File specific consts
const namespace = 'fleet-default';
const type = 'provisioning.cattle.io.cluster';
const importType = 'cluster';
let rke2CustomName = createClusterTestName('rke2-custom');
let importGenericName = createClusterTestName('import-generic');
let reenableAKS = false;
let originalSettings = '[{"name":"aks","active":true},{"name":"alibaba","active":true},{"name":"eks","active":true},{"name":"gke","active":true}]';

const downloadsFolder = Cypress.config('downloadsFolder');

describe('Cluster Manager', { testIsolation: false, tags: ['@manager', '@adminUser'] }, () => {
  const clusterList = new ClusterManagerListPagePo();
  const loadingPo = new LoadingPo('.loading-indicator');

  before(() => {
    cy.login();
    cy.getRancherResource('v1', 'management.cattle.io.settings', 'kev2-operators', null).then((resp: Cypress.Response<any>) => {
      const response = resp.body;

      // update original data before sending request
      originalSettings = response.value;
    });
  });

  qase(16624, it('deactivating a hosted provider should hide its card from the cluster creation page', () => {
    cy.intercept('PUT', `v1/management.cattle.io.settings/kev2-operators`).as('updateProviders');

    const providersPage = new HostedProvidersPagePo();
    const clusterCreatePage = new ClusterManagerCreatePagePo();

    HostedProvidersPagePo.navTo();
    providersPage.waitForPage();

    // assert AKS kontainer driver is in Active state
    providersPage.list().details('Azure AKS', 1).should('contain', 'Active');

    // deactivate the AKS driver
    providersPage.list().actionMenu('Azure AKS').getMenuItem('Deactivate').click();
    cy.wait('@updateProviders').its('response.statusCode').should('eq', 200).then(() => {
      reenableAKS = true;
    });

    // verify that the AKS card is not shown
    clusterList.goTo();
    clusterList.checkIsCurrentPage();
    clusterList.createCluster();
    clusterCreatePage.gridElementExistanceByName('Azure AKS', 'not.exist');

    // re-enable the AKS kontainer driver
    HostedProvidersPagePo.navTo();
    providersPage.waitForPage();
    providersPage.list().actionMenu('Azure AKS').getMenuItem('Activate').click();
    cy.wait('@updateProviders').its('response.statusCode').should('eq', 200).then(() => {
      reenableAKS = false;
    });

    // verify that the AKS card is back
    clusterList.goTo();
    clusterList.checkIsCurrentPage();
    clusterList.createCluster();
    clusterCreatePage.gridElementExistanceByName('Azure AKS', 'exist');
  }));

  describe('RKE2 providers', () => {
    providersList.forEach((prov) => {
      it(`should be able to access RKE2 cluster creation for provider ${ prov.label } via url`, () => {
        const clusterCreate = new ClusterManagerCreatePagePo();

        clusterCreate.goTo(`type=${ prov.clusterProviderQueryParam }&rkeType=rke2`);
        clusterCreate.waitForPage();

        loadingPo.checkNotExists();

        clusterCreate.rke2PageTitle().should('contain', `Create ${ prov.label }`);
      });
    });
  });

  describe('Created', () => {
    const createRKE2ClusterPage = new ClusterManagerCreateRke2CustomPagePo();
    const detailRKE2ClusterPage = () => new ClusterManagerDetailRke2CustomPagePo(undefined, rke2CustomName);
    const tabbedPo = new TabbedPo('[data-testid="tabbed-block"]');

    describe('RKE2 Custom', { tags: ['@jenkins', '@customCluster', '@provisioning'] }, () => {
      const editCreatedClusterPage = () => new ClusterManagerEditRke2CustomPagePo(undefined, rke2CustomName);

      qase(1436, it('can create new cluster', { retries: 0 }, () => {
        rke2CustomName = createClusterTestName('rke2-custom');
        cy.intercept('POST', `/v1/${ type }s`).as('createRequest');
        const request = {
          type,
          metadata: {
            namespace,
            name: rke2CustomName
          },
          // Test for https://github.com/rancher/dashboard/issues/10338 (added option 'none' for CNI)
          // The test validate the warning when selecting none, but now this get back to calico.
          // A CNI is mandatory to get the cluster active otherwise manual intervention is needed or
          // the use of a cloud provider but that's not in scope.
          spec: { rkeConfig: { machineGlobalConfig: { cni: 'calico' }, machinePoolDefaults: { hostnameLengthLimit: 15 } } }
        };

        cy.userPreferences();

        clusterList.goTo();

        // check if burguer menu nav is highlighted correctly for cluster manager
        BurgerMenuPo.checkIfMenuItemLinkIsHighlighted('Cluster Management');

        clusterList.checkIsCurrentPage();
        clusterList.createCluster();

        createRKE2ClusterPage.waitForPage();

        // EO test for https://github.com/rancher/dashboard/issues/9823

        createRKE2ClusterPage.selectCustom(0);
        createRKE2ClusterPage.nameNsDescription().name().set(rke2CustomName);

        // Test for https://github.com/rancher/dashboard/issues/10338 (added option 'none' for CNI)
        createRKE2ClusterPage.basicsTab().networks().checkExists();
        createRKE2ClusterPage.basicsTab().networks().self().scrollIntoView();
        createRKE2ClusterPage.basicsTab().networks().toggle();
        createRKE2ClusterPage.basicsTab().networks().clickOptionWithLabel('none');
        createRKE2ClusterPage.basicsTab().networks().checkOptionSelected('none');

        // banner with additional info about 'none' option should be visible
        createRKE2ClusterPage.basicsTab().networkNoneSelectedForCni().should('exist');
        // EO test for https://github.com/rancher/dashboard/issues/10338 (added option 'none' for CNI)

        createRKE2ClusterPage.basicsTab().networks().toggle();
        createRKE2ClusterPage.basicsTab().networks().clickOptionWithLabel('calico');
        createRKE2ClusterPage.basicsTab().networks().checkOptionSelected('calico');

        // testing https://github.com/rancher/dashboard/issues/10159
        createRKE2ClusterPage.selectTab(tabbedPo, '[data-testid="btn-networking"]');
        createRKE2ClusterPage.network().truncateHostnameCheckbox().set();
        // EO test for https://github.com/rancher/dashboard/issues/10159

        createRKE2ClusterPage.create();

        cy.wait('@createRequest', { requestTimeout: LONG_TIMEOUT_OPT.timeout }).then((intercept) => {
          // Issue with linter https://github.com/cypress-io/eslint-plugin-cypress/issues/3
          // Fail fast with a clear error if the backend rejects the create,
          // instead of waiting 60s for a redirect that never comes.
          expect(intercept.response?.statusCode, 'Cluster create POST status').to.be.oneOf([200, 201]);
          expect(isMatch(intercept.request.body, request)).to.equal(true);
          expect(['ingress-nginx', 'traefik']).to.include(intercept.request.body.spec?.rkeConfig?.machineGlobalConfig?.['ingress-controller']);
        });

        // After cluster create, the dashboard redirects from the create form to the
        // detail page (#registration fragment). waitForPage defaults to a 4s timeout
        // which can race the redirect under load. Pass LONG_TIMEOUT_OPT (60s).
        detailRKE2ClusterPage().waitForPage(undefined, 'registration', LONG_TIMEOUT_OPT);

        // The Insecure checkbox only renders once the async cluster registration
        // token arrives from the backend; the LONG_TIMEOUT_OPT on the .contains()
        // selector in activateInsecureRegistrationCommandFromUI() handles the wait.
        createRKE2ClusterPage.activateInsecureRegistrationCommandFromUI().click();
        createRKE2ClusterPage.commandFromCustomClusterUI().then(($value) => {
          const registrationCommand = $value.text();

          cy.env(['customNodeKey']).then((env) => {
            const customNodeKey = `${ env.customNodeKey || '' }`;
            const decodedCustomNodeKey = customNodeKey.includes('BEGIN') ? customNodeKey : Cypress.Buffer.from(customNodeKey, 'base64').toString('utf8');

            cy.writeFile('custom_node.key', decodedCustomNodeKey).then(() => {
              cy.log('Creating the custom_node.key');
            });
          });
          cy.task<ExecResult>('execCommand', 'chmod 600 custom_node.key').then((result) => {
            cy.log(result.stderr);
            cy.log(result.stdout);
            expect(result.exitCode).to.eq(0);
          });
          cy.task<ExecResult>('execCommand', 'head custom_node.key').then((result) => {
            cy.log(result.stdout);
            cy.log(result.stderr);
            expect(result.exitCode).to.eq(0);
          });
          cy.task<ExecResult>('execCommand', createRKE2ClusterPage.customClusterRegistrationCmd(registrationCommand), { timeout: RESTART_TIMEOUT_OPT.timeout }).then((result) => {
            cy.log(result.stderr);
            cy.log(result.stdout);
            expect(result.exitCode).to.eq(0);
          });
        });
        ClusterManagerListPagePo.navTo();
        clusterList.waitForPage();
        clusterList.list().state(rke2CustomName).should('contain.text', 'Updating');
        clusterList.list().state(rke2CustomName).contains('Active', VERY_LONG_TIMEOUT_OPT); // 700s: EC2 RKE2 provisioning can be slow; matches the EC2 RKE2 test pattern
      }));

      qase(2053, it('can copy config to clipboard', () => {
        // Stub clipboard methods to avoid permission prompts
        cy.visit('/', {
          onBeforeLoad(win) {
            cy.stub(win.navigator.clipboard, 'writeText').resolves();
          },
        });

        ClusterManagerListPagePo.navTo();

        cy.intercept('POST', '/v1/ext.cattle.io.kubeconfigs').as('copyKubeConfig');
        clusterList.list().actionMenu(rke2CustomName).getMenuItem('Copy KubeConfig to Clipboard').click();
        cy.wait('@copyKubeConfig', { requestTimeout: LONG_TIMEOUT_OPT.timeout });

        // Growl auto-dismiss: 5s lifetime (growl.js DEFAULT_TIMEOUT) + 1s sweep + margin
        cy.get('.growl-text', { timeout: MEDIUM_TIMEOUT_OPT.timeout }).contains('Copied KubeConfig to Clipboard').should('be.visible');
        cy.get('.growl-text', { timeout: GROWL_DISMISS_TIMEOUT_OPT.timeout }).should('not.exist');

        // Skipping following assertion for now as it is failing due to Cypress' limitations with accessing the clipboard in Chrome browser and headless mode. Works in Electron browser
        // see https://github.com/cypress-io/cypress/issues/2752

        // read text saved in the browser clipboard
        // cy.window().its('navigator.clipboard')
        //   .invoke('readText').should('include', rke2CustomName);
      }));

      qase(1437, it('can edit cluster and see changes afterwards', () => {
        // navTo + waitForPage + row visible before touching the action menu,
        // matching the delete test pattern: clicking the action menu on a
        // still-rendering list is a known flake source.
        ClusterManagerListPagePo.navTo();
        clusterList.waitForPage();
        clusterList.sortableTable().rowElementWithName(rke2CustomName, MEDIUM_TIMEOUT_OPT).should('be.visible').scrollIntoView();
        clusterList.list().actionMenu(rke2CustomName).getMenuItem('Edit Config').click({ force: true });

        editCreatedClusterPage().waitForPage('mode=edit', 'basic', LONG_TIMEOUT_OPT);
        editCreatedClusterPage().nameNsDescription().description().set(rke2CustomName);
        editCreatedClusterPage().save();

        // We should be taken back to the list page if the save was successful.
        // The save PUT + redirect can exceed the 10s default under load.
        clusterList.waitForPage(undefined, undefined, LONG_TIMEOUT_OPT);

        clusterList.sortableTable().rowElementWithName(rke2CustomName, MEDIUM_TIMEOUT_OPT).should('be.visible').scrollIntoView();
        clusterList.list().actionMenu(rke2CustomName).getMenuItem('Edit Config').click({ force: true });

        editCreatedClusterPage().waitForPage('mode=edit', 'basic', LONG_TIMEOUT_OPT);
        editCreatedClusterPage().nameNsDescription().description().self()
          .should('have.value', rke2CustomName);
      }));

      qase(12214, it('will disable saving if an addon config has invalid data', () => {
        clusterList.goTo();

        clusterList.checkIsCurrentPage();
        clusterList.createCluster();

        createRKE2ClusterPage.waitForPage();

        createRKE2ClusterPage.selectCustom(0);

        createRKE2ClusterPage.nameNsDescription().name().set('abc');

        createRKE2ClusterPage.clusterConfigurationTabs().clickTabWithSelector('[data-testid="btn-rke2-calico"]');

        createRKE2ClusterPage.resourceDetail().createEditView().saveButtonPo().expectToBeEnabled();

        createRKE2ClusterPage.calicoAddonConfig().yamlEditor().input().set('badvalue: -');
        createRKE2ClusterPage.resourceDetail().createEditView().saveButtonPo().expectToBeDisabled();

        createRKE2ClusterPage.calicoAddonConfig().yamlEditor().input().set('goodvalue: yay');
        createRKE2ClusterPage.resourceDetail().createEditView().saveButtonPo().expectToBeEnabled();
      }));

      qase(1435, it('can view cluster YAML editor', () => {
        clusterList.goTo();
        clusterList.list().actionMenu(rke2CustomName).getMenuItem('Edit YAML').click();

        editCreatedClusterPage().waitForPage('mode=edit&as=yaml');
        editCreatedClusterPage().resourceDetail().resourceYaml().checkVisible();
      }));

      qase(1438, it('can download KubeConfig', () => {
        cy.deleteDownloadsFolder();
        clusterList.goTo();
        cy.intercept('POST', '/v1/ext.cattle.io.kubeconfigs').as('generateKubeconfig');
        clusterList.list().actionMenu(rke2CustomName).getMenuItem('Download KubeConfig').click();
        cy.wait('@generateKubeconfig').its('response.statusCode').should('be.oneOf', [200, 201]);

        // A single click must only ever generate one kubeconfig. Each request mints at least one token, and for ACE
        // clusters the legacy default entry used to mint a second. See https://github.com/rancher/rancher/issues/55672
        cy.get('@generateKubeconfig.all').should('have.length', 1);

        const downloadedFilename = path.join(downloadsFolder, `${ rke2CustomName }.yaml`);

        cy.readFile(downloadedFilename).then((buffer) => {
          // This will throw an exception which will fail the test if not valid yaml
          const obj: any = jsyaml.load(buffer);

          // Basic checks on the downloaded YAML
          expect(obj.clusters.some((cluster: { name: string }) => cluster.name === rke2CustomName)).to.equal(true);
          expect(obj.apiVersion).to.equal('v1');
          expect(obj.kind).to.equal('Config');

          // The legacy `rancher` entry pointing at the Rancher server root is excluded
          expect(obj.clusters.map((cluster: { name: string }) => cluster.name)).to.not.include('rancher');
          expect(obj.contexts.map((context: { name: string }) => context.name)).to.not.include('rancher');
        });
      }));

      qase(2054, it('can download YAML', () => {
        // Delete downloads directory. Need a fresh start to avoid conflicting file names
        cy.deleteDownloadsFolder();

        ClusterManagerListPagePo.navTo();
        clusterList.list().actionMenu(rke2CustomName).getMenuItem('Export As...').click();
        new ExportModalPo().download();

        const downloadedFilename = path.join(downloadsFolder, `${ rke2CustomName }.yaml`);

        cy.readFile(downloadedFilename).then((buffer) => {
          const obj: any = jsyaml.load(buffer);

          // Basic checks on the downloaded YAML
          expect(obj.apiVersion).to.equal('provisioning.cattle.io/v1');
          expect(obj.metadata.annotations['field.cattle.io/description']).to.equal(rke2CustomName);
          expect(obj.kind).to.equal('Cluster');
        });
      }));

      qase(48756, it('preserves custom addon config values after saving cluster config', () => {
        const customAddonConfig = `goodvalue: yay\nnested:\n  enabled: true`;
        const updatedDescription = `${ rke2CustomName }-addon-persist-check`;

        // navTo + waitForPage + row visible before touching the action menu,
        // matching the delete test pattern.
        ClusterManagerListPagePo.navTo();
        clusterList.waitForPage();
        clusterList.sortableTable().rowElementWithName(rke2CustomName, MEDIUM_TIMEOUT_OPT).should('be.visible').scrollIntoView();
        clusterList.list().actionMenu(rke2CustomName).getMenuItem('Edit Config').click({ force: true });

        // waitForPage defaults to 4s which can race the edit page load under load
        editCreatedClusterPage().waitForPage('mode=edit', 'basic', LONG_TIMEOUT_OPT);
        editCreatedClusterPage().clusterConfigurationTabs().clickTabWithSelector('[data-testid="btn-rke2-calico"]');
        editCreatedClusterPage().calicoAddonConfig().yamlEditor().input()
          .set(customAddonConfig);
        editCreatedClusterPage().save();

        // The save PUT + redirect can exceed the 10s default under load.
        clusterList.waitForPage(undefined, undefined, LONG_TIMEOUT_OPT);
        clusterList.sortableTable().rowElementWithName(rke2CustomName, MEDIUM_TIMEOUT_OPT).should('be.visible').scrollIntoView();
        clusterList.list().actionMenu(rke2CustomName).getMenuItem('Edit Config').click({ force: true });

        editCreatedClusterPage().waitForPage('mode=edit', 'basic', LONG_TIMEOUT_OPT);
        editCreatedClusterPage().nameNsDescription().description().set(updatedDescription);
        editCreatedClusterPage().save();

        clusterList.waitForPage(undefined, undefined, LONG_TIMEOUT_OPT);
        clusterList.sortableTable().rowElementWithName(rke2CustomName, MEDIUM_TIMEOUT_OPT).should('be.visible').scrollIntoView();
        clusterList.list().actionMenu(rke2CustomName).getMenuItem('Edit Config').click({ force: true });

        editCreatedClusterPage().waitForPage('mode=edit', 'basic', LONG_TIMEOUT_OPT);
        editCreatedClusterPage().clusterConfigurationTabs().clickTabWithSelector('[data-testid="btn-rke2-calico"]');
        editCreatedClusterPage().calicoAddonConfig().yamlEditor().input()
          .value()
          .should('include', customAddonConfig);
      }));

      qase(3227, it('can navigate to Cluster Provisioning Log tab in the detail page', () => {
        // Note: this test depends on the create test succeeding. If the cluster
        // never reaches Active, the log tab won't render and this test will fail.
        const detailPage = detailRKE2ClusterPage();

        detailPage.goTo();
        // The tabbed-block container may take a moment to render on the detail page;
        // waitForPage checks the URL but not the DOM. The selectTab call below
        // queries [data-testid="tabbed-block"] which defaults to a 4s timeout.
        detailPage.waitForPage(undefined, undefined, LONG_TIMEOUT_OPT);
        detailPage.selectTab(tabbedPo, '[data-testid="btn-log"]');

        detailPage.waitForPage(undefined, 'log');
        detailPage.logsContainer(MEDIUM_TIMEOUT_OPT).should('be.visible');
      }));

      qase(1434, it('can delete cluster', () => {
        ClusterManagerListPagePo.navTo();
        clusterList.waitForPage();
        clusterList.sortableTable().rowElementWithName(rke2CustomName, MEDIUM_TIMEOUT_OPT).should('be.visible').scrollIntoView();

        cy.intercept('DELETE', `/v1/provisioning.cattle.io.clusters/fleet-default/${ rke2CustomName }`).as('deleteRke2Cluster');
        clusterList.list().actionMenu(rke2CustomName).getMenuItem('Delete').click({ force: true });

        const promptRemove = new PromptRemove();

        promptRemove.confirm(rke2CustomName);
        promptRemove.remove();
        cy.wait('@deleteRke2Cluster', { requestTimeout: LONG_TIMEOUT_OPT.timeout }).its('response.statusCode').should('be.oneOf', [200, 204]);

        clusterList.waitForPage();
        clusterList.sortableTable().rowElements(LONG_TIMEOUT_OPT).should(($rows) => {
          const tableText = Cypress.$.makeArray<any>($rows).map((row) => row.innerText).join(' ');

          expect(tableText).to.not.contain(rke2CustomName);
        });
      }));
    });
  });

  describe('Imported', { tags: ['@jenkins', '@importedCluster', '@provisioning'] }, () => {
    const importClusterPage = new ClusterManagerImportGenericPagePo();
    const DAY_2_OPS_FEATURE = 'imported-day-2-ops';

    /**
     * Report the imported day 2 ops feature as enabled to the UI, without changing it on the backend (enabling it for real
     * installs the day 2 ops system agent on imported clusters). Must be called before the page is (re)loaded.
     */
    const enableDayTwoOpsFeatureInUi = () => {
      const patch = (feature: any) => (feature?.id === DAY_2_OPS_FEATURE ? {
        ...feature, spec: { ...feature.spec, value: true }, status: { ...feature.status, lockedValue: null }
      } : feature);

      cy.intercept('GET', '/v1/management.cattle.io.features?*', (req) => {
        continueWithResponse(req, (res) => {
          res.body.data = (res.body.data || []).map(patch);
        });
      });
      cy.intercept('GET', `/v1/management.cattle.io.features/${ DAY_2_OPS_FEATURE }*`, (req) => {
        continueWithResponse(req, (res) => {
          res.body = patch(res.body);
        });
      });
    };

    /**
     * The text of the banner shown on import, which says how the version management and day 2 ops global settings will
     * apply to the cluster
     */
    const expectedConfigureAfterImportText = () => {
      const state = (resp: Cypress.Response<any>) => (resp.body.value === 'true' ? 'enabled' : 'disabled');

      return cy.getRancherResource('v1', 'management.cattle.io.settings', 'imported-cluster-version-management').then((versionManagementResp: Cypress.Response<any>) => {
        return cy.getRancherResource('v1', 'management.cattle.io.settings', 'imported-cluster-day2-ops-enabled').then((dayTwoOpsResp: Cypress.Response<any>) => {
          const versionManagement = state(versionManagementResp);
          const dayTwoOps = state(dayTwoOpsResp);

          return versionManagement === dayTwoOps ? `For RKE2 and K3s clusters, K8s Version Management and Day 2 Operations will be automatically ${ versionManagement } based on the corresponding global settings.` : `For RKE2 and K3s clusters, K8s Version Management will be automatically ${ versionManagement } and Day 2 Operations will be automatically ${ dayTwoOps } based on the corresponding global setting.`;
        });
      });
    };
    const fqdn = 'fqdn';
    const cacert = 'cacert';
    const privateRegistry = 'registry.io';

    describe('Generic', () => {
      qase(1436, it('can create new cluster', { retries: 0 }, () => {
        importGenericName = createClusterTestName('import-generic');
        cy.intercept('GET', `${ USERS_BASE_URL }?*`).as('getUsers');
        cy.intercept('POST', `/v3/${ importType }s`).as('importRequest');
        enableDayTwoOpsFeatureInUi();

        clusterList.goTo();
        clusterList.checkIsCurrentPage();
        clusterList.list().checkVisible(MEDIUM_TIMEOUT_OPT);
        clusterList.importCluster();

        importClusterPage.waitForPage('mode=import');
        importClusterPage.selectGeneric(0);
        // Verify that we only show when editing
        importClusterPage.waitForPage('mode=import&type=import&rkeType=rke2');
        cy.wait('@getUsers');

        // check sections are displayed or not, and in the right order
        // K8s version management and Day 2 Operations can only be configured once the cluster has been imported
        const importSections = ['Member Roles', 'Labels & Annotations', 'Advanced'];

        importClusterPage.sectionTitles().should('deep.equal', importSections);
        importSections.forEach((title) => importClusterPage.section(title).self().scrollIntoView().should('be.visible'));
        importClusterPage.section('Networking').self().should('not.exist');
        importClusterPage.section('K8s version management').self().should('not.exist');
        importClusterPage.section('Day 2 Operations').self().should('not.exist');

        // Issue #17682: Registries and the Cluster/Fleet Agent configuration live in the Advanced section
        importClusterPage.section('Advanced').expand();
        ['Registries', 'Agent Environment Variables', 'Cluster Agent', 'Fleet Agent'].forEach((title) => importClusterPage.section(title).self().should('exist'));

        importClusterPage.nameNsDescription().name().checkVisible();
        importClusterPage.nameNsDescription().name().set(importGenericName);
        // Version management and day 2 ops follow the global settings until the cluster has been imported
        importClusterPage.versionManagementBanner().should('not.exist');
        expectedConfigureAfterImportText().then((text) => {
          importClusterPage.configureAfterImportBanner().should('be.visible').and('contain.text', text);
        });

        importClusterPage.create();

        cy.wait('@importRequest').then((intercept) => {
          expect(intercept.response.statusCode).to.eq(201);
          expect(intercept.request.body).to.deep.equal({
            type:           importType,
            agentEnvVars:   [],
            annotations:    { 'rancher.io/imported-cluster-version-management': 'system-default' },
            importedConfig: {},
            labels:         {},
            name:           importGenericName
          });
        });

        cy.getClusterIdByName(importGenericName).then((clusterId) => {
          const detailClusterPage = new ClusterManagerDetailImportedGenericPagePo(undefined, clusterId);

          cy.url(EXTRA_LONG_TIMEOUT_OPT).should('include', `${ clusterId }#registration`);
          detailClusterPage.kubectlCommandForImported().contains('--insecure').then(($value) => {
            const kubectlCommand = $value.text();

            expect(kubectlCommand).to.contain('--insecure');
            cy.log(kubectlCommand);
            cy.task<ExecResult>('execCommand', kubectlCommand, { timeout: RESTART_TIMEOUT_OPT.timeout }).then((result) => {
              cy.log(result.stderr);
              cy.log(result.stdout);
              expect(result.exitCode).to.eq(0);
            });
          });
        });

        ClusterManagerListPagePo.navTo();
        clusterList.waitForPage();
        clusterList.list().state(importGenericName).should('be.visible', EXTRA_LONG_TIMEOUT_OPT)
          .and(($el) => {
            const status = $el.text().trim();

            expect(['Pending', 'Provisioning', 'Waiting']).to.include(status);
          });
        clusterList.list().state(importGenericName).contains('Active', EXTRA_LONG_TIMEOUT_OPT);
        // Issue #6836: Provider field on Imported clusters states "Imported" instead of cluster type
        clusterList.list().provider(importGenericName).should('contain.text', 'Imported');
        clusterList.list().providerSubType(importGenericName).should('contain.text', 'K3s');
      }));

      it('creation page should include a table of contents containing an entry for each section on the page', () => {
        cy.intercept('GET', `${ USERS_BASE_URL }?*`).as('getUsers');

        clusterList.goTo();
        clusterList.checkIsCurrentPage();
        clusterList.importCluster();

        importClusterPage.waitForPage('mode=import');
        importClusterPage.selectGeneric(0);
        importClusterPage.waitForPage('mode=import&type=import&rkeType=rke2');
        cy.wait('@getUsers');
        // verify that the table of contents is shown and has a top-level entry for each top-level section on the page
        // (nested entries are `toc-list-item-<i>-<j>`, so only count `toc-list-item-<i>`)
        importClusterPage.sectionTitles().then((titles) => {
          cy.get('[data-testid^="toc-list-item-"]')
            .filter((_, el) => /^toc-list-item-\d+$/.test(el.getAttribute('data-testid') || ''))
            .should('have.length', titles.length);
        });

        // verify that clicking a section title in the table of contents scrolls the page to the associated section and opens it
        cy.contains('[data-testid^="toc-list-item-"] button', 'Advanced').click();

        cy.window().its('scrollY').should('be.greaterThan', 0);

        importClusterPage.section('Advanced').checkExpanded();
        importClusterPage.section('Advanced').content().should('be.visible');
      });

      qase(6978, it('can edit imported cluster and see changes afterwards', () => {
        cy.getClusterIdByName(importGenericName).then((clusterId) => {
          const editImportedClusterPage = new ClusterManagerEditImportedPagePo(undefined, 'fleet-default', clusterId);

          cy.intercept('GET', `${ USERS_BASE_URL }?*`).as('pageLoad');
          enableDayTwoOpsFeatureInUi();
          clusterList.goTo();
          clusterList.list().actionMenu(importGenericName).getMenuItem('Edit Config').click();

          editImportedClusterPage.waitForPage('mode=edit');

          editImportedClusterPage.nameNsDescription().name().value().should('eq', importGenericName);
          cy.wait('@pageLoad');

          // check sections are properly displayed, and in the right order
          // the imported K3s cluster has registered (so has a k3sConfig), and day 2 ops are enabled, so both are shown
          const editSections = ['K8s version management', 'Day 2 Operations', 'Member Roles', 'Labels & Annotations', 'Networking', 'Advanced'];

          editImportedClusterPage.sectionTitles().should('deep.equal', editSections);
          editSections.forEach((title) => editImportedClusterPage.section(title).self().scrollIntoView().should('be.visible'));
          editImportedClusterPage.etcdAutomaticBackups().should('be.visible');

          // Issue #10432: Edit Cluster screen falsely gives impression imported cluster's name and description can be edited
          editImportedClusterPage.nameNsDescription().name().expectToBeDisabled();

          // Issue #13614: Imported Cluster Version Mgmt: Conditionally show warning message
          editImportedClusterPage.versionManagementBanner().should('not.exist');

          editImportedClusterPage.enableVersionManagement();
          editImportedClusterPage.versionManagementBanner().should('exist').and('be.visible');
          editImportedClusterPage.defaultVersionManagement();

          editImportedClusterPage.section('Networking').expand();
          editImportedClusterPage.ace().enable();
          editImportedClusterPage.ace().enterFdqn(fqdn);
          editImportedClusterPage.ace().enterCaCerts(cacert);

          editImportedClusterPage.section('Advanced').expand();
          editImportedClusterPage.section('Registries').expand();
          editImportedClusterPage.enablePrivateRegistryCheckbox();
          editImportedClusterPage.privateRegistry().set(privateRegistry);

          editImportedClusterPage.save();

          // We should be taken back to the list page if the save was successful
          clusterList.waitForPage();

          clusterList.list().actionMenu(importGenericName).getMenuItem('Edit Config').click();

          editImportedClusterPage.waitForPage('mode=edit');
          editImportedClusterPage.ace().fqdn().value().should('eq', fqdn );
          editImportedClusterPage.ace().caCerts().value().should('eq', cacert );

          // Verify the private registry values
          editImportedClusterPage.section('Advanced').expand();
          editImportedClusterPage.section('Registries').expand();
          editImportedClusterPage.privateRegistryCheckbox().isChecked();
          editImportedClusterPage.privateRegistry().value().should('eq', privateRegistry);
        });
      }));

      qase(1463, it('can delete cluster by bulk actions', () => {
        clusterList.goTo();
        clusterList.list().checkVisible(MEDIUM_TIMEOUT_OPT);
        clusterList.sortableTable().rowElementWithName(importGenericName).should('exist', MEDIUM_TIMEOUT_OPT);
        clusterList.sortableTable().rowSelectCtlWithName(importGenericName).set();
        clusterList.sortableTable().bulkActionDropDownOpen();
        clusterList.sortableTable().bulkActionDropDownButton('Delete').click();

        const promptRemove = new PromptRemove();

        promptRemove.confirm(importGenericName);
        promptRemove.remove();

        clusterList.waitForPage();
        clusterList.sortableTable().rowElementWithName(importGenericName).should('not.exist');
      }));
    });
  });

  qase(2224, it('can navigate to Cluster Management Page', () => {
    HomePagePo.goTo();
    const burgerMenu = new BurgerMenuPo();

    BurgerMenuPo.toggle();
    const clusterManagementNavItem = burgerMenu.links().contains(`Cluster Management`);

    clusterManagementNavItem.should('exist');
    clusterManagementNavItem.click();
    const clusterList = new ClusterManagerListPagePo('_');

    clusterList.waitForPage();
  }));

  describe('Cluster Details Page and Tabs', () => {
    const tabbedPo = new TabbedPo('[data-testid="tabbed-block"]');
    const clusterDetail = new ClusterManagerDetailImportedGenericPagePo(undefined, 'local');

    beforeEach( () => {
      ClusterManagerListPagePo.navTo();
      const clusterList = new ClusterManagerListPagePo('_');

      clusterList.waitForPage();
      clusterList.list().resourceTable().sortableTable().filter('local', 100);
      clusterList.goToDetailsPage('local', '.cluster-link a', true);
      clusterDetail.waitForPage();
    });

    qase(3230, it('can navigate to Cluster Conditions Page', () => {
      clusterDetail.selectTab(tabbedPo, '[data-testid="btn-conditions"]');

      clusterDetail.waitForPage(undefined, 'conditions');
      clusterDetail.conditionsList().details('Created', 1).should('include.text', 'True');
    }));

    qase(3228, it('can navigate to Cluster Related Page', () => {
      clusterDetail.selectTab(tabbedPo, '[data-testid="btn-related"]');

      clusterDetail.waitForPage(undefined, 'related');
      clusterDetail.referredToList().details('Mgmt', 2).should('include.text', 'local');
    }));

    qase(3229, it('can navigate to Cluster Machines Page', () => {
      clusterDetail.selectTab(tabbedPo, '[data-testid="btn-node-pools"]');

      clusterDetail.waitForPage(undefined, 'node-pools');
      clusterDetail.poolsList('node').details('machine-', 2).should('be.visible');
      // Nothing is selected, so there are no bulk actions to take
      clusterDetail.poolsList('node').resourceTable().sortableTable().checkNoSelectionActions();
    }));

    qase(12219, it(`Show Configuration allows to edit config and view yaml for local cluster`, () => {
      clusterDetail.openShowConfiguration();
      const drawer = clusterDetail.detailDrawer();

      drawer.checkExists();
      drawer.checkVisible();
      drawer.saveButton().should('be.visible');
      const tabs = ['Config', 'YAML'];

      drawer.tabs().tabNames().each((el, i) => {
        expect(el).to.eq(tabs[i]);
      });

      drawer.tabs().clickTabWithName('yaml-tab');
      drawer.saveButton().should('not.exist');
    }));

    qase(3348, it('can navigate to namespace from cluster detail view', () => {
      clusterDetail.namespace().should('contain.text', 'fleet-local');
      clusterDetail.namespace().click();

      const nsPage = new ClusterManagerNamespacePagePo();

      nsPage.waitForPage(undefined, 'Resources');
      nsPage.namespace().should('contain.text', 'fleet-local');
    }));
  });

  describe('Local', () => {
    qase(8592, it(`can open edit for local cluster`, () => {
      const editLocalClusterPage = new ClusterManagerEditImportedPagePo(undefined, 'fleet-local', 'local');

      cy.intercept('GET', `${ USERS_BASE_URL }?*`).as('pageLoad');
      clusterList.goTo();
      clusterList.list().actionMenu('local', true).getMenuItem('Edit Config').click();
      editLocalClusterPage.waitForPage('mode=edit');
      cy.wait('@pageLoad');
      editLocalClusterPage.nameNsDescription().name().value().should('eq', 'local' );

      // check sections are properly displayed, and in the right order
      // for K3S local cluster its K8s version management
      const localSections = ['K8s version management', 'Member Roles', 'Labels & Annotations', 'Advanced'];

      editLocalClusterPage.sectionTitles().should('deep.equal', localSections);
      localSections.forEach((title) => editLocalClusterPage.section(title).self().scrollIntoView().should('be.visible'));
      editLocalClusterPage.section('Networking').self().should('not.exist');

      // Issue #17682: the local cluster's agent is embedded in the Rancher pods, so it has no agent configuration
      editLocalClusterPage.section('Advanced').expand();
      editLocalClusterPage.section('Registries').self().should('exist');
      editLocalClusterPage.section('Cluster Agent').self().should('not.exist');
      editLocalClusterPage.section('Fleet Agent').self().should('not.exist');

      // Issue #13614: Imported Cluster Version Mgmt: Conditionally show warning message
      editLocalClusterPage.versionManagementBanner().should('not.exist');

      editLocalClusterPage.enableVersionManagement();
      editLocalClusterPage.versionManagementBanner().should('not.contain.text', 'This change will trigger cluster agent redeployment.');
      editLocalClusterPage.disableVersionManagement();
      editLocalClusterPage.versionManagementBanner().should('not.contain.text', 'This change will trigger cluster agent redeployment.');
      editLocalClusterPage.cancel();

      // We should be taken back to the list page if the save was successful
      clusterList.waitForPage();
    }));

    qase(1404, it(`can navigate to local cluster's explore product`, () => {
      const clusterName = 'local';
      const clusterDashboard = new ClusterDashboardPagePo(clusterName);

      clusterList.goTo();
      clusterList.list().explore(clusterName).click();

      clusterDashboard.waitForPage(undefined, 'cluster-events');
    }));
  });

  qase(2223, it('can download YAML via bulk actions', () => {
    // Delete downloads directory. Need a fresh start to avoid conflicting file names
    cy.deleteDownloadsFolder();

    ClusterManagerListPagePo.navTo();
    clusterList.list().resourceTable().sortableTable().rowElementWithName('local', undefined, true)
      .click();
    clusterList.list().openBulkActionDropdown();
    clusterList.list().bulkActionButton('Export As...').click({ force: true });
    new ExportModalPo().download();
    const downloadedFilename = path.join(downloadsFolder, `local.yaml`);

    cy.readFile(downloadedFilename).then((buffer) => {
      const obj: any = jsyaml.load(buffer);

      // Basic checks on the downloaded YAML
      expect(obj.apiVersion).to.equal('provisioning.cattle.io/v1');
      expect(obj.metadata.name).to.equal('local');
      expect(obj.kind).to.equal('Cluster');
    });
  }));

  qase(2222, it('can download KubeConfig via bulk actions', () => {
    // Delete downloads directory. Need a fresh start to avoid conflicting file names
    cy.deleteDownloadsFolder();

    // Bulk actions that don't fit the action bar are collapsed into the overflow dropdown by
    // SortableTable (they get an inline display:none). At the default 1000px viewport that is
    // borderline for the first action, so give the bar room to keep this button inline.
    cy.viewport(1440, 900);

    ClusterManagerListPagePo.navTo();
    clusterList.waitForPage();
    // Wait for the list to finish loading before selecting the row: a click on a still-loading
    // list can fail to register the selection, leaving the bulk-action button hidden
    // (display:none) - which then wedges every retry since testIsolation is off.
    clusterList.list().resourceTable().sortableTable().checkLoadingIndicatorNotVisible();
    // Select via the row checkbox instead of clicking the row: testIsolation is off, so on a
    // retry the row can already be selected and a row click would toggle the selection off.
    clusterList.list().resourceTable().sortableTable().rowSelectCtlWithName('local', true)
      .check();
    // The bulk action bar only lays its buttons out once the selection has registered
    clusterList.list().resourceTable().sortableTable().selectedCountText()
      .should('be.visible')
      .and(($el) => expect($el.text().toLowerCase()).to.contain('1 selected'));
    cy.intercept('POST', '/v1/ext.cattle.io.kubeconfigs').as('generateKubeConfig');
    clusterList.list().downloadKubeConfig().should('be.visible')
      .and('not.be.disabled')
      .click();
    cy.wait('@generateKubeConfig').its('response.statusCode').should('eq', 201);

    // A single bulk action must only ever generate one kubeconfig, no matter how many clusters are selected
    cy.get('@generateKubeConfig.all').should('have.length', 1);

    const downloadedFilename = path.join(downloadsFolder, 'local.yaml');

    cy.readFile(downloadedFilename).then((buffer) => {
      const obj: any = jsyaml.load(buffer);

      // Basic checks on the downloaded YAML
      expect(obj.apiVersion).to.equal('v1');
      expect(obj.kind).to.equal('Config');

      // Only the selected cluster is present. The legacy `rancher` entry used to occupy index 0
      expect(obj.clusters).to.have.length(1);
      expect(obj.clusters[0].name).to.equal('local');
      expect(obj.contexts.map((context: { name: string }) => context.name)).to.not.include('rancher');
    });
  }));

  qase(1975, it('can connect to kubectl shell', () => {
    ClusterManagerListPagePo.navTo();
    clusterList.list().actionMenu('local', true).getMenuItem('Kubectl Shell').click();

    const shellPo = new Shell();

    shellPo.terminalStatus('Connected');
    shellPo.closeTerminal();
  }));

  describe('Credential Step', () => {
    const drivers = ['nutanix', 'oci'];

    Cypress._.each(drivers, (driver) => {
      describe(`should always show credentials for ${ driver } driver`, () => {
        qase(2257, it('should show credential step when `addCloudCredential` is true', () => {
          cy.intercept({
            method: 'GET',
            path:   `/v1/management.cattle.io.nodedrivers*`,
          }, (req) => {
            continueWithResponse(req, (res) => {
              res.body.data = nodeDriveResponse(true, driver).data;
            });
          });
          const clusterCreate = new ClusterManagerCreatePagePo();

          clusterCreate.goTo(`type=${ driver }&rkeType=rke2`);
          clusterCreate.waitForPage();

          clusterCreate.credentialsBanner().checkExists();
        }));

        qase(5221, it('should show credential step when `addCloudCredential` is false', () => {
          cy.intercept({
            method: 'GET',
            path:   `/v1/management.cattle.io.nodedrivers*`,
          }, (req) => {
            continueWithResponse(req, (res) => {
              res.body.data = nodeDriveResponse(false, driver).data;
            });
          });
          const clusterCreate = new ClusterManagerCreatePagePo();

          clusterCreate.goTo(`type=${ driver }&rkeType=rke2`);
          clusterCreate.waitForPage();

          clusterCreate.credentialsBanner().checkExists();
        }));
      });
    });

    const driver2 = 'outscale';

    describe('should show on condition of addCloudCredential', () => {
      qase(2257, it('should show credential step when `addCloudCredential` is true', () => {
        cy.intercept({
          method: 'GET',
          path:   `/v1/management.cattle.io.nodedrivers*`,
        }, (req) => {
          continueWithResponse(req, (res) => {
            res.body.data = nodeDriveResponse(true, driver2).data;
          });
        });
        const clusterCreate = new ClusterManagerCreatePagePo();

        clusterCreate.goTo(`type=${ driver2 }&rkeType=rke2`);
        clusterCreate.waitForPage();

        clusterCreate.credentialsBanner().checkExists();
      }));

      qase(2256, it('should NOT show credential step when `addCloudCredential` is false', () => {
        cy.intercept({
          method: 'GET',
          path:   `/v1/management.cattle.io.nodedrivers*`,
        }, (req) => {
          continueWithResponse(req, (res) => {
            res.body.data = nodeDriveResponse(false, driver2).data;
          });
        });
        const clusterCreate = new ClusterManagerCreatePagePo();

        clusterCreate.goTo(`type=${ driver2 }&rkeType=rke2`);
        clusterCreate.waitForPage();

        clusterCreate.credentialsBanner().checkNotExists();
      }));
    });
  });

  after(() => {
    if (reenableAKS) {
      cy.setRancherResource('v1', 'management.cattle.io.settings', 'kev2-operators', { value: originalSettings });
    }
  });
});

describe('Cluster Manager as standard user', { testIsolation: false, tags: ['@manager', '@standardUser'] }, () => {
  before(() => {
    cy.login();
  });
  qase(2224, it('can navigate to Cluster Management Page', () => {
    HomePagePo.goTo();
    const burgerMenu = new BurgerMenuPo();

    BurgerMenuPo.toggle();
    const clusterManagementNavItem = burgerMenu.links().contains(`Cluster Management`);

    clusterManagementNavItem.should('exist');
    clusterManagementNavItem.click();
    const clusterList = new ClusterManagerListPagePo('_');

    clusterList.waitForPage();
  }));

  describe('Cluster Detail Page', () => {
    const clusterDetail = new ClusterManagerDetailImportedGenericPagePo(undefined, 'local');

    beforeEach( () => {
      ClusterManagerListPagePo.navTo();
      const clusterList = new ClusterManagerListPagePo('_');

      clusterList.waitForPage();
      clusterList.goToDetailsPage('local', '.cluster-link a', true);
    });

    qase(12222, it(`Show Configuration allows to view but not edit config and yaml for local cluster`, () => {
      clusterDetail.waitForPage();
      clusterDetail.openShowConfiguration();
      const drawer = clusterDetail.detailDrawer();

      drawer.checkExists();
      drawer.checkVisible();
      drawer.saveButton().should('not.exist');
      const tabs = ['Config', 'YAML'];

      drawer.tabs().tabNames().each((el, i) => {
        expect(el).to.eq(tabs[i]);
      });

      drawer.tabs().clickTabWithName('yaml-tab');
      drawer.saveButton().should('not.exist');
    }));

    qase(12451, it('Shows the explore button and navigates to the cluster explorer when clicked', () => {
      clusterDetail.waitForPage();
      clusterDetail.exploreButton().should('exist');

      clusterDetail.exploreButton().click();
      cy.url().should('include', '/c/local/explorer');
    }));
  });
});

describe('Visual Testing', { tags: ['@percy', '@manager', '@adminUser'] }, () => {
  before(() => {
    cy.login();
    cy.applyDefaultTestTheme();
  });

  qase(17812, it('should display cluster manager page', () => {
    const clusterList = new ClusterManagerListPagePo();

    clusterList.goTo();
    clusterList.checkIsCurrentPage();

    clusterList.sortableTable().checkVisible();
    clusterList.sortableTable().checkLoadingIndicatorNotVisible();
    clusterList.sortableTable().noRowsShouldNotExist();

    // hide elements before taking percy snapshot
    cy.hideElementBySelector('[data-testid="nav_header_showUserMenu"]', 'td.col-live-date span.live-date');
    // takes percy snapshot.
    cy.percySnapshot('cluster manager list page');
  }));

  after(() => {
    cy.restoreProductDefaultTestTheme();
  });
});

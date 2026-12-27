import { FleetApplicationCreatePo, FleetApplicationListPagePo } from '~/cypress/e2e/po/pages/fleet/fleet.cattle.io.application.po';
import { FleetHelmOpCreateEditPo } from '@/cypress/e2e/po/pages/fleet/fleet.cattle.io.helmop.po';
import { generateFakeClusterDataAndIntercepts } from '@/cypress/e2e/blueprints/nav/fake-cluster';
import { HeaderPo } from '@/cypress/e2e/po/components/header.po';
import { EXTRA_LONG_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';

const fakeProvClusterId = 'fake-cluster-id';
const fakeMgmtClusterId = 'fake-mgmt-id';

const workspace = 'fleet-default';
const helmOpList: string[] = [];
const secretsList: Array<{ name: string; namespace: string }> = [];
const configMapsList: Array<{ name: string; namespace: string }> = [];

describe('Fleet HelmOps', { testIsolation: false, tags: ['@fleet', '@adminUser'] }, () => {
  const appBundleCreatePage = new FleetApplicationCreatePo();
  const appBundleListPage = new FleetApplicationListPagePo();
  const headerPo = new HeaderPo();
  let helmOpName: string;

  // testing: https://github.com/rancher/dashboard/issues/15344
  describe('Create and Edit HelmOp with Secrets and ConfigMaps', () => {
    let selectedSecrets: string[] = [];
    let selectedConfigMaps: string[] = [];

    before(() => {
      cy.login();
      cy.createE2EResourceName('helmop').as('helmOpName').then((name) => {
        helmOpName = name;
      });
    });

    it('Can create a HelmOp with Secrets and ConfigMaps', () => {
      // Generate a fake cluster that can be usable in fleet
      generateFakeClusterDataAndIntercepts({ fakeProvClusterId, fakeMgmtClusterId });

      // Create test Secrets and ConfigMaps
      const secret1Name = `helmop-secret-${ Date.now() }-1`;
      const secret2Name = `helmop-secret-${ Date.now() }-2`;
      const configMap1Name = `helmop-cm-${ Date.now() }-1`;
      const configMap2Name = `helmop-cm-${ Date.now() }-2`;

      selectedSecrets = [secret1Name, secret2Name];
      selectedConfigMaps = [configMap1Name, configMap2Name];

      cy.createRancherResource('v1', 'secrets', {
        type:     'Opaque',
        metadata: {
          name:      secret1Name,
          namespace: workspace,
        },
        data: { key1: btoa('value1') },
      }).then(() => {
        cy.log(`Created secret: ${ secret1Name }`);
        secretsList.push({ name: secret1Name, namespace: workspace });
      });

      cy.createRancherResource('v1', 'secrets', {
        type:     'Opaque',
        metadata: {
          name:      secret2Name,
          namespace: workspace,
        },
        data: { key2: btoa('value2') },
      }).then(() => {
        cy.log(`Created secret: ${ secret2Name }`);
        secretsList.push({ name: secret2Name, namespace: workspace });
      });

      cy.createRancherResource('v1', 'configmaps', {
        metadata: {
          name:      configMap1Name,
          namespace: workspace,
        },
        data: { key1: 'value1' },
      }).then(() => {
        cy.log(`Created configmap: ${ configMap1Name }`);
        configMapsList.push({ name: configMap1Name, namespace: workspace });
      });

      cy.createRancherResource('v1', 'configmaps', {
        metadata: {
          name:      configMap2Name,
          namespace: workspace,
        },
        data: { key2: 'value2' },
      }).then(() => {
        cy.log(`Created configmap: ${ configMap2Name }`);
        configMapsList.push({ name: configMap2Name, namespace: workspace });
      });

      cy.intercept('POST', '/v1/fleet.cattle.io.helmops').as('createHelmOp');
      cy.intercept('GET', '/v1/secrets?*').as('getSecrets');
      cy.intercept('GET', '/v1/configmaps?*').as('getConfigMaps');

      // Navigate to create HelmOp
      appBundleCreatePage.goTo();
      appBundleCreatePage.waitForPage();
      appBundleCreatePage.createHelmOp();

      const helmOpCreatePage = new FleetHelmOpCreateEditPo();

      helmOpCreatePage.waitForPage();

      // Metadata step
      helmOpCreatePage.resourceDetail().createEditView().nameNsDescription()
        .name()
        .set(helmOpName);
      helmOpCreatePage.resourceDetail().createEditView().nextPage();

      // Chart step
      // Using Bitnami Redis chart - stable, widely available on Artifact Hub
      helmOpCreatePage.setChart('redis');
      helmOpCreatePage.setRepository('https://charts.bitnami.com/bitnami');
      helmOpCreatePage.setVersion('24.0.0');
      helmOpCreatePage.resourceDetail().createEditView().nextPage();

      // Values step
      helmOpCreatePage.resourceDetail().createEditView().nextPage();

      // Target step
      helmOpCreatePage.setTargetNamespace('default');
      helmOpCreatePage.targetClusterOptions().set(2);
      helmOpCreatePage.targetCluster().toggle();
      helmOpCreatePage.targetCluster().clickLabel(fakeProvClusterId);

      helmOpCreatePage.resourceDetail().createEditView().nextPage();

      // Wait for resources to load
      cy.wait('@getSecrets', EXTRA_LONG_TIMEOUT_OPT).its('response.statusCode').should('eq', 200);
      cy.wait('@getConfigMaps', EXTRA_LONG_TIMEOUT_OPT).its('response.statusCode').should('eq', 200);

      // Advanced step - Select Secrets
      helmOpCreatePage.secretsSelector().checkExists();
      helmOpCreatePage.secretsSelector().toggle();
      helmOpCreatePage.secretsSelector().clickLabel(secret1Name);
      helmOpCreatePage.secretsSelector().isClosed();
      helmOpCreatePage.secretsSelector().toggle();
      helmOpCreatePage.secretsSelector().clickLabel(secret2Name);

      // Advanced step - Select ConfigMaps
      helmOpCreatePage.configMapsSelector().checkExists();
      helmOpCreatePage.configMapsSelector().toggle();
      helmOpCreatePage.configMapsSelector().clickLabel(configMap1Name);
      helmOpCreatePage.configMapsSelector().isClosed();
      helmOpCreatePage.configMapsSelector().toggle();
      helmOpCreatePage.configMapsSelector().clickLabel(configMap2Name);

      // Create the HelmOp
      helmOpCreatePage.resourceDetail().createEditView().create()
        .then(() => {
          helmOpList.push(`${ workspace }/${ helmOpName }`);
        });

      // Verify the API request and response contain downstreamResources in the correct location
      cy.wait('@createHelmOp').then(({ request, response }) => {
        expect(response?.statusCode).to.eq(201);

        // Verify request payload contains downstreamResources in spec (not spec.helm)
        // testing: https://github.com/rancher/dashboard/pull/15921
        expect(request.body.spec.downstreamResources).to.be.an('array');
        expect(request.body.spec.downstreamResources).to.have.length(4);

        // Verify Secrets are in downstreamResources
        const requestSecrets = request.body.spec.downstreamResources.filter((r: any) => r.kind === 'Secret');

        expect(requestSecrets).to.have.length(2);
        expect(requestSecrets.map((s: any) => s.name)).to.include.members([secret1Name, secret2Name]);

        // Verify ConfigMaps are in downstreamResources
        const requestConfigMaps = request.body.spec.downstreamResources.filter((r: any) => r.kind === 'ConfigMap');

        expect(requestConfigMaps).to.have.length(2);
        expect(requestConfigMaps.map((cm: any) => cm.name)).to.include.members([configMap1Name, configMap2Name]);

        // Verify response body contains downstreamResources (persistence check)
        expect(response?.body?.spec?.downstreamResources).to.be.an('array');
        expect(response.body.spec.downstreamResources).to.have.length(4);

        const responseSecrets = response.body.spec.downstreamResources.filter((r: any) => r.kind === 'Secret');

        expect(responseSecrets).to.have.length(2);
        expect(responseSecrets.map((s: any) => s.name)).to.include.members([secret1Name, secret2Name]);

        const responseConfigMaps = response.body.spec.downstreamResources.filter((r: any) => r.kind === 'ConfigMap');

        expect(responseConfigMaps).to.have.length(2);
        expect(responseConfigMaps.map((cm: any) => cm.name)).to.include.members([configMap1Name, configMap2Name]);
      });
    });

    it('Can edit a HelmOp to remove and add Secrets and ConfigMaps', () => {
      // Use the HelmOp created in the previous test
      const secretName = `helmop-edit-secret-${ Date.now() }`;
      const configMapName = `helmop-edit-cm-${ Date.now() }`;

      // Create test resources
      cy.createRancherResource('v1', 'secrets', {
        type:     'Opaque',
        metadata: {
          name:      secretName,
          namespace: workspace,
        },
        data: { key: btoa('value') },
      }).then(() => {
        secretsList.push({ name: secretName, namespace: workspace });
      });

      cy.createRancherResource('v1', 'configmaps', {
        metadata: {
          name:      configMapName,
          namespace: workspace,
        },
        data: { key: 'value' },
      }).then(() => {
        configMapsList.push({ name: configMapName, namespace: workspace });
      });

      cy.intercept('PUT', `/v1/fleet.cattle.io.helmops/${ workspace }/${ helmOpName }`).as('updateHelmOp');
      cy.intercept('GET', '/v1/secrets?*').as('getSecrets');
      cy.intercept('GET', '/v1/configmaps?*').as('getConfigMaps');

      // Navigate to edit HelmOp
      appBundleListPage.goTo();
      appBundleListPage.waitForPage();
      headerPo.selectWorkspace(workspace);

      // Click Edit Config from row action menu
      appBundleListPage.list().actionMenu(helmOpName).getMenuItem('Edit Config').click();

      const helmOpEditPage = new FleetHelmOpCreateEditPo(workspace, helmOpName);

      helmOpEditPage.waitForPage('mode=edit');

      // Navigate through steps to reach advanced step
      // Start from basics step, navigate to chart, values, target, then advanced
      helmOpEditPage.resourceDetail().createEditView().nextPage(); // Chart step
      helmOpEditPage.resourceDetail().createEditView().nextPage(); // Values step
      helmOpEditPage.resourceDetail().createEditView().nextPage(); // Target step
      helmOpEditPage.resourceDetail().createEditView().nextPage(); // Advanced step

      // Wait for resources to load
      cy.wait('@getSecrets', EXTRA_LONG_TIMEOUT_OPT).its('response.statusCode').should('eq', 200);
      cy.wait('@getConfigMaps', EXTRA_LONG_TIMEOUT_OPT).its('response.statusCode').should('eq', 200);

      // Remove existing Secrets and ConfigMaps
      helmOpEditPage.secretsSelector().checkExists();
      // Click the deselect X button for existing secrets
      helmOpEditPage.secretsSelector().clickDeselectButton(selectedSecrets[0]);
      helmOpEditPage.secretsSelector().clickDeselectButton(selectedSecrets[1]);

      // Select new Secret
      helmOpEditPage.secretsSelector().toggle();
      helmOpEditPage.secretsSelector().clickLabel(secretName);

      // Remove existing ConfigMaps

      helmOpEditPage.configMapsSelector().checkExists();
      // Click the deselect X button for existing configmaps
      helmOpEditPage.configMapsSelector().clickDeselectButton(selectedConfigMaps[0]);
      helmOpEditPage.configMapsSelector().clickDeselectButton(selectedConfigMaps[1]);

      // Select new ConfigMap
      helmOpEditPage.configMapsSelector().toggle();
      helmOpEditPage.configMapsSelector().clickLabel(configMapName);

      // Save the HelmOp
      helmOpEditPage.resourceDetail().createEditView().save();

      // Wait for successful update request
      cy.waitForInterceptWithConflictRetry('@updateHelmOp').then(({ request, response }: any) => {
        // Verify request payload contains downstreamResources in spec (not spec.helm)
        // testing: https://github.com/rancher/dashboard/pull/15921
        expect(request.body.spec.downstreamResources).to.be.an('array');

        // Verify Secret is in downstreamResources
        const requestSecrets = request.body.spec.downstreamResources.filter((r: any) => r.kind === 'Secret');

        // After removing old secrets and selecting a new one, only the new secret should be present
        expect(requestSecrets).to.have.length(1);
        expect(requestSecrets[0].name).to.eq(secretName);
        // Verify old secrets are not present
        expect(requestSecrets.map((s: any) => s.name)).to.not.include(selectedSecrets[0]);
        expect(requestSecrets.map((s: any) => s.name)).to.not.include(selectedSecrets[1]);

        // Verify ConfigMap is in downstreamResources
        const requestConfigMaps = request.body.spec.downstreamResources.filter((r: any) => r.kind === 'ConfigMap');

        // After removing old configmaps and selecting a new one, only the new configmap should be present
        expect(requestConfigMaps).to.have.length(1);
        expect(requestConfigMaps[0].name).to.eq(configMapName);
        // Verify old configmaps are not present
        expect(requestConfigMaps.map((cm: any) => cm.name)).to.not.include(selectedConfigMaps[0]);
        expect(requestConfigMaps.map((cm: any) => cm.name)).to.not.include(selectedConfigMaps[1]);

        // Total should be 2 (1 secret + 1 configmap) after removing old ones
        expect(request.body.spec.downstreamResources).to.have.length(2);

        // Verify response body contains downstreamResources (persistence check)
        expect(response?.body?.spec?.downstreamResources).to.be.an('array');
        expect(response.body.spec.downstreamResources).to.have.length(2);

        const responseSecrets = response.body.spec.downstreamResources.filter((r: any) => r.kind === 'Secret');

        expect(responseSecrets).to.have.length(1);
        expect(responseSecrets[0].name).to.eq(secretName);
        // Verify old secrets are not present in response
        expect(responseSecrets.map((s: any) => s.name)).to.not.include(selectedSecrets[0]);
        expect(responseSecrets.map((s: any) => s.name)).to.not.include(selectedSecrets[1]);

        const responseConfigMaps = response.body.spec.downstreamResources.filter((r: any) => r.kind === 'ConfigMap');

        expect(responseConfigMaps).to.have.length(1);
        expect(responseConfigMaps[0].name).to.eq(configMapName);
        // Verify old configmaps are not present in response
        expect(responseConfigMaps.map((cm: any) => cm.name)).to.not.include(selectedConfigMaps[0]);
        expect(responseConfigMaps.map((cm: any) => cm.name)).to.not.include(selectedConfigMaps[1]);
      });
    });
  });

  describe('Create HelmOp from an OCI registry without a version', () => {
    const ociChartUrl = 'oci://ghcr.io/stefanprodan/charts/podinfo';
    const ociHelmOpsToDelete: string[] = [];
    let ociHelmOpName: string;

    before(() => {
      cy.login();
      cy.createE2EResourceName('helmop-oci').then((name) => {
        ociHelmOpName = name;
      });
    });

    it('Can create a HelmOp from an OCI registry with no version, and Fleet deploys the latest version (https://github.com/rancher/dashboard/issues/18309)', () => {
      cy.intercept('POST', '/v1/fleet.cattle.io.helmops').as('createOciHelmOp');

      appBundleCreatePage.goTo();
      appBundleCreatePage.waitForPage();
      appBundleCreatePage.createHelmOp();

      const helmOpCreatePage = new FleetHelmOpCreateEditPo();

      helmOpCreatePage.waitForPage();

      helmOpCreatePage.resourceDetail().createEditView().nameNsDescription()
        .name()
        .set(ociHelmOpName);
      helmOpCreatePage.resourceDetail().createEditView().nextPage();

      helmOpCreatePage.sourceType().toggle();
      helmOpCreatePage.sourceType().clickOptionWithLabel('OCI Registry');
      helmOpCreatePage.setOciRegistryUrl(ociChartUrl);
      helmOpCreatePage.resourceDetail().createEditView().saveButtonPo().expectToBeEnabled();
      helmOpCreatePage.resourceDetail().createEditView().nextPage();
      helmOpCreatePage.resourceDetail().createEditView().nextPage();

      helmOpCreatePage.setTargetNamespace('default');
      helmOpCreatePage.targetClusterOptions().set(1);
      helmOpCreatePage.resourceDetail().createEditView().nextPage();

      helmOpCreatePage.resourceDetail().createEditView().create()
        .then(() => {
          ociHelmOpsToDelete.push(`${ workspace }/${ ociHelmOpName }`);
        });

      cy.wait('@createOciHelmOp').then(({ request, response }) => {
        expect(response?.statusCode).to.eq(201);
        expect(request.body.spec.helm.repo).to.eq(ociChartUrl);
        expect(request.body.spec.helm).to.not.have.property('version');
      });

      cy.waitForRancherResource('v1', 'fleet.cattle.io.helmops', `${ workspace }/${ ociHelmOpName }`, (resp) => !!resp.body?.status?.version, 40, { returnResource: true })
        .then((resp: any) => {
          expect(resp, 'HelmOp with a resolved status.version').to.have.nested.property('body.status.version').that.matches(/^\d+\.\d+\.\d+/);
          expect(resp.body.metadata.state.error, `HelmOp state: ${ resp.body.metadata.state.message }`).to.eq(false);

          appBundleListPage.goTo();
          appBundleListPage.waitForPage();
          headerPo.selectWorkspace(workspace);
          appBundleListPage.list().rowWithName(ociHelmOpName).self()
            .should('contain', `stefanprodan/charts/podinfo : ${ resp.body.status.version }`);
        });
    });

    after(() => {
      ociHelmOpsToDelete.forEach((helmOp) => cy.deleteRancherResource('v1', 'fleet.cattle.io.helmops', helmOp, false));
    });
  });

  after(() => {
    // Clean up created HelmOp
    cy.deleteRancherResource('v1', 'fleet.cattle.io.helmops', `${ helmOpList[0] }`, false);

    // Clean up created Secrets
    secretsList.forEach((secret) => {
      cy.deleteRancherResource('v1', 'secrets', `${ secret.namespace }/${ secret.name }`, false);
    });

    // Clean up created ConfigMaps
    configMapsList.forEach((configMap) => {
      cy.deleteRancherResource('v1', 'configmaps', `${ configMap.namespace }/${ configMap.name }`, false);
    });
  });
});

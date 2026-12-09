import { FleetBundleDetailsPo } from '@/cypress/e2e/po/pages/fleet/fleet.cattle.io.bundle.po';
import { LONG_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';

const mappedWorkspace = 'fleet-local';
const bundleLabel = { 'e2e-bundle-namespace-mapping': 'true' };
const configMapName = 'e2e-mapped-bundle-config';

let workspace = '';
let bundleName = '';
let mappingName = '';

describe('Bundle deployed through a BundleNamespaceMapping', { testIsolation: false, tags: ['@fleet', '@adminUser'] }, () => {
  before(() => {
    cy.login();

    cy.createFleetWorkspace('fleet-mapped', undefined, true, { createNameOptions: { prefixContext: true } }).then((resp: Cypress.Response<any>) => {
      workspace = resp.body.id;
    });
    cy.createE2EResourceName('mapped-bundle').then((name) => {
      bundleName = name;
    });
    cy.createE2EResourceName('bundle-mapping').then((name) => {
      mappingName = name;
    });

    cy.then(() => {
      cy.createRancherResource('v1', 'fleet.cattle.io.bundlenamespacemappings', {
        apiVersion:        'fleet.cattle.io/v1alpha1',
        kind:              'BundleNamespaceMapping',
        metadata:          { name: mappingName, namespace: workspace },
        bundleSelector:    { matchLabels: bundleLabel },
        namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': mappedWorkspace } },
      });

      cy.createRancherResource('v1', 'fleet.cattle.io.bundles', {
        apiVersion: 'fleet.cattle.io/v1alpha1',
        kind:       'Bundle',
        metadata:   {
          name: bundleName, namespace: workspace, labels: bundleLabel
        },
        spec: {
          defaultNamespace: workspace,
          resources:        [{
            name:    'configmap.yaml',
            content: `apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: ${ configMapName }\ndata:\n  key: value\n`,
          }],
          targets: [{ clusterSelector: {} }],
        },
      });

      cy.waitForRancherResource('v1', 'fleet.cattle.io.bundles', `${ workspace }/${ bundleName }`, (resp) => resp.body.status?.summary?.ready === 1, 60)
        .should('eq', true);
    });
  });

  it('lists the resources deployed to the mapped workspace clusters when the detail page is loaded directly', () => {
    const bundleDetailsPage = new FleetBundleDetailsPo(workspace, bundleName);

    bundleDetailsPage.goTo();
    bundleDetailsPage.waitForPage();
    bundleDetailsPage.tabs().clickTabWithName('resources');

    bundleDetailsPage.resourcesList().sortableTable()
      .rowElementWithName(configMapName, LONG_TIMEOUT_OPT)
      .should('contain.text', 'ConfigMap')
      .and('contain.text', 'local');
  });

  after(() => {
    if (workspace) {
      cy.deleteRancherResource('v1', `fleet.cattle.io.bundles/${ workspace }`, bundleName, false);
      cy.deleteRancherResource('v1', `fleet.cattle.io.bundlenamespacemappings/${ workspace }`, mappingName, false);
      cy.deleteRancherResource('v3', 'fleetworkspaces', workspace, false);
    }
  });
});

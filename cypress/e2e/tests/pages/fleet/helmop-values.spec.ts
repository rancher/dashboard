import { EditorView } from '@codemirror/view';
import { FleetApplicationCreatePo } from '@/cypress/e2e/po/pages/fleet/fleet.cattle.io.application.po';
import { FleetHelmOpCreateEditPo } from '@/cypress/e2e/po/pages/fleet/fleet.cattle.io.helmop.po';
import CodeMirrorPo from '@/cypress/e2e/po/components/code-mirror.po';
import { MEDIUM_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';

const workspace = 'fleet-default';
const repoName = 'e2e-helmop-values-repo';
const repoUrl = 'https://charts.example.com/e2e-helmop-values';
const chart = { name: 'e2e-chart', version: '1.2.0' };
const chartDefaults: Record<string, object> = {
  '1.2.0': { replicaCount: 1, image: { tag: 'v1' } },
  '1.1.0': { replicaCount: 2, image: { tag: 'v0' } },
};

const editorText = (editor: CodeMirrorPo) => editor.self().then(($cm) => EditorView.findFromDOM($cm[0])?.state.doc.toString() || '');

describe('Fleet HelmOp values', { testIsolation: false, tags: ['@fleet', '@adminUser'] }, () => {
  const createPage = new FleetApplicationCreatePo();
  const helmOpPage = new FleetHelmOpCreateEditPo();

  const interceptClusterRepo = () => {
    cy.getRancherResource('v1', 'catalog.cattle.io.clusterrepos').then(({ body }) => {
      const base = (body.data[0]?.links?.self || '').replace(/\/v1\/.*$/, '');
      const self = `${ base }/v1/catalog.cattle.io.clusterrepos/${ repoName }`;

      body.data.push({
        id:       repoName,
        type:     'catalog.cattle.io.clusterrepo',
        metadata: { name: repoName },
        spec:     { url: repoUrl },
        links:    {
          self, index: `${ self }?link=index`, info: `${ self }?link=info`
        },
      });

      cy.intercept('GET', '/v1/catalog.cattle.io.clusterrepos?*', body).as('clusterRepos');
    });

    cy.intercept('GET', `/v1/catalog.cattle.io.clusterrepos/${ repoName }?link=index`, {
      apiVersion: 'v1',
      entries:    {
        [chart.name]: [
          { name: chart.name, version: '1.3.0-rc.1' },
          { name: chart.name, version: '1.2.0' },
          { name: chart.name, version: '1.1.0' },
        ]
      },
    }).as('repoIndex');

    cy.intercept('GET', `/v1/catalog.cattle.io.clusterrepos/${ repoName }?link=info*`, (req) => {
      expect(req.query.chartName).to.eq(chart.name);
      req.reply({ values: chartDefaults[req.query.version as string] });
    }).as('chartInfo');
  };

  const goToValuesStep = (name: string, repository: string) => {
    createPage.goTo();
    createPage.waitForPage();
    createPage.createHelmOp();
    helmOpPage.waitForPage();

    helmOpPage.resourceDetail().createEditView().nameNsDescription()
      .name()
      .set(name);
    helmOpPage.resourceDetail().createEditView().nextPage();

    helmOpPage.setRepository(repository);
    helmOpPage.setChart(chart.name);
    helmOpPage.setVersion(chart.version);
    helmOpPage.resourceDetail().createEditView().nextPage();
  };

  before(() => {
    cy.login();
  });

  it('shows the chart defaults beside the overrides and saves only the overrides', () => {
    interceptClusterRepo();
    cy.intercept('POST', '/v1/fleet.cattle.io.helmops', (req) => {
      req.reply(201, { ...req.body, id: `${ workspace }/${ req.body.metadata.name }` });
    }).as('createHelmOp');

    goToValuesStep('e2e-helmop-values', repoUrl);
    cy.wait('@chartInfo', MEDIUM_TIMEOUT_OPT).its('request.query.version').should('eq', chart.version);

    helmOpPage.valuesDefaultsPane().should('be.visible').and('contain.text', 'Chart values');
    helmOpPage.valuesOverridesPane().should('be.visible').and('contain.text', 'Your values');
    editorText(helmOpPage.valuesDefaultsEditor()).should('contain', 'replicaCount: 1').and('contain', 'tag: v1');

    helmOpPage.valuesOverridesEditor().set('replicaCount: 3\n');

    helmOpPage.valuesDefaultsEditor().self().should(($cm) => {
      const text = EditorView.findFromDOM($cm[0])?.state.doc.toString();

      expect(text).to.contain('replicaCount: 3');
      expect(text).to.contain('tag: v1');
    });

    helmOpPage.resourceDetail().createEditView().nextPage();
    helmOpPage.setTargetNamespace('default');
    helmOpPage.resourceDetail().createEditView().nextPage();
    helmOpPage.resourceDetail().createEditView().create();

    cy.wait('@createHelmOp').then(({ request }) => {
      expect(request.body.spec.helm.values).to.deep.eq({ replicaCount: 3 });
    });
  });

  it('keeps the single values editor when no ClusterRepo serves the chart', () => {
    interceptClusterRepo();

    goToValuesStep('e2e-helmop-values-fallback', 'https://charts.example.com/not-a-cluster-repo');

    helmOpPage.valuesEditor().self().should('be.visible');
    cy.get('[data-testid="helmop-values-loading"]').should('not.exist');
    helmOpPage.valuesDefaultsPane().should('not.exist');
    cy.get('@chartInfo.all').should('have.length', 0);
  });

  it('shows the saved values of an existing HelmOp over the defaults of its version', () => {
    const name = 'e2e-helmop-values-edit';
    const editPage = new FleetHelmOpCreateEditPo(workspace, name);

    interceptClusterRepo();
    cy.intercept('GET', `/v1/fleet.cattle.io.helmops/${ workspace }/${ name }*`, {
      id:       `${ workspace }/${ name }`,
      type:     'fleet.cattle.io.helmop',
      metadata: { name, namespace: workspace },
      spec:     {
        helm: {
          repo: repoUrl, chart: chart.name, version: chart.version, values: { image: { tag: 'v2' } }
        },
        targets: [{ clusterName: 'local' }],
      },
      status: {},
    }).as('helmOp');

    editPage.goTo('mode=edit');
    editPage.waitForPage('mode=edit');
    cy.wait('@chartInfo', MEDIUM_TIMEOUT_OPT).its('request.query.version').should('eq', chart.version);
    editPage.resourceDetail().createEditView().nextPage();
    editPage.resourceDetail().createEditView().nextPage();

    editorText(editPage.valuesOverridesEditor()).should('contain', 'tag: v2');
    editorText(editPage.valuesDefaultsEditor()).should('contain', 'replicaCount: 1').and('contain', 'tag: v2');

    editPage.resourceDetail().createEditView().self().find('.cru-resource-footer')
      .contains('button', 'Previous')
      .click();
    editPage.setVersion('1.1.0');
    cy.wait('@chartInfo', MEDIUM_TIMEOUT_OPT).its('request.query.version').should('eq', '1.1.0');
    editPage.resourceDetail().createEditView().nextPage();

    editorText(editPage.valuesOverridesEditor()).should('contain', 'tag: v2');
    editorText(editPage.valuesDefaultsEditor()).should('contain', 'replicaCount: 2').and('contain', 'tag: v2');
  });
});

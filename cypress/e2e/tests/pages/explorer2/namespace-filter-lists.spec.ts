import { ConfigMapListPagePo } from '@/cypress/e2e/po/pages/explorer/config-map.po';

const localCluster = 'local';
const configMapListPage = new ConfigMapListPagePo(localCluster);
const SUPPORT_CHECK = '/v1/namespaces?pagesize=1&obscurenamespaces=invalid*';

type NamespaceKind = 'user' | 'system' | 'obscureC' | 'obscureU' | 'localPrefix' | 'projectNs' | 'projectBacking';

interface FilterCase {
  /** Header namespace filter state */
  name: string;
  /** Header filter selection, as the `ns-by-cluster` preference stores it */
  selection: (ids: { projectId: string, ns: Record<NamespaceKind, string> }) => string[];
  /** Namespaces whose configmap the list should show */
  shown: NamespaceKind[];
  /** Params the request carries when steve filters system and obscure namespaces itself */
  serverParams: string[];
  /** `metadata.namespace` filter the request carries when the ui filters by name instead */
  fallbackFilter: 'NOTIN' | 'IN' | null;
}

const ALL_KINDS: NamespaceKind[] = ['user', 'system', 'obscureC', 'obscureU', 'localPrefix', 'projectNs', 'projectBacking'];

// The header filter states from https://github.com/rancher/rancher/issues/52858#issuecomment-7161814942 (How the header ns filter
// maps to params). "Product hides system namespaces" is only set by extensions, so is covered by unit tests
const PREF_OFF_CASES: FilterCase[] = [
  {
    name:           'All Namespaces',
    selection:      () => [],
    shown:          ['user', 'system', 'localPrefix', 'projectNs'],
    serverParams:   ['obscurenamespaces=exclude'],
    fallbackFilter: 'NOTIN',
  },
  {
    name:           'Only User Namespaces',
    selection:      () => ['all://user'],
    shown:          ['user', 'projectNs'],
    serverParams:   ['systemnamespaces=exclude'],
    fallbackFilter: 'NOTIN',
  },
  {
    name:           'Only System Namespaces',
    selection:      () => ['all://system'],
    shown:          ['system', 'localPrefix'],
    serverParams:   ['systemnamespaces=only', 'obscurenamespaces=exclude'],
    fallbackFilter: 'IN',
  },
  {
    name:           'a project',
    selection:      ({ projectId }) => [`project://${ projectId.split(':')[1] }`],
    shown:          ['projectNs'],
    serverParams:   ['projectsornamespaces=', 'obscurenamespaces=exclude'],
    fallbackFilter: 'NOTIN',
  },
  {
    name:           'two namespaces',
    selection:      ({ ns }) => [`ns://${ ns.user }`, `ns://${ ns.system }`],
    shown:          ['user', 'system'],
    serverParams:   ['projectsornamespaces=', 'obscurenamespaces=exclude'],
    fallbackFilter: 'NOTIN',
  },
];

const PREF_ON_CASES: FilterCase[] = [
  {
    name:           'All Namespaces',
    selection:      () => [],
    shown:          ALL_KINDS,
    serverParams:   [],
    fallbackFilter: null,
  },
  {
    name:           'Only System Namespaces',
    selection:      () => ['all://system'],
    shown:          ['system', 'localPrefix', 'obscureC', 'obscureU', 'projectBacking'],
    serverParams:   ['systemnamespaces=only'],
    fallbackFilter: 'IN',
  },
];

describe('Namespace filter: list rows', { tags: ['@explorer2', '@adminUser'] }, () => {
  let projectId: string;
  let root: string;
  const ns = {} as Record<NamespaceKind, string>;
  const configMapName = (kind: NamespaceKind) => `${ root }-cm-${ kind.toLowerCase() }`;

  before('set up', () => {
    cy.login();

    cy.getRootE2EResourceName().then((r) => {
      root = r;
      ns.user = `${ root }-user`;
      ns.system = `${ root }-sys`;
      // Obscure: an obscure prefix and system
      ns.obscureC = `c-${ root }`;
      ns.obscureU = `u-${ root }`;
      // System but not obscure: only a namespace named exactly `local` is
      ns.localPrefix = `local-${ root }`;
      ns.projectNs = `${ root }-proj-ns`;
    });

    cy.getRancherResource('v1', 'ext.cattle.io.selfuser').then((resp: Cypress.Response<any>) => {
      cy.createProject(`${ root }-proj`, localCluster, resp.body.status.userID).then((projectResp: Cypress.Response<any>) => {
        projectId = projectResp.body.id.trim();
        cy.createNamespaceInProject(ns.projectNs, projectId);

        // In the local cluster a project has a namespace of its own (`local-p-<id>` for newer projects, `p-<id>` for older ones)
        cy.waitForRancherResource('v3', 'projects', projectId, (resp: any) => !!resp?.body?.backingNamespace, 30, { returnResource: true })
          .then((resp: any) => {
            ns.projectBacking = resp.body.backingNamespace;
          });
      });
    });

    cy.then(() => {
      cy.createNamespace(ns.user);

      [ns.system, ns.obscureC, ns.obscureU, ns.localPrefix].forEach((name) => {
        cy.createRancherResource('v1', 'namespaces', {
          type:     'namespace',
          metadata: { name, annotations: { 'management.cattle.io/system-namespace': 'true' } },
        });
      });

      cy.waitForRancherResource('v1', 'namespaces', ns.projectBacking, (resp: any) => resp?.status === 200, 30, { failOnStatusCode: false });

      ALL_KINDS.forEach((kind) => cy.createConfigMap(ns[kind], configMapName(kind)));

      // The list reads from steve's cache, so wait until every configmap is in it
      cy.waitForRancherResources('v1', `configmaps?filter=metadata.name~${ root }-cm-`, ALL_KINDS.length);
    });
  });

  beforeEach(() => {
    cy.login();
  });

  /**
   * Load the configmap list with the header filter and pref set, search for this run's configmaps and check the rows and the
   * request. `olderSteve` answers the support check the way a steve without the params does (it ignores an invalid value)
   */
  const checkCases = (cases: FilterCase[], showDynamicNamespaces: boolean, olderSteve: boolean) => {
    cases.forEach((filterCase) => {
      cy.setUserPreference({
        'ns-by-cluster':  JSON.stringify({ [localCluster]: filterCase.selection({ projectId, ns }) }),
        'all-namespaces': showDynamicNamespaces ? 'true' : 'false',
        'group-by':       'none',
      }, true);

      if (olderSteve) {
        cy.intercept('GET', SUPPORT_CHECK, { statusCode: 200, body: { type: 'collection', data: [] } }).as('supportCheck');
      } else {
        cy.intercept('GET', SUPPORT_CHECK).as('supportCheck');
      }

      configMapListPage.goTo();
      configMapListPage.waitForPage();

      cy.wait('@supportCheck').then(({ response }) => {
        const serverSide = response?.statusCode === 400;

        const search = `${ root }-cm-`;

        cy.intercept('GET', '/v1/configmaps?*').as('cmList');
        configMapListPage.list().resourceTable().sortableTable().filter(search);

        // The search is typed a character at a time, so check the last list request for the whole term: the one the rows came from
        cy.get('@cmList.all').then((interceptions: any) => {
          const lists = interceptions.map((i: any) => decodeURIComponent(i.request.url)).filter((u: string) => u.includes(`"${ search }"`) && u.includes('&sort='));
          const url = lists[lists.length - 1];

          expect(url, `${ filterCase.name }: list request`).to.be.a('string');

          if (serverSide) {
            filterCase.serverParams.forEach((param) => expect(url, filterCase.name).to.contain(param));
            expect(url, filterCase.name).not.to.match(/metadata\.namespace (NOTIN|IN) \(/);
          } else {
            expect(url, filterCase.name).not.to.match(/(system|obscure)namespaces=/);
            if (filterCase.fallbackFilter) {
              expect(url, filterCase.name).to.contain(`metadata.namespace ${ filterCase.fallbackFilter } (`);
            }
          }
        });
      });

      // A new page object per lookup: one that's been queried keeps its last subject
      const table = () => configMapListPage.list().resourceTable().sortableTable();

      table().checkRowCount(false, filterCase.shown.length);
      ALL_KINDS.forEach((kind) => {
        table().rowElementWithName(configMapName(kind)).should(filterCase.shown.includes(kind) ? 'exist' : 'not.exist');
      });
    });
  };

  it('shows the namespaces each filter means, dynamic namespaces hidden', () => {
    checkCases(PREF_OFF_CASES, false, false);
  });

  it('shows the namespaces each filter means, dynamic namespaces shown', () => {
    checkCases(PREF_ON_CASES, true, false);
  });

  it('shows the same namespaces on a steve without the namespace params, dynamic namespaces hidden', () => {
    checkCases(PREF_OFF_CASES, false, true);
  });

  it('shows the same namespaces on a steve without the namespace params, dynamic namespaces shown', () => {
    checkCases(PREF_ON_CASES, true, true);
  });

  after('clean up', () => {
    cy.setUserPreference({
      'ns-by-cluster':  JSON.stringify({ [localCluster]: ['all://user'] }),
      'all-namespaces': 'false',
    });

    cy.deleteNamespace([ns.user, ns.system, ns.obscureC, ns.obscureU, ns.localPrefix, ns.projectNs]);
    if (projectId) {
      cy.deleteRancherResource('v3', 'projects', projectId);
      cy.waitForRancherResource('v3', 'projects', projectId, (resp: any) => resp?.status === 404, 30, { failOnStatusCode: false });
    }
  });
});

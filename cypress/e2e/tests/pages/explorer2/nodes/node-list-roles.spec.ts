import { NodesPagePo } from '@/cypress/e2e/po/pages/explorer/nodes.po';
import HomePagePo from '@/cypress/e2e/po/pages/home.po';
import { NODES_WITH_ROLES, NODES_WITHOUT_ETCD_OR_WORKER, ROLE_LABELS } from '@/cypress/e2e/blueprints/explorer/nodes-roles-get';

const label = (key: string) => `metadata.labels[${ key }]`;
const { controlPlaneEtcd, unlabelled, worker } = NODES_WITH_ROLES;
const CONTROL_PLANE_ETCD = controlPlaneEtcd.metadata.name;
const UNLABELLED = unlabelled.metadata.name;
const WORKER = worker.metadata.name;

// The node list is stubbed: these check the requests the list makes for the role columns and what it shows for the answers
describe('Nodes list role columns', { tags: ['@explorer2', '@adminUser'] }, () => {
  const nodesPage = new NodesPagePo('local');
  // Built for each use: a page object made from a found element moves with each `find` on it
  const list = () => nodesPage.nodesList();
  const table = () => list().resourceTable().sortableTable();

  beforeEach(() => {
    // The role columns only show at desktop width
    cy.viewport(1440, 900);
    cy.login();
    HomePagePo.goTo();
  });

  describe('a cluster with control plane, etcd and worker labels', () => {
    beforeEach(() => {
      NodesPagePo.stubNodes(Object.values(NODES_WITH_ROLES));
      NodesPagePo.navTo();
      nodesPage.waitForPage();
    });

    it('should show a column per role, ticked from the node\'s role labels', () => {
      list().checkColumns(['Control Plane', 'Etcd', 'Worker'], ['Roles']);

      list().checkRole(CONTROL_PLANE_ETCD, 'Control Plane', true);
      list().checkRole(CONTROL_PLANE_ETCD, 'Etcd', true);
      list().checkRole(CONTROL_PLANE_ETCD, 'Worker', false);

      // No role labels, so a worker
      list().checkRole(UNLABELLED, 'Control Plane', false);
      list().checkRole(UNLABELLED, 'Etcd', false);
      list().checkRole(UNLABELLED, 'Worker', true);

      list().checkRole(WORKER, 'Control Plane', false);
      list().checkRole(WORKER, 'Etcd', false);
      list().checkRole(WORKER, 'Worker', true);
    });

    it('should sort each role column on its labels, keeping both kinds of worker together', () => {
      list().sortBy('Worker');
      NodesPagePo.checkLastPageRequest('sort', `${ label(ROLE_LABELS.WORKER) },-${ label(ROLE_LABELS.CONTROL_PLANE) },-${ label(ROLE_LABELS.ETCD) }`);
      list().checkNodeNames([WORKER, UNLABELLED, CONTROL_PLANE_ETCD]);

      list().sortBy('Worker');
      NodesPagePo.checkLastPageRequest('sort', `-${ label(ROLE_LABELS.WORKER) },${ label(ROLE_LABELS.CONTROL_PLANE) },${ label(ROLE_LABELS.ETCD) }`);
      list().checkNodeNames([CONTROL_PLANE_ETCD, UNLABELLED, WORKER]);

      list().sortBy('Control Plane');
      NodesPagePo.checkLastPageRequest('sort', label(ROLE_LABELS.CONTROL_PLANE));
      list().checkNodeNames([CONTROL_PLANE_ETCD, UNLABELLED, WORKER]);

      list().sortBy('Etcd');
      NodesPagePo.checkLastPageRequest('sort', label(ROLE_LABELS.ETCD));
      list().checkNodeNames([CONTROL_PLANE_ETCD, UNLABELLED, WORKER]);
    });

    it('should filter a table view on a role from all of its labels', () => {
      // The worker label, or neither of the others
      table().filter('worker:true');
      NodesPagePo.checkLastPageRequest('filter', [
        `${ label(ROLE_LABELS.WORKER) },!${ label(ROLE_LABELS.CONTROL_PLANE) }`,
        `${ label(ROLE_LABELS.WORKER) },!${ label(ROLE_LABELS.ETCD) }`,
      ]);
      list().checkNodeNames([UNLABELLED, WORKER]);

      table().filter('worker:false');
      NodesPagePo.checkLastPageRequest('filter', [
        `!${ label(ROLE_LABELS.WORKER) }`,
        `${ label(ROLE_LABELS.CONTROL_PLANE) },${ label(ROLE_LABELS.ETCD) }`,
      ]);
      list().checkNodeNames([CONTROL_PLANE_ETCD]);
    });

    it('should group a table view by worker under Yes and No, both kinds of worker together', () => {
      table().groupBy('Worker');
      NodesPagePo.checkLastPageRequest('sort', `${ label(ROLE_LABELS.WORKER) },-${ label(ROLE_LABELS.CONTROL_PLANE) },-${ label(ROLE_LABELS.ETCD) },metadata.name`);
      table().checkGroupNames(['Yes', 'No']);
      table().checkGroupRowTexts('Yes', '.col-link-detail', [WORKER, UNLABELLED]);
      table().checkGroupRowTexts('No', '.col-link-detail', [CONTROL_PLANE_ETCD]);
    });
  });

  describe('a cluster without etcd or worker labels', () => {
    const { controlPlane } = NODES_WITHOUT_ETCD_OR_WORKER;

    beforeEach(() => {
      NodesPagePo.stubNodes(Object.values(NODES_WITHOUT_ETCD_OR_WORKER));
      NodesPagePo.navTo();
      nodesPage.waitForPage();
    });

    it('should leave out the etcd and worker columns, but offer them in the columns list', () => {
      NodesPagePo.checkCountRequested([`${ label(ROLE_LABELS.ETCD) },${ label(ROLE_LABELS.WORKER) }`]);
      list().checkColumns(['Control Plane'], ['Etcd', 'Worker']);
      list().checkRole(controlPlane.metadata.name, 'Control Plane', true);

      table().openColumns();
      table().columnOption('etcd').should('have.attr', 'aria-checked', 'false');
      table().columnOption('worker').should('have.attr', 'aria-checked', 'false');
      table().closeViewMenu();

      table().toggleColumn('worker');
      list().checkColumns(['Control Plane', 'Worker'], ['Etcd']);
      list().checkRole(controlPlane.metadata.name, 'Worker', false);
      list().checkRole(UNLABELLED, 'Worker', true);
    });
  });
});

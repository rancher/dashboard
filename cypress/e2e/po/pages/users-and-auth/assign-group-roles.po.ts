import ClusterPage from '@/cypress/e2e/po/pages/cluster-page.po';
import GlobalRoleBindings from '@/cypress/e2e/po/components/global-role-binding.po';

export default class AssignGroupRolesPo extends ClusterPage {
  constructor(clusterId = '_') {
    super(clusterId, 'auth/group.principal/assign-edit');
  }

  globalRoleBindings(): GlobalRoleBindings {
    return new GlobalRoleBindings();
  }
}

import ResourceTable from '@shell/components/ResourceTable.vue';
import {
  AGE, NAME, NAMESPACE, STATE, WORKSPACE
} from '@shell/config/table-headers';

const { showWorkspaceColumn, _headers } = (ResourceTable as any).computed;

const table = ({
  headers = [STATE, NAME, AGE] as unknown[],
  inView = { 'fleet-default': true, 'team-a': true } as Record<string, boolean> | null,
  showWorkspaceSwitcher = true,
  isNamespaced = true,
  showNamespaceColumn = true,
  ignoreFilter = false,
} = {}) => {
  const ctx: Record<string, unknown> = {
    headers,
    isNamespaced,
    showNamespaceColumn,
    ignoreFilter,
    currentProduct:       { showWorkspaceSwitcher },
    activeNamespaceCache: inView,
    $store:               {},
  };

  Object.defineProperty(ctx, 'showWorkspaceColumn', { get: () => showWorkspaceColumn.call(ctx) });

  return ctx;
};

const names = (ctx: Record<string, unknown>) => _headers.call(ctx).map((header: { name: string }) => header.name);

describe('component: ResourceTable, workspace column', () => {
  it('should show the workspace after the name when more than one workspace is in view', () => {
    expect(names(table())).toStrictEqual([STATE.name, NAME.name, WORKSPACE.name, AGE.name]);
  });

  it('should label the workspace column from the translations', () => {
    const header = _headers.call(table()).find((h: { name: string }) => h.name === WORKSPACE.name);

    expect(header).toStrictEqual(expect.objectContaining({ labelKey: 'tableHeaders.workspace', value: 'metadata.namespace' }));
  });

  it.each([
    ['only one workspace is in view', { inView: { 'fleet-default': true } }],
    ['nothing is in view yet', { inView: null }],
    ['the product has no workspaces', { showWorkspaceSwitcher: false }],
    ['the resources are not namespaced', { isNamespaced: false }],
    ['its rows are not filtered by the selected workspaces', { ignoreFilter: true }],
    ['the list already shows the workspace', { headers: [STATE, NAME, WORKSPACE, AGE] }],
  ])('should not add a workspace column when %s', (_, options) => {
    const expected = ((options as { headers?: { name: string }[] }).headers || [STATE, NAME, AGE]).map((h) => h.name);

    expect(names(table(options))).toStrictEqual(expected);
  });

  it('should leave a namespace column the list has in place of a workspace column', () => {
    expect(names(table({ headers: [STATE, NAME, NAMESPACE, AGE] }))).toStrictEqual([STATE.name, NAME.name, NAMESPACE.name, AGE.name]);
  });

  it('should show the workspace instead of a namespace column the list hides', () => {
    expect(names(table({ headers: [STATE, NAME, NAMESPACE, AGE], showNamespaceColumn: false }))).toStrictEqual([STATE.name, NAME.name, WORKSPACE.name, AGE.name]);
  });
});

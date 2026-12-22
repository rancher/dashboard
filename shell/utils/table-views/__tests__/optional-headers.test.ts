import { optionalHeadersFor } from '@shell/utils/table-views/optional-headers';
import { NODE } from '@shell/config/types';
import { NODE_ETCD, NODE_WORKER, VERSION } from '@shell/config/table-headers';
import { STEVE_NODE_ETCD, STEVE_NODE_WORKER } from '@shell/config/pagination-table-headers';

describe('optionalHeadersFor', () => {
  const store = { getters: {} } as any;
  const roleColumns = (pagination: boolean) => optionalHeadersFor(NODE, store, pagination)
    .filter((header) => header.name === NODE_ETCD.name || header.name === NODE_WORKER.name);

  it.each([
    ['list', false, [NODE_ETCD, NODE_WORKER]],
    ['paginated list', true, [STEVE_NODE_ETCD, STEVE_NODE_WORKER]],
  ])('should offer the etcd and worker columns on the nodes %s, which leaves them out when no node has their labels', (_, pagination, expected) => {
    expect(roleColumns(pagination)).toStrictEqual(expected.map((header) => ({ ...header, insertBefore: VERSION.name })));
  });
});

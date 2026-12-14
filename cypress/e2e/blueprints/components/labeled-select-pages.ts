import { CyHttpMessages } from 'cypress/types/net-stubbing';

/**
 * A resource as a paginated LabeledSelect lists it
 */
export interface PagedResource {
  id: string;
  type: string;
  metadata: { name: string; namespace?: string };
}

/**
 * Delay for every page after the first, so a test can read the list while a page is in flight
 */
const NEXT_PAGE_DELAY_MS = 500;

const padded = (i: number) => `${ i + 1 }`.padStart(3, '0');

/**
 * Secrets spread over three namespaces, in the order steve returns them for `sort=metadata.namespace,metadata.name`
 */
export function generateSecrets(count: number): PagedResource[] {
  const namespaces = ['e2e-ls-ns-a', 'e2e-ls-ns-b', 'e2e-ls-ns-c'];

  return Array.from({ length: count }, (_, i) => {
    const namespace = namespaces[Math.floor(i * namespaces.length / count)];
    const name = `e2e-ls-secret-${ padded(i) }`;

    return {
      id: `${ namespace }/${ name }`, type: 'secret', metadata: { name, namespace }
    };
  });
}

/**
 * Nodes, in the order steve returns them for `sort=metadata.name`
 */
export function generateNodes(count: number): PagedResource[] {
  return Array.from({ length: count }, (_, i) => {
    const name = `e2e-ls-node-${ padded(i) }`;

    return {
      id: name, type: 'node', metadata: { name }
    };
  });
}

/**
 * Reply to a steve list request with the page it asks for (`page`, `pagesize`) of the given resources
 */
export function replyWithPage(resources: PagedResource[], resourceType: string) {
  return (req: CyHttpMessages.IncomingHttpRequest) => {
    const page = Number(req.query.page) || 1;
    const pageSize = Number(req.query.pagesize) || resources.length;

    req.reply({
      statusCode: 200,
      delay:      page > 1 ? NEXT_PAGE_DELAY_MS : 0,
      body:       {
        type:  'collection',
        resourceType,
        count: resources.length,
        pages: Math.ceil(resources.length / pageSize),
        data:  resources.slice((page - 1) * pageSize, page * pageSize),
      }
    });
  };
}

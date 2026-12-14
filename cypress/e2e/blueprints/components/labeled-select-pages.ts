/**
 * A resource as a paginated LabeledSelect lists it
 */
export interface PagedResource {
  id: string;
  type: string;
  metadata: { name: string; namespace?: string };
}

/**
 * Secrets spread over three namespaces, in the order steve returns them for `sort=metadata.namespace,metadata.name`
 */
export function generateSecrets(count: number): PagedResource[] {
  const namespaces = ['e2e-ls-ns-a', 'e2e-ls-ns-b', 'e2e-ls-ns-c'];

  return Array.from({ length: count }, (_, i) => {
    const namespace = namespaces[Math.floor(i * namespaces.length / count)];
    const name = `e2e-ls-secret-${ `${ i + 1 }`.padStart(3, '0') }`;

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
    const name = `e2e-ls-node-${ `${ i + 1 }`.padStart(3, '0') }`;

    return {
      id: name, type: 'node', metadata: { name }
    };
  });
}

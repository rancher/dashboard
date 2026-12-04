import { MANAGEMENT } from '@shell/config/types';
import { ServerSidePaginationExtensionConfig } from '@shell/core/types';

/**
 * The context the extension's selects ask for server-side pagination in (`ResourceLabeledSelect`'s `context`)
 */
export const PAGINATION_CONTEXT = 'internal-api-ui';

/**
 * The resources the extension pages server-side: management clusters, for the cluster switcher
 */
export const PAGINATION_CONFIG: ServerSidePaginationExtensionConfig = { management: { resources: { enableSome: { enabled: [{ resource: MANAGEMENT.CLUSTER, context: [PAGINATION_CONTEXT] }] } } } };

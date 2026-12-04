export const HTTP_METHOD = {
  GET:    'GET',
  POST:   'POST',
  PUT:    'PUT',
  PATCH:  'PATCH',
  DELETE: 'DELETE',
} as const;

export type HttpMethod = typeof HTTP_METHOD[keyof typeof HTTP_METHOD];

/**
 * An API response's JSON (a resource, a collection, a schema, an error), or a body being written: any type's, so
 * nothing describes it. The page reads it by its `type`, `links`, `actions` and the like as it goes
 */
export type ApiBody = any;

/**
 * A request the API pages preview and send
 */
export interface ApiRequest {
  method: HttpMethod,
  /** The API url, a path such as `/v1/configmaps` */
  url: string,
  headers?: Record<string, string>,
  body?: unknown,
}

/**
 * What came back from sending an `ApiRequest`. No `status` means the request never reached the API
 */
export interface ApiResponse {
  status?: number,
  statusText?: string,
  headers?: Record<string, string>,
  body?: unknown,
  /** Why the request never reached the API */
  message?: string,
}

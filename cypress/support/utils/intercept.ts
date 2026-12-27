import type { CyHttpMessages } from 'cypress/types/net-stubbing';

/**
 * Let an intercepted request reach the server and change (or read) its response.
 *
 * Use this in place of `req.continue(callback)`. Cypress fails the running test when it is waiting to call that callback
 * and the browser closes the request, which is what happens to every request still pending when a page navigates.
 */
export function continueWithResponse(
  req: CyHttpMessages.IncomingHttpRequest,
  onResponse: (res: CyHttpMessages.IncomingHttpResponse) => void | Promise<void>
): void {
  req.on('response', onResponse);
  req.continue();
}

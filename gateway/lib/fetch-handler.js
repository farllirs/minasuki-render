import { assertAllowedUrl } from './ssrf.js';
import { createFetchHandlerCore } from './fetch-handler-core.js';

export function createFetchHandler(forcedAs = null, opts = {}) {
  return createFetchHandlerCore(forcedAs, {
    validateUrl: opts.validateUrl || assertAllowedUrl,
  });
}

import { assertAllowedUrl } from './ssrf.js';
import { ALLOWED_AS as CORE_ALLOWED_AS, fetchUpstream as fetchUpstreamCore } from './safe-fetch-core.js';

export const ALLOWED_AS = CORE_ALLOWED_AS;

export function fetchUpstream(rawUrl, opts = {}) {
  return fetchUpstreamCore(rawUrl, { ...opts, validateUrl: opts.validateUrl || assertAllowedUrl });
}

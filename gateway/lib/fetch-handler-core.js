import { applyBaseHeaders, applyRateLimit, envInt, getRateLimiter, requireAuth, sendJson } from './http.js';
import { ALLOWED_AS, fetchUpstream } from './safe-fetch-core.js';
import { HttpError } from './ssrf-core.js';

export function createFetchHandlerCore(forcedAs = null, deps = {}) {
  const validateUrl = deps.validateUrl;
  if (typeof validateUrl !== 'function') throw new Error('createFetchHandlerCore requiere validateUrl');
  return async function handler(req, res) {
    applyBaseHeaders(res);
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' }, { Allow: 'GET, OPTIONS' });
    if (!requireAuth(req, res)) return;
    const limiter = getRateLimiter('fetch', { windowMs: 60000, max: envInt('GATEWAY_FETCH_RATE_LIMIT', 300) });
    if (!applyRateLimit(res, req, limiter)) return;

    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch { return sendJson(res, 400, { error: 'URL de petición inválida' }); }
    const target = url.searchParams.get('url');
    const as = forcedAs || (url.searchParams.get('as') || 'raw').toLowerCase();
    if (!target) return sendJson(res, 400, { error: 'Falta url' });
    if (!ALLOWED_AS.includes(as)) return sendJson(res, 400, { error: `as inválido; use: ${ALLOWED_AS.join('|')}` });

    try {
      const result = await fetchUpstream(target, {
        as,
        validateUrl,
        timeoutMs: envInt('GATEWAY_FETCH_TIMEOUT_MS', 10000),
        maxBytes: envInt('GATEWAY_FETCH_MAX_BYTES', 10 * 1024 * 1024),
      });
      res.writeHead(200, {
        'Content-Type': result.contentType || 'application/octet-stream',
        'Content-Length': String(result.data.length),
        'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
      });
      res.end(result.data);
    } catch (e) {
      if (e instanceof HttpError) return sendJson(res, e.status, { error: e.message, code: e.code });
      return sendJson(res, 502, { error: e?.message || 'Error inesperado' });
    }
  };
}

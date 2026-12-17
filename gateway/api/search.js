import { applyBaseHeaders, applyRateLimit, envInt, getRateLimiter, requireAuth, sendJson } from '../lib/http.js';
import { listProviders, SearchError, searchAll } from '../lib/search.js';
import { createTtlCache } from '../lib/cache.js';

const cache = createTtlCache({ ttlMs: envInt('GATEWAY_SEARCH_CACHE_MS', 5 * 60 * 1000), maxEntries: 300 });

export default async function handler(req, res) {
  applyBaseHeaders(res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' }, { Allow: 'GET, OPTIONS' });
  if (!requireAuth(req, res)) return;
  const limiter = getRateLimiter('search', { windowMs: 60000, max: envInt('GATEWAY_SEARCH_RATE_LIMIT', 60) });
  if (!applyRateLimit(res, req, limiter)) return;

  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { return sendJson(res, 400, { error: 'URL de petición inválida' }); }
  const q = url.searchParams.get('q') || '';
  const type = (url.searchParams.get('type') || 'web').toLowerCase();
  const source = (url.searchParams.get('source') || '').toLowerCase() || null;
  const num = Math.max(1, Math.min(20, Number(url.searchParams.get('num')) || 8));
  if (type !== 'web' && type !== 'images') return sendJson(res, 400, { error: 'type inválido; use web|images' });

  const key = `${type}|${num}|${source || '*'}|${q.trim().toLowerCase()}`;
  const cached = cache.get(key);
  if (cached) {
    return sendJson(res, 200, { ...cached, cached: true }, {
      'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
    });
  }
  try {
    const data = await searchAll(q, {
      type, num, source,
      timeoutMs: envInt('SEARCH_TIMEOUT_MS', 4500),
    });
    cache.set(key, data);
    return sendJson(res, 200, data, {
      'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
    });
  } catch (e) {
    const status = e instanceof SearchError ? e.status : 502;
    return sendJson(res, status, { error: e?.message || 'Error en la búsqueda', providers: listProviders(type) });
  }
}

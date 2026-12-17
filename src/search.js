import { resolveGateway, gatewayUrl, gatewayHeaders, shortBody } from './gateway.js';

const MAX_RESULTS = 20;
const MAX_QUERY = 500;

/**
 * Búsqueda web o de imágenes a través de la pasarela propia.
 * No usa claves de terceros: la pasarela agrega fuentes públicas sin clave.
 *
 * @param {string} query
 * @param {{ gateway?: string|object|false, type?: 'web'|'images', num?: number, source?: string, timeoutMs?: number, signal?: AbortSignal }} [opts]
 */
export async function search(query, opts = {}) {
  if (typeof query !== 'string' || !query.trim()) throw new TypeError('search requiere una consulta no vacía');
  const q = query.trim();
  if (q.length > MAX_QUERY) throw new Error(`Consulta demasiado larga (máx. ${MAX_QUERY})`);
  const gateway = resolveGateway(opts.gateway);
  if (!gateway) {
    throw new Error('Pasarela no configurada: defina gateway.url, MINASUKI_GATEWAY_URL o despliegue gateway/ en Vercel');
  }
  const type = opts.type === 'images' ? 'images' : 'web';
  const num = Math.max(1, Math.min(MAX_RESULTS, Math.floor(Number(opts.num) || 8)));
  const source = opts.source ? String(opts.source).toLowerCase() : undefined;
  const endpoint = gatewayUrl(gateway, '/api/search', { q, type, num, source });
  const timeoutMs = Number(opts.timeoutMs ?? gateway.timeoutMs) || gateway.timeoutMs;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  timer.unref?.();
  const onCancel = () => ctrl.abort();
  opts.signal?.addEventListener('abort', onCancel, { once: true });
  try {
    const res = await fetch(endpoint, {
      headers: gatewayHeaders(gateway, { accept: 'application/json' }),
      signal: ctrl.signal,
      redirect: 'follow',
    });
    const text = await res.text();
    if (!res.ok) {
      let detail = text;
      try { detail = JSON.parse(text)?.error || text; } catch { /* texto plano */ }
      const err = new Error(`Pasarela ${res.status}: ${shortBody(detail)}`);
      err.status = res.status >= 500 ? 502 : res.status;
      throw err;
    }
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('La pasarela devolvió una respuesta no JSON'); }
    return data;
  } catch (e) {
    if (opts.signal?.aborted) throw Object.assign(new Error('Búsqueda cancelada'), { name: 'AbortError', code: 'ABORT_ERR' });
    if (ctrl.signal.aborted) throw new Error(`Tiempo de búsqueda agotado (${timeoutMs}ms)`);
    throw e;
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onCancel);
  }
}

export { MAX_RESULTS as SEARCH_MAX_RESULTS };

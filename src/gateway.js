// Utilidades compartidas para hablar con la pasarela propia (gateway/).
// La pasarela puede ser pública o exigir un token propio; nunca usa claves
// de terceros.

const DEFAULT_TIMEOUT = 15000;

/**
 * Normaliza la configuración de pasarela. Acepta una URL, un objeto
 * `{ url, token?, timeoutMs? }` o `false` para desactivarla. Si no se indica,
 * usa MINASUKI_GATEWAY_URL / MINASUKI_GATEWAY_TOKEN.
 */
export function resolveGateway(input, env = process.env) {
  if (input === false || input === null) return null;
  let raw = input;
  if (raw === undefined) raw = env?.MINASUKI_GATEWAY_URL;
  if (!raw) return null;
  let cfg;
  if (typeof raw === 'string') cfg = { url: raw };
  else if (typeof raw === 'object' && !Array.isArray(raw)) cfg = { ...raw };
  else throw new Error('gateway inválido: use URL u { url, token, timeoutMs }');
  const url = String(cfg.url || '').trim().replace(/\/+$/, '');
  if (!url) return null;
  let parsed;
  try { parsed = new URL(url); } catch { throw new Error(`gateway.url inválida: ${url}`); }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`gateway.url debe ser http(s): ${url}`);
  }
  if (parsed.username || parsed.password) throw new Error('gateway.url no puede incluir credenciales');
  const token = cfg.token ?? env?.MINASUKI_GATEWAY_TOKEN ?? null;
  const timeoutMs = Number(cfg.timeoutMs ?? DEFAULT_TIMEOUT);
  return {
    url,
    token: token ? String(token) : null,
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT,
  };
}

export function gatewayUrl(gateway, pathname, params = {}) {
  const base = String(gateway.url || '').replace(/\/+$/, '');
  const path = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const url = new URL(base + path);
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    url.searchParams.set(k, String(v));
  }
  return url;
}

export function gatewayHeaders(gateway, extra = {}) {
  const headers = { ...extra };
  if (gateway.token) headers.authorization = `Bearer ${gateway.token}`;
  return headers;
}

/** Corta el cuerpo de una respuesta de error para no filtrar HTML enorme. */
export function shortBody(text, max = 200) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max) + '…' : s;
}

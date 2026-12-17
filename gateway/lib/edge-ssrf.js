// Validador SSRF para entornos edge (Cloudflare Workers): bloquea protocolos,
// credenciales, hosts internos e IPs privadas literales. Cloudflare no tiene
// ruta de salida hacia la red privada/local del usuario, así que no requiere
// resolución DNS local; se revalida en cada redirección.
import { assertHostAllowed, assertUrlBasics, HttpError } from './ssrf-core.js';

export async function assertAllowedUrlEdge(target) {
  assertUrlBasics(target);
  if (process.env.GATEWAY_ALLOW_PRIVATE === '1') return;
  const host = target.hostname.replace(/^\[|\]$/g, '');
  if (assertHostAllowed(host)) return;
  // Dominios que suelen apuntar a metadatos/loops internos.
  const low = host.toLowerCase();
  if (low === 'metadata.google.internal' || low.endsWith('.localdomain')) {
    throw new HttpError(403, `Host bloqueado: ${host}`, 'BLOCKED_HOST');
  }
}

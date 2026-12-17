import dns from 'node:dns/promises';
import { assertHostAllowed, assertUrlBasics, HttpError, isIP, isPrivateIp } from './ssrf-core.js';

export { HttpError, isPrivateIp };

export async function assertAllowedUrl(target) {
  assertUrlBasics(target);
  if (process.env.GATEWAY_ALLOW_PRIVATE === '1') return;
  const host = target.hostname.replace(/^\[|\]$/g, '');
  if (assertHostAllowed(host)) return;
  let addrs;
  try {
    addrs = await dns.lookup(host, { all: true });
  } catch (e) {
    throw new HttpError(502, `No se pudo resolver ${host}: ${e.message}`, 'DNS_ERROR');
  }
  if (!addrs.length) throw new HttpError(502, `No se pudo resolver ${host}`, 'DNS_ERROR');
  if (addrs.some(a => isPrivateIp(a.address))) {
    throw new HttpError(403, `Resuelve a IP privada: ${host}`, 'BLOCKED_IP');
  }
}

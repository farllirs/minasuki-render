// Núcleo puro de validación SSRF (sin node:net ni node:dns) para compartir
// entre Vercel/Node y Cloudflare Workers.

export class HttpError extends Error {
  constructor(status, message, code = 'ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function isIPv4(ip) {
  if (typeof ip !== 'string') return false;
  const p = ip.split('.');
  if (p.length !== 4) return false;
  return p.every(seg => /^\d{1,3}$/.test(seg) && Number(seg) <= 255);
}

export function isIP(host) {
  if (typeof host !== 'string') return 0;
  if (isIPv4(host)) return 4;
  if (host.includes(':') && /^[0-9a-f:.%]+$/i.test(host)) return 6;
  return 0;
}

export function isPrivateIp(ip) {
  if (isIPv4(ip)) {
    const p = ip.split('.').map(Number);
    return p[0] === 0 || p[0] === 10 || p[0] === 127 ||
      (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
      (p[0] === 169 && p[1] === 254) ||
      (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
      (p[0] === 192 && p[1] === 168) ||
      (p[0] === 192 && p[1] === 0 && (p[2] === 0 || p[2] === 2)) ||
      (p[0] === 198 && (p[1] === 18 || p[1] === 19)) ||
      (p[0] === 198 && p[1] === 51 && p[2] === 100) ||
      (p[0] === 203 && p[1] === 0 && p[2] === 113) ||
      p[0] >= 224;
  }
  const low = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (low === '::1' || low === '::') return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(low);
  if (mapped) return isPrivateIp(mapped[1]);
  const hexMapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(low);
  if (hexMapped) {
    const hi = parseInt(hexMapped[1], 16), lo = parseInt(hexMapped[2], 16);
    return isPrivateIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  return low.startsWith('fc') || low.startsWith('fd') ||
    low.startsWith('fe8') || low.startsWith('fe9') || low.startsWith('fea') || low.startsWith('feb') ||
    low.startsWith('ff');
}

export function assertUrlBasics(target) {
  if (!(target instanceof URL)) throw new HttpError(400, 'URL inválida', 'BAD_URL');
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    throw new HttpError(400, `Protocolo no permitido: ${target.protocol}`, 'BAD_PROTOCOL');
  }
  if (target.username || target.password) {
    throw new HttpError(400, 'URL con credenciales no permitida', 'BAD_URL');
  }
}

export function assertHostAllowed(host) {
  const clean = String(host || '').replace(/^\[|\]$/g, '');
  const low = clean.toLowerCase();
  if (low === 'localhost' || low === '0.0.0.0' || low.endsWith('.localhost') || low.endsWith('.local') || low.endsWith('.internal')) {
    throw new HttpError(403, `Host bloqueado: ${clean}`, 'BLOCKED_HOST');
  }
  if (isIP(clean)) {
    if (isPrivateIp(clean)) throw new HttpError(403, `IP privada bloqueada: ${clean}`, 'BLOCKED_IP');
    return true;
  }
  return false;
}

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolveGateway, gatewayUrl, gatewayHeaders, shortBody } from './gateway.js';

const MAX_BYTES = 10 * 1024 * 1024;

// Tipo de recurso para /api/fetch?as=...
export function inferAs(url) {
  let ext = '';
  try { ext = path.extname(new URL(url).pathname).toLowerCase(); } catch { ext = path.extname(String(url || '')).toLowerCase(); }
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg', '.ico', '.bmp'].includes(ext)) return 'image';
  if (['.css'].includes(ext)) return 'css';
  if (['.ttf', '.otf', '.woff', '.woff2'].includes(ext)) return 'font';
  if (['.js', '.mjs'].includes(ext)) return 'script';
  if (['.html', '.htm'].includes(ext)) return 'html';
  return 'raw';
}

const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.css': 'text/css', '.html': 'text/html',
};

function abortError() {
  const err = new Error('Operación cancelada');
  err.name = 'AbortError';
  err.code = 'ABORT_ERR';
  return err;
}

export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const p = ip.split('.').map(Number);
    if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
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
  const low = ip.toLowerCase().replace(/^\[|\]$/g, '');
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

export function createNet(opts = {}) {
  const cache = new Map();
  const baseDir = path.resolve(opts.baseDir || process.cwd());
  const allowNetwork = !!opts.allowNetwork;
  const allowInternal = !!opts.allowInternal;
  const gateway = resolveGateway(opts.gateway);
  const warnings = opts.warnings || (() => {});
  const timeoutMs = opts.timeoutMs ?? 10000;
  const maxBytes = opts.maxBytes ?? MAX_BYTES;
  const cacheTtlMs = opts.cacheTtlMs ?? 5 * 60 * 1000;
  const cacheMaxEntries = opts.cacheMaxEntries ?? 200;
  const signal = opts.signal || null;

  function throwIfCancelled() {
    if (signal?.aborted) throw abortError();
  }

  function cacheGet(key) {
    const hit = cache.get(key);
    if (!hit) return null;
    if (hit.expires <= Date.now()) { cache.delete(key); return null; }
    // LRU: refresca la entrada
    cache.delete(key);
    cache.set(key, hit);
    return hit.value;
  }

  function cacheSet(key, value) {
    if (cacheTtlMs <= 0 || cacheMaxEntries <= 0) return;
    if (cache.has(key)) cache.delete(key);
    cache.set(key, { value, expires: Date.now() + cacheTtlMs });
    while (cache.size > cacheMaxEntries) {
      const oldest = cache.keys().next().value;
      cache.delete(oldest);
    }
  }

  function resolveLocal(ref) {
    let p;
    if (ref.startsWith('file://')) p = fileURLToPath(ref);
    else p = ref;
    try { p = decodeURIComponent(p); } catch { /* keep */ }
    const abs = path.isAbsolute(p) ? path.resolve(p) : path.resolve(baseDir, p);
    if (!allowInternal) {
      const rel = path.relative(baseDir, abs);
      if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`Ruta fuera de baseDir: ${ref}`);
    }
    return abs;
  }

  async function assertAllowed(target) {
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      throw new Error(`Protocolo no permitido: ${target.protocol}`);
    }
    if (target.username || target.password) throw new Error('URL con credenciales no permitida');
    if (allowInternal) return;
    const host = target.hostname.replace(/^\[|\]$/g, '');
    const low = host.toLowerCase();
    if (low === 'localhost' || low === '0.0.0.0' || low.endsWith('.localhost') || low.endsWith('.local') || low.endsWith('.internal')) {
      throw new Error(`Host bloqueado: ${host}`);
    }
    if (net.isIP(host)) {
      if (isPrivateIp(host)) throw new Error(`IP privada bloqueada: ${host}`);
      return;
    }
    let addrs;
    try {
      addrs = await dns.lookup(host, { all: true });
    } catch (e) {
      throw new Error(`No se pudo resolver ${host}: ${e.message}`);
    }
    if (!addrs.length) throw new Error(`No se pudo resolver ${host}`);
    if (addrs.some(a => isPrivateIp(a.address))) throw new Error(`Resuelve a IP privada: ${host}`);
  }

  async function readLimited(res, url) {
    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) {
      try { await res.body?.cancel?.(); } catch { /* */ }
      throw new Error(`Recurso demasiado grande (${declared} bytes)`);
    }
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks = [];
      let total = 0;
      try {
        for (;;) {
          throwIfCancelled();
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > maxBytes) {
            try { await reader.cancel(); } catch { /* */ }
            throw new Error(`Recurso demasiado grande (>${maxBytes} bytes): ${url}`);
          }
          chunks.push(Buffer.from(value));
        }
      } finally {
        try { reader.releaseLock(); } catch { /* */ }
      }
      return Buffer.concat(chunks);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error(`Recurso demasiado grande (${buf.length} bytes)`);
    return buf;
  }

  async function fetchViaGateway(url, o = {}) {
    if (signal?.aborted) throw abortError();
    let parsed;
    try { parsed = new URL(url); } catch { throw new Error(`URL inválida: ${url}`); }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error(`Protocolo no permitido: ${parsed.protocol}`);
    if (parsed.username || parsed.password) throw new Error('URL con credenciales no permitida');
    const as = o.as && ['image', 'font', 'css', 'script', 'html', 'raw'].includes(o.as) ? o.as : inferAs(url);
    const endpoint = gatewayUrl(gateway, '/api/fetch', { url: parsed.href, as });
    const timeout = gateway.timeoutMs || timeoutMs;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    timer.unref?.();
    const onCancel = () => ctrl.abort();
    signal?.addEventListener('abort', onCancel, { once: true });
    try {
      const res = await fetch(endpoint, {
        signal: ctrl.signal,
        redirect: 'follow',
        headers: gatewayHeaders(gateway, { accept: '*/*' }),
      });
      if (!res.ok) {
        let detail = '';
        try { detail = await res.text(); } catch { /* sin cuerpo */ }
        try { detail = JSON.parse(detail)?.error || detail; } catch { /* texto plano */ }
        throw new Error(`Pasarela ${res.status} para ${url}: ${shortBody(detail)}`);
      }
      const data = await readLimited(res, url);
      const contentType = res.headers.get('content-type') ||
        MIME[path.extname(parsed.pathname).toLowerCase()] || 'application/octet-stream';
      return { status: 200, data, text: data.toString('utf8'), contentType, url: parsed.href };
    } catch (e) {
      if (signal?.aborted) throw abortError();
      if (ctrl.signal.aborted) throw new Error(`Tiempo de pasarela agotado (${timeout}ms): ${url}`);
      throw e;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onCancel);
    }
  }

  async function fetchRaw(url, o = {}) {
    throwIfCancelled();
    const abs = new URL(url, pathToFileURL(baseDir + path.sep)).href;
    const cached = cacheGet(abs);
    if (cached) return cached;
    let result;
    if (abs.startsWith('data:')) {
      const m = /^data:([^,]*),(.*)$/s.exec(abs);
      if (!m) throw new Error('data: URL inválida');
      const meta = m[1].split(';');
      const contentType = meta[0] || 'application/octet-stream';
      const isBase64 = meta.slice(1).some(p => p.trim().toLowerCase() === 'base64');
      let body = m[2];
      let data;
      if (isBase64) {
        data = Buffer.from(body, 'base64');
      } else {
        try { body = decodeURIComponent(body); } catch { /* mantener */ }
        data = Buffer.from(body, 'utf8');
      }
      result = { status: 200, data, text: data.toString('utf8'), contentType, url: abs };
    } else if (abs.startsWith('file:')) {
      const p = resolveLocal(abs);
      const data = await readFile(p);
      const contentType = MIME[path.extname(p).toLowerCase()] || 'application/octet-stream';
      result = { status: 200, data, text: data.toString('utf8'), contentType, url: abs };
    } else if (/^https?:/i.test(abs)) {
      if (gateway) {
        result = await fetchViaGateway(abs, o);
      } else {
      if (!allowNetwork) throw new Error(`Red deshabilitada (allowNetwork=false): ${url}`);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      timer.unref?.();
      const onCancel = () => ctrl.abort();
      signal?.addEventListener('abort', onCancel, { once: true });
      try {
        let current = new URL(abs);
        for (let redirects = 0; redirects <= 3; redirects++) {
          throwIfCancelled();
          await assertAllowed(current);
          const res = await fetch(current, {
            signal: ctrl.signal,
            redirect: 'manual',
            headers: { 'user-agent': o.ua || 'Mozilla/5.0 (Windows NT 6.1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/27.0.1453.93 Safari/537.36' },
          });
          if ([301, 302, 303, 307, 308].includes(res.status)) {
            const loc = res.headers.get('location');
            try { await res.body?.cancel?.(); } catch { /* */ }
            if (!loc) throw new Error('Redirección sin Location');
            if (redirects === 3) throw new Error('Demasiadas redirecciones');
            try { current = new URL(loc, current); } catch { throw new Error('Redirección con URL inválida'); }
            continue;
          }
          const buf = await readLimited(res, current.href);
          const contentType = res.headers.get('content-type') || '';
          result = { status: res.status, data: buf, text: buf.toString('utf8'), contentType, url: current.href };
          break;
        }
      } catch (e) {
        if (signal?.aborted) throw abortError();
        if (ctrl.signal.aborted) throw new Error(`Tiempo de red agotado (${timeoutMs}ms): ${url}`);
        throw e;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onCancel);
      }
      }
    } else {
      const p = resolveLocal(url);
      const data = await readFile(p);
      const contentType = MIME[path.extname(p).toLowerCase()] || 'application/octet-stream';
      result = { status: 200, data, text: data.toString('utf8'), contentType, url: pathToFileURL(p).href };
    }
    cacheSet(abs, result);
    return result;
  }

  async function fetchResource(url, o = {}) {
    if (!url) throw new Error('URL vacía');
    const u = String(url).trim().replace(/^['"]|['"]$/g, '');
    try {
      return await fetchRaw(u, o);
    } catch (e) {
      if (signal?.aborted || e?.name === 'AbortError') throw abortError();
      warnings({ code: 'net', message: `Recurso no disponible (${u}): ${e.message}` });
      return null;
    }
  }

  return { fetch: fetchResource, resolveLocal, baseDir, allowNetwork, gateway };
}

export function guessMime(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import { pathToFileURL, fileURLToPath } from 'node:url';

const MAX_BYTES = 10 * 1024 * 1024;

const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.css': 'text/css', '.html': 'text/html',
};

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const p = ip.split('.').map(Number);
    return p[0] === 10 || p[0] === 127 || (p[0] === 169 && p[1] === 254) ||
      (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) ||
      p[0] === 0 || (p[0] === 100 && p[1] >= 64 && p[1] <= 127);
  }
  const low = ip.toLowerCase();
  return low === '::1' || low === '::' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80');
}

export function createNet(opts = {}) {
  const cache = new Map();
  const baseDir = path.resolve(opts.baseDir || process.cwd());
  const allowNetwork = !!opts.allowNetwork;
  const allowInternal = !!opts.allowInternal;
  const warnings = opts.warnings || (() => {});
  const timeoutMs = opts.timeoutMs ?? 10000;
  const maxBytes = opts.maxBytes ?? MAX_BYTES;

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

  async function fetchRaw(url, o = {}) {
    const abs = new URL(url, pathToFileURL(baseDir + path.sep)).href;
    if (cache.has(abs)) return cache.get(abs);
    let result;
    if (abs.startsWith('data:')) {
      const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(abs);
      if (!m) throw new Error('data: URL inválida');
      const contentType = m[1] || 'application/octet-stream';
      const data = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8');
      result = { status: 200, data, text: data.toString('utf8'), contentType, url: abs };
    } else if (abs.startsWith('file:')) {
      const p = resolveLocal(abs);
      const data = await readFile(p);
      const contentType = MIME[path.extname(p).toLowerCase()] || 'application/octet-stream';
      result = { status: 200, data, text: data.toString('utf8'), contentType, url: abs };
    } else if (/^https?:/i.test(abs)) {
      if (!allowNetwork) throw new Error(`Red deshabilitada (allowNetwork=false): ${url}`);
      const target = new URL(abs);
      if (!allowInternal) {
        const host = target.hostname;
        if (host === 'localhost' || host === '0.0.0.0') throw new Error(`Host bloqueado: ${host}`);
        if (net.isIP(host) && isPrivateIp(host)) throw new Error(`IP privada bloqueada: ${host}`);
        if (!net.isIP(host)) {
          try {
            const addrs = await dns.lookup(host, { all: true });
            if (addrs.some(a => isPrivateIp(a.address))) throw new Error(`Resuelve a IP privada: ${host}`);
          } catch (e) {
            if (/privada|bloqueado/i.test(e.message)) throw e;
          }
        }
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        let current = target;
        for (let redirects = 0; redirects <= 3; redirects++) {
          const res = await fetch(current, {
            signal: ctrl.signal,
            redirect: 'manual',
            headers: { 'user-agent': o.ua || 'Mozilla/5.0 (Windows NT 6.1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/27.0.1453.93 Safari/537.36' },
          });
          if ([301, 302, 303, 307, 308].includes(res.status)) {
            const loc = res.headers.get('location');
            if (!loc) throw new Error('Redirección sin Location');
            current = new URL(loc, current);
            if (!allowInternal) {
              const h = current.hostname;
              if (h === 'localhost' || (net.isIP(h) && isPrivateIp(h))) throw new Error('Redirección a host privado');
            }
            continue;
          }
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > maxBytes) throw new Error(`Recurso demasiado grande (${buf.length} bytes)`);
          const contentType = res.headers.get('content-type') || '';
          result = { status: res.status, data: buf, text: buf.toString('utf8'), contentType, url: current.href };
          break;
        }
        if (!result) throw new Error('Demasiadas redirecciones');
      } finally { clearTimeout(timer); }
    } else {
      // relative path
      const p = resolveLocal(decodeURIComponent(abs.replace(/^.*?\/(?=[^/]+$)/, '') && url));
      const data = await readFile(p);
      const contentType = MIME[path.extname(p).toLowerCase()] || 'application/octet-stream';
      result = { status: 200, data, text: data.toString('utf8'), contentType, url: pathToFileURL(p).href };
    }
    cache.set(abs, result);
    return result;
  }

  async function fetchResource(url, o = {}) {
    if (!url) throw new Error('URL vacía');
    const u = String(url).trim().replace(/^['"]|['"]$/g, '');
    try { return await fetchRaw(u, o); } catch (e) {
      warnings({ code: 'net', message: `Recurso no disponible (${u}): ${e.message}` });
      return null;
    }
  }

  return { fetch: fetchResource, resolveLocal, baseDir, allowNetwork };
}

export function guessMime(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

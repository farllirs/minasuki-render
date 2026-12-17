import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { imageSize } from 'image-size';
import { render } from './index.js';
import { search } from './search.js';
import { resolveGateway } from './gateway.js';
import { createRenderPool, defaultPoolSize } from './worker-pool.js';

const FORMATS = ['png', 'jpeg', 'webp', 'svg', 'gif', 'apng', 'raw'];
const MIME = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  gif: 'image/gif',
  apng: 'image/apng',
  raw: 'application/octet-stream',
};

export async function serve(opts = {}) {
  const port = opts.port ?? 3000;
  const host = opts.host ?? '127.0.0.1';
  const token = opts.token || null;
  const maxBody = opts.maxBodyBytes ?? 2 * 1024 * 1024;
  const maxPixels = opts.maxPixels ?? 4096 * 4096;
  const maxFrames = opts.maxFrames ?? 300;
  const timeoutMs = opts.timeoutMs ?? 30000;
  const maxConcurrent = opts.maxConcurrent ?? 2;
  const maxQueue = opts.maxQueue ?? 32;
  const baseDir = opts.baseDir;
  const allowNetwork = !!opts.allowNetwork;
  const allowInternal = !!opts.allowInternal;
  const cors = opts.cors || null;
  // La pasarela se configura solo aquí (o por env), nunca desde el payload.
  const gateway = resolveGateway(opts.gateway);

  // Pool opcional de worker_threads: `workers: true` usa los núcleos libres,
  // un número fija el tamaño; `0` (predeterminado) renderiza en el hilo principal.
  const workersOpt = opts.workers ?? Number(process.env.MINASUKI_WORKERS || 0);
  const poolSize = workersOpt === true ? defaultPoolSize() : Math.max(0, Math.floor(Number(workersOpt) || 0));
  const pool = poolSize > 0 ? createRenderPool(poolSize, { maxQueue }) : null;

  // Caché opcional de resultados por hash(HTML + opciones normalizadas).
  let cacheTtlMs = 0;
  let cacheMax = 100;
  if (typeof opts.cache === 'number') cacheTtlMs = opts.cache;
  else if (opts.cache === true) cacheTtlMs = 60000;
  else if (opts.cache && typeof opts.cache === 'object') {
    cacheTtlMs = Number(opts.cache.ttlMs ?? opts.cache.ttl ?? 60000);
    cacheMax = Math.max(1, Math.floor(Number(opts.cache.maxEntries) || 100));
  } else if (process.env.MINASUKI_CACHE_TTL_MS) cacheTtlMs = Number(process.env.MINASUKI_CACHE_TTL_MS) || 0;
  const renderCache = cacheTtlMs > 0 ? new Map() : null;

  let active = 0;
  const queue = [];

  const acquire = () => new Promise((resolve, reject) => {
    if (active < maxConcurrent) { active++; resolve(); return; }
    if (queue.length >= maxQueue) { reject(Object.assign(new Error('Servidor ocupado'), { status: 503 })); return; }
    queue.push({ resolve, reject });
  });
  const release = () => {
    active--;
    const next = queue.shift();
    if (next) { active++; next.resolve(); }
  };

  const server = createServer(async (req, res) => {
    const started = Date.now();
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (cors) {
      res.setHeader('Access-Control-Allow-Origin', cors === true ? '*' : String(cors));
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Vary', 'Origin');
    }
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        return res.end();
      }
      let url;
      try { url = new URL(req.url, 'http://localhost'); } catch { return sendJson(res, 400, { error: 'URL inválida' }); }
      const pathname = url.pathname;
      const query = url.searchParams;
      if (req.method === 'GET' && pathname === '/health') {
        return sendJson(res, 200, {
          ok: true, uptime: process.uptime(), active, queued: queue.length, formats: FORMATS, network: allowNetwork,
          workers: pool ? pool.size : 0, cache: renderCache ? renderCache.size : 0, gateway: !!gateway,
        });
      }
      if (req.method === 'GET' && pathname === '/formats') {
        return sendJson(res, 200, { formats: FORMATS, mime: MIME });
      }
      if ((req.method === 'GET' || req.method === 'POST') && pathname === '/search') {
        if (token) {
          const header = req.headers.authorization || '';
          const got = header.startsWith('Bearer ') ? header.slice(7) : '';
          if (!tokenMatches(token, got)) return sendJson(res, 401, { error: 'No autorizado' });
        }
        if (!gateway) return sendJson(res, 422, { error: 'Pasarela no configurada en el servidor' });
        let q = query.get('q') || '';
        let type = query.get('type') || 'web';
        let num = query.get('num');
        let source = query.get('source') || undefined;
        if (req.method === 'POST') {
          const raw = await readBody(req, maxBody);
          let body;
          try { body = JSON.parse(raw || '{}'); } catch { return sendJson(res, 422, { error: 'JSON inválido' }); }
          if (!body || typeof body !== 'object' || Array.isArray(body)) return sendJson(res, 422, { error: 'Payload inválido' });
          if (body.q !== undefined) q = body.q;
          if (body.query !== undefined) q = body.query;
          if (body.type !== undefined) type = body.type;
          if (body.num !== undefined) num = body.num;
          if (body.source !== undefined) source = body.source;
        }
        if (typeof q !== 'string' || !q.trim()) return sendJson(res, 422, { error: 'Falta q' });
        if (q.length > 500) return sendJson(res, 422, { error: 'q demasiado largo' });
        type = String(type).toLowerCase();
        if (type !== 'web' && type !== 'images') return sendJson(res, 422, { error: 'type inválido; use web|images' });
        if (num !== undefined) {
          num = Number(num);
          if (!Number.isFinite(num) || num < 1 || num > 20) return sendJson(res, 422, { error: 'num inválido (1–20)' });
        }
        if (source !== undefined && (typeof source !== 'string' || source.length > 40)) return sendJson(res, 422, { error: 'source inválido' });
        try {
          const data = await search(q, { gateway, type, num: num ?? 8, source });
          return sendJson(res, 200, data);
        } catch (e) {
          return sendJson(res, e.status || 502, { error: e.message || 'Error de búsqueda' });
        }
      }
      if (req.method !== 'POST' || pathname !== '/render') {
        return sendJson(res, 404, { error: 'No encontrado' });
      }
      if (token) {
        const header = req.headers.authorization || '';
        const got = header.startsWith('Bearer ') ? header.slice(7) : '';
        if (!tokenMatches(token, got)) return sendJson(res, 401, { error: 'No autorizado' });
      }

      const body = await readBody(req, maxBody);
      let payload;
      let isHtml = false;
      const ctype = String(req.headers['content-type'] || '').toLowerCase();
      if (ctype.includes('application/json')) {
        try { payload = JSON.parse(body); } catch { return sendJson(res, 422, { error: 'JSON inválido' }); }
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return sendJson(res, 422, { error: 'Payload vacío' });
      } else if (ctype.includes('text/html') || (!ctype && body.trim().startsWith('<'))) {
        payload = { html: body };
        isHtml = true;
      } else {
        try { payload = JSON.parse(body); } catch { payload = { html: body }; }
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) payload = { html: body };
      }
      if (!payload.html || typeof payload.html !== 'string') return sendJson(res, 422, { error: 'Falta html' });

      const ro = normalizeOptions(payload, query, isHtml, { baseDir, allowNetwork, allowInternal, maxPixels, maxFrames, gateway });
      if (ro.error) return sendJson(res, 422, { error: ro.error });

      let cacheKey = null;
      if (renderCache) {
        cacheKey = hashRender(payload.html, ro.opts);
        const hit = renderCache.get(cacheKey);
        if (hit) {
          if (Date.now() - hit.at < cacheTtlMs) {
            renderCache.delete(cacheKey);
            renderCache.set(cacheKey, hit);
            res.setHeader('X-Minasuki-Cache', 'hit');
            return sendRenderResult(req, res, query, ro.opts, hit.output);
          }
          renderCache.delete(cacheKey);
        }
      }

      await acquire();
      let output;
      const ac = new AbortController();
      let timer = null;
      try {
        if (pool) {
          const workerOpts = { ...ro.opts };
          delete workerOpts.warnings;
          workerOpts.timeoutMs = timeoutMs;
          // El timeout del pool empieza cuando la tarea se despacha al worker,
          // no mientras espera en cola.
          output = await pool.render(payload.html, workerOpts, { timeoutMs });
        } else {
          timer = setTimeout(() => ac.abort(), timeoutMs);
          timer.unref?.();
          const deadline = Date.now() + timeoutMs;
          output = await render(payload.html, { ...ro.opts, signal: ac.signal, deadline });
        }
      } catch (e) {
        if (ac.signal.aborted || e?.name === 'AbortError' || e?.deadline || e?.status === 504) {
          throw Object.assign(new Error('Tiempo de render agotado'), { status: 504 });
        }
        throw e;
      } finally {
        if (timer) clearTimeout(timer);
        release();
      }

      if (renderCache && cacheKey) {
        renderCache.delete(cacheKey);
        renderCache.set(cacheKey, { at: Date.now(), output });
        while (renderCache.size > cacheMax) renderCache.delete(renderCache.keys().next().value);
      }
      return sendRenderResult(req, res, query, ro.opts, output);
    } catch (e) {
      if (res.headersSent || res.writableEnded) { try { res.end(); } catch { /* */ } return; }
      const status = e.status || 500;
      if (status === 413) return sendJson(res, 413, { error: e.message });
      if (status === 504) return sendJson(res, 504, { error: 'Tiempo de render agotado' });
      if (status === 503) return sendJson(res, 503, { error: e.message });
      return sendJson(res, status, { error: e.message || 'Error interno', ms: Date.now() - started });
    }
  });

  server.keepAliveTimeout = opts.keepAliveTimeoutMs ?? 5000;
  server.headersTimeout = opts.headersTimeoutMs ?? 10000;

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });
  const actualPort = server.address().port;
  return {
    port: actualPort,
    url: `http://${host}:${actualPort}`,
    close: async () => {
      await new Promise(resolve => server.close(resolve));
      if (pool) await pool.close();
    },
  };
}

function hashRender(html, opts) {
  const json = JSON.stringify({ html, opts }, (key, value) => {
    if (typeof value === 'function') return undefined;
    if (key === 'warnings' || key === 'signal' || key === 'deadline' || key === 'timeoutMs') return undefined;
    return value;
  });
  return createHash('sha256').update(json).digest('hex');
}

function sendRenderResult(req, res, query, opts, output) {
  const format = opts.format;
  // Los objetos raw (solo en el pool o en caché) traen data como Buffer/Uint8Array.
  if (format === 'svg') {
    const text = String(output);
    if (query.get('json') === '1') return sendJson(res, 200, { format, data: Buffer.from(text).toString('base64') });
    res.writeHead(200, { 'Content-Type': MIME.svg, 'Cache-Control': 'no-store' });
    return res.end(text);
  }
  if (format === 'raw') {
    if (query.get('json') === '1') return sendJson(res, 200, { format, width: output.width, height: output.height, data: Buffer.from(output.data).toString('base64') });
    res.writeHead(200, { 'Content-Type': MIME.raw, 'X-Width': String(output.width), 'X-Height': String(output.height) });
    return res.end(Buffer.from(output.data));
  }
  if (query.get('json') === '1') {
    let width = opts.width, height = opts.height;
    try { const dim = imageSize(output); width = dim.width; height = dim.height; } catch { /* tamaño desconocido */ }
    return sendJson(res, 200, { format, width, height, data: Buffer.from(output).toString('base64') });
  }
  res.writeHead(200, { 'Content-Type': MIME[format] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(output);
}

function normalizeOptions(payload, query, isHtml, limits) {
  const pick = key => payload[key] !== undefined ? payload[key] : query.get(key) ?? undefined;
  const num = (key, fallback) => {
    const v = pick(key);
    if (v === undefined || v === null || v === '') return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  };
  const bool = key => {
    const v = pick(key);
    return v === true || v === '1' || v === 'true';
  };

  const width = num('width', 800);
  let height = pick('height');
  if (height === undefined || height === null || height === '') height = undefined;
  else if (height !== 'auto') { height = Number(height); if (!Number.isFinite(height)) return { error: 'height inválido' }; }
  const scale = num('scale', 1);
  const format = String(pick('format') || 'png').toLowerCase();
  if (!FORMATS.includes(format)) return { error: `Formato no soportado: ${format}` };
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(scale) || scale <= 0 || scale > 8) return { error: 'width/scale inválidos' };
  if (width * scale > 16384 || (typeof height === 'number' && height * scale > 16384)) return { error: 'width/scale inválidos' };
  const h = height === 'auto' ? 0 : (height ?? 1);
  if (width * Math.max(h, 1) * scale * scale > limits.maxPixels) return { error: 'Viewport demasiado grande' };

  const quality = num('quality', 90);
  if (!Number.isFinite(quality) || quality < 1 || quality > 100) return { error: 'quality inválido' };

  let js = true;
  if (payload.js !== undefined) {
    const v = payload.js;
    if (typeof v === 'boolean') js = v;
    else if (v === 'true') js = true;
    else if (v === 'false') js = false;
    else if (v && typeof v === 'object' && !Array.isArray(v)) js = v;
    else return { error: 'js inválido' };
  }

  let vars = pick('vars');
  if (typeof vars === 'string') {
    try { vars = JSON.parse(vars); } catch { return { error: 'vars inválido' }; }
  }
  if (vars != null && (typeof vars !== 'object' || Array.isArray(vars))) return { error: 'vars inválido' };

  let animate = payload.animate !== undefined ? payload.animate : undefined;
  if (animate === undefined && (format === 'gif' || format === 'apng')) animate = true;
  if (typeof animate === 'object' && animate) {
    if (animate.fps != null && !(Number(animate.fps) > 0 && Number(animate.fps) <= 60)) return { error: 'fps inválido' };
    if (animate.duration != null && !(Number(animate.duration) > 0 && Number(animate.duration) <= 60)) return { error: 'duration inválida' };
    if (animate.fps && animate.duration && Number(animate.fps) * Number(animate.duration) > limits.maxFrames) return { error: 'Demasiados frames' };
  }
  if (format === 'gif' || format === 'apng') {
    const fps = (animate && animate.fps) || 10;
    const duration = (animate && animate.duration) || 2;
    if (fps * duration > limits.maxFrames) return { error: 'Demasiados frames' };
  }

  const opts = {
    width,
    height,
    scale,
    format,
    quality,
    background: pick('background'),
    vars,
    baseDir: limits.baseDir,
    // La red, el acceso interno y la pasarela los decide SIEMPRE el servidor.
    allowNetwork: !!limits.allowNetwork,
    allowInternal: !!limits.allowInternal,
    gateway: limits.gateway || undefined,
    js,
    animate,
    gif: payload.gif,
    svg: payload.svg,
    media: payload.media,
    fonts: payload.fonts,
    warnings: w => { if (process.env.MINASUKI_DEBUG) console.warn('[render]', w.code, w.message); },
  };
  if (opts.background === undefined) delete opts.background;
  if (opts.vars === undefined) delete opts.vars;
  if (opts.gif === undefined) delete opts.gif;
  if (opts.svg === undefined) delete opts.svg;
  if (opts.media === undefined) delete opts.media;
  if (opts.fonts === undefined) delete opts.fonts;
  return { opts };
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    const fail = err => {
      if (done) return;
      done = true;
      reject(err);
    };
    req.on('data', chunk => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        // No cortamos el socket: drenamos el resto para que el cliente pueda
        // leer la respuesta 413 en lugar de un error de conexión.
        chunks.length = 0;
        fail(Object.assign(new Error('Body demasiado grande'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('aborted', () => fail(Object.assign(new Error('Conexión interrumpida'), { status: 400 })));
    req.on('close', () => {
      if (!done && !req.complete) fail(Object.assign(new Error('Conexión interrumpida'), { status: 400 }));
    });
    req.on('error', err => fail(err));
  });
}

function tokenMatches(expected, got) {
  const a = createHash('sha256').update(String(expected)).digest();
  const b = createHash('sha256').update(String(got || '')).digest();
  return timingSafeEqual(a, b);
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
